import "dotenv/config";
import express from "express";
import path from "path";
import axios from "axios";
import dns from "dns";
import net from "net";
import tls from "tls";
import cors from "cors";
import { promisify } from "util";
import crypto from "crypto";
import zlib from "zlib";
import fs from "fs";
import JSZip from "jszip";

import {
  scanUsernameSites,
  isPrivateOrReservedIp,
  resolvePublicDomain,
  sanitizeHttpUrl,
  getServerGitHubHeaders
} from "./osint.js";
import { buildDeepSocialIntel } from "../src/shared/socialAnalyzer";
import {
  HostPacer,
  buildBrowserHtmlHeaders,
  buildBrowserJsonHeaders,
  buildPlatformApiHeaders
} from "../src/shared/httpStealth";
import { runWebDossierEngine, isSafePublicHttpUrl } from "../src/shared/webDossier";
import { MmdbReader, ipToBytes } from "../src/shared/mmdbReader";
import { IpIntelLists, lookupOfflineIp, OfflineIpMatch } from "../src/shared/ipIntelligenceDb";
import { analyzeUrlWithThreatDb, UrlThreatDbSets } from "../src/shared/urlThreatAnalyzer";
import {
  EXPANDED_DISPOSABLE_DOMAINS,
  buildEmailPlatformProbes,
  buildGoogleEcosystemIntel,
  detectEmailProviderAdvanced,
  normalizeCanonicalEmail,
  parseGoogleCalendarIcs,
  parseHudsonRockEmailResponse,
  parsePksMachineReadable,
  parseSilentAccountProbes,
  parseSpfAndDmarc
} from "../src/shared/emailForensics";
import {
  buildTelegramBotInspectionResult,
  classifyTelegramInput,
  estimateTelegramIdCreation,
  extractGitHubCommitsList,
  parseDuolingoUserJson,
  parseGravatarProfileEntry,
  parseSpotifyPublicProfile,
  parseTelegramPublicHtml
} from "../src/shared/deepProbers";
import type {
  CensysHostIntel,
  CensysHostService,
  DeepLifestyleProbeResult,
  EmailIntelResult,
  GitHubDeepCommitRecord,
  PgpKeyRecord,
  TelegramForensicsResult
} from "../src/types";

let serverCityV4Reader: MmdbReader | null | undefined;
let serverCityV6Reader: MmdbReader | null | undefined;
let serverAsnReader: MmdbReader | null | undefined;
let serverIpLists: { lists: IpIntelLists; torSet: Set<string> } | null | undefined;
let serverKemendagri: { p: Record<string, string>; r: Record<string, string>; d: Record<string, string>; v?: Record<string, string[]> } | null | undefined;
let serverUrlThreatDb: UrlThreatDbSets | null | undefined;

function resolveDbAssetPath(filename: string): string | null {
  const candidates = [
    path.join(process.cwd(), "public", "assets", "db", filename),
    path.join(process.cwd(), "dist", "assets", "db", filename)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function getServerMmdb(kind: "city4" | "city6" | "asn"): MmdbReader | null {
  if (kind === "city4") {
    if (serverCityV4Reader === undefined) {
      const p = resolveDbAssetPath("geolite2-city-ipv4.mmdb");
      serverCityV4Reader = p ? new MmdbReader(new Uint8Array(fs.readFileSync(p))) : null;
    }
    return serverCityV4Reader;
  }
  if (kind === "city6") {
    if (serverCityV6Reader === undefined) {
      const p = resolveDbAssetPath("geolite2-city-ipv6.mmdb");
      serverCityV6Reader = p ? new MmdbReader(new Uint8Array(fs.readFileSync(p))) : null;
    }
    return serverCityV6Reader;
  }
  if (serverAsnReader === undefined) {
    const p = resolveDbAssetPath("asn.mmdb");
    serverAsnReader = p ? new MmdbReader(new Uint8Array(fs.readFileSync(p))) : null;
  }
  return serverAsnReader;
}

function getServerIpLists(): { lists: IpIntelLists; torSet: Set<string> } | null {
  if (serverIpLists === undefined) {
    const p = resolveDbAssetPath("ip-intel-lists.json");
    if (!p) {
      serverIpLists = null;
    } else {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as IpIntelLists;
      serverIpLists = {
        lists: parsed,
        torSet: new Set((parsed.torExits || []).map((x) => x.toLowerCase()))
      };
    }
  }
  return serverIpLists;
}

function lookupOfflineIpServer(ip: string): OfflineIpMatch | null {
  const parsed = ipToBytes(ip);
  if (!parsed) return null;
  const listsBundle = getServerIpLists();
  return lookupOfflineIp(ip, {
    cityV4Reader: parsed.version === 4 ? getServerMmdb("city4") : null,
    cityV6Reader: parsed.version === 6 ? getServerMmdb("city6") : null,
    asnReader: getServerMmdb("asn"),
    lists: listsBundle?.lists ?? null,
    torSet: listsBundle?.torSet
  });
}

function getServerUrlThreatDb(): UrlThreatDbSets | null {
  if (serverUrlThreatDb === undefined) {
    const p = resolveDbAssetPath("url-intel-db.json");
    if (!p) {
      serverUrlThreatDb = null;
    } else {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as {
        maliciousHosts?: string[];
        shorteners?: string[];
        trackers?: string[];
      };
      serverUrlThreatDb = {
        maliciousSet: new Set((parsed.maliciousHosts || []).map((x) => x.toLowerCase())),
        shortenersSet: new Set((parsed.shorteners || []).map((x) => x.toLowerCase())),
        trackersSet: new Set((parsed.trackers || []).map((x) => x.toLowerCase()))
      };
    }
  }
  return serverUrlThreatDb;
}

function getServerKemendagri() {
  if (serverKemendagri === undefined) {
    const p = resolveDbAssetPath("kemendagri-wilayah.json");
    serverKemendagri = p ? JSON.parse(fs.readFileSync(p, "utf-8")) : null;
  }
  return serverKemendagri;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const resolveMxAsync = promisify(dns.resolveMx);
const resolveTxtAsync = promisify(dns.resolveTxt);
const reverseDnsAsync = promisify(dns.reverse);
const resolve4Async = promisify(dns.resolve4);

app.use(express.json());
app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use((req, _res, next) => {
  console.log(`[DEBUG] Backend received: ${req.method} ${req.url}`);
  next();
});

// API Routes
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

function sanitizeDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split("?")[0]
    .split(":")[0]
    .toLowerCase();
}

function probePort(ip: string, port: number, timeoutMs = 1200): Promise<{ port: number; service: string; open: boolean }> {
  const serviceMap: Record<number, string> = {
    21: "FTP",
    22: "SSH",
    25: "SMTP",
    53: "DNS",
    80: "HTTP",
    443: "HTTPS",
    3306: "MySQL",
    3389: "RDP",
    8080: "HTTP-ALT"
  };

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ port, service: serviceMap[port] || "TCP", open });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, ip);
  });
}

async function checkDnsBlacklists(ip: string) {
  if (!net.isIPv4(ip) || isPrivateOrReservedIp(ip)) return [];
  const reversed = ip.split(".").reverse().join(".");
  const zones = [
    { zone: "zen.spamhaus.org", name: "Spamhaus ZEN" },
    { zone: "bl.spamcop.net", name: "SpamCop" },
    { zone: "b.barracudacentral.org", name: "Barracuda" }
  ];

  return Promise.all(
    zones.map(async (item) => {
      try {
        const result = await Promise.race([
          resolve4Async(`${reversed}.${item.zone}`),
          new Promise<string[]>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2000))
        ]);
        return { provider: item.name, listed: Array.isArray(result) && result.length > 0 };
      } catch {
        return { provider: item.name, listed: false };
      }
    })
  );
}

// Username Search
app.post("/api/osint/username", async (req, res) => {
  const { username, mode, categories } = req.body ?? {};
  if (!username || typeof username !== "string" || !username.trim()) {
    return res.status(400).json({ error: "Username is required" });
  }

  const safeMode = mode === "deep" ? "deep" : "standard";
  const safeCategories = Array.isArray(categories)
    ? categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0).slice(0, 12)
    : undefined;

  try {
    const results = await scanUsernameSites(username, {
      mode: safeMode,
      categories: safeCategories && safeCategories.length > 0 ? safeCategories : undefined
    });
    res.json(results);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "USERNAME_SCAN_FAILED" });
  }
});

async function fetchCensysHostIntel(ip: string): Promise<CensysHostIntel | null> {
  const token = (process.env.CENSYS_API_TOKEN || "").trim();
  if (!token) return null;
  const orgId = (process.env.CENSYS_ORG_ID || "").trim();
  const baseUrl = `https://api.platform.censys.io/v3/global/asset/host/${encodeURIComponent(ip)}`;
  const url = orgId ? `${baseUrl}?organization_id=${encodeURIComponent(orgId)}` : baseUrl;

  try {
    const resp = await axios.get(url, {
      timeout: 5500,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      },
      validateStatus: () => true
    });
    if (resp.status !== 200 || !resp.data?.result?.resource) return null;
    const r = resp.data.result.resource;

    const rawServices = Array.isArray(r.services) ? r.services : [];
    const services: CensysHostService[] = rawServices.slice(0, 25).map((s: any) => {
      const software = Array.isArray(s.software)
        ? s.software
            .map((sw: any) => [sw.vendor, sw.product, sw.version].filter(Boolean).join(" "))
            .filter(Boolean)
            .slice(0, 4)
        : undefined;
      const certNames = Array.isArray(s.cert?.names)
        ? s.cert.names.map((n: any) => String(n)).slice(0, 8)
        : undefined;
      const bannerPreview =
        typeof s.banner === "string" && s.banner.trim() ? s.banner.trim().slice(0, 140) : undefined;
      return {
        port: Number(s.port || 0),
        protocol: String(s.protocol || "UNKNOWN"),
        transport: String(s.transport_protocol || "tcp").toUpperCase(),
        software: software && software.length > 0 ? software : undefined,
        certNames: certNames && certNames.length > 0 ? certNames : undefined,
        tlsVersion: s.tls?.version_selected ? String(s.tls.version_selected) : undefined,
        bannerPreview
      };
    });

    const reverseDnsNames: string[] = Array.isArray(r.dns?.reverse_dns?.names)
      ? r.dns.reverse_dns.names.map((x: any) => String(x)).slice(0, 15)
      : [];

    const forwardSet = new Set<string>();
    if (Array.isArray(r.dns?.names)) {
      for (const n of r.dns.names) forwardSet.add(String(n));
    }
    if (r.dns?.forward_dns && typeof r.dns.forward_dns === "object") {
      for (const k of Object.keys(r.dns.forward_dns)) forwardSet.add(k);
    }
    const forwardDnsNames = Array.from(forwardSet).slice(0, 35);

    const abuseSet = new Set<string>();
    const orgContacts = r.whois?.organization?.abuse_contacts;
    if (Array.isArray(orgContacts)) {
      for (const c of orgContacts) {
        if (c?.email) abuseSet.add(String(c.email));
      }
    }

    return {
      source: "Censys Platform v3",
      bgpPrefix: r.autonomous_system?.bgp_prefix ? String(r.autonomous_system.bgp_prefix) : undefined,
      serviceCount: Number(r.service_count ?? rawServices.length),
      services,
      reverseDnsNames,
      forwardDnsNames,
      whoisNetName: r.whois?.network?.name ? String(r.whois.network.name) : undefined,
      whoisCidrs: Array.isArray(r.whois?.network?.cidrs)
        ? r.whois.network.cidrs.map((c: any) => String(c)).slice(0, 8)
        : undefined,
      abuseEmails: Array.from(abuseSet)
    };
  } catch {
    return null;
  }
}

// Advanced IP Intelligence
app.get("/api/osint/ip/:ip", async (req, res) => {
  const ip = req.params.ip.trim();
  if (!net.isIP(ip)) {
    return res.status(400).json({ error: "INVALID_IP_FORMAT" });
  }

  const isPublic = !isPrivateOrReservedIp(ip);
  const encodedIp = encodeURIComponent(ip);
  const offline = lookupOfflineIpServer(ip);

  try {
    const [geoPrimary, geoFallback, reverseDns, blacklists, openPorts, censysRes] = await Promise.allSettled([
      isPublic ? axios.get(`https://ipapi.co/${encodedIp}/json/`, { timeout: 4500 }) : Promise.resolve(null),
      isPublic
        ? axios.get(
            `http://ip-api.com/json/${encodedIp}?fields=status,message,continent,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query`,
            { timeout: 3500 }
          )
        : Promise.resolve(null),
      isPublic ? reverseDnsAsync(ip) : Promise.resolve([]),
      isPublic ? checkDnsBlacklists(ip) : Promise.resolve([]),
      isPublic
        ? Promise.all([21, 22, 25, 53, 80, 443, 3306, 3389, 8080].map((p) => probePort(ip, p)))
        : Promise.resolve([]),
      isPublic ? fetchCensysHostIntel(ip) : Promise.resolve(null)
    ]);

    const pData =
      geoPrimary.status === "fulfilled" && geoPrimary.value && !geoPrimary.value.data?.error
        ? geoPrimary.value.data
        : null;
    const fData =
      geoFallback.status === "fulfilled" && geoFallback.value && geoFallback.value.data?.status === "success"
        ? geoFallback.value.data
        : null;
    const censys = censysRes.status === "fulfilled" ? censysRes.value : null;

    if (!offline && !pData && !fData && !censys && isPublic) {
      return res.status(502).json({ error: "NODE_CONN_TIMEOUT" });
    }

    const rdns = reverseDns.status === "fulfilled" && Array.isArray(reverseDns.value) ? reverseDns.value : [];
    if (rdns.length === 0 && fData?.reverse) {
      rdns.push(fData.reverse);
    }
    if (rdns.length === 0 && censys?.reverseDnsNames?.length) {
      rdns.push(...censys.reverseDnsNames);
    }

    const baseGeoSource =
      offline && (pData || fData)
        ? "MaxMind GeoLite2 + ASN Offline + Live Probe"
        : offline
        ? offline.geo_source
        : "Live Geo API";

    res.json({
      ip: pData?.ip || fData?.query || offline?.ip || ip,
      city: pData?.city || fData?.city || offline?.city || (!isPublic ? "JARINGAN LOKAL / PRIVAT" : ""),
      region: pData?.region || fData?.regionName || offline?.region || "",
      country_name: pData?.country_name || fData?.country || offline?.country_name || (!isPublic ? "RFC1918 / Loopback" : ""),
      country_code: pData?.country_code || fData?.countryCode || offline?.country_code || "",
      continent: fData?.continent || "",
      latitude: pData?.latitude ?? fData?.lat ?? offline?.latitude ?? null,
      longitude: pData?.longitude ?? fData?.lon ?? offline?.longitude ?? null,
      org: offline?.org || pData?.org || fData?.org || fData?.isp || censys?.whoisNetName || (!isPublic ? "Private Network Space" : ""),
      isp: offline?.isp || fData?.isp || pData?.org || censys?.whoisNetName || "",
      asn: offline?.asn || pData?.asn || (fData?.as ? String(fData.as).split(" ")[0] : ""),
      asname: offline?.asname || fData?.asname || fData?.as || "",
      timezone: offline?.timezone || pData?.timezone || fData?.timezone || "",
      postal: offline?.postal || pData?.postal || fData?.zip || "",
      is_public: isPublic,
      is_proxy: Boolean(offline?.is_proxy || fData?.proxy),
      is_hosting: Boolean(offline?.is_hosting || fData?.hosting),
      is_mobile: Boolean(offline?.is_mobile || fData?.mobile),
      is_tor: Boolean(offline?.is_tor),
      cloud_provider: offline?.cloud_provider || null,
      geo_source: censys ? `${baseGeoSource} + Censys v3` : baseGeoSource,
      reverse_dns: rdns,
      blacklists: blacklists.status === "fulfilled" ? blacklists.value : [],
      open_ports: openPorts.status === "fulfilled" ? openPorts.value : [],
      censys
    });
  } catch {
    if (offline) {
      return res.json({
        ...offline,
        continent: "",
        is_public: isPublic,
        reverse_dns: [],
        blacklists: [],
        open_ports: []
      });
    }
    res.status(500).json({ error: "NODE_CONN_TIMEOUT" });
  }
});

// DNS Lookup
app.get("/api/osint/dns/:domain", async (req, res) => {
  const domain = sanitizeDomain(req.params.domain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "INVALID_DOMAIN_FORMAT" });
  }

  try {
    const types: (keyof typeof dns)[] = [
      "resolve4",
      "resolve6",
      "resolveMx",
      "resolveTxt",
      "resolveNs",
      "resolveCname"
    ];
    const results = await Promise.all(
      types.map(async (type) => {
        try {
          const resolver = promisify(dns[type] as any);
          const data = await resolver(domain);
          const typeLabel = type.replace("resolve", "").toUpperCase();
          if (Array.isArray(data)) {
            return data.map((val: any) => ({
              type: typeLabel === "4" ? "A" : typeLabel === "6" ? "AAAA" : typeLabel,
              value: typeof val === "string" ? val : JSON.stringify(val)
            }));
          }
          return [];
        } catch {
          return [];
        }
      })
    );

    const flatResults = results.flat();
    if (flatResults.length === 0) {
      const lookup = promisify(dns.lookup);
      const { address } = await lookup(domain);
      return res.json([{ type: "A", value: address }]);
    }

    res.json(flatResults);
  } catch {
    res.status(500).json({ error: "DNS_UNRESOLVABLE_OR_TIMEOUT" });
  }
});

