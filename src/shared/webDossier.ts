import type { DiscoveredPdfDoc, WebDossierHit, WebDossierResult } from "../types";
import {
  decodeHtmlEntitiesShared,
  extractMetaShared,
  extractPivotsFromText,
  extractTitleShared,
  findStrictScopeMatchIndex,
  matchesStrictTargetScope,
  runWithConcurrency,
  sanitizeHttpUrlShared
} from "./usernameCatalog";

export interface DossierHttpAdapter {
  fetchText: (
    url: string,
    opts?: { timeoutMs?: number; headers?: Record<string, string> }
  ) => Promise<{ status: number; finalUrl: string; text: string; contentType?: string } | null>;
  fetchBinary: (
    url: string,
    opts?: { timeoutMs?: number; maxBytes?: number; headers?: Record<string, string> }
  ) => Promise<{ status: number; finalUrl: string; data: Uint8Array; contentType?: string } | null>;
  inflate?: (compressed: Uint8Array) => Promise<Uint8Array | null>;
  pdfFallbackExtractor?: (bytes: Uint8Array) => Promise<{
    text: string;
    pageCount?: number;
    title?: string;
    author?: string;
    creator?: string;
    producer?: string;
  } | null>;
}

const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
const RESEARCH_UA = "JST-OSINT-Research/1.0 (https://github.com/jst-osint)";

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    if (/^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
      return false;
    }
    const m172 = host.match(/^172\.(\d+)\./);
    if (m172) {
      const oct = parseInt(m172[1], 10);
      if (oct >= 16 && oct <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractPhonesFromText(text: string): string[] {
  if (!text) return [];
  const matches =
    text.match(/(?:^|[\s:(])((?:\+62|62|0)[\s\-]?(?:8[1-9][0-9]|[2-7][0-9])(?:[\s\-]?\d){6,11})(?=$|[\s),.])/g) ||
    [];
  const out = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.replace(/^[\s:(]+/, "").trim();
    const digits = cleaned.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 14) continue;
    if (/^0+$/.test(digits) || /(\d)\1{6,}/.test(digits)) continue;
    // Skip common year/date patterns like 01-01-2024
    if (/^\d{2}[\s\-]\d{2}[\s\-](19|20)\d{2}$/.test(cleaned)) continue;
    out.add(cleaned);
    if (out.size >= 12) break;
  }
  return Array.from(out);
}

function stripHtmlForText(html: string): string {
  return decodeHtmlEntitiesShared(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
  ).trim();
}

function buildTargetSnippet(plainText: string, target: string, fallback?: string): string | undefined {
  if (!plainText) return fallback;
  const idx = findStrictScopeMatchIndex(plainText, target);
  if (idx !== -1) {
    const start = Math.max(0, idx - 110);
    const end = Math.min(plainText.length, idx + 210);
    const prefix = start > 0 ? "..." : "";
    const suffix = end < plainText.length ? "..." : "";
    return `${prefix}${plainText.slice(start, end).trim()}${suffix}`;
  }
  return fallback;
}

function extractPdfLinksFromHtml(html: string, baseUrl: string): string[] {
  const out = new Set<string>();
  const hrefRegex = /href=["']([^"']+\.pdf(?:\?[^"']*)?)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(html)) !== null) {
    try {
      const resolved = new URL(decodeHtmlEntitiesShared(match[1]), baseUrl).toString();
      if (isSafePublicHttpUrl(resolved)) {
        out.add(resolved);
      }
    } catch {
      // ignore invalid URL
    }
    if (out.size >= 10) break;
  }
  return Array.from(out);
}

function isLikelyPdfUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /\.pdf(?:$|[?#])/i.test(lower) ||
    lower.includes("/pdf/") ||
    lower.includes("/article/download/") ||
    lower.includes("export=pdf")
  );
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/[\x00-\x1F\x7F]+/g, " ")
    .trim();
}

function extractPdfDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const m = raw.match(/D:(\d{4})(\d{2})?(\d{2})?/);
  if (m) {
    return [m[1], m[2] || "01", m[3] || "01"].join("-");
  }
  return raw.slice(0, 32);
}

function extractTextOperatorsFromStream(streamLatin1: string): string {
  const chunks: string[] = [];
  // Match (string) Tj
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = tjRegex.exec(streamLatin1)) !== null) {
    const dec = decodePdfLiteralString(m[1]);
    if (dec) chunks.push(dec);
    if (chunks.length > 800) break;
  }
  // Match [(string) ...] TJ
  const tjArrRegex = /\[((?:[^\[\]]|\((?:[^()\\]|\\.)*\))*)\]\s*TJ/g;
  while ((m = tjArrRegex.exec(streamLatin1)) !== null) {
    const inner = m[1];
    const partRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let pm: RegExpExecArray | null;
    const parts: string[] = [];
    while ((pm = partRegex.exec(inner)) !== null) {
      parts.push(decodePdfLiteralString(pm[1]));
    }
    const joined = parts.join("");
    if (joined.trim()) chunks.push(joined.trim());
    if (chunks.length > 1200) break;
  }
  return chunks.join(" ").replace(/\s+/g, " ").trim();
}

export async function extractPdfIntelligence(
  bytes: Uint8Array,
  target: string,
  inflateFn?: (compressed: Uint8Array) => Promise<Uint8Array | null>,
  pdfFallbackExtractor?: DossierHttpAdapter["pdfFallbackExtractor"]
): Promise<{
  verifiedPdf: boolean;
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  pageCount?: number;
  textPreview?: string;
  emails: string[];
  phones: string[];
  handles: string[];
}> {
  if (!bytes || bytes.length < 12) {
    return { verifiedPdf: false, emails: [], phones: [], handles: [] };
  }

  let latin1 = "";
  const decoder = new TextDecoder("latin1");
  latin1 = decoder.decode(bytes);
  const verifiedPdf = latin1.slice(0, 1024).includes("%PDF-");
  if (!verifiedPdf) {
    return { verifiedPdf: false, emails: [], phones: [], handles: [] };
  }

  const readInfoField = (field: string): string | undefined => {
    const rx = new RegExp(`/${field}\\s*\\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\\)`, "i");
    const m = latin1.match(rx);
    if (!m?.[1]) return undefined;
    const val = decodePdfLiteralString(m[1]);
    return val && val.length > 0 ? val.slice(0, 180) : undefined;
  };

  const title = readInfoField("Title") || latin1.match(/<dc:title>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i)?.[1]?.trim();
  const author =
    readInfoField("Author") || latin1.match(/<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i)?.[1]?.trim();
  const creator = readInfoField("Creator") || latin1.match(/<xmp:CreatorTool>([^<]+)<\/xmp:CreatorTool>/i)?.[1]?.trim();
  const producer = readInfoField("Producer");
  const creationDate = extractPdfDate(readInfoField("CreationDate"));

  const pageMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = pageMatches ? pageMatches.length : undefined;

  const textSegments: string[] = [];
  if (title) textSegments.push(title);
  if (author) textSegments.push(author);

  // Extract uncompressed text operators directly
  const directText = extractTextOperatorsFromStream(latin1);
  if (directText) textSegments.push(directText);

  // Extract & inflate compressed FlateDecode streams (up to 16 streams)
  if (inflateFn) {
    let searchFrom = 0;
    let streamCount = 0;
    while (streamCount < 16) {
      const streamTagIdx = latin1.indexOf("stream", searchFrom);
      if (streamTagIdx === -1) break;
      const headerWindow = latin1.slice(Math.max(0, streamTagIdx - 220), streamTagIdx);
      let dataStart = streamTagIdx + 6;
      if (latin1[dataStart] === "\r" && latin1[dataStart + 1] === "\n") dataStart += 2;
      else if (latin1[dataStart] === "\n" || latin1[dataStart] === "\r") dataStart += 1;

      const endStreamIdx = latin1.indexOf("endstream", dataStart);
      if (endStreamIdx === -1) break;
      searchFrom = endStreamIdx + 9;

      if (headerWindow.includes("/FlateDecode") && !headerWindow.includes("/Subtype /Image")) {
        const sliceLen = endStreamIdx - dataStart;
        if (sliceLen > 8 && sliceLen < 600_000) {
          streamCount++;
          try {
            const decompressed = await inflateFn(bytes.subarray(dataStart, endStreamIdx));
            if (decompressed && decompressed.length > 0) {
              const streamText = extractTextOperatorsFromStream(decoder.decode(decompressed));
              if (streamText) textSegments.push(streamText);
            }
          } catch {
            // ignore corrupted/encrypted stream
          }
        }
      }
    }
  }

  let finalTitle = title;
  let finalAuthor = author;
  let finalCreator = creator;
  let finalProducer = producer;
  let finalPageCount = pageCount;

  // If raw stream parsing yielded little text or missing metadata, run full PDF.js decoder
  const rawCombined = textSegments.join(" ").replace(/\s+/g, " ").trim();
  if (pdfFallbackExtractor && (rawCombined.length < 180 || !finalPageCount)) {
    try {
      const pdfjsParsed = await pdfFallbackExtractor(bytes);
      if (pdfjsParsed) {
        if (pdfjsParsed.text) textSegments.push(pdfjsParsed.text);
        if (!finalTitle && pdfjsParsed.title) finalTitle = pdfjsParsed.title;
        if (!finalAuthor && pdfjsParsed.author) finalAuthor = pdfjsParsed.author;
        if (!finalCreator && pdfjsParsed.creator) finalCreator = pdfjsParsed.creator;
        if (!finalProducer && pdfjsParsed.producer) finalProducer = pdfjsParsed.producer;
        if (pdfjsParsed.pageCount) finalPageCount = pdfjsParsed.pageCount;
      }
    } catch {
      // ignore fallback extractor errors
    }
  }

  const combinedText = textSegments.join(" ").replace(/\s+/g, " ").trim();
  const pivots = extractPivotsFromText([combinedText], "pdf.local");
  const phones = extractPhonesFromText(combinedText);
  const textPreview = buildTargetSnippet(combinedText, target);

  return {
    verifiedPdf: true,
    title: finalTitle,
    author: finalAuthor,
    creator: finalCreator,
    producer: finalProducer,
    creationDate,
    pageCount: finalPageCount,
    textPreview,
    emails: pivots.emails,
    phones,
    handles: pivots.handles
  };
}