// WHOIS / RDAP
app.get("/api/osint/whois/:domain", async (req, res) => {
  const domain = sanitizeDomain(req.params.domain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "INVALID_DOMAIN_FORMAT" });
  }

  const encodedDomain = encodeURIComponent(domain);
  const providers = [
    `https://rdap.org/domain/${encodedDomain}`,
    `https://whoisjs.com/api/v1/whois?domain=${encodedDomain}`
  ];

  for (const url of providers) {
    try {
      const response = await axios.get(url, { timeout: 15000 });
      if (response.data && Object.keys(response.data).length > 0) {
        return res.json(response.data);
      }
    } catch {
      continue;
    }
  }

  res.status(500).json({ error: "REGISTRY_TIMEOUT_OR_BLOCKED" });
});

function inspectTlsCertificate(domain: string, resolvedIp: string): Promise<any> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: resolvedIp,
        port: 443,
        servername: domain,
        rejectUnauthorized: false
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(true);
          const protocol = socket.getProtocol();
          const cipher = socket.getCipher();
          if (!cert || Object.keys(cert).length === 0) {
            socket.end();
            return resolve(null);
          }

          const validToDate = cert.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining =
            validToDate && !Number.isNaN(validToDate.getTime())
              ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;

          const sans = cert.subjectaltname
            ? cert.subjectaltname
                .split(",")
                .map((s) => s.trim().replace(/^DNS:/i, ""))
                .slice(0, 30)
            : [];

          socket.end();
          resolve({
            subject: cert.subject?.CN || domain,
            issuer: cert.issuer?.O || cert.issuer?.CN || "Unknown",
            validFrom: cert.valid_from || null,
            validTo: cert.valid_to || null,
            daysRemaining,
            authorized: socket.authorized,
            protocol: protocol || null,
            cipher: cipher?.name || null,
            serialNumber: cert.serialNumber || null,
            sans
          });
        } catch {
          socket.destroy();
          resolve(null);
        }
      }
    );

    socket.setTimeout(5000);
    socket.on("timeout", () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(null);
    });
  });
}

// Advanced Domain Intelligence (SSL, HTTP Security Headers, Subdomains via crt.sh, robots.txt/security.txt)
app.get("/api/osint/domain-intel/:domain", async (req, res) => {
  const domain = sanitizeDomain(req.params.domain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "INVALID_DOMAIN_FORMAT" });
  }

  const resolvedIp = await resolvePublicDomain(domain);
  if (!resolvedIp) {
    return res.status(400).json({ error: "DOMAIN_UNRESOLVABLE_OR_PRIVATE" });
  }

  const [sslRes, httpRes, crtRes, robotsRes, secTxtRes] = await Promise.allSettled([
    inspectTlsCertificate(domain, resolvedIp),
    axios.get(`https://${domain}/`, {
      timeout: 6000,
      maxRedirects: 3,
      validateStatus: () => true,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; JST-OSINT/1.0)" }
    }),
    axios.get(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`, {
      timeout: 8000,
      headers: { Accept: "application/json" }
    }),
    axios.get(`https://${domain}/robots.txt`, { timeout: 4000, validateStatus: () => true }),
    axios.get(`https://${domain}/.well-known/security.txt`, { timeout: 4000, validateStatus: () => true })
  ]);

  let httpInfo: any = null;
  if (httpRes.status === "fulfilled") {
    const headers = httpRes.value.headers || {};
    const headerChecklist = [
      { key: "strict-transport-security", label: "HSTS", present: Boolean(headers["strict-transport-security"]), value: headers["strict-transport-security"] || null },
      { key: "content-security-policy", label: "CSP", present: Boolean(headers["content-security-policy"]), value: headers["content-security-policy"] || null },
      { key: "x-frame-options", label: "X-Frame-Options", present: Boolean(headers["x-frame-options"]), value: headers["x-frame-options"] || null },
      { key: "x-content-type-options", label: "X-Content-Type-Options", present: Boolean(headers["x-content-type-options"]), value: headers["x-content-type-options"] || null },
      { key: "referrer-policy", label: "Referrer-Policy", present: Boolean(headers["referrer-policy"]), value: headers["referrer-policy"] || null },
      { key: "permissions-policy", label: "Permissions-Policy", present: Boolean(headers["permissions-policy"]), value: headers["permissions-policy"] || null }
    ];
    const presentCount = headerChecklist.filter((h) => h.present).length;
    httpInfo = {
      statusCode: httpRes.value.status,
      finalUrl: httpRes.value.request?.res?.responseUrl || `https://${domain}/`,
      server: headers["server"] || null,
      poweredBy: headers["x-powered-by"] || null,
      securityScore: Math.round((presentCount / headerChecklist.length) * 100),
      securityHeaders: headerChecklist
    };
  }

  let subdomains: string[] = [];
  if (crtRes.status === "fulfilled" && Array.isArray(crtRes.value.data)) {
    const subSet = new Set<string>();
    for (const entry of crtRes.value.data) {
      const nameVal = String(entry?.name_value || "");
      for (const line of nameVal.split("\n")) {
        const cleaned = line.trim().toLowerCase().replace(/^\*\./, "");
        if (cleaned && cleaned.endsWith(domain) && cleaned !== domain) {
          subSet.add(cleaned);
        }
      }
      if (subSet.size >= 100) break;
    }
    subdomains = Array.from(subSet).sort();
  }

  let robotsDisallow: string[] = [];
  let sitemaps: string[] = [];
  if (robotsRes.status === "fulfilled" && robotsRes.value.status === 200 && typeof robotsRes.value.data === "string") {
    const lines = robotsRes.value.data.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (/^disallow:/i.test(trimmed)) {
        const val = trimmed.replace(/^disallow:\s*/i, "").trim();
        if (val) robotsDisallow.push(val);
      } else if (/^sitemap:/i.test(trimmed)) {
        const val = trimmed.replace(/^sitemap:\s*/i, "").trim();
        if (val) sitemaps.push(val);
      }
    }
    robotsDisallow = Array.from(new Set(robotsDisallow)).slice(0, 30);
    sitemaps = Array.from(new Set(sitemaps)).slice(0, 10);
  }

  const securityTxt =
    secTxtRes.status === "fulfilled" &&
    secTxtRes.value.status === 200 &&
    typeof secTxtRes.value.data === "string" &&
    secTxtRes.value.data.toLowerCase().includes("contact:")
      ? secTxtRes.value.data.slice(0, 1000)
      : null;

  const offlineIp = lookupOfflineIpServer(resolvedIp);

  res.json({
    domain,
    resolvedIp,
    resolvedIpInfo: offlineIp
      ? {
          country_code: offlineIp.country_code,
          country_name: offlineIp.country_name,
          city: offlineIp.city,
          asn: offlineIp.asn,
          org: offlineIp.org,
          cloud_provider: offlineIp.cloud_provider,
          is_tor: offlineIp.is_tor
        }
      : null,
    ssl: sslRes.status === "fulfilled" ? sslRes.value : null,
    http: httpInfo,
    subdomains,
    robotsDisallow,
    sitemaps,
    securityTxt
  });
});

// Advanced OSINT Industries-Grade Reverse Email Lookup
app.get("/api/osint/email/:email", async (req, res) => {
  const email = req.params.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Format email tidak valid." });
  }

  const norm = normalizeCanonicalEmail(email);
  const domain = norm.domain;
  const encodedEmail = encodeURIComponent(norm.rawLower);
  const encodedCanonical = encodeURIComponent(norm.canonicalEmail);
  const md5 = crypto.createHash("md5").update(norm.rawLower).digest("hex");
  const sha1 = crypto.createHash("sha1").update(norm.rawLower).digest("hex");
  const sha256 = crypto.createHash("sha256").update(norm.rawLower).digest("hex");
  const canonicalMd5 = crypto.createHash("md5").update(norm.canonicalEmail).digest("hex");

  const [
    mxRes,
    txtRes,
    dmarcRes,
    mtaStsRes,
    gravatarRes,
    libravatarRes,
    analyticsRes,
    checkEmailRes,
    githubUsersRes,
    githubCommitsRes,
    gitlabRes,
    openPgpRes,
    ubuntuPgpRes,
    protonPksRes,
    googleCalRes,
    msAuthRes,
    duolingoRes,
    hudsonRes,
    emailRepRes,
    twitterRes,
    spotifySignupRes,
    adobeRes,
    anydoRes,
    plurkRes,
    mailruRes,
    ramblerRes
  ] = await Promise.allSettled([
    resolveMxAsync(domain),
    resolveTxtAsync(domain).catch(() => []),
    resolveTxtAsync(`_dmarc.${domain}`).catch(() => []),
    resolveTxtAsync(`_mta-sts.${domain}`).catch(() => []),
    axios.get(`https://en.gravatar.com/${canonicalMd5}.json`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeout: 5000,
      validateStatus: () => true
    }),
    axios.get(`https://seccdn.libravatar.org/avatar/${md5}?d=404&s=160`, {
      timeout: 4500,
      responseType: "arraybuffer",
      validateStatus: () => true
    }),
    axios.get(`https://api.xposedornot.com/v1/breach-analytics?email=${encodedEmail}`, {
      timeout: 11000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
        Accept: "application/json"
      }
    }),
    axios.get(`https://api.xposedornot.com/v1/check-email/${encodedEmail}`, {
      timeout: 11000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
        Accept: "application/json"
      }
    }),
    axios.get(`https://api.github.com/search/users?q=${encodeURIComponent(`${norm.rawLower} in:email`)}`, {
      timeout: 5500,
      headers: getServerGitHubHeaders(),
      validateStatus: () => true
    }),
    axios.get(`https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${norm.rawLower}`)}&per_page=5`, {
      timeout: 6000,
      headers: getServerGitHubHeaders("application/vnd.github.cloak-preview+json,application/vnd.github+json"),
      validateStatus: () => true
    }),
    axios.get(`https://gitlab.com/api/v4/users?search=${encodedEmail}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://gitlab.com/api/v4/users?search=${encodedEmail}`),
      validateStatus: () => true
    }),
    axios.get(`https://keys.openpgp.org/vks/v1/by-email/${encodedEmail}`, {
      timeout: 4500,
      validateStatus: () => true
    }),
    axios.get(`https://keyserver.ubuntu.com/pks/lookup?op=index&options=mr&search=${encodedEmail}`, {
      timeout: 6000,
      responseType: "text",
      validateStatus: () => true
    }),
    axios.get(`https://api.protonmail.ch/pks/lookup?op=index&search=${encodedEmail}`, {
      timeout: 5500,
      responseType: "text",
      validateStatus: () => true
    }),
    axios.get(`https://calendar.google.com/calendar/ical/${encodedCanonical}/public/basic.ics`, {
      timeout: 5500,
      responseType: "text",
      validateStatus: () => true,
      headers: { "User-Agent": "Mozilla/5.0" }
    }),
    axios.post(
      "https://login.microsoftonline.com/common/GetCredentialType",
      { username: norm.rawLower, isOtherIdpSupported: true, checkPhones: false, isRemoteNGCSupported: false },
      {
        timeout: 5500,
        validateStatus: () => true,
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0" }
      }
    ),
    axios.get(`https://www.duolingo.com/2017-06-30/users?email=${encodedEmail}`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders(`https://www.duolingo.com/2017-06-30/users?email=${encodedEmail}`)
    }),
    axios.get(`https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodedEmail}`, {
      timeout: 7500,
      validateStatus: () => true,
      headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
    }),
    axios.get(`https://emailrep.io/${encodedEmail}`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: { Accept: "application/json", "User-Agent": "JST-OSINT-Suite" }
    }),
    axios.get(`https://api.twitter.com/i/users/email_available.json?email=${encodedEmail}`, {
      timeout: 5000,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders("https://api.twitter.com/i/users/email_available.json")
    }),
    axios.get(`https://spclient.wg.spotify.com/signup/public/v1/account?validate=1&email=${encodedEmail}`, {
      timeout: 5000,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders("https://spclient.wg.spotify.com/signup/public/v1/account")
    }),
    axios.post(
      "https://auth.services.adobe.com/signin/v2/users/accounts",
      { username: norm.rawLower },
      {
        timeout: 5000,
        validateStatus: () => true,
        headers: {
          ...buildBrowserJsonHeaders("https://auth.services.adobe.com/signin/v2/users/accounts"),
          "Content-Type": "application/json",
          "x-ims-clientid": "SunbreakWebUI1"
        }
      }
    ),
    axios.post(
      "https://sm-prod2.any.do/check_email",
      { email: norm.rawLower },
      {
        timeout: 5000,
        validateStatus: () => true,
        headers: {
          ...buildBrowserJsonHeaders("https://sm-prod2.any.do/check_email"),
          "Content-Type": "application/json"
        }
      }
    ),
    axios.post("https://www.plurk.com/Users/isEmailFound", `email=${encodedEmail}`, {
      timeout: 5000,
      responseType: "text",
      validateStatus: () => true,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36"
      }
    }),
    axios.get(`https://account.mail.ru/api/v1/user/exists?email=${encodedEmail}`, {
      timeout: 5000,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders("https://account.mail.ru/api/v1/user/exists")
    }),
    axios.post(
      "https://id.rambler.ru/jsonrpc",
      { method: "Rambler::Id::get_email_account_info", params: [{ email: norm.rawLower }], rpc: "2.0" },
      {
        timeout: 5000,
        validateStatus: () => true,
        headers: {
          ...buildBrowserJsonHeaders("https://id.rambler.ru/jsonrpc"),
          "Content-Type": "application/json"
        }
      }
    )
  ]);

  const mxRecords =
    mxRes.status === "fulfilled" && Array.isArray(mxRes.value)
      ? mxRes.value.sort((a, b) => a.priority - b.priority).map((m) => `${m.exchange} (prio ${m.priority})`)
      : [];
  const mxHosts = mxRes.status === "fulfilled" && Array.isArray(mxRes.value) ? mxRes.value.map((m) => m.exchange) : [];

  const flatTxt =
    txtRes.status === "fulfilled" && Array.isArray(txtRes.value)
      ? txtRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks)))
      : [];
  const flatDmarc =
    dmarcRes.status === "fulfilled" && Array.isArray(dmarcRes.value)
      ? dmarcRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks)))
      : [];
  const flatMtaSts =
    mtaStsRes.status === "fulfilled" && Array.isArray(mtaStsRes.value)
      ? mtaStsRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks)))
      : [];
  const { spf, dmarc, dmarcPolicy } = parseSpfAndDmarc(flatTxt, flatDmarc);
  const hasMtaSts = flatMtaSts.some((r) => /v=STSv1/i.test(r));

  const provider = detectEmailProviderAdvanced(domain, mxHosts);

  const gravatar =
    gravatarRes.status === "fulfilled" &&
    gravatarRes.value.status === 200 &&
    gravatarRes.value.data?.entry?.length > 0
      ? gravatarRes.value.data.entry[0]
      : null;

  const libravatarUrl = `https://seccdn.libravatar.org/avatar/${md5}?d=404&s=160`;
  const libravatarFound = libravatarRes.status === "fulfilled" && libravatarRes.value.status === 200;

  let breaches: string[] = [];
  let breachDetails: NonNullable<EmailIntelResult["breachDetails"]> = [];
  let riskScore: number | null = null;
  let riskLabel: string | null = null;

  if (analyticsRes.status === "fulfilled" && analyticsRes.value.data) {
    const aData = analyticsRes.value.data;
    const exposedDetails = aData?.ExposedBreaches?.breaches_details;
    if (Array.isArray(exposedDetails)) {
      breachDetails = exposedDetails.map((b: any) => ({
        name: b.breach || b.domain || "Unknown",
        domain: b.domain || "",
        date: b.xposed_date || "",
        records: b.xposed_records || 0,
        dataClasses: b.xposed_data || "",
        industry: b.industry || "",
        passwordRisk: b.password_risk || "",
        details: b.details || ""
      }));
      breaches = breachDetails.map((b) => b.name);
    }
    const risk = aData?.BreachMetrics?.risk?.[0];
    if (risk) {
      riskScore = risk.risk_score ?? null;
      riskLabel = risk.risk_label ?? null;
    }
  }

  if (breaches.length === 0 && checkEmailRes.status === "fulfilled" && checkEmailRes.value.data?.breaches) {
    breaches = Array.isArray(checkEmailRes.value.data.breaches)
      ? checkEmailRes.value.data.breaches.flat()
      : [];
  }

  // GitHub User + Commit Search correlation
  let githubProfile: EmailIntelResult["githubProfile"] = null;
  const commitAuthors: { name: string; repo: string; date?: string }[] = [];
  if (githubCommitsRes.status === "fulfilled" && githubCommitsRes.value.status === 200 && Array.isArray(githubCommitsRes.value.data?.items)) {
    for (const item of githubCommitsRes.value.data.items.slice(0, 5)) {
      const name = item?.commit?.author?.name;
      const repo = item?.repository?.full_name;
      const date = item?.commit?.author?.date;
      if (name && repo) commitAuthors.push({ name: String(name), repo: String(repo), date: date ? String(date) : undefined });
      if (!githubProfile && item?.author?.login) {
        githubProfile = {
          login: String(item.author.login),
          name: name ? String(name) : undefined,
          avatarUrl: sanitizeHttpUrl(item.author.avatar_url),
          profileUrl: sanitizeHttpUrl(item.author.html_url)
        };
      }
    }
  }
  if (githubUsersRes.status === "fulfilled" && githubUsersRes.value.status === 200 && githubUsersRes.value.data?.items?.length > 0) {
    const gh = githubUsersRes.value.data.items[0];
    githubProfile = {
      login: gh.login,
      name: githubProfile?.name,
      avatarUrl: sanitizeHttpUrl(gh.avatar_url),
      profileUrl: sanitizeHttpUrl(gh.html_url),
      commitAuthors: commitAuthors.length > 0 ? commitAuthors : undefined
    };
  } else if (githubProfile && commitAuthors.length > 0) {
    githubProfile.commitAuthors = commitAuthors;
  }

  // GitLab correlation
  let gitlabProfile: EmailIntelResult["gitlabProfile"] = null;
  if (gitlabRes.status === "fulfilled" && gitlabRes.value.status === 200 && Array.isArray(gitlabRes.value.data) && gitlabRes.value.data.length > 0) {
    const exactOrFirst =
      gitlabRes.value.data.find((u: any) => String(u?.username || "").toLowerCase() === norm.localPart) ||
      gitlabRes.value.data[0];
    if (exactOrFirst?.username) {
      gitlabProfile = {
        id: Number(exactOrFirst.id || 0),
        username: String(exactOrFirst.username),
        name: String(exactOrFirst.name || exactOrFirst.username),
        state: String(exactOrFirst.state || "active"),
        avatarUrl: sanitizeHttpUrl(exactOrFirst.avatar_url),
        profileUrl: sanitizeHttpUrl(exactOrFirst.web_url)
      };
    }
  }

  // PGP Keyservers (Ubuntu + OpenPGP.org + Proton PKS)
  const pgpKeys: PgpKeyRecord[] = [];
  if (ubuntuPgpRes.status === "fulfilled" && ubuntuPgpRes.value.status === 200 && typeof ubuntuPgpRes.value.data === "string") {
    pgpKeys.push(...parsePksMachineReadable(ubuntuPgpRes.value.data, "Ubuntu Keyserver"));
  }
  let protonStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let protonKeyInfo: EmailIntelResult["protonKeyInfo"] = { found: false };
  if (protonPksRes.status === "fulfilled") {
    if (protonPksRes.value.status === 200 && typeof protonPksRes.value.data === "string") {
      const protonKeys = parsePksMachineReadable(protonPksRes.value.data, "ProtonMail Keyserver");
      if (protonKeys.length > 0) {
        protonStatus = "found";
        protonKeyInfo = {
          found: true,
          fingerprint: protonKeys[0].fingerprint,
          createdAt: protonKeys[0].createdAt,
          keyBits: protonKeys[0].algorithm
        };
        pgpKeys.push(...protonKeys);
      }
    } else if (protonPksRes.value.status === 429) {
      protonStatus = "rate_limited";
    }
  } else {
    protonStatus = "error";
  }

  const openPgpFound =
    openPgpRes.status === "fulfilled" &&
    openPgpRes.value.status === 200 &&
    typeof openPgpRes.value.data === "string" &&
    openPgpRes.value.data.includes("BEGIN PGP PUBLIC KEY BLOCK");
  if (openPgpFound && pgpKeys.length === 0) {
    pgpKeys.push({
      source: "OpenPGP.org",
      keyId: "Verified VKS Key",
      fingerprint: "Tersedia di keys.openpgp.org",
      uids: [norm.rawLower],
      emailsFound: [norm.rawLower]
    });
  }

  // Microsoft Auth Check
  let microsoftAuth: EmailIntelResult["microsoftAuth"] = { checked: false, exists: false };
  if (msAuthRes.status === "fulfilled" && msAuthRes.value.status === 200 && msAuthRes.value.data) {
    const ms = msAuthRes.value.data;
    const ifExists = Number(ms.IfExistsResult);
    const exists = ifExists === 0 || ifExists === 5 || ifExists === 6;
    const accountType: NonNullable<EmailIntelResult["microsoftAuth"]>["accountType"] =
      ifExists === 0
        ? ms.EstsProperties?.UserTenantBranding
          ? "Managed/EntraID"
          : "Personal"
        : ifExists === 5 || ifExists === 6
        ? "Federated"
        : "Unknown";
    microsoftAuth = {
      checked: true,
      exists,
      accountType,
      federationBrand: ms.Credentials?.FederationRedirectUrl ? "Federated IdP" : ms.FederationBrandName || undefined
    };
  }

  // Duolingo Check
  let duolingoStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let duolingoProfile: EmailIntelResult["duolingoProfile"] = null;
  if (duolingoRes.status === "fulfilled") {
    if (duolingoRes.value.status === 200 && Array.isArray(duolingoRes.value.data?.users)) {
      if (duolingoRes.value.data.users.length > 0) {
        const u = duolingoRes.value.data.users[0];
        duolingoStatus = "found";
        duolingoProfile = {
          username: String(u.username || ""),
          name: u.name ? String(u.name) : undefined,
          id: u.id ? Number(u.id) : undefined,
          creationDate: u.creationDate ? new Date(Number(u.creationDate) * 1000).toISOString() : undefined,
          streak: typeof u.streak === "number" ? u.streak : undefined,
          learningLanguage: u.learningLanguageString ? String(u.learningLanguageString) : undefined,
          avatarUrl: sanitizeHttpUrl(u.picture ? `https:${u.picture}/xxlarge` : undefined)
        };
      }
    } else if (duolingoRes.value.status === 403 || duolingoRes.value.status === 429) {
      duolingoStatus = "rate_limited";
    }
  } else {
    duolingoStatus = "error";
  }

  // Hudson Rock Cavalier Infostealer Check
  let hudsonStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let infostealerIntel: EmailIntelResult["infostealerIntel"] = {
    checked: false,
    compromised: false,
    totalLogs: 0,
    logs: []
  };
  if (hudsonRes.status === "fulfilled") {
    if (hudsonRes.value.status === 200 && hudsonRes.value.data) {
      const parsedHr = parseHudsonRockEmailResponse(hudsonRes.value.data);
      infostealerIntel = { checked: true, ...parsedHr };
      hudsonStatus = parsedHr.compromised ? "found" : "not_found";
    } else if (hudsonRes.value.status === 429) {
      hudsonStatus = "rate_limited";
    }
  } else {
    hudsonStatus = "error";
  }

  // EmailRep.io
  let emailRepStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let emailRep: EmailIntelResult["emailRep"] = null;
  let emailRepSummary: string | undefined;
  if (emailRepRes.status === "fulfilled") {
    if (emailRepRes.value.status === 200 && emailRepRes.value.data?.reputation) {
      const er = emailRepRes.value.data;
      const det = er.details || {};
      emailRepStatus = "found";
      emailRep = {
        reputation: String(er.reputation),
        suspicious: Boolean(er.suspicious),
        references: Number(er.references || 0),
        blacklisted: Boolean(det.blacklisted),
        maliciousActivity: Boolean(det.malicious_activity),
        credentialsLeaked: Boolean(det.credentials_leaked),
        dataBreach: Boolean(det.data_breach),
        domainExists: Boolean(det.domain_exists),
        domainReputation: String(det.domain_reputation || "unknown"),
        firstSeen: det.first_seen || undefined,
        lastSeen: det.last_seen || undefined,
        profiles: Array.isArray(det.profiles) ? det.profiles.map(String) : []
      };
      emailRepSummary = `Reputasi: ${er.reputation.toUpperCase()} · ${er.references || 0} referensi${
        emailRep.profiles.length > 0 ? ` · Profil: ${emailRep.profiles.join(", ")}` : ""
      }`;
    } else if (emailRepRes.value.status === 429) {
      emailRepStatus = "rate_limited";
    }
  } else {
    emailRepStatus = "error";
  }

  // Google Calendar & Ecosystem
  const calIcs =
    googleCalRes.status === "fulfilled" && googleCalRes.value.status === 200 && typeof googleCalRes.value.data === "string"
      ? googleCalRes.value.data
      : null;
  const calParsed = calIcs ? parseGoogleCalendarIcs(calIcs) : { found: false, calendarName: null, calendarTimezone: null, events: [] };

  const googleEcosystem = buildGoogleEcosystemIntel({
    query: norm.rawLower,
    queryType: "email",
    email: norm.canonicalEmail,
    gaiaId: null,
    isGoogleHosted: provider.includes("Google"),
    calendarIcsText: calIcs,
    gravatar,
    pgpKeys
  });

  const toSilentRaw = (res: PromiseSettledResult<{ status: number; data: any }>) =>
    res.status === "fulfilled" ? { status: res.value.status, data: res.value.data } : null;

  const extraSilentProbes = parseSilentAccountProbes({
    twitter: toSilentRaw(twitterRes),
    spotify: toSilentRaw(spotifySignupRes),
    adobe: toSilentRaw(adobeRes),
    anydo: toSilentRaw(anydoRes),
    plurk: toSilentRaw(plurkRes),
    mailru: toSilentRaw(mailruRes),
    rambler: toSilentRaw(ramblerRes)
  });

  const accountChecks = buildEmailPlatformProbes({
    email: norm.rawLower,
    gravatar,
    libravatarFound,
    libravatarUrl,
    githubProfile,
    gitlabProfile,
    duolingoStatus,
    duolingoProfile,
    microsoftAuth,
    protonStatus,
    protonKeyInfo,
    ubuntuPgpCount: pgpKeys.filter((k) => k.source === "Ubuntu Keyserver").length,
    openPgpFound,
    googleCalendarFound: calParsed.found,
    googleCalendarName: calParsed.calendarName,
    hudsonStatus,
    hudsonTotalLogs: infostealerIntel.totalLogs,
    emailRepStatus,
    emailRepSummary,
    extraSilentProbes
  });

  const payload: EmailIntelResult = {
    email: norm.rawLower,
    localPart: norm.localPart,
    canonicalEmail: norm.canonicalEmail,
    hashes: { md5, sha1, sha256 },
    breaches,
    breachDetails,
    riskScore,
    riskLabel,
    gravatar,
    libravatarUrl: libravatarFound ? libravatarUrl : null,
    githubProfile,
    gitlabProfile,
    duolingoProfile,
    microsoftAuth,
    protonKeyInfo,
    emailRep,
    infostealerIntel,
    pgpKeyFound: pgpKeys.length > 0 || openPgpFound,
    pgpKeys,
    accountChecks,
    googleEcosystem,
    derivedHandles: norm.derivedHandles,
    validation: {
      domain,
      hasMx: mxRecords.length > 0,
      mxRecords,
      isDisposable: EXPANDED_DISPOSABLE_DOMAINS.has(domain),
      provider,
      spf,
      dmarc,
      dmarcPolicy,
      hasMtaSts
    }
  };

  res.json(payload);
});

// Google GAIA ID & Ecosystem Forensics Endpoint
app.post("/api/osint/google-gaia", async (req, res) => {
  const raw = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!raw) {
    return res.status(400).json({ error: "Masukkan Email Google/Gmail atau 21-digit GAIA ID." });
  }

  const isGaia = /^\d{18,23}$/.test(raw);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  if (!isGaia && !isEmail) {
    return res.status(400).json({ error: "Format tidak valid. Gunakan alamat email atau ID numerik GAIA Google (18–23 digit)." });
  }

  if (isGaia) {
    const [wbPlusRes, wbMapsRes] = await Promise.allSettled([
      axios.get(
        `https://web.archive.org/cdx/search/cdx?url=plus.google.com/${encodeURIComponent(raw)}*&output=json&fl=timestamp,original&limit=10`,
        { timeout: 6500, validateStatus: () => true }
      ),
      axios.get(
        `https://web.archive.org/cdx/search/cdx?url=google.com/maps/contrib/${encodeURIComponent(raw)}*&output=json&fl=timestamp,original&limit=10`,
        { timeout: 6500, validateStatus: () => true }
      )
    ]);

    return res.json(
      buildGoogleEcosystemIntel({
        query: raw,
        queryType: "gaia_id",
        email: null,
        gaiaId: raw,
        waybackResponses: [
          {
            label: "Wayback Google+ Legacy Profile",
            targetUrl: `https://plus.google.com/${raw}`,
            data: wbPlusRes.status === "fulfilled" && wbPlusRes.value.status === 200 ? wbPlusRes.value.data : null
          },
          {
            label: "Wayback Google Maps Contributor",
            targetUrl: `https://www.google.com/maps/contrib/${raw}`,
            data: wbMapsRes.status === "fulfilled" && wbMapsRes.value.status === 200 ? wbMapsRes.value.data : null
          }
        ]
      })
    );
  }

  const norm = normalizeCanonicalEmail(raw);
  const encodedCanonical = encodeURIComponent(norm.canonicalEmail);
  const canonicalMd5 = crypto.createHash("md5").update(norm.canonicalEmail).digest("hex");

  const [mxRes, calRes, gravRes, ubuntuPksRes] = await Promise.allSettled([
    resolveMxAsync(norm.domain).catch(() => []),
    axios.get(`https://calendar.google.com/calendar/ical/${encodedCanonical}/public/basic.ics`, {
      timeout: 5500,
      responseType: "text",
      validateStatus: () => true
    }),
    axios.get(`https://en.gravatar.com/${canonicalMd5}.json`, {
      timeout: 5000,
      validateStatus: () => true
    }),
    axios.get(`https://keyserver.ubuntu.com/pks/lookup?op=index&options=mr&search=${encodeURIComponent(norm.rawLower)}`, {
      timeout: 5500,
      responseType: "text",
      validateStatus: () => true
    })
  ]);

  const mxHosts = mxRes.status === "fulfilled" && Array.isArray(mxRes.value) ? mxRes.value.map((m) => m.exchange) : [];
  const provider = detectEmailProviderAdvanced(norm.domain, mxHosts);
  const calText = calRes.status === "fulfilled" && calRes.value.status === 200 ? String(calRes.value.data || "") : null;
  const gravatar =
    gravRes.status === "fulfilled" && gravRes.value.status === 200 && gravRes.value.data?.entry?.length > 0
      ? gravRes.value.data.entry[0]
      : null;
  const pgpKeys =
    ubuntuPksRes.status === "fulfilled" && ubuntuPksRes.value.status === 200 && typeof ubuntuPksRes.value.data === "string"
      ? parsePksMachineReadable(ubuntuPksRes.value.data, "Ubuntu Keyserver")
      : [];

  res.json(
    buildGoogleEcosystemIntel({
      query: norm.rawLower,
      queryType: "email",
      email: norm.canonicalEmail,
      gaiaId: null,
      isGoogleHosted: provider.includes("Google"),
      calendarIcsText: calText,
      gravatar,
      pgpKeys
    })
  );
});

// Nominatim OpenStreetMap Geocoder Proxy for Location Strings discovered on profiles
app.get("/api/osint/geocode", async (req, res) => {
  const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";
  if (!q || q.length < 2) {
    return res.status(400).json({ error: "Query lokasi tidak valid." });
  }
  try {
    const resp = await axios.get(
      `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(q)}`,
      {
        timeout: 6000,
        headers: {
          "User-Agent": "JST-OSINT-Geospatial/1.0",
          Accept: "application/json"
        }
      }
    );
    const items = Array.isArray(resp.data)
      ? resp.data.map((it: any) => ({
          displayName: String(it.display_name || q),
          lat: Number(it.lat),
          lon: Number(it.lon),
          type: String(it.type || "place")
        }))
      : [];
    res.json(items.filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lon)));
  } catch {
    res.status(502).json({ error: "GEOCODER_UNAVAILABLE" });
  }
});