function parseRssItems(xml: string): { title: string; link: string; description?: string; pubDate?: string }[] {
  const items: { title: string; link: string; description?: string; pubDate?: string }[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRegex.exec(xml)) !== null) {
    const block = m[1];
    const getTag = (tag: string): string => {
      const r = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, "i");
      const mm = block.match(r);
      return mm?.[1] ? decodeHtmlEntitiesShared(mm[1]).trim() : "";
    };
    const title = getTag("title");
    let link = getTag("link");
    const description = stripHtmlForText(getTag("description"));
    const pubDate = getTag("pubDate");

    // Unwrap Bing News apiclick ?url= redirect URL if present
    if (link.includes("bing.com/news/apiclick")) {
      try {
        const parsed = new URL(link);
        const realUrl = parsed.searchParams.get("url");
        if (realUrl) link = realUrl;
      } catch {
        // keep original
      }
    }

    if (title && link && isSafePublicHttpUrl(link)) {
      items.push({ title, link, description, pubDate });
    }
    if (items.length >= 15) break;
  }
  return items;
}

export async function runWebDossierEngine(
  rawTarget: string,
  adapter: DossierHttpAdapter,
  options?: { profileUrls?: { name: string; url: string }[] }
): Promise<WebDossierResult> {
  const target = rawTarget.trim().replace(/\s+/g, " ");
  const encodedQuoted = encodeURIComponent(`"${target}"`);
  const encodedPlain = encodeURIComponent(target);

  const sourcesQueried: { name: string; count: number; status: "ok" | "error" }[] = [];
  const candidateHits: WebDossierHit[] = [];
  const pdfQueue = new Map<string, { title: string; url: string; source: string }>();

  const registerHit = (hit: Omit<WebDossierHit, "crawled" | "emails" | "phones" | "handles" | "pdfLinks">) => {
    if (!isSafePublicHttpUrl(hit.url)) return;
    if (isLikelyPdfUrl(hit.url)) {
      if (!pdfQueue.has(hit.url)) {
        pdfQueue.set(hit.url, { title: hit.title, url: hit.url, source: hit.source });
      }
      return;
    }
    if (!candidateHits.some((h) => h.url === hit.url)) {
      candidateHits.push({
        ...hit,
        crawled: false,
        emails: [],
        phones: [],
        handles: [],
        pdfLinks: []
      });
    }
  };

  // Seed already-discovered profile URLs from UsernameScan so we extract deep contact/PDF info from them too
  for (const prof of (options?.profileUrls || []).slice(0, 8)) {
    registerHit({
      title: `Profil ${prof.name}`,
      url: prof.url,
      source: `Profil ${prof.name}`,
      type: "profile"
    });
  }

  // Run multi-source web & document discovery in parallel
  const sourceTasks = [
    // 1. Google News Indonesia RSS (strict quoted query)
    async () => {
      const url = `https://news.google.com/rss/search?q=${encodedQuoted}&hl=id&gl=ID&ceid=ID:id`;
      const res = await adapter.fetchText(url, { timeoutMs: 6500, headers: { "User-Agent": DEFAULT_UA } });
      if (!res || res.status !== 200 || !res.text.includes("<rss")) {
        sourcesQueried.push({ name: "Google News ID", count: 0, status: "error" });
        return;
      }
      const items = parseRssItems(res.text)
        .filter((it) => matchesStrictTargetScope(`${it.title} ${it.description || ""}`, target))
        .slice(0, 8);
      for (const it of items) {
        registerHit({
          title: it.title,
          url: it.link,
          source: "Google News",
          type: "web",
          snippet: it.description,
          publishedAt: it.pubDate
        });
      }
      sourcesQueried.push({ name: "Google News ID", count: items.length, status: "ok" });
    },

    // 2. Bing News RSS (strict quoted query)
    async () => {
      const url = `https://www.bing.com/news/search?q=${encodedQuoted}&format=rss`;
      const res = await adapter.fetchText(url, { timeoutMs: 6500, headers: { "User-Agent": DEFAULT_UA } });
      if (!res || res.status !== 200 || !res.text.includes("<rss")) {
        sourcesQueried.push({ name: "Bing News", count: 0, status: "error" });
        return;
      }
      const items = parseRssItems(res.text)
        .filter((it) => matchesStrictTargetScope(`${it.title} ${it.description || ""}`, target))
        .slice(0, 8);
      for (const it of items) {
        registerHit({
          title: it.title,
          url: it.link,
          source: "Bing News",
          type: "web",
          snippet: it.description,
          publishedAt: it.pubDate
        });
      }
      sourcesQueried.push({ name: "Bing News", count: items.length, status: "ok" });
    },

    // 3. Wikipedia Indonesia (strict quoted search & scope check)
    async () => {
      const url = `https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodedQuoted}&srlimit=5&format=json`;
      const res = await adapter.fetchText(url, { timeoutMs: 5500, headers: { "User-Agent": RESEARCH_UA } });
      if (!res || res.status !== 200) {
        sourcesQueried.push({ name: "Wikipedia ID", count: 0, status: "error" });
        return;
      }
      try {
        const json = JSON.parse(res.text);
        const list = Array.isArray(json?.query?.search) ? json.query.search : [];
        let matchedCount = 0;
        for (const item of list) {
          const itemTitle = String(item.title || "");
          const itemSnippet = stripHtmlForText(String(item.snippet || ""));
          if (!matchesStrictTargetScope(`${itemTitle} ${itemSnippet}`, target)) continue;
          matchedCount++;
          const slug = encodeURIComponent(itemTitle.replace(/\s+/g, "_"));
          registerHit({
            title: itemTitle || "Wikipedia",
            url: `https://id.wikipedia.org/wiki/${slug}`,
            source: "Wikipedia ID",
            type: "web",
            snippet: itemSnippet
          });
        }
        sourcesQueried.push({ name: "Wikipedia ID", count: matchedCount, status: "ok" });
      } catch {
        sourcesQueried.push({ name: "Wikipedia ID", count: 0, status: "error" });
      }
    },

    // 4. OpenAlex (Academic / Repository PDFs, strict scope on title + authors)
    async () => {
      const url = `https://api.openalex.org/works?search=${encodedQuoted}&per-page=8`;
      const res = await adapter.fetchText(url, { timeoutMs: 7000, headers: { "User-Agent": RESEARCH_UA } });
      if (!res || res.status !== 200) {
        sourcesQueried.push({ name: "OpenAlex (PDF/Jurnal)", count: 0, status: "error" });
        return;
      }
      try {
        const json = JSON.parse(res.text);
        const works = Array.isArray(json?.results) ? json.results : [];
        let added = 0;
        for (const w of works) {
          const title = String(w.title || w.display_name || "Publikasi Ilmiah").trim();
          const authors = Array.isArray(w.authorships)
            ? w.authorships.map((a: any) => a?.author?.display_name).filter(Boolean).join(" ")
            : "";
          if (!matchesStrictTargetScope(`${title} ${authors}`, target)) continue;
          const pdfUrl = sanitizeHttpUrlShared(w?.primary_location?.pdf_url || w?.open_access?.oa_url);
          const landingUrl = sanitizeHttpUrlShared(w?.primary_location?.landing_page_url || w?.doi);
          if (pdfUrl && isSafePublicHttpUrl(pdfUrl)) {
            if (!pdfQueue.has(pdfUrl)) {
              pdfQueue.set(pdfUrl, { title, url: pdfUrl, source: "OpenAlex PDF" });
              added++;
            }
          } else if (landingUrl) {
            registerHit({
              title,
              url: landingUrl,
              source: "OpenAlex",
              type: "web",
              publishedAt: w.publication_year ? String(w.publication_year) : undefined
            });
            added++;
          }
        }
        sourcesQueried.push({ name: "OpenAlex (PDF/Jurnal)", count: added, status: "ok" });
      } catch {
        sourcesQueried.push({ name: "OpenAlex (PDF/Jurnal)", count: 0, status: "error" });
      }
    },

    // 5. Archive.org Public Documents & PDFs (strict scope verification)
    async () => {
      const url = `https://archive.org/advancedsearch.php?q=${encodedQuoted}&fl[]=identifier,title,creator,description&rows=6&output=json`;
      const res = await adapter.fetchText(url, { timeoutMs: 7000, headers: { "User-Agent": RESEARCH_UA } });
      if (!res || res.status !== 200) {
        sourcesQueried.push({ name: "Archive.org", count: 0, status: "error" });
        return;
      }
      try {
        const json = JSON.parse(res.text);
        const docs = Array.isArray(json?.response?.docs) ? json.response.docs : [];
        let count = 0;
        for (const doc of docs.slice(0, 5)) {
          const id = doc.identifier;
          if (!id) continue;
          const title = Array.isArray(doc.title) ? doc.title[0] : String(doc.title || id);
          const creator = Array.isArray(doc.creator) ? doc.creator.join(" ") : String(doc.creator || "");
          const desc = Array.isArray(doc.description)
            ? stripHtmlForText(doc.description[0]).slice(0, 260)
            : typeof doc.description === "string"
            ? stripHtmlForText(doc.description).slice(0, 260)
            : "";
          if (!matchesStrictTargetScope(`${title} ${creator} ${desc} ${id}`, target)) continue;
          count++;
          registerHit({
            title,
            url: `https://archive.org/details/${encodeURIComponent(id)}`,
            source: "Archive.org",
            type: "web",
            snippet: desc || undefined
          });
          // Inspect Archive.org item metadata for real PDF files
          try {
            const metaRes = await adapter.fetchText(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
              timeoutMs: 4500,
              headers: { "User-Agent": RESEARCH_UA }
            });
            if (metaRes && metaRes.status === 200) {
              const metaJson = JSON.parse(metaRes.text);
              const files = Array.isArray(metaJson?.result) ? metaJson.result : [];
              const pdfFile = files.find((f: any) => typeof f?.name === "string" && f.name.toLowerCase().endsWith(".pdf"));
              if (pdfFile?.name) {
                const pdfUrl = `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(pdfFile.name)}`;
                if (!pdfQueue.has(pdfUrl)) {
                  pdfQueue.set(pdfUrl, { title: `${title} (${pdfFile.name})`, url: pdfUrl, source: "Archive.org PDF" });
                }
              }
            }
          } catch {
            // ignore metadata failure
          }
        }
        sourcesQueried.push({ name: "Archive.org", count, status: "ok" });
      } catch {
        sourcesQueried.push({ name: "Archive.org", count: 0, status: "error" });
      }
    },

    // 6. Crossref Publications (strict quoted query + strict author/title check)
    async () => {
      const url = `https://api.crossref.org/works?query=${encodedQuoted}&rows=6`;
      const res = await adapter.fetchText(url, { timeoutMs: 6500, headers: { "User-Agent": RESEARCH_UA } });
      if (!res || res.status !== 200) {
        sourcesQueried.push({ name: "Crossref", count: 0, status: "error" });
        return;
      }
      try {
        const json = JSON.parse(res.text);
        const items = Array.isArray(json?.message?.items) ? json.message.items : [];
        let added = 0;
        for (const it of items) {
          const title = Array.isArray(it.title) ? it.title[0] : "Publikasi Crossref";
          const authors = Array.isArray(it.author)
            ? it.author.map((a: any) => [a?.given, a?.family].filter(Boolean).join(" ")).join(" ")
            : "";
          if (!matchesStrictTargetScope(`${title} ${authors}`, target)) continue;
          const links = Array.isArray(it.link) ? it.link : [];
          const pdfLink = links.find(
            (l: any) => typeof l?.URL === "string" && (String(l["content-type"] || "").includes("pdf") || isLikelyPdfUrl(l.URL))
          );
          if (pdfLink?.URL && isSafePublicHttpUrl(pdfLink.URL)) {
            if (!pdfQueue.has(pdfLink.URL)) {
              pdfQueue.set(pdfLink.URL, { title, url: pdfLink.URL, source: "Crossref PDF" });
              added++;
            }
          } else if (it.URL && isSafePublicHttpUrl(it.URL)) {
            registerHit({ title, url: it.URL, source: "Crossref", type: "web" });
            added++;
          }
        }
        sourcesQueried.push({ name: "Crossref", count: added, status: "ok" });
      } catch {
        sourcesQueried.push({ name: "Crossref", count: 0, status: "error" });
      }
    }
  ];

  await Promise.allSettled(sourceTasks.map((fn) => fn()));

  // Deep Crawl Web Pages (up to 10 non-Google-News-opaque pages; skip news.google.com/rss/articles redirects if JS-only)
  const crawlTargets = candidateHits
    .filter((h) => !h.url.includes("news.google.com/rss/articles"))
    .slice(0, 10);

  await runWithConcurrency(crawlTargets, 4, async (hit) => {
    try {
      const res = await adapter.fetchText(hit.url, {
        timeoutMs: 5500,
        headers: {
          "User-Agent": DEFAULT_UA,
          Accept: "text/html,application/xhtml+xml,application/pdf;q=0.8,*/*;q=0.5",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8"
        }
      });
      if (!res) return;

      // In case URL redirected to a PDF!
      if ((res.contentType || "").toLowerCase().includes("application/pdf") || res.text.startsWith("%PDF-")) {
        if (!pdfQueue.has(res.finalUrl || hit.url)) {
          pdfQueue.set(res.finalUrl || hit.url, {
            title: hit.title,
            url: res.finalUrl || hit.url,
            source: hit.source
          });
        }
        hit.crawled = true;
        return;
      }

      if (res.status >= 200 && res.status < 400 && res.text.length > 100) {
        hit.crawled = true;
        const pageTitle = extractTitleShared(res.text);
        if (pageTitle && (hit.title.startsWith("Profil ") || hit.title.length < 10)) {
          hit.title = pageTitle;
        }
        const metaDesc = extractMetaShared(res.text, "og:description") || extractMetaShared(res.text, "description");
        const plain = stripHtmlForText(res.text);
        hit.snippet = buildTargetSnippet(plain, target, metaDesc || hit.snippet);

        // Enforce strict target scope verification on crawled non-profile web pages
        if (
          hit.type !== "profile" &&
          !matchesStrictTargetScope(`${hit.title} ${metaDesc || ""} ${plain}`, target)
        ) {
          (hit as WebDossierHit & { _dropOutOfScope?: boolean })._dropOutOfScope = true;
          return;
        }

        const host = (() => {
          try {
            return new URL(res.finalUrl || hit.url).hostname;
          } catch {
            return "";
          }
        })();
        const pivots = extractPivotsFromText([plain], host);
        hit.emails = pivots.emails;
        hit.phones = extractPhonesFromText(plain);
        hit.handles = pivots.handles;
        hit.pdfLinks = extractPdfLinksFromHtml(res.text, res.finalUrl || hit.url);

        for (const pUrl of hit.pdfLinks) {
          if (!pdfQueue.has(pUrl)) {
            const filename = decodeURIComponent(pUrl.split("/").pop()?.split("?")[0] || "Dokumen.pdf");
            pdfQueue.set(pUrl, {
              title: `${filename} (dari ${hit.source})`,
              url: pUrl,
              source: hit.source
            });
          }
        }
      }
    } catch {
      // ignore crawl errors per site
    }
  });

  const scopedHits = candidateHits.filter(
    (h) => !(h as WebDossierHit & { _dropOutOfScope?: boolean })._dropOutOfScope
  );

  // Probe & Extract Discovered PDFs (up to 6 PDFs, max 3 MB each)
  const pdfTargets = Array.from(pdfQueue.values()).slice(0, 6);
  const discoveredPdfs: DiscoveredPdfDoc[] = [];

  await runWithConcurrency(pdfTargets, 3, async (pdfEntry) => {
    try {
      const bin = await adapter.fetchBinary(pdfEntry.url, {
        timeoutMs: 8000,
        maxBytes: 3 * 1024 * 1024,
        headers: { "User-Agent": DEFAULT_UA, Accept: "application/pdf,*/*" }
      });
      if (!bin || bin.status < 200 || bin.status >= 400) {
        if (matchesStrictTargetScope(`${pdfEntry.title} ${pdfEntry.url}`, target)) {
          discoveredPdfs.push({
            title: pdfEntry.title,
            url: pdfEntry.url,
            source: pdfEntry.source,
            emails: [],
            phones: [],
            handles: [],
            verifiedPdf: false
          });
        }
        return;
      }

      const intel = await extractPdfIntelligence(bin.data, target, adapter.inflate, adapter.pdfFallbackExtractor);
      const pdfTitle = intel.title || pdfEntry.title;
      const scopeMatch = matchesStrictTargetScope(
        `${pdfTitle} ${intel.author || ""} ${intel.textPreview || ""} ${pdfEntry.url}`,
        target
      );
      if (!scopeMatch) return;

      discoveredPdfs.push({
        title: pdfTitle,
        url: bin.finalUrl || pdfEntry.url,
        source: pdfEntry.source,
        sizeBytes: bin.data.length,
        pageCount: intel.pageCount,
        author: intel.author,
        creator: intel.creator,
        producer: intel.producer,
        creationDate: intel.creationDate,
        emails: intel.emails,
        phones: intel.phones,
        handles: intel.handles,
        textPreview: intel.textPreview,
        verifiedPdf: intel.verifiedPdf
      });
    } catch {
      if (matchesStrictTargetScope(`${pdfEntry.title} ${pdfEntry.url}`, target)) {
        discoveredPdfs.push({
          title: pdfEntry.title,
          url: pdfEntry.url,
          source: pdfEntry.source,
          emails: [],
          phones: [],
          handles: [],
          verifiedPdf: false
        });
      }
    }
  });

  // Aggregate all extracted intelligence across strictly scoped web pages & PDFs
  const allEmails = new Set<string>();
  const allPhones = new Set<string>();
  const allHandles = new Set<string>();
  const allDomains = new Set<string>();

  for (const h of scopedHits) {
    h.emails.forEach((e) => allEmails.add(e));
    h.phones.forEach((p) => allPhones.add(p));
    h.handles.forEach((hd) => allHandles.add(hd));
    try {
      const host = new URL(h.url).hostname.replace(/^www\./, "");
      if (host) allDomains.add(host);
    } catch {
      // ignore
    }
  }
  for (const p of discoveredPdfs) {
    p.emails.forEach((e) => allEmails.add(e));
    p.phones.forEach((ph) => allPhones.add(ph));
    p.handles.forEach((hd) => allHandles.add(hd));
    try {
      const host = new URL(p.url).hostname.replace(/^www\./, "");
      if (host) allDomains.add(host);
    } catch {
      // ignore
    }
  }

  return {
    target,
    hits: scopedHits,
    discoveredPdfs,
    extractedIntel: {
      emails: Array.from(allEmails).slice(0, 25),
      phones: Array.from(allPhones).slice(0, 20),
      handles: Array.from(allHandles).slice(0, 25),
      domains: Array.from(allDomains).slice(0, 30)
    },
    sourcesQueried
  };
}