// Telegram Forensics Prober (Bot Token getMe/getWebhookInfo/getUpdates, Numeric ID Estimator, Public Profile/Invite)
app.post("/api/osint/telegram-forensics", async (req, res) => {
  const raw = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!raw) {
    return res.status(400).json({ error: "Masukkan Bot Token, Telegram User ID, @username, atau link t.me/+invite." });
  }

  const parsed = classifyTelegramInput(raw);

  if (parsed.type === "bot_token" && parsed.botToken) {
    const token = parsed.botToken;
    const base = `https://api.telegram.org/bot${token}`;
    const [meRes, whRes, updRes] = await Promise.allSettled([
      axios.get(`${base}/getMe`, { timeout: 6500, validateStatus: () => true }),
      axios.get(`${base}/getWebhookInfo`, { timeout: 6500, validateStatus: () => true }),
      axios.get(`${base}/getUpdates?limit=25`, { timeout: 6500, validateStatus: () => true })
    ]);

    const meData = meRes.status === "fulfilled" ? meRes.value.data : null;
    const whData = whRes.status === "fulfilled" ? whRes.value.data : null;
    const updData = updRes.status === "fulfilled" ? updRes.value.data : null;
    const result: TelegramForensicsResult = buildTelegramBotInspectionResult(token, meData, whData, updData);
    return res.json(result);
  }

  if (parsed.type === "numeric_id" && parsed.numericId) {
    const result: TelegramForensicsResult = {
      query: parsed.numericId,
      inputType: "numeric_id",
      status: "found",
      numericIdAnalysis: estimateTelegramIdCreation(parsed.numericId)
    };
    return res.json(result);
  }

  if (parsed.type === "invite_link" && parsed.inviteUrl) {
    try {
      const resp = await axios.get(parsed.inviteUrl, {
        timeout: 6500,
        responseType: "text",
        headers: buildBrowserHtmlHeaders(parsed.inviteUrl),
        validateStatus: () => true
      });
      const profile =
        resp.status === 200 && typeof resp.data === "string"
          ? parseTelegramPublicHtml(resp.data, parsed.inviteUrl, "invite_link")
          : null;
      const result: TelegramForensicsResult = {
        query: parsed.inviteUrl,
        inputType: "invite_link",
        status: profile ? "found" : "not_found",
        publicProfile: profile,
        errorDetail: profile ? undefined : "Tautan undangan tidak valid, sudah kedaluwarsa, atau diblokir oleh Telegram."
      };
      return res.json(result);
    } catch {
      return res.status(502).json({ error: "Gagal mengakses pratinjau tautan Telegram." });
    }
  }

  const handle = parsed.handle || "";
  if (!/^[A-Za-z0-9_]{3,36}$/.test(handle)) {
    return res.status(400).json({ error: "Format username/handle Telegram tidak valid." });
  }

  const pageUrl = `https://t.me/${encodeURIComponent(handle)}`;
  const feedUrl = `https://t.me/s/${encodeURIComponent(handle)}`;
  const [pageRes, feedRes] = await Promise.allSettled([
    axios.get(pageUrl, {
      timeout: 6500,
      responseType: "text",
      headers: buildBrowserHtmlHeaders(pageUrl),
      validateStatus: () => true
    }),
    axios.get(feedUrl, {
      timeout: 6500,
      responseType: "text",
      headers: buildBrowserHtmlHeaders(feedUrl),
      validateStatus: () => true
    })
  ]);

  const html = pageRes.status === "fulfilled" && pageRes.value.status === 200 ? String(pageRes.value.data || "") : "";
  const feedHtml = feedRes.status === "fulfilled" && feedRes.value.status === 200 ? String(feedRes.value.data || "") : null;
  const publicProfile = html ? parseTelegramPublicHtml(html, pageUrl, "handle", feedHtml) : null;

  const result: TelegramForensicsResult = {
    query: `@${handle}`,
    inputType: "handle",
    status: publicProfile ? "found" : "not_found",
    publicProfile,
    errorDetail: publicProfile ? undefined : `Handle @${handle} tidak memiliki halaman profil publik di t.me.`
  };
  res.json(result);
});

// Deep Developer & Lifestyle Probers (GitHub Commit Email Leaks, Gravatar Hash, Spotify, Duolingo)
app.post("/api/osint/lifestyle-probe", async (req, res) => {
  const raw = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!raw || raw.length < 2) {
    return res.status(400).json({ error: "Masukkan username, alamat email, atau hash MD5/SHA256." });
  }

  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  const isMd5 = /^[a-fA-F0-9]{32}$/.test(raw);
  const isSha256 = /^[a-fA-F0-9]{64}$/.test(raw);
  const queryType: DeepLifestyleProbeResult["queryType"] = isEmail ? "email" : isMd5 || isSha256 ? "hash" : "username";

  const normalizedEmail = isEmail ? normalizeCanonicalEmail(raw).canonicalEmail : "";
  const cleanHandle = isEmail
    ? normalizedEmail.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "")
    : raw.replace(/^@+/, "");

  const md5Hash = isMd5
    ? raw.toLowerCase()
    : crypto.createHash("md5").update(isEmail ? normalizedEmail : raw.toLowerCase()).digest("hex");
  const sha256Hash = isSha256
    ? raw.toLowerCase()
    : crypto.createHash("sha256").update(isEmail ? normalizedEmail : raw.toLowerCase()).digest("hex");

  const ghHeaders = getServerGitHubHeaders();

  // 1. Gravatar lookup
  const gravUrl = isSha256
    ? `https://en.gravatar.com/${sha256Hash}.json`
    : `https://en.gravatar.com/${md5Hash}.json`;

  // 2. Spotify & Duolingo queries
  const spotifyUserUrl = `https://open.spotify.com/user/${encodeURIComponent(cleanHandle)}`;
  const spotifyOembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUserUrl)}`;
  const duoUrl = isEmail
    ? `https://www.duolingo.com/2017-06-30/users?email=${encodeURIComponent(normalizedEmail)}`
    : `https://www.duolingo.com/2017-06-30/users?username=${encodeURIComponent(cleanHandle)}`;

  const [gravRes, spotifyHtmlRes, spotifyOembedRes, duoRes] = await Promise.allSettled([
    axios.get(gravUrl, { timeout: 5500, validateStatus: () => true }),
    queryType !== "hash" && cleanHandle
      ? axios.get(spotifyUserUrl, { timeout: 6500, responseType: "text", headers: buildBrowserHtmlHeaders(spotifyUserUrl), validateStatus: () => true })
      : Promise.resolve({ status: 404, data: "" }),
    queryType !== "hash" && cleanHandle
      ? axios.get(spotifyOembedUrl, { timeout: 5500, validateStatus: () => true })
      : Promise.resolve({ status: 404, data: null }),
    queryType !== "hash" && (isEmail || cleanHandle)
      ? axios.get(duoUrl, { timeout: 6000, headers: buildBrowserJsonHeaders(duoUrl), validateStatus: () => true })
      : Promise.resolve({ status: 404, data: null })
  ]);

  // Gravatar result
  let gravatar: DeepLifestyleProbeResult["gravatar"] = {
    status: "not_found",
    md5: md5Hash,
    sha256: sha256Hash,
    accounts: [],
    urls: []
  };
  if (gravRes.status === "fulfilled" && gravRes.value.status === 200 && gravRes.value.data?.entry?.length > 0) {
    gravatar = parseGravatarProfileEntry(gravRes.value.data.entry[0], md5Hash, sha256Hash);
  }

  // Spotify result + playlist oEmbed enrichment
  const spHtml =
    spotifyHtmlRes.status === "fulfilled" && typeof spotifyHtmlRes.value.data === "string" ? spotifyHtmlRes.value.data : null;
  const spStatus = spotifyHtmlRes.status === "fulfilled" ? spotifyHtmlRes.value.status : 500;
  const spOembed = spotifyOembedRes.status === "fulfilled" && spotifyOembedRes.value.status === 200 ? spotifyOembedRes.value.data : null;
  const spotify = parseSpotifyPublicProfile(spHtml, spStatus, spOembed, cleanHandle);
  if (spotify.status === "found" && spotify.playlists.length > 0) {
    const plSettled = await Promise.allSettled(
      spotify.playlists.slice(0, 4).map((pl) =>
        axios.get(`https://open.spotify.com/oembed?url=${encodeURIComponent(pl.url)}`, { timeout: 4500, validateStatus: () => true })
      )
    );
    spotify.playlists = spotify.playlists.map((pl, idx) => {
      const r = plSettled[idx];
      if (r && r.status === "fulfilled" && r.value.status === 200 && r.value.data?.title) {
        return {
          ...pl,
          title: String(r.value.data.title),
          thumbnailUrl: sanitizeHttpUrl(r.value.data.thumbnail_url)
        };
      }
      return pl;
    });
  }

  // Duolingo result
  const duoStatusCode = duoRes.status === "fulfilled" ? duoRes.value.status : 500;
  const duoData = duoRes.status === "fulfilled" ? duoRes.value.data : null;
  const duolingo =
    queryType === "hash" ? { status: "not_found" as const, courses: [] } : parseDuolingoUserJson(duoData, duoStatusCode);

  // 3. GitHub Deep Commit Email Leak Extractor
  let githubLeaks: DeepLifestyleProbeResult["githubLeaks"] = {
    status: "not_found",
    uniqueEmails: [],
    commits: []
  };

  if (queryType === "email") {
    const [uRes, cRes] = await Promise.allSettled([
      axios.get(`https://api.github.com/search/users?q=${encodeURIComponent(normalizedEmail)}+in:email`, {
        timeout: 6500,
        headers: ghHeaders,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/search/commits?q=author-email:${encodeURIComponent(normalizedEmail)}&per_page=12`, {
        timeout: 6500,
        headers: { ...ghHeaders, Accept: "application/vnd.github.cloak-preview+json" },
        validateStatus: () => true
      })
    ]);

    const uMatch = uRes.status === "fulfilled" && uRes.value.status === 200 ? uRes.value.data?.items?.[0] : null;
    const cItems = cRes.status === "fulfilled" && cRes.value.status === 200 && Array.isArray(cRes.value.data?.items)
      ? cRes.value.data.items
      : [];

    const seenEmailCommits = new Set<string>();
    const commits: GitHubDeepCommitRecord[] = [];
    for (const it of cItems) {
      const sha = String(it.sha || "").slice(0, 10);
      const repo = String(it.repository?.full_name || "unknown");
      const dedupKey = `${sha}:${repo}`;
      if (seenEmailCommits.has(dedupKey)) continue;
      seenEmailCommits.add(dedupKey);
      commits.push({
        sha,
        repo,
        authorName: String(it.commit?.author?.name || ""),
        authorEmail: String(it.commit?.author?.email || normalizedEmail).toLowerCase(),
        committerEmail: it.commit?.committer?.email ? String(it.commit.committer.email).toLowerCase() : undefined,
        date: it.commit?.author?.date ? String(it.commit.author.date) : undefined,
        message: String(it.commit?.message || "").split("\n")[0].slice(0, 120),
        isNoReply: String(it.commit?.author?.email || "").includes("noreply"),
        url: sanitizeHttpUrl(it.html_url) || "https://github.com"
      });
    }

    const emailSet = new Set<string>(commits.map((c) => c.authorEmail).filter(Boolean));
    if (uMatch || commits.length > 0) {
      githubLeaks = {
        status: "found",
        login: uMatch?.login ? String(uMatch.login) : undefined,
        avatarUrl: sanitizeHttpUrl(uMatch?.avatar_url),
        profileUrl: sanitizeHttpUrl(uMatch?.html_url),
        uniqueEmails: Array.from(emailSet),
        commits
      };
    } else if (
      (uRes.status === "fulfilled" && (uRes.value.status === 403 || uRes.value.status === 429)) ||
      (cRes.status === "fulfilled" && (cRes.value.status === 403 || cRes.value.status === 429))
    ) {
      githubLeaks = { status: "rate_limited", uniqueEmails: [], commits: [], note: "GitHub API rate limit tercapai." };
    }
  } else if (queryType === "username" && /^[A-Za-z0-9-]{1,39}$/.test(cleanHandle)) {
    const encUser = encodeURIComponent(cleanHandle);
    const [userRes, reposRes, eventsRes, keysRes, gpgRes] = await Promise.allSettled([
      axios.get(`https://api.github.com/users/${encUser}`, { timeout: 6000, headers: ghHeaders, validateStatus: () => true }),
      axios.get(`https://api.github.com/users/${encUser}/repos?sort=pushed&per_page=8&type=owner`, {
        timeout: 6000,
        headers: ghHeaders,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/users/${encUser}/events/public?per_page=40`, {
        timeout: 6000,
        headers: ghHeaders,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/users/${encUser}/keys`, { timeout: 5000, headers: ghHeaders, validateStatus: () => true }),
      axios.get(`https://api.github.com/users/${encUser}/gpg_keys`, { timeout: 5000, headers: ghHeaders, validateStatus: () => true })
    ]);

    const uStatus = userRes.status === "fulfilled" ? userRes.value.status : 500;
    if (uStatus === 403 || uStatus === 429) {
      githubLeaks = {
        status: "rate_limited",
        uniqueEmails: [],
        commits: [],
        note: "GitHub REST API sedang terkena rate limit (HTTP 403/429)."
      };
    } else if (uStatus === 200 && userRes.status === "fulfilled" && userRes.value.data?.login) {
      const u = userRes.value.data;
      const commits: GitHubDeepCommitRecord[] = [];
      const seenKey = new Set<string>();

      const pushCommit = (c: GitHubDeepCommitRecord) => {
        const k = `${c.sha}:${c.authorEmail}`;
        if (!seenKey.has(k)) {
          seenKey.add(k);
          commits.push(c);
        }
      };

      // Extract from PushEvents
      const events = eventsRes.status === "fulfilled" && Array.isArray(eventsRes.value.data) ? eventsRes.value.data : [];
      for (const ev of events) {
        if (ev?.type === "PushEvent" && Array.isArray(ev?.payload?.commits)) {
          const repoName = String(ev.repo?.name || "");
          for (const c of ev.payload.commits) {
            const em = String(c?.author?.email || "").trim().toLowerCase();
            if (!em || !em.includes("@")) continue;
            pushCommit({
              sha: String(c.sha || "").slice(0, 10),
              repo: repoName,
              authorName: String(c.author?.name || u.login),
              authorEmail: em,
              date: ev.created_at ? String(ev.created_at) : undefined,
              message: String(c.message || "").split("\n")[0].slice(0, 120),
              isNoReply: em.includes("noreply"),
              githubIdHint: em.match(/^(\d+)\+/)?.[1],
              url: `https://github.com/${repoName}/commit/${c.sha || ""}`
            });
          }
        }
      }

      // Inspect commits directly inside up to 4 non-fork repos
      const repos = reposRes.status === "fulfilled" && Array.isArray(reposRes.value.data) ? reposRes.value.data : [];
      const ownRepos = repos.filter((r: any) => !r.fork && r.full_name).slice(0, 4);
      const repoCommitSettled = await Promise.allSettled(
        ownRepos.map((r: any) =>
          axios.get(`https://api.github.com/repos/${r.full_name}/commits?per_page=10`, {
            timeout: 5500,
            headers: ghHeaders,
            validateStatus: () => true
          })
        )
      );
      repoCommitSettled.forEach((rc, idx) => {
        if (rc.status === "fulfilled" && rc.value.status === 200) {
          const list = extractGitHubCommitsList(String(ownRepos[idx].full_name), rc.value.data);
          for (const item of list) pushCommit(item);
        }
      });

      const uniqueEmails = Array.from(new Set(commits.map((c) => c.authorEmail)));
      githubLeaks = {
        status: "found",
        login: String(u.login),
        name: u.name ? String(u.name) : undefined,
        avatarUrl: sanitizeHttpUrl(u.avatar_url),
        profileUrl: sanitizeHttpUrl(u.html_url),
        createdAt: u.created_at ? String(u.created_at) : undefined,
        location: u.location ? String(u.location) : undefined,
        publicRepos: Number(u.public_repos || 0),
        followers: Number(u.followers || 0),
        sshKeysCount: keysRes.status === "fulfilled" && Array.isArray(keysRes.value.data) ? keysRes.value.data.length : 0,
        gpgKeysCount: gpgRes.status === "fulfilled" && Array.isArray(gpgRes.value.data) ? gpgRes.value.data.length : 0,
        uniqueEmails,
        commits: commits.slice(0, 30)
      };
    }
  }

  const result: DeepLifestyleProbeResult = {
    query: raw,
    queryType,
    githubLeaks,
    gravatar,
    spotify,
    duolingo
  };
  res.json(result);
});

// Live Deep Social Intelligence (GitHub, Reddit, Keybase, GitLab, Dev.to, Linktree, Mastodon, HackerNews, Telegram, Wayback)
app.post("/api/osint/social", async (req, res) => {
  const raw = req.body?.username;
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return res.status(400).json({ error: "Username is required" });
  }
  const username = raw.trim().replace(/^@+/, "");
  const encoded = encodeURIComponent(username);
  const pacer = new HostPacer();
  const ghHeaders = getServerGitHubHeaders();
  const redditHeaders = buildPlatformApiHeaders("reddit", "web");

  const pacedGet = async (
    url: string,
    opts: {
      timeout: number;
      headers?: Record<string, string>;
      validateStatus?: (status: number) => boolean;
      minGapMs?: number;
      jitterMs?: number;
    }
  ) => {
    await pacer.pace(url, opts.minGapMs ?? 150, opts.jitterMs ?? 180);
    return axios.get(url, {
      timeout: opts.timeout,
      validateStatus: opts.validateStatus,
      headers: opts.headers
    });
  };

  const [
    ghUserRes,
    ghReposRes,
    ghEventsRes,
    ghOrgsRes,
    ghKeysRes,
    ghGpgRes,
    ghHtmlRes,
    ghAtomRes,
    ghRawKeysRes,
    ghRawGpgRes,
    redditAboutRes,
    redditCommentsRes,
    redditSubmittedRes,
    hnRes,
    tgRes,
    keybaseRes,
    gitlabRes,
    devtoUserRes,
    devtoArticlesRes,
    linktreeRes,
    mastodonRes,
    wbIgRes,
    wbXRes,
    wbGhRes
  ] = await Promise.allSettled([
    pacedGet(`https://api.github.com/users/${encoded}`, { timeout: 5500, validateStatus: () => true, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/repos?sort=updated&per_page=8`, { timeout: 5500, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/events/public?per_page=40`, { timeout: 6000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/orgs`, { timeout: 5000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/keys`, { timeout: 5000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/gpg_keys`, { timeout: 5000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://github.com/${encoded}`, { timeout: 6000, validateStatus: () => true, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://github.com/${encoded}.atom`, { timeout: 6000, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.atom`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://github.com/${encoded}.keys`, { timeout: 5000, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.keys`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://github.com/${encoded}.gpg`, { timeout: 5000, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.gpg`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://www.reddit.com/user/${encoded}/about.json`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: redditHeaders,
      minGapMs: 260,
      jitterMs: 220
    }),
    pacedGet(`https://www.reddit.com/user/${encoded}/comments.json?limit=25`, {
      timeout: 5500,
      headers: redditHeaders,
      minGapMs: 260,
      jitterMs: 220
    }),
    pacedGet(`https://www.reddit.com/user/${encoded}/submitted.json?limit=15`, {
      timeout: 5500,
      headers: redditHeaders,
      minGapMs: 260,
      jitterMs: 220
    }),
    axios.get(`https://hacker-news.firebaseio.com/v0/user/${encoded}.json`, { timeout: 5000 }),
    axios.get(`https://t.me/${encoded}`, {
      timeout: 5000,
      headers: buildBrowserHtmlHeaders(`https://t.me/${encoded}`)
    }),
    axios.get(`https://keybase.io/_/api/1.0/user/lookup.json?username=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://keybase.io/_/api/1.0/user/lookup.json?username=${encoded}`)
    }),
    axios.get(`https://gitlab.com/api/v4/users?username=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://gitlab.com/api/v4/users?username=${encoded}`)
    }),
    pacedGet(`https://dev.to/api/users/by_username?url=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://dev.to/api/users/by_username?url=${encoded}`),
      minGapMs: 150,
      jitterMs: 140
    }),
    pacedGet(`https://dev.to/api/articles?username=${encoded}&per_page=5`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://dev.to/api/articles?username=${encoded}&per_page=5`),
      minGapMs: 150,
      jitterMs: 140
    }),
    axios.get(`https://linktr.ee/${encoded}`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: buildBrowserHtmlHeaders(`https://linktr.ee/${encoded}`)
    }),
    axios.get(`https://mastodon.social/api/v1/accounts/lookup?acct=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://mastodon.social/api/v1/accounts/lookup?acct=${encoded}`)
    }),
    pacedGet(
      `https://web.archive.org/cdx/search/cdx?url=instagram.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      { timeout: 5000, minGapMs: 260, jitterMs: 220 }
    ),
    pacedGet(
      `https://web.archive.org/cdx/search/cdx?url=x.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      { timeout: 5000, minGapMs: 260, jitterMs: 220 }
    ),
    pacedGet(
      `https://web.archive.org/cdx/search/cdx?url=github.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      { timeout: 5000, minGapMs: 260, jitterMs: 220 }
    )
  ]);

  const ghStatus = ghUserRes.status === "fulfilled" ? ghUserRes.value.status : undefined;
  const rdStatus = redditAboutRes.status === "fulfilled" ? redditAboutRes.value.status : undefined;

  const result = buildDeepSocialIntel({
    username,
    ghUser: ghStatus === 200 ? (ghUserRes as PromiseFulfilledResult<any>).value.data : null,
    ghUserStatus: ghStatus,
    ghRepos: ghReposRes.status === "fulfilled" ? ghReposRes.value.data : null,
    ghEvents: ghEventsRes.status === "fulfilled" ? ghEventsRes.value.data : null,
    ghOrgs: ghOrgsRes.status === "fulfilled" ? ghOrgsRes.value.data : null,
    ghSshKeys: ghKeysRes.status === "fulfilled" ? ghKeysRes.value.data : null,
    ghGpgKeys: ghGpgRes.status === "fulfilled" ? ghGpgRes.value.data : null,
    ghHtml:
      ghHtmlRes.status === "fulfilled" && typeof ghHtmlRes.value.data === "string"
        ? ghHtmlRes.value.data
        : null,
    ghHtmlStatus: ghHtmlRes.status === "fulfilled" ? ghHtmlRes.value.status : undefined,
    ghAtomXml:
      ghAtomRes.status === "fulfilled" && typeof ghAtomRes.value.data === "string"
        ? ghAtomRes.value.data
        : null,
    ghRawKeys:
      ghRawKeysRes.status === "fulfilled" && typeof ghRawKeysRes.value.data === "string"
        ? ghRawKeysRes.value.data
        : null,
    ghRawGpg:
      ghRawGpgRes.status === "fulfilled" && typeof ghRawGpgRes.value.data === "string"
        ? ghRawGpgRes.value.data
        : null,
    redditAbout: rdStatus === 200 ? (redditAboutRes as PromiseFulfilledResult<any>).value.data : null,
    redditStatus: rdStatus,
    redditComments: redditCommentsRes.status === "fulfilled" ? redditCommentsRes.value.data : null,
    redditSubmitted: redditSubmittedRes.status === "fulfilled" ? redditSubmittedRes.value.data : null,
    hnUser: hnRes.status === "fulfilled" ? hnRes.value.data : null,
    telegramHtml:
      tgRes.status === "fulfilled" && typeof tgRes.value.data === "string" ? tgRes.value.data : null,
    keybaseJson: keybaseRes.status === "fulfilled" ? keybaseRes.value.data : null,
    gitlabJson: gitlabRes.status === "fulfilled" ? gitlabRes.value.data : null,
    devtoUser: devtoUserRes.status === "fulfilled" ? devtoUserRes.value.data : null,
    devtoArticles: devtoArticlesRes.status === "fulfilled" ? devtoArticlesRes.value.data : null,
    linktreeHtml:
      linktreeRes.status === "fulfilled" &&
      linktreeRes.value.status === 200 &&
      typeof linktreeRes.value.data === "string"
        ? linktreeRes.value.data
        : null,
    mastodonJson: mastodonRes.status === "fulfilled" ? mastodonRes.value.data : null,
    waybackResponses: [
      {
        platform: "Instagram",
        targetUrl: `https://instagram.com/${encoded}`,
        data: wbIgRes.status === "fulfilled" ? wbIgRes.value.data : null
      },
      {
        platform: "X / Twitter",
        targetUrl: `https://x.com/${encoded}`,
        data: wbXRes.status === "fulfilled" ? wbXRes.value.data : null
      },
      {
        platform: "GitHub",
        targetUrl: `https://github.com/${encoded}`,
        data: wbGhRes.status === "fulfilled" ? wbGhRes.value.data : null
      }
    ]
  });

  res.json(result);
});

// Live Domain Path Recon for Google Dorker
app.post("/api/osint/recon", async (req, res) => {
  const rawDomain = req.body?.domain;
  if (!rawDomain || typeof rawDomain !== "string") {
    return res.status(400).json({ error: "Domain target is required" });
  }
  const domain = sanitizeDomain(rawDomain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "Target bukan format domain valid." });
  }

  const resolvedIp = await resolvePublicDomain(domain);
  if (!resolvedIp) {
    return res.status(400).json({ error: "Domain tidak dapat diresolusi atau mengarah ke alamat privat." });
  }

  const probes = [
    { path: "/robots.txt", label: "Robots.txt" },
    { path: "/sitemap.xml", label: "Sitemap XML" },
    { path: "/.well-known/security.txt", label: "Security.txt" },
    { path: "/.git/HEAD", label: "Exposed .git/HEAD" },
    { path: "/.env", label: "Exposed .env" },
    { path: "/phpinfo.php", label: "PHPInfo" },
    { path: "/wp-login.php", label: "WordPress Login" },
    { path: "/admin", label: "Admin Path" }
  ];

  const probeResults = await Promise.all(
    probes.map(async (p) => {
      try {
        const resp = await axios.get(`https://${domain}${p.path}`, {
          timeout: 4500,
          maxRedirects: 2,
          validateStatus: () => true,
          headers: { "User-Agent": "Mozilla/5.0 (compatible; JST-OSINT/1.0)" }
        });
        const bodyStr = typeof resp.data === "string" ? resp.data : "";
        let confirmedExposed = false;
        if (resp.status === 200) {
          if (p.path === "/.git/HEAD") confirmedExposed = bodyStr.includes("ref: refs/");
          else if (p.path === "/.env") confirmedExposed = /^[A-Z0-9_]+=/m.test(bodyStr) && !bodyStr.includes("<!DOCTYPE");
          else if (p.path === "/phpinfo.php") confirmedExposed = bodyStr.includes("PHP Version");
          else confirmedExposed = true;
        }
        return {
          path: p.path,
          label: p.label,
          status: resp.status,
          accessible: resp.status >= 200 && resp.status < 400,
          confirmedExposed
        };
      } catch {
        return { path: p.path, label: p.label, status: 0, accessible: false, confirmedExposed: false };
      }
    })
  );

  res.json({ domain, resolvedIp, probes: probeResults });
});

// NIK Region Lookup (Kemendagri via wilayah.id + emsifa fallback)
app.get("/api/osint/nik-region/:prov/:city/:dist", async (req, res) => {
  const { prov, city, dist } = req.params;
  if (!/^\d{2}$/.test(prov) || !/^\d{2}$/.test(city) || !/^\d{2}$/.test(dist)) {
    return res.status(400).json({ error: "Format kode wilayah NIK tidak valid." });
  }

  const kemendagriCity = `${prov}.${city}`;
  const kemendagriDist = `${prov}.${city}.${dist}`;
  const bpsCity = `${prov}${city}`;
  const bpsDistPrefix = `${prov}${city}${dist}`;

  let provName: string | null = null;
  let cityName: string | null = null;
  let distName: string | null = null;
  let villages: string[] = [];
  let source = "fallback";

  // 0. Instant Offline Kemendagri Database Lookup (38 prov, 514 kab/kota, 7.285 kec, 83.762 kel/desa)
  const offlineWilayah = getServerKemendagri();
  if (offlineWilayah) {
    if (offlineWilayah.p?.[prov]) provName = offlineWilayah.p[prov];
    if (offlineWilayah.r?.[kemendagriCity]) cityName = offlineWilayah.r[kemendagriCity];
    if (offlineWilayah.d?.[kemendagriDist]) {
      distName = offlineWilayah.d[kemendagriDist];
      villages = offlineWilayah.v?.[kemendagriDist] || [];
      source = "kemendagri-offline";
    }
  }

  // 1. Live Kemendagri-aligned wilayah.id fallback if missing from local file
  if (!provName || !cityName || !distName) {
    try {
      const [pRes, rRes, dRes] = await Promise.allSettled([
        axios.get("https://wilayah.id/api/provinces.json", { timeout: 5000 }),
        axios.get(`https://wilayah.id/api/regencies/${prov}.json`, { timeout: 5000 }),
        axios.get(`https://wilayah.id/api/districts/${kemendagriCity}.json`, { timeout: 5000 })
      ]);

      if (!provName && pRes.status === "fulfilled" && Array.isArray(pRes.value.data?.data)) {
        const foundProv = pRes.value.data.data.find((p: any) => p.code === prov);
        if (foundProv?.name) provName = foundProv.name;
      }
      if (!cityName && rRes.status === "fulfilled" && Array.isArray(rRes.value.data?.data)) {
        const foundCity = rRes.value.data.data.find((r: any) => r.code === kemendagriCity);
        if (foundCity?.name) cityName = foundCity.name;
      }
      if (!distName && dRes.status === "fulfilled" && Array.isArray(dRes.value.data?.data)) {
        const foundDist = dRes.value.data.data.find((d: any) => d.code === kemendagriDist);
        if (foundDist?.name) {
          distName = foundDist.name;
          source = "kemendagri";
        }
      }
    } catch {
      // Fallback below
    }
  }

  // 2. Fallback to emsifa.com (handles 7-digit BPS district IDs via startsWith)
  if (!cityName || !distName) {
    try {
      const [eReg, eDist] = await Promise.allSettled([
        axios.get(`https://www.emsifa.com/api-wilayah-indonesia/api/regencies/${prov}.json`, { timeout: 5000 }),
        axios.get(`https://www.emsifa.com/api-wilayah-indonesia/api/districts/${bpsCity}.json`, { timeout: 5000 })
      ]);

      if (!cityName && eReg.status === "fulfilled" && Array.isArray(eReg.value.data)) {
        const foundCity = eReg.value.data.find((r: any) => r.id === bpsCity);
        if (foundCity?.name) cityName = foundCity.name;
      }
      if (!distName && eDist.status === "fulfilled" && Array.isArray(eDist.value.data)) {
        const list = eDist.value.data;
        const foundDist =
          list.find((d: any) => d.id === bpsDistPrefix || d.id.startsWith(bpsDistPrefix)) ||
          list[parseInt(dist, 10) - 1];
        if (foundDist?.name) {
          distName = foundDist.name;
          source = source === "kemendagri" || source === "kemendagri-offline" ? source : "emsifa";
        }
      }
    } catch {
      // Ignore fallback error
    }
  }

  res.json({
    provCode: prov,
    cityCode: city,
    distCode: dist,
    provName,
    cityName,
    distName,
    villages,
    source
  });
});

// Helper: TLS Certificate Inspection for a verified public hostname
function inspectTlsCert(hostname: string): Promise<{
  issuer: string;
  subject: string;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  authorized: boolean;
} | null> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, rejectUnauthorized: false, timeout: 4000 },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          socket.end();
          if (!cert || Object.keys(cert).length === 0) {
            resolve(null);
            return;
          }
          const validToDate = cert.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining =
            validToDate && !Number.isNaN(validToDate.getTime())
              ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;
          resolve({
            issuer: String(cert.issuer?.O || cert.issuer?.CN || "Unknown"),
            subject: String(cert.subject?.CN || hostname),
            validFrom: cert.valid_from || null,
            validTo: cert.valid_to || null,
            daysRemaining,
            authorized
          });
        } catch {
          socket.destroy();
          resolve(null);
        }
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(null);
    });
  });
}

// URL & Phishing Inspector (Redirect tracer + SSRF-safe hop validation + heuristics)
app.post("/api/osint/url-inspect", async (req, res) => {
  const rawInput = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!rawInput) {
    return res.status(400).json({ error: "URL target wajib diisi." });
  }

  const withScheme = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
  const safeInitial = sanitizeHttpUrl(withScheme);
  if (!safeInitial) {
    return res.status(400).json({ error: "Format URL tidak valid. Gunakan protokol HTTP atau HTTPS." });
  }

  const initialParsed = new URL(safeInitial);
  if (initialParsed.username || initialParsed.password) {
    return res.status(400).json({ error: "URL mengandung kredensial tersemat (@) yang tidak diizinkan." });
  }

  const hops: {
    step: number;
    url: string;
    host: string;
    resolvedIp: string | null;
    status: number;
    server: string | null;
    location: string | null;
  }[] = [];

  const visited = new Set<string>();
  let currentUrl = safeInitial;
  let finalHtmlTitle: string | null = null;
  let finalMetaDesc: string | null = null;
  let hasPasswordForm = false;
  let formCount = 0;
  let externalScripts: string[] = [];
  let blockedReason: string | null = null;

  for (let step = 1; step <= 10; step++) {
    if (visited.has(currentUrl)) {
      blockedReason = "Terdeteksi loop redirect berulang.";
      break;
    }
    visited.add(currentUrl);

    const parsed = new URL(currentUrl);
    if (parsed.username || parsed.password) {
      blockedReason = "Redirect menuju URL berkredensial (@) diblokir.";
      break;
    }

    let resolvedIp: string | null = null;
    if (net.isIP(parsed.hostname)) {
      if (isPrivateOrReservedIp(parsed.hostname)) {
        blockedReason = "Target mengarah ke alamat IP internal/privat (SSRF diblokir).";
        break;
      }
      resolvedIp = parsed.hostname;
    } else {
      resolvedIp = await resolvePublicDomain(parsed.hostname);
      if (!resolvedIp) {
        blockedReason = `Domain ${parsed.hostname} tidak dapat diresolusi atau mengarah ke IP privat.`;
        break;
      }
    }

    try {
      const response = await axios.get(currentUrl, {
        maxRedirects: 0,
        timeout: 5500,
        maxContentLength: 512 * 1024,
        maxBodyLength: 512 * 1024,
        validateStatus: () => true,
        responseType: "text",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; JST-URLInspector/1.0)"
        }
      });

      const locationRaw = typeof response.headers?.location === "string" ? response.headers.location : null;
      hops.push({
        step,
        url: currentUrl,
        host: parsed.hostname,
        resolvedIp,
        status: response.status,
        server: typeof response.headers?.server === "string" ? response.headers.server : null,
        location: locationRaw
      });

      if (response.status >= 300 && response.status < 400 && locationRaw) {
        try {
          const nextParsed = new URL(locationRaw, currentUrl);
          if (nextParsed.protocol !== "http:" && nextParsed.protocol !== "https:") {
            blockedReason = `Redirect ke protokol tidak didukung (${nextParsed.protocol}).`;
            break;
          }
          currentUrl = nextParsed.toString();
          continue;
        } catch {
          blockedReason = "Header redirect Location tidak valid.";
          break;
        }
      }

      const contentType = String(response.headers?.["content-type"] || "").toLowerCase();
      if (contentType.includes("text/html") && typeof response.data === "string") {
        const html = response.data.slice(0, 250_000);
        const titleMatch = html.match(/<title[^>]*>([^<]{1,180})<\/title>/i);
        if (titleMatch?.[1]) finalHtmlTitle = titleMatch[1].trim();

        const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,250})["']/i);
        if (descMatch?.[1]) finalMetaDesc = descMatch[1].trim();

        const forms = html.match(/<form\b/gi);
        formCount = forms ? forms.length : 0;
        hasPasswordForm = /<input[^>]+type=["']?password["']?/i.test(html);

        const scriptMatches = Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi));
        const extSet = new Set<string>();
        for (const m of scriptMatches) {
          try {
            const sUrl = new URL(m[1], currentUrl);
            if (sUrl.hostname !== parsed.hostname) {
              extSet.add(sUrl.hostname);
            }
          } catch {
            // ignore invalid script src
          }
        }
        externalScripts = Array.from(extSet).slice(0, 12);
      }
      break;
    } catch (err: any) {
      blockedReason = err?.code === "ECONNABORTED" ? "Koneksi timeout saat menghubungi target." : "Gagal menghubungi host target.";
      break;
    }
  }

  if (hops.length === 0 && blockedReason) {
    return res.status(400).json({ error: blockedReason });
  }

  const finalHop = hops[hops.length - 1];
  const finalParsed = new URL(finalHop ? finalHop.url : currentUrl);
  const finalHost = finalParsed.hostname.toLowerCase();

  const tlsInfo = finalParsed.protocol === "https:" ? await inspectTlsCert(finalHost) : null;

  // Risk & Phishing Heuristics
  const findings: { severity: "TINGGI" | "SEDANG" | "RENDAH"; label: string; detail: string }[] = [];
  let riskScore = 0;

  if (finalParsed.protocol !== "https:") {
    riskScore += 20;
    findings.push({
      severity: "SEDANG",
      label: "Koneksi Tanpa HTTPS",
      detail: "Tujuan akhir menggunakan HTTP tanpa enkripsi TLS."
    });
  } else if (tlsInfo && !tlsInfo.authorized) {
    riskScore += 25;
    findings.push({
      severity: "TINGGI",
      label: "Sertifikat TLS Tidak Terpercaya",
      detail: "Sertifikat SSL gagal validasi otoritas atau sudah kedaluwarsa."
    });
  } else if (tlsInfo && typeof tlsInfo.daysRemaining === "number" && tlsInfo.daysRemaining < 0) {
    riskScore += 25;
    findings.push({
      severity: "TINGGI",
      label: "Sertifikat SSL Kedaluwarsa",
      detail: `Sertifikat kedaluwarsa sejak ${Math.abs(tlsInfo.daysRemaining)} hari lalu.`
    });
  }

  if (net.isIP(finalHost)) {
    riskScore += 35;
    findings.push({
      severity: "TINGGI",
      label: "Hostname Berupa Alamat IP",
      detail: "Tautan mengarah langsung ke alamat IP tanpa nama domain resmi."
    });
  }

  if (finalHost.includes("xn--") || /[^\x00-\x7F]/.test(finalHost)) {
    riskScore += 30;
    findings.push({
      severity: "TINGGI",
      label: "Indikasi IDN Homograph / Punycode",
      detail: "Domain menggunakan karakter non-ASCII atau punycode (xn--) yang kerap dipakai untuk meniru domain asli."
    });
  }

  const dotCount = (finalHost.match(/\./g) || []).length;
  if (dotCount >= 4) {
    riskScore += 15;
    findings.push({
      severity: "SEDANG",
      label: "Subdomain Berlebihan",
      detail: `Struktur hostname memiliki ${dotCount + 1} level subdomain.`
    });
  }

  const riskyTlds = [".tk", ".ml", ".ga", ".cf", ".gq", ".zip", ".mov", ".top", ".click", ".xyz"];
  if (riskyTlds.some((tld) => finalHost.endsWith(tld))) {
    riskScore += 15;
    findings.push({
      severity: "SEDANG",
      label: "TLD Sering Disalahgunakan",
      detail: "Ekstensi domain termasuk kategori yang sering dipakai dalam kampanye phishing."
    });
  }

  const officialDomains: Record<string, string[]> = {
    bca: ["bca.co.id", "klikbca.com"],
    mandiri: ["bankmandiri.co.id", "mandiri.co.id"],
    bri: ["bri.co.id"],
    bni: ["bni.co.id"],
    dana: ["dana.id"],
    ovo: ["ovo.id"],
    gopay: ["gopay.co.id", "gojek.com"],
    shopee: ["shopee.co.id", "shopee.com"],
    tokopedia: ["tokopedia.com"],
    paypal: ["paypal.com"],
    google: ["google.com", "google.co.id", "accounts.google.com"],
    microsoft: ["microsoft.com", "live.com", "office.com"],
    whatsapp: ["whatsapp.com", "wa.me"],
    telegram: ["telegram.org", "t.me"],
    instagram: ["instagram.com"],
    facebook: ["facebook.com", "fb.com"],
    dukcapil: ["kemendagri.go.id"],
    pajak: ["pajak.go.id"]
  };

  for (const [brand, allowed] of Object.entries(officialDomains)) {
    const keywordRegex = new RegExp(`(^|[.-])${brand}([.-]|$)`, "i");
    const isOfficial = allowed.some((d) => finalHost === d || finalHost.endsWith(`.${d}`));
    if (keywordRegex.test(finalHost) && !isOfficial) {
      riskScore += 35;
      findings.push({
        severity: "TINGGI",
        label: `Indikasi Peniruan Brand (${brand.toUpperCase()})`,
        detail: `Hostname menyebut kata "${brand}" namun bukan milik domain resmi (${allowed.join(", ")}).`
      });
      break;
    }
  }

  if (hops.length >= 3) {
    riskScore += 10;
    findings.push({
      severity: "RENDAH",
      label: "Rantai Redirect Panjang",
      detail: `URL melewati ${hops.length} lompatan sebelum mencapai tujuan akhir.`
    });
  }

  if (hasPasswordForm && finalParsed.protocol !== "https:") {
    riskScore += 30;
    findings.push({
      severity: "TINGGI",
      label: "Form Password Tanpa Enkripsi",
      detail: "Halaman meminta input kata sandi di atas koneksi HTTP tidak terenkripsi."
    });
  } else if (hasPasswordForm && riskScore >= 20) {
    riskScore += 15;
    findings.push({
      severity: "SEDANG",
      label: "Form Login Terdeteksi pada Domain Berisiko",
      detail: "Halaman memiliki kolom input password yang perlu diverifikasi keasliannya."
    });
  }

  const threatIntel = analyzeUrlWithThreatDb(
    finalHost,
    hops.map((h) => h.host),
    externalScripts,
    getServerUrlThreatDb()
  );
  for (const tf of threatIntel.findings) {
    riskScore += tf.scoreDelta;
    findings.push({
      severity: tf.severity,
      label: tf.label,
      detail: tf.detail
    });
  }

  const clampedScore = Math.min(100, riskScore);
  const riskLevel = clampedScore >= 50 ? "RISIKO TINGGI" : clampedScore >= 20 ? "PERLU WASPADA" : "RENDAH / NORMAL";

  res.json({
    inputUrl: safeInitial,
    finalUrl: finalHop?.url || currentUrl,
    finalHost,
    registrableDomain: threatIntel.registrableDomain,
    resolvedIp: finalHop?.resolvedIp || null,
    redirectCount: Math.max(0, hops.length - 1),
    hops,
    tls: tlsInfo,
    page: {
      title: finalHtmlTitle,
      description: finalMetaDesc,
      formCount,
      hasPasswordForm,
      externalScripts
    },
    riskScore: clampedScore,
    riskLevel,
    findings,
    blockedReason
  });
});

// Helper: Exact BigInt division for wei / satoshi formatting
function formatUnits(rawBigIntStr: string, decimals: number, precision = 6): string {
  try {
    const val = BigInt(rawBigIntStr);
    const divisor = BigInt(10) ** BigInt(decimals);
    const whole = val / divisor;
    const rem = val % divisor;
    if (rem === BigInt(0)) return whole.toString();
    const frac = rem.toString().padStart(decimals, "0").slice(0, precision).replace(/0+$/, "");
    return frac ? `${whole.toString()}.${frac}` : whole.toString();
  } catch {
    return "0";
  }
}

// Crypto Wallet & Transaction Tracer (BTC, ETH, TRX, SOL)
app.post("/api/osint/crypto", async (req, res) => {
  const address = typeof req.body?.address === "string" ? req.body.address.trim() : "";
  const requestedChain = typeof req.body?.chain === "string" ? req.body.chain.toLowerCase() : "auto";

  if (!address) {
    return res.status(400).json({ error: "Alamat wallet wajib diisi." });
  }

  const isBtc = /^(1|3)[a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[ac-hj-np-z02-9]{11,71}$/.test(address);
  const isEth = /^0x[a-fA-F0-9]{40}$/.test(address);
  const isTrx = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
  const isSol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) && !isBtc && !isEth && !isTrx;

  let chain = requestedChain;
  if (chain === "auto") {
    if (isBtc) chain = "btc";
    else if (isEth) chain = "eth";
    else if (isTrx) chain = "trx";
    else if (isSol) chain = "sol";
    else {
      return res.status(400).json({ error: "Format alamat wallet tidak dikenali (mendukung BTC, ETH, TRX, SOL)." });
    }
  }

  try {
    if (chain === "btc") {
      if (!isBtc) return res.status(400).json({ error: "Format alamat Bitcoin tidak valid." });
      const [infoRes, txsRes] = await Promise.all([
        axios.get(`https://blockstream.info/api/address/${encodeURIComponent(address)}`, { timeout: 7000 }),
        axios.get(`https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`, { timeout: 7000 })
      ]);

      const stats = infoRes.data?.chain_stats || {};
      const mempool = infoRes.data?.mempool_stats || {};
      const funded = BigInt(stats.funded_txo_sum || 0) + BigInt(mempool.funded_txo_sum || 0);
      const spent = BigInt(stats.spent_txo_sum || 0) + BigInt(mempool.spent_txo_sum || 0);
      const balanceSat = funded - spent;

      const txs = Array.isArray(txsRes.data)
        ? txsRes.data.slice(0, 10).map((tx: any) => {
            const received = (tx.vout || [])
              .filter((v: any) => v.scriptpubkey_address === address)
              .reduce((acc: number, v: any) => acc + Number(v.value || 0), 0);
            const sent = (tx.vin || [])
              .filter((v: any) => v.prevout?.scriptpubkey_address === address)
              .reduce((acc: number, v: any) => acc + Number(v.prevout?.value || 0), 0);
            const netSat = received - sent;
            return {
              hash: tx.txid,
              timestamp: tx.status?.block_time ? new Date(tx.status.block_time * 1000).toISOString() : null,
              confirmed: Boolean(tx.status?.confirmed),
              direction: netSat >= 0 ? "IN" : "OUT",
              amount: `${formatUnits(String(Math.abs(netSat)), 8, 8)} BTC`,
              explorerUrl: `https://blockstream.info/tx/${tx.txid}`
            };
          })
        : [];

      return res.json({
        chain: "BTC",
        network: "Bitcoin Mainnet",
        address,
        walletType: address.startsWith("bc1") ? "SegWit (Bech32)" : address.startsWith("3") ? "P2SH Multisig/SegWit" : "Legacy (P2PKH)",
        balance: `${formatUnits(balanceSat.toString(), 8, 8)} BTC`,
        totalReceived: `${formatUnits(funded.toString(), 8, 8)} BTC`,
        totalSent: `${formatUnits(spent.toString(), 8, 8)} BTC`,
        txCount: Number(stats.tx_count || 0) + Number(mempool.tx_count || 0),
        tokens: [],
        recentTxs: txs,
        explorerUrl: `https://blockstream.info/address/${address}`
      });
    }

    if (chain === "eth") {
      if (!isEth) return res.status(400).json({ error: "Format alamat Ethereum (0x...) tidak valid." });

      const [blockscoutInfo, blockscoutTxs, rpcBal] = await Promise.allSettled([
        axios.get(`https://eth.blockscout.com/api/v2/addresses/${address}`, { timeout: 6500 }),
        axios.get(`https://eth.blockscout.com/api/v2/addresses/${address}/transactions`, { timeout: 6500 }),
        axios.post(
          "https://ethereum-rpc.publicnode.com",
          { jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] },
          { timeout: 5000 }
        )
      ]);

      const bsData = blockscoutInfo.status === "fulfilled" ? blockscoutInfo.value.data : null;
      const rpcWeiHex = rpcBal.status === "fulfilled" ? rpcBal.value.data?.result : null;
      const rawWei = bsData?.coin_balance || (rpcWeiHex ? BigInt(rpcWeiHex).toString() : "0");

      if (!bsData && !rpcWeiHex) {
        return res.status(502).json({ error: "Node Ethereum gagal merespons." });
      }

      const txItems =
        blockscoutTxs.status === "fulfilled" && Array.isArray(blockscoutTxs.value.data?.items)
          ? blockscoutTxs.value.data.items.slice(0, 10).map((tx: any) => ({
              hash: tx.hash,
              timestamp: tx.timestamp || null,
              confirmed: tx.status === "ok" || tx.result === "success",
              direction: tx.to?.hash?.toLowerCase() === address.toLowerCase() ? "IN" : "OUT",
              amount: `${formatUnits(String(tx.value || "0"), 18, 6)} ETH`,
              explorerUrl: `https://etherscan.io/tx/${tx.hash}`
            }))
          : [];

      return res.json({
        chain: "ETH",
        network: "Ethereum Mainnet",
        address,
        walletType: bsData?.is_contract ? `Smart Contract${bsData?.name ? ` (${bsData.name})` : ""}` : "EOA (User Wallet)",
        ensName: bsData?.ens_domain_name || null,
        balance: `${formatUnits(String(rawWei), 18, 6)} ETH`,
        totalReceived: null,
        totalSent: null,
        txCount: Number(bsData?.transactions_count || txItems.length || 0),
        tokens: [],
        recentTxs: txItems,
        explorerUrl: `https://etherscan.io/address/${address}`
      });
    }

    if (chain === "trx") {
      if (!isTrx) return res.status(400).json({ error: "Format alamat TRON (T...) tidak valid." });

      const [accRes, txRes] = await Promise.allSettled([
        axios.get(`https://apilist.tronscanapi.com/api/accountv2?address=${encodeURIComponent(address)}`, { timeout: 6500 }),
        axios.get(
          `https://apilist.tronscanapi.com/api/transaction?sort=-timestamp&count=true&limit=10&start=0&address=${encodeURIComponent(address)}`,
          { timeout: 6500 }
        )
      ]);

      if (accRes.status !== "fulfilled") {
        return res.status(502).json({ error: "API Tronscan sedang sibuk/tidak merespons." });
      }

      const acc = accRes.value.data || {};
      const trc20Tokens = Array.isArray(acc.trc20token_balances)
        ? acc.trc20token_balances.slice(0, 8).map((t: any) => ({
            symbol: t.tokenAbbr || "TOKEN",
            name: t.tokenName || "TRC20",
            balance: formatUnits(String(t.balance || "0"), Number(t.tokenDecimal || 6), 4)
          }))
        : [];

      const txs =
        txRes.status === "fulfilled" && Array.isArray(txRes.value.data?.data)
          ? txRes.value.data.data.slice(0, 10).map((tx: any) => ({
              hash: tx.hash,
              timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : null,
              confirmed: Boolean(tx.confirmed),
              direction: tx.toAddress === address ? "IN" : "OUT",
              amount: `${formatUnits(String(tx.amount || "0"), 6, 4)} ${tx.tokenInfo?.tokenAbbr || "TRX"}`,
              explorerUrl: `https://tronscan.org/#/transaction/${tx.hash}`
            }))
          : [];

      return res.json({
        chain: "TRX",
        network: "TRON Mainnet (TRC-20)",
        address,
        walletType: acc.accountType === 2 ? "Smart Contract" : "TRON Account",
        balance: `${formatUnits(String(acc.balance || 0), 6, 4)} TRX`,
        totalReceived: null,
        totalSent: null,
        txCount: Number(
          acc.totalTransactionCount ??
            (txRes.status === "fulfilled" ? txRes.value.data?.total ?? txs.length : txs.length)
        ),
        tokens: trc20Tokens,
        recentTxs: txs,
        explorerUrl: `https://tronscan.org/#/address/${address}`
      });
    }

    if (chain === "sol") {
      if (!isSol) return res.status(400).json({ error: "Format alamat Solana tidak valid." });

      const [balRes, sigRes, accInfoRes] = await Promise.all([
        axios.post(
          "https://api.mainnet-beta.solana.com",
          { jsonrpc: "2.0", id: 1, method: "getBalance", params: [address] },
          { timeout: 6500 }
        ),
        axios.post(
          "https://api.mainnet-beta.solana.com",
          { jsonrpc: "2.0", id: 2, method: "getSignaturesForAddress", params: [address, { limit: 10 }] },
          { timeout: 6500 }
        ),
        axios.post(
          "https://api.mainnet-beta.solana.com",
          { jsonrpc: "2.0", id: 3, method: "getAccountInfo", params: [address, { encoding: "base64" }] },
          { timeout: 6500 }
        )
      ]);

      const lamports = balRes.data?.result?.value ?? 0;
      const isExecutable = Boolean(accInfoRes.data?.result?.value?.executable);
      const sigList = Array.isArray(sigRes.data?.result) ? sigRes.data.result : [];

      const txs = sigList.map((s: any) => ({
        hash: s.signature,
        timestamp: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
        confirmed: s.err === null,
        direction: "TX",
        amount: s.err ? "FAILED" : "SUCCESS",
        explorerUrl: `https://solscan.io/tx/${s.signature}`
      }));

      return res.json({
        chain: "SOL",
        network: "Solana Mainnet-Beta",
        address,
        walletType: isExecutable ? "Program / Smart Contract" : "Solana Wallet",
        balance: `${formatUnits(String(lamports), 9, 6)} SOL`,
        totalReceived: null,
        totalSent: null,
        txCount: sigList.length,
        tokens: [],
        recentTxs: txs,
        explorerUrl: `https://solscan.io/account/${address}`
      });
    }

    return res.status(400).json({ error: "Jaringan blockchain tidak didukung." });
  } catch (err: any) {
    console.error("Crypto tracer error:", err?.message || err);
    return res.status(502).json({ error: "Gagal mengambil data blockchain publik (timeout atau rate limit)." });
  }
});

// HIBP Pwned Passwords k-Anonymity Range Proxy (receives ONLY 5-char SHA-1 prefix)
app.get("/api/osint/pwned-range/:prefix", async (req, res) => {
  const prefix = (req.params.prefix || "").trim().toUpperCase();
  if (!/^[A-F0-9]{5}$/.test(prefix)) {
    return res.status(400).json({ error: "Prefix SHA-1 harus tepat 5 karakter hex." });
  }

  try {
    const response = await axios.get(`https://api.pwnedpasswords.com/range/${prefix}`, {
      timeout: 6000,
      responseType: "text",
      headers: {
        "Add-Padding": "true",
        "User-Agent": "JST-OSINT-Suite"
      }
    });
    res.json({ prefix, rangeText: response.data });
  } catch {
    res.status(502).json({ error: "Gagal menghubungi database Pwned Passwords." });
  }
});

// ==================== BURNER EMAIL (MAIL.TM + MAIL.GW DUAL PROVIDER PROXY) ====================

const MAIL_PROVIDER_BASES: Record<"mail.tm" | "mail.gw", string> = {
  "mail.tm": "https://api.mail.tm",
  "mail.gw": "https://api.mail.gw"
};

function resolveMailProvider(raw?: unknown): { provider: "mail.tm" | "mail.gw"; baseUrl: string } {
  if (raw === "mail.gw") {
    return { provider: "mail.gw", baseUrl: MAIL_PROVIDER_BASES["mail.gw"] };
  }
  return { provider: "mail.tm", baseUrl: MAIL_PROVIDER_BASES["mail.tm"] };
}

function stripHtmlToPlainText(rawHtml: unknown): string {
  const joined = Array.isArray(rawHtml) ? rawHtml.join("\n") : typeof rawHtml === "string" ? rawHtml : "";
  return joined
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractOtpCandidates(subject: string, text: string): string[] {
  const combined = `${subject}\n${text}`;
  const matches: string[] = combined.match(/\b\d{4,8}\b/g) || [];
  const filtered = matches.filter((m) => !(m.length === 4 && (m.startsWith("19") || m.startsWith("20"))));
  return Array.from(new Set(filtered)).slice(0, 6);
}

async function fetchDomainsFromProvider(provider: "mail.tm" | "mail.gw") {
  const baseUrl = MAIL_PROVIDER_BASES[provider];
  const response = await axios.get(`${baseUrl}/domains`, {
    timeout: 11000,
    headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
  });
  const list = response.data?.["hydra:member"] ?? (Array.isArray(response.data) ? response.data : []);
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`No active domains from ${provider}`);
  }
  const active = list
    .filter((d: any) => d && d.domain && d.isActive !== false)
    .map((d: any) => ({
      id: `${provider}:${String(d.id || d.domain)}`,
      domain: String(d.domain),
      isActive: Boolean(d.isActive ?? true),
      provider
    }));
  if (active.length === 0) {
    throw new Error(`Empty active domains from ${provider}`);
  }
  return active;
}

app.get("/api/osint/burner-mail/domains", async (_req, res) => {
  try {
    const active = await Promise.any([
      fetchDomainsFromProvider("mail.tm"),
      fetchDomainsFromProvider("mail.gw")
    ]);
    res.json(active);
  } catch {
    res.status(502).json({ error: "Server layanan email sementara (Mail.tm & Mail.gw) sedang lambat atau tidak merespons." });
  }
});

app.post("/api/osint/burner-mail/create", async (req, res) => {
  const address = typeof req.body?.address === "string" ? req.body.address.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const { provider, baseUrl } = resolveMailProvider(req.body?.provider);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return res.status(400).json({ error: "Format alamat email burner tidak valid." });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: "Password mailbox harus 8-128 karakter." });
  }

  try {
    const accRes = await axios.post(
      `${baseUrl}/accounts`,
      { address, password },
      { timeout: 11000, headers: { "Content-Type": "application/json", Accept: "application/json" } }
    );
    const tokenRes = await axios.post(
      `${baseUrl}/token`,
      { address, password },
      { timeout: 11000, headers: { "Content-Type": "application/json", Accept: "application/json" } }
    );

    if (!tokenRes.data?.token) {
      return res.status(502).json({ error: "Mailbox dibuat, tetapi gagal mendapatkan token sesi." });
    }

    res.json({
      accountId: String(accRes.data?.id || tokenRes.data?.id || ""),
      address: String(accRes.data?.address || address),
      password,
      token: String(tokenRes.data.token),
      provider,
      createdAt: new Date().toISOString()
    });
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 422) {
      return res.status(422).json({ error: "Alamat email sudah digunakan atau domain tidak valid. Gunakan nama alias lain." });
    }
    if (status === 429) {
      return res.status(429).json({ error: "Terlalu banyak permintaan pembuatan email. Tunggu beberapa detik." });
    }
    return res.status(502).json({ error: `Gagal membuat burner mailbox di ${provider} (timeout atau gangguan jaringan).` });
  }
});

app.post("/api/osint/burner-mail/messages", async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const { baseUrl } = resolveMailProvider(req.body?.provider);
  if (!token || token.length < 20) {
    return res.status(400).json({ error: "Token sesi mailbox tidak valid." });
  }

  try {
    const response = await axios.get(`${baseUrl}/messages?page=1`, {
      timeout: 11000,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    const list = response.data?.["hydra:member"] ?? (Array.isArray(response.data) ? response.data : []);
    const messages = Array.isArray(list)
      ? list.map((m: any) => ({
          id: String(m.id || ""),
          fromAddress: String(m.from?.address || ""),
          fromName: String(m.from?.name || m.from?.address || "Unknown"),
          subject: String(m.subject || "(Tanpa Subjek)"),
          intro: String(m.intro || ""),
          seen: Boolean(m.seen),
          hasAttachments: Boolean(m.hasAttachments),
          createdAt: String(m.createdAt || "")
        }))
      : [];
    res.json(messages);
  } catch (err: any) {
    if (err?.response?.status === 401) {
      return res.status(401).json({ error: "Sesi mailbox sudah kedaluwarsa atau telah dihapus." });
    }
    res.status(502).json({ error: "Gagal menyinkronkan kotak masuk burner email." });
  }
});

app.post("/api/osint/burner-mail/message/:id", async (req, res) => {
  const msgId = String(req.params.id || "").trim();
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const { baseUrl } = resolveMailProvider(req.body?.provider);
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(msgId)) {
    return res.status(400).json({ error: "ID pesan tidak valid." });
  }
  if (!token || token.length < 20) {
    return res.status(400).json({ error: "Token sesi mailbox tidak valid." });
  }

  try {
    const response = await axios.get(`${baseUrl}/messages/${encodeURIComponent(msgId)}`, {
      timeout: 11000,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    const m = response.data || {};
    const subject = String(m.subject || "(Tanpa Subjek)");
    const plain =
      typeof m.text === "string" && m.text.trim()
        ? m.text.trim()
        : stripHtmlToPlainText(m.html);
    const toList = Array.isArray(m.to) ? m.to.map((t: any) => t?.address).filter(Boolean).join(", ") : "";

    res.json({
      id: String(m.id || msgId),
      fromAddress: String(m.from?.address || ""),
      fromName: String(m.from?.name || m.from?.address || "Unknown"),
      toAddress: toList,
      subject,
      text: plain || "(Isi pesan kosong)",
      createdAt: String(m.createdAt || ""),
      detectedCodes: extractOtpCandidates(subject, plain)
    });
  } catch {
    res.status(502).json({ error: "Gagal memuat detail pesan masuk." });
  }
});

app.post("/api/osint/burner-mail/burn", async (req, res) => {
  const accountId = typeof req.body?.accountId === "string" ? req.body.accountId.trim() : "";
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const { baseUrl } = resolveMailProvider(req.body?.provider);
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(accountId) || !token || token.length < 20) {
    return res.status(400).json({ error: "Parameter akun atau token tidak valid." });
  }

  try {
    await axios.delete(`${baseUrl}/accounts/${encodeURIComponent(accountId)}`, {
      timeout: 10000,
      headers: { Authorization: `Bearer ${token}` }
    });
    res.json({ burned: true });
  } catch {
    res.status(502).json({ error: "Gagal menghapus akun burner dari server email." });
  }
});

// Web & PDF Deep Dossier Crawler
app.post("/api/osint/web-dossier", async (req, res) => {
  const target = typeof req.body?.target === "string" ? req.body.target.trim() : "";
  if (!target) {
    return res.status(400).json({ error: "Target is required" });
  }
  const rawProfiles = Array.isArray(req.body?.profileUrls) ? req.body.profileUrls : [];
  const profileUrls = rawProfiles
    .filter(
      (p: any): p is { name: string; url: string } =>
        Boolean(p && typeof p.name === "string" && typeof p.url === "string" && isSafePublicHttpUrl(p.url))
    )
    .slice(0, 10);

  try {
    const result = await runWebDossierEngine(
      target,
      {
        fetchText: async (url, opts) => {
          if (!isSafePublicHttpUrl(url)) return null;
          try {
            const resp = await axios.get(url, {
              timeout: opts?.timeoutMs ?? 6000,
              maxRedirects: 4,
              responseType: "text",
              transformResponse: [(d) => (typeof d === "string" ? d : String(d ?? ""))],
              validateStatus: () => true,
              headers: opts?.headers || {}
            });
            const finalUrl =
              (resp.request?.res?.responseUrl as string) ||
              (typeof resp.config?.url === "string" ? resp.config.url : url);
            return {
              status: resp.status,
              finalUrl,
              text: typeof resp.data === "string" ? resp.data.slice(0, 350_000) : "",
              contentType: String(resp.headers?.["content-type"] || "")
            };
          } catch {
            return null;
          }
        },
        fetchBinary: async (url, opts) => {
          if (!isSafePublicHttpUrl(url)) return null;
          try {
            const resp = await axios.get(url, {
              timeout: opts?.timeoutMs ?? 8000,
              maxRedirects: 4,
              maxContentLength: opts?.maxBytes ?? 3 * 1024 * 1024,
              responseType: "arraybuffer",
              validateStatus: () => true,
              headers: opts?.headers || {}
            });
            const finalUrl =
              (resp.request?.res?.responseUrl as string) ||
              (typeof resp.config?.url === "string" ? resp.config.url : url);
            return {
              status: resp.status,
              finalUrl,
              data: new Uint8Array(resp.data),
              contentType: String(resp.headers?.["content-type"] || "")
            };
          } catch {
            return null;
          }
        },
        inflate: async (compressed) => {
          try {
            const out = zlib.inflateSync(compressed);
            return new Uint8Array(out);
          } catch {
            try {
              const outRaw = zlib.inflateRawSync(compressed);
              return new Uint8Array(outRaw);
            } catch {
              return null;
            }
          }
        },
        pdfFallbackExtractor: async (bytes) => {
          try {
            const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
            const task = pdfjs.getDocument({
              data: new Uint8Array(bytes),
              useSystemFonts: true,
              verbosity: 0
            });
            const doc = await task.promise;
            const meta = await doc.getMetadata().catch(() => null);
            const info = (meta?.info || {}) as Record<string, unknown>;
            const pages = Math.min(doc.numPages, 20);
            const parts: string[] = [];
            for (let i = 1; i <= pages; i++) {
              const p = await doc.getPage(i);
              const c = await p.getTextContent();
              const txt = c.items.map((it: any) => (typeof it?.str === "string" ? it.str : "")).join(" ").trim();
              if (txt) parts.push(txt);
            }
            const pageCount = doc.numPages;
            await doc.cleanup().catch(() => undefined);
            await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
            return {
              text: parts.join(" ").replace(/\s+/g, " ").trim(),
              pageCount,
              title: typeof info.Title === "string" ? info.Title : undefined,
              author: typeof info.Author === "string" ? info.Author : undefined,
              creator: typeof info.Creator === "string" ? info.Creator : undefined,
              producer: typeof info.Producer === "string" ? info.Producer : undefined
            };
          } catch {
            return null;
          }
        }
      },
      { profileUrls }
    );
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "WEB_DOSSIER_FAILED" });
  }
});

// Safe CORS-free PDF Download Proxy
app.get("/api/osint/download-pdf", async (req, res) => {
  const url = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  const rawName = typeof req.query?.name === "string" ? req.query.name.trim() : "dokumen.pdf";
  if (!url || !isSafePublicHttpUrl(url)) {
    return res.status(400).json({ error: "INVALID_PDF_URL" });
  }

  try {
    const parsed = new URL(url);
    const publicIp = await resolvePublicDomain(parsed.hostname);
    if (!publicIp || isPrivateOrReservedIp(publicIp)) {
      return res.status(403).json({ error: "BLOCKED_PRIVATE_HOST" });
    }

    const resp = await axios.get(url, {
      timeout: 15000,
      maxRedirects: 5,
      maxContentLength: 15 * 1024 * 1024,
      responseType: "arraybuffer",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
        Accept: "application/pdf,*/*"
      }
    });

    const buf = Buffer.from(resp.data);
    const safeFilename =
      rawName.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "dokumen";
    const finalFilename = safeFilename.toLowerCase().endsWith(".pdf") ? safeFilename : `${safeFilename}.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${finalFilename}"`);
    res.send(buf);
  } catch {
    res.status(502).json({ error: "PDF_DOWNLOAD_FAILED" });
  }
});

// ==========================================
// GOOGLE DRIVE FULL PROJECT ZIP EXPORT API
// ==========================================
interface ProjectZipEntry {
  relPath: string;
  absPath: string;
  sizeBytes: number;
}

const ZIP_EXCLUDED_NAMES = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".aistudio",
  ".wwebjs_auth",
  ".wwebjs_cache",
  ".gradle",
  ".DS_Store",
  ".telegram_token"
]);

const ZIP_EXCLUDED_REL_PREFIXES = [
  "android/app/build",
  "android/.gradle",
  "android/build",
  "android/app/src/main/assets/public"
];

function collectProjectZipEntries(rootDir: string): ProjectZipEntry[] {
  const results: ProjectZipEntry[] = [];

  function walk(currentDir: string, relPrefix: string) {
    const dirents = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const dirent of dirents) {
      if (dirent.isSymbolicLink()) continue;
      const name = dirent.name;
      if (ZIP_EXCLUDED_NAMES.has(name)) continue;

      const relPath = relPrefix ? `${relPrefix}/${name}` : name;
      if (ZIP_EXCLUDED_REL_PREFIXES.some((p) => relPath === p || relPath.startsWith(`${p}/`))) {
        continue;
      }

      if (dirent.isDirectory()) {
        walk(path.join(currentDir, name), relPath);
        continue;
      }

      if (!dirent.isFile()) continue;

      // Exclude sensitive local .env files while keeping .env.example
      if (name === ".env" || (name.startsWith(".env.") && name !== ".env.example")) continue;
      if (name.endsWith(".log")) continue;
      if (!relPrefix && (name.endsWith(".zip") || name.endsWith(".tar.gz"))) continue;

      const absPath = path.join(currentDir, name);
      const stat = fs.statSync(absPath);
      results.push({
        relPath,
        absPath,
        sizeBytes: stat.size
      });
    }
  }

  walk(rootDir, "");
  results.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return results;
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 10 ? token : null;
}

app.get("/api/drive/manifest", (_req, res) => {
  try {
    const entries = collectProjectZipEntries(process.cwd());
    const totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);
    const databases = entries
      .filter((e) => e.relPath.startsWith("public/assets/db/"))
      .map((e) => ({
        name: path.basename(e.relPath),
        path: e.relPath,
        sizeBytes: e.sizeBytes
      }));

    const breakdown: Record<string, number> = {
      src: 0,
      api: 0,
      public: 0,
      android: 0,
      other: 0
    };
    for (const e of entries) {
      if (e.relPath.startsWith("src/")) breakdown.src += 1;
      else if (e.relPath.startsWith("api/")) breakdown.api += 1;
      else if (e.relPath.startsWith("public/")) breakdown.public += 1;
      else if (e.relPath.startsWith("android/")) breakdown.android += 1;
      else breakdown.other += 1;
    }

    res.json({
      totalFiles: entries.length,
      totalBytes,
      databases,
      breakdown
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "MANIFEST_FAILED" });
  }
});

app.get("/api/drive/files", async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  try {
    const resp = await axios.get("https://www.googleapis.com/drive/v3/files", {
      params: {
        q: "mimeType='application/zip' and trashed=false",
        fields: "files(id,name,size,createdTime,webViewLink,webContentLink)",
        orderBy: "createdTime desc",
        pageSize: 20
      },
      headers: {
        Authorization: `Bearer ${token}`
      },
      timeout: 15000,
      validateStatus: () => true
    });

    if (resp.status === 401 || resp.status === 403) {
      return res.status(resp.status).json({
        error: "DRIVE_AUTH_INVALID",
        detail: resp.data?.error?.message || "Token Google Drive tidak valid atau kedaluwarsa."
      });
    }
    if (resp.status >= 400) {
      return res.status(resp.status).json({
        error: "DRIVE_LIST_FAILED",
        detail: resp.data?.error?.message || "Gagal membaca daftar file Google Drive."
      });
    }

    res.json({ files: Array.isArray(resp.data?.files) ? resp.data.files : [] });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "DRIVE_LIST_ERROR" });
  }
});

app.post("/api/drive/push-zip", async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  try {
    const aboutRes = await axios.get("https://www.googleapis.com/drive/v3/about", {
      params: { fields: "user(displayName,emailAddress)" },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
      validateStatus: () => true
    });

    if (aboutRes.status === 401 || aboutRes.status === 403) {
      return res.status(aboutRes.status).json({
        error: "DRIVE_AUTH_INVALID",
        detail: aboutRes.data?.error?.message || "Sesi Google Drive tidak valid atau izin belum diberikan."
      });
    }
    if (aboutRes.status >= 400) {
      return res.status(502).json({
        error: "DRIVE_VERIFY_FAILED",
        detail: aboutRes.data?.error?.message || "Gagal memverifikasi akun Google Drive."
      });
    }

    const rawRequestedName = typeof req.body?.fileName === "string" ? req.body.fileName.trim() : "";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const sanitizedBase = rawRequestedName
      .replace(/\.zip$/i, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80);
    const finalZipName = `${sanitizedBase || `jst-osint-full-backup-${stamp}`}.zip`;

    const entries = collectProjectZipEntries(process.cwd());
    const rawBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);
    const databases = entries
      .filter((e) => e.relPath.startsWith("public/assets/db/"))
      .map((e) => ({
        name: path.basename(e.relPath),
        path: e.relPath,
        sizeBytes: e.sizeBytes
      }));

    const zip = new JSZip();
    for (const entry of entries) {
      zip.file(entry.relPath, fs.readFileSync(entry.absPath));
    }

    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 }
    });

    const boundary = `jst_drive_boundary_${crypto.randomBytes(12).toString("hex")}`;
    const metadataJson = JSON.stringify({
      name: finalZipName,
      mimeType: "application/zip",
      description: `JST-OSINT V.1 Full Project & Offline Databases (${entries.length} files, ${databases.length} DB files)`
    });

    const headerPart = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataJson}\r\n--${boundary}\r\nContent-Type: application/zip\r\n\r\n`,
      "utf-8"
    );
    const footerPart = Buffer.from(`\r\n--${boundary}--\r\n`, "utf-8");
    const multipartBody = Buffer.concat([headerPart, zipBuffer, footerPart]);

    const uploadRes = await axios.post(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,mimeType,webViewLink,webContentLink,createdTime",
      multipartBody,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
          "Content-Length": String(multipartBody.length)
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 120000,
        validateStatus: () => true
      }
    );

    if (uploadRes.status >= 400) {
      return res.status(uploadRes.status).json({
        error: "DRIVE_UPLOAD_FAILED",
        detail: uploadRes.data?.error?.message || "Gagal mengunggah arsip ZIP ke Google Drive."
      });
    }

    res.json({
      ok: true,
      file: uploadRes.data,
      driveUser: aboutRes.data?.user || null,
      stats: {
        totalFiles: entries.length,
        databasesCount: databases.length,
        databases,
        rawBytes,
        zipBytes: zipBuffer.length
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "DRIVE_PUSH_FAILED" });
  }
});

// ==========================================
// DIRECT GITHUB REPO PUSH API (GIT DATA API)
// ==========================================
function parseGitHubRepoInputs(body: any): {
  owner: string;
  repo: string;
  branch: string;
  error?: string;
} {
  let owner = typeof body?.owner === "string" ? body.owner.trim() : "";
  let repo = typeof body?.repo === "string" ? body.repo.trim() : "";
  const repoSlug = typeof body?.repoSlug === "string" ? body.repoSlug.trim() : "";
  if (repoSlug && repoSlug.includes("/")) {
    const [o, r] = repoSlug.split("/", 2);
    owner = owner || o.trim();
    repo = repo || r.trim();
  }
  repo = repo.replace(/\.git$/i, "");
  const branch = (typeof body?.branch === "string" ? body.branch.trim() : "") || "main";

  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) {
    return { owner, repo, branch, error: "Format owner/repo GitHub tidak valid (contoh: ZeeXD404/osin4t)." };
  }
  if (!/^[A-Za-z0-9_./-]{1,100}$/.test(branch) || branch.includes("..") || branch.startsWith("/") || branch.endsWith("/")) {
    return { owner, repo, branch, error: "Nama branch GitHub tidak valid." };
  }
  return { owner, repo, branch };
}

function ghHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "JST-OSINT-Sync/1.0"
  };
}

app.post("/api/github/verify", async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Token GitHub (PAT) wajib diisi." });
  }
  const parsed = parseGitHubRepoInputs(req.body);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  try {
    const [userRes, repoRes] = await Promise.all([
      axios.get("https://api.github.com/user", {
        headers: ghHeaders(token),
        timeout: 10000,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, {
        headers: ghHeaders(token),
        timeout: 10000,
        validateStatus: () => true
      })
    ]);

    if (userRes.status === 401) {
      return res.status(401).json({ error: "Token GitHub tidak valid atau sudah kedaluwarsa." });
    }
    if (repoRes.status === 404) {
      return res.status(404).json({
        error: `Repository ${parsed.owner}/${parsed.repo} tidak ditemukan atau token tidak memiliki akses ke repo tersebut.`
      });
    }
    if (repoRes.status >= 400) {
      return res.status(repoRes.status).json({
        error: repoRes.data?.message || "Gagal memeriksa repository GitHub."
      });
    }

    const canPush = Boolean(repoRes.data?.permissions?.push || repoRes.data?.permissions?.admin);
    const scopesHeader = String(userRes.headers?.["x-oauth-scopes"] || "");

    res.json({
      ok: true,
      login: userRes.data?.login || parsed.owner,
      repo: repoRes.data?.full_name || `${parsed.owner}/${parsed.repo}`,
      defaultBranch: repoRes.data?.default_branch || "main",
      isPrivate: Boolean(repoRes.data?.private),
      canPush,
      oauthScopes: scopesHeader
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Gagal terhubung ke GitHub API." });
  }
});

app.post("/api/github/push", async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Token GitHub (PAT) wajib diisi." });
  }

  const parsed = parseGitHubRepoInputs(req.body);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { owner, repo, branch } = parsed;
  const includeWorkflows = req.body?.includeWorkflows !== false;
  const offset = Math.max(0, Number(req.body?.offset || 0) || 0);
  const limit = Math.max(0, Number(req.body?.limit || 0) || 0);
  const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";

  try {
    const headers = ghHeaders(token);
    const repoRes = await axios.get(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      timeout: 10000,
      validateStatus: () => true
    });

    if (repoRes.status === 401) {
      return res.status(401).json({ error: "Token GitHub tidak valid atau sudah kedaluwarsa." });
    }
    if (repoRes.status === 404) {
      return res.status(404).json({
        error: `Repository ${owner}/${repo} tidak ditemukan atau token tidak diberi izin akses.`
      });
    }
    if (repoRes.status >= 400) {
      return res.status(repoRes.status).json({ error: repoRes.data?.message || "Gagal mengakses repository." });
    }
    if (!repoRes.data?.permissions?.push && !repoRes.data?.permissions?.admin) {
      return res.status(403).json({
        error: `Token Anda tidak memiliki izin Write/Push ke ${owner}/${repo}. Pastikan scope Contents: Read & write (atau repo) aktif.`
      });
    }

    // Resolve branch HEAD commit (initialize README if repo is completely empty)
    let refRes = await axios.get(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, {
      headers,
      timeout: 10000,
      validateStatus: () => true
    });

    if (refRes.status === 409) {
      const initRes = await axios.put(
        `https://api.github.com/repos/${owner}/${repo}/contents/README.md`,
        {
          message: "Initial commit",
          content: Buffer.from(`# ${repo}\n`, "utf-8").toString("base64"),
          branch
        },
        { headers, timeout: 10000, validateStatus: () => true }
      );
      if (initRes.status >= 400) {
        return res.status(initRes.status).json({
          error: initRes.data?.message || "Repository kosong dan gagal diinisialisasi otomatis."
        });
      }
      refRes = await axios.get(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, {
        headers,
        timeout: 10000,
        validateStatus: () => true
      });
    }

    if (refRes.status === 404) {
      return res.status(404).json({
        error: `Branch "${branch}" belum ada di ${owner}/${repo} (default branch: ${repoRes.data?.default_branch || "main"}).`
      });
    }
    if (refRes.status >= 400) {
      return res.status(refRes.status).json({ error: refRes.data?.message || "Gagal membaca ref branch GitHub." });
    }

    const latestCommitSha: string = refRes.data?.object?.sha;
    const commitRes = await axios.get(
      `https://api.github.com/repos/${owner}/${repo}/git/commits/${latestCommitSha}`,
      { headers, timeout: 10000, validateStatus: () => true }
    );
    if (commitRes.status >= 400 || !commitRes.data?.tree?.sha) {
      return res.status(502).json({ error: "Gagal membaca base tree commit dari GitHub." });
    }
    const baseTreeSha: string = commitRes.data.tree.sha;

    const allEntries = collectProjectZipEntries(process.cwd()).filter((entry) =>
      includeWorkflows ? true : !entry.relPath.startsWith(".github/workflows/")
    );

    if (offset >= allEntries.length) {
      return res.status(400).json({ error: "Seluruh batch file sudah selesai dipush." });
    }

    const targetEntries = limit > 0 ? allEntries.slice(offset, offset + limit) : allEntries;
    const treeItems: Array<{ path: string; mode: "100644" | "100755"; type: "blob"; sha: string }> = [];

    const concurrency = 6;
    for (let i = 0; i < targetEntries.length; i += concurrency) {
      const slice = targetEntries.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        slice.map(async (entry) => {
          const contentBase64 = fs.readFileSync(entry.absPath).toString("base64");
          const blobRes = await axios.post(
            `https://api.github.com/repos/${owner}/${repo}/git/blobs`,
            { content: contentBase64, encoding: "base64" },
            { headers, maxBodyLength: Infinity, timeout: 30000, validateStatus: () => true }
          );
          if (blobRes.status >= 400 || !blobRes.data?.sha) {
            throw new Error(`Gagal upload blob ${entry.relPath}: ${blobRes.data?.message || blobRes.status}`);
          }
          const isExec = entry.relPath === "android/gradlew" || (fs.statSync(entry.absPath).mode & 0o111) !== 0;
          return {
            path: entry.relPath,
            mode: (isExec ? "100755" : "100644") as "100644" | "100755",
            type: "blob" as const,
            sha: String(blobRes.data.sha)
          };
        })
      );
      treeItems.push(...batchResults);
    }

    const treeRes = await axios.post(
      `https://api.github.com/repos/${owner}/${repo}/git/trees`,
      { base_tree: baseTreeSha, tree: treeItems },
      { headers, maxBodyLength: Infinity, timeout: 30000, validateStatus: () => true }
    );
    if (treeRes.status >= 400 || !treeRes.data?.sha) {
      return res.status(treeRes.status >= 400 ? treeRes.status : 502).json({
        error: treeRes.data?.message || "Gagal membuat Git tree di GitHub."
      });
    }

    const commitMessage =
      rawMessage ||
      (limit > 0
        ? `Sync JST-OSINT V.1 (${offset + 1}-${offset + targetEntries.length}/${allEntries.length})`
        : `Sync JST-OSINT V.1 full project (${targetEntries.length} files & offline DBs)`);

    const newCommitRes = await axios.post(
      `https://api.github.com/repos/${owner}/${repo}/git/commits`,
      {
        message: commitMessage,
        tree: treeRes.data.sha,
        parents: [latestCommitSha]
      },
      { headers, timeout: 15000, validateStatus: () => true }
    );
    if (newCommitRes.status >= 400 || !newCommitRes.data?.sha) {
      return res.status(newCommitRes.status >= 400 ? newCommitRes.status : 502).json({
        error: newCommitRes.data?.message || "Gagal membuat commit baru di GitHub."
      });
    }

    const updateRefRes = await axios.patch(
      `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
      { sha: newCommitRes.data.sha, force: false },
      { headers, timeout: 15000, validateStatus: () => true }
    );

    if (updateRefRes.status >= 400) {
      const ghMsg = String(updateRefRes.data?.message || "");
      if (ghMsg.toLowerCase().includes("workflow")) {
        return res.status(403).json({
          code: "WORKFLOW_SCOPE_REQUIRED",
          error:
            "GitHub menolak karena token PAT Anda belum memiliki izin 'workflow' untuk file .github/workflows/android.yml. Centang izin 'workflow' pada token Anda, atau matikan opsi 'Sertakan .github/workflows' di bawah lalu push ulang."
        });
      }
      if (ghMsg.toLowerCase().includes("secret") || ghMsg.toLowerCase().includes("push protection")) {
        return res.status(422).json({
          code: "SECRET_SCANNING_BLOCKED",
          error: `GitHub Push Protection mendeteksi pola rahasia/token dalam file: ${ghMsg}`
        });
      }
      return res.status(updateRefRes.status).json({
        error: ghMsg || "Gagal memperbarui branch HEAD di GitHub."
      });
    }

    const nextOffset = offset + targetEntries.length;
    res.json({
      ok: true,
      commitSha: newCommitRes.data.sha,
      commitUrl: `https://github.com/${owner}/${repo}/commit/${newCommitRes.data.sha}`,
      repoUrl: `https://github.com/${owner}/${repo}`,
      pushedCount: targetEntries.length,
      offset,
      nextOffset,
      totalAvailable: allEntries.length,
      remaining: Math.max(0, allEntries.length - nextOffset)
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "GITHUB_PUSH_FAILED" });
  }
});

async function startServer() {
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await import("vite");
    const viteServer = await vite.createServer({
      server: {
        middlewareMode: true,
        hmr: false
      },
      appType: "spa"
    });
    app.use(viteServer.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use((req, res, next) => {
      if (req.path === "/server.cjs" || req.path.endsWith(".map")) {
        return res.status(404).end();
      }
      next();
    });
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
