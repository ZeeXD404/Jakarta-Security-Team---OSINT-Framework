import React, { useState, useMemo, useRef } from "react";
import { scanUsername, scanWebDossier, downloadPdfDocument, downloadExportFile } from "../services/osintService";
import { UsernameScanResult, WebDossierResult } from "../types";
import {
  Search,
  Loader2,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Download,
  Filter,
  Globe,
  Mail,
  Link2,
  AtSign,
  FileText,
  Phone
} from "lucide-react";

const CATEGORIES = [
  "SEMUA",
  "DITEMUKAN",
  "TERBATAS",
  "Social",
  "Developer",
  "Security",
  "Media",
  "Community",
  "Commerce"
] as const;

const SCAN_BATCHES: { label: string; categories: string[] }[] = [
  { label: "Social", categories: ["Social"] },
  { label: "Developer", categories: ["Developer"] },
  { label: "Security", categories: ["Security"] },
  { label: "Media", categories: ["Media"] },
  { label: "Community", categories: ["Community"] },
  { label: "Commerce", categories: ["Commerce"] }
];

function buildPreviewVariants(raw: string, mode: "standard" | "deep"): string[] {
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (!/\s/.test(normalized)) {
    const clean = normalized.replace(/^@+/, "");
    if (!clean || mode !== "deep" || !/[._-]/.test(clean)) return [];
    const parts = clean.toLowerCase().split(/[._-]+/).filter(Boolean);
    if (parts.length < 2) return [];
    return Array.from(
      new Set([
        clean,
        parts.join(""),
        parts.join("."),
        parts.join("_"),
        parts.join("-")
      ].filter((s) => s.length >= 2))
    );
  }
  const tokens = normalized
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const base = [normalized, tokens.join("."), tokens.join("_"), tokens.join("")];
  if (mode === "deep") {
    base.push(tokens.join("-"));
  }
  return Array.from(new Set(base.filter((s) => s.length >= 2)));
}

function getGoogleSitePivot(siteName: string, query: string): string {
  const domainMap: Record<string, string> = {
    Instagram: "instagram.com",
    Facebook: "facebook.com",
    TikTok: "tiktok.com",
    "Twitter (X)": "x.com",
    LinkedIn: "linkedin.com",
    GitHub: "github.com",
    YouTube: "youtube.com",
    Threads: "threads.net"
  };
  const domain = domainMap[siteName];
  const q = domain ? `site:${domain} "${query}"` : `"${siteName}" "${query}"`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

function formatProofLabel(proofLevel?: string): string {
  switch (proofLevel) {
    case "API_CONFIRMED":
      return "API Terverifikasi";
    case "MARKER_VERIFIED":
      return "Marker Profil";
    case "HTML_MATCH":
      return "Kecocokan HTML";
    case "STATUS_STRICT":
      return "Status Ketat";
    case "LOGIN_WALL":
      return "Login Wall";
    default:
      return "Terdeteksi";
  }
}

export default function UsernameSearch() {
  const [username, setUsername] = useState("");
  const [scanMode, setScanMode] = useState<"standard" | "deep">("standard");
  const [searchedTarget, setSearchedTarget] = useState("");
  const [results, setResults] = useState<UsernameScanResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("SEMUA");
  const [searchFilter, setSearchFilter] = useState("");
  const [dossier, setDossier] = useState<WebDossierResult | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [downloadingPdfUrl, setDownloadingPdfUrl] = useState<string | null>(null);
  const [pdfDownloadFallback, setPdfDownloadFallback] = useState<{ url: string; title: string } | null>(null);
  const activeRunIdRef = useRef(0);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = username.trim().replace(/\s+/g, " ");
    if (!clean) return;

    const runId = ++activeRunIdRef.current;
    setLoading(true);
    setError("");
    setPartialWarning(null);
    setResults([]);
    setDossier(null);
    setDossierLoading(false);
    setSearchedTarget(clean);
    setActiveFilter("SEMUA");
    setSearchFilter("");

    const failedBatches: string[] = [];
    let receivedCount = 0;
    const collectedProfileUrls: { name: string; url: string }[] = [];

    try {
      for (let i = 0; i < SCAN_BATCHES.length; i++) {
        if (activeRunIdRef.current !== runId) return;
        const batch = SCAN_BATCHES[i];
        setBatchProgress(`Batch ${i + 1}/${SCAN_BATCHES.length}: Memindai kategori ${batch.label}...`);

        try {
          const batchData = await scanUsername(clean, {
            mode: scanMode,
            categories: batch.categories
          });
          if (activeRunIdRef.current !== runId) return;

          if (Array.isArray(batchData) && batchData.length > 0) {
            receivedCount += batchData.length;
            for (const item of batchData) {
              if (item?.exists && item.url && item.name) {
                collectedProfileUrls.push({ name: item.name, url: item.url });
              }
            }
            setResults((prev) => {
              const existingNames = new Set(prev.map((r) => r.name));
              const fresh: UsernameScanResult[] = [];
              for (const item of batchData) {
                if (!item || !item.name || existingNames.has(item.name)) continue;
                existingNames.add(item.name);
                fresh.push(item);
              }
              return [...prev, ...fresh].sort((a, b) => {
                if (a.exists !== b.exists) return a.exists ? -1 : 1;
                if (Boolean(a.blocked) !== Boolean(b.blocked)) return a.blocked ? -1 : 1;
                return (b.confidence ?? 0) - (a.confidence ?? 0);
              });
            });
          } else {
            failedBatches.push(batch.label);
          }
        } catch {
          if (activeRunIdRef.current !== runId) return;
          failedBatches.push(batch.label);
        }
      }

      if (activeRunIdRef.current === runId) {
        if (receivedCount === 0 && failedBatches.length === SCAN_BATCHES.length) {
          setError("Gagal menghubungi layanan pemindaian username. Periksa koneksi jaringan Anda lalu coba lagi.");
        } else if (failedBatches.length > 0) {
          setPartialWarning(
            `Sebagian batch tidak merespons tepat waktu (${failedBatches.join(", ")}). Hasil kategori lain tetap ditampilkan.`
          );
        }

        // Deep Web & PDF Document Crawl
        setDossierLoading(true);
        setBatchProgress("Menarik halaman web, dokumen PDF & ekstraksi kontak target...");
        try {
          const dossierRes = await scanWebDossier(clean, collectedProfileUrls.slice(0, 8));
          if (activeRunIdRef.current === runId) {
            setDossier(dossierRes);
          }
        } catch {
          // Keep platform results even if web dossier fails
        } finally {
          if (activeRunIdRef.current === runId) {
            setDossierLoading(false);
          }
        }
      }
    } finally {
      if (activeRunIdRef.current === runId) {
        setLoading(false);
        setBatchProgress(null);
      }
    }
  };

  const handleDownloadPdf = async (url: string, title: string) => {
    setDownloadingPdfUrl(url);
    setPdfDownloadFallback(null);
    try {
      await downloadPdfDocument(url, title);
    } catch {
      setPdfDownloadFallback({ url, title });
    } finally {
      setDownloadingPdfUrl(null);
    }
  };

  const handleDownloadAllPdfs = async () => {
    if (!dossier?.discoveredPdfs?.length) return;
    for (const doc of dossier.discoveredPdfs.slice(0, 5)) {
      await handleDownloadPdf(doc.url, doc.title);
    }
  };

  const variants = useMemo(
    () => (searchedTarget ? buildPreviewVariants(searchedTarget, scanMode) : []),
    [searchedTarget, scanMode]
  );

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (activeFilter === "DITEMUKAN" && !r.exists) return false;
      if (activeFilter === "TERBATAS" && !r.blocked) return false;
      if (
        activeFilter !== "SEMUA" &&
        activeFilter !== "DITEMUKAN" &&
        activeFilter !== "TERBATAS" &&
        r.category !== activeFilter
      ) {
        return false;
      }
      if (searchFilter.trim()) {
        const q = searchFilter.toLowerCase();
        return (
          r.name.toLowerCase().includes(q) ||
          (r.matchedHandle && r.matchedHandle.toLowerCase().includes(q)) ||
          (r.title && r.title.toLowerCase().includes(q)) ||
          (r.bio && r.bio.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [results, activeFilter, searchFilter]);

  const foundCount = useMemo(() => results.filter((r) => r.exists).length, [results]);
  const blockedCount = useMemo(() => results.filter((r) => r.blocked).length, [results]);

  const aggregatedPivots = useMemo(() => {
    const emails = new Set<string>();
    const urls = new Set<string>();
    const handles = new Set<string>();
    for (const r of results) {
      if (!r?.exists || !r.pivots) continue;
      (r.pivots.emails || []).forEach((m) => emails.add(m));
      (r.pivots.urls || []).forEach((u) => urls.add(u));
      (r.pivots.handles || []).forEach((h) => handles.add(h));
    }
    return {
      emails: Array.from(emails).slice(0, 10),
      urls: Array.from(urls).slice(0, 12),
      handles: Array.from(handles).slice(0, 10)
    };
  }, [results]);

  const handleExportJson = () => {
    downloadExportFile(
      `jst-osint-username-${searchedTarget || username.trim()}.json`,
      JSON.stringify(
        {
          target: searchedTarget || username.trim(),
          mode: scanMode,
          variantsTested: variants,
          timestamp: new Date().toISOString(),
          foundCount,
          blockedCount,
          totalChecked: results.length,
          aggregatedPivots,
          webDossier: dossier,
          results
        },
        null,
        2
      ),
      "application/json"
    );
  };

  const handleExportCsv = () => {
    const header =
      "Platform,Category,MatchedHandle,Exists,Confidence,ProofLevel,LoginWall_Blocked,HTTP_Status,Latency_ms,URL,Title,Note\n";
    const rows = results
      .map((r) => {
        const escape = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        return [
          escape(r.name),
          escape(r.category),
          escape(r.matchedHandle),
          r.exists,
          r.confidence ?? "",
          escape(r.proofLevel),
          Boolean(r.blocked),
          r.status ?? "",
          r.latencyMs ?? "",
          escape(r.url),
          escape(r.title),
          escape(r.note)
        ].join(",");
      })
      .join("\n");
    downloadExportFile(
      `jst-osint-username-${searchedTarget || username.trim()}.csv`,
      header + rows,
      "text/csv;charset=utf-8;"
    );
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Pemindaian Identitas
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          150+ Platform Terkalibrasi · Multi-Signal Confidence · Ekstraksi Pivot
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto space-y-3">
        <div className="flex flex-col sm:flex-row gap-0 group">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="USERNAME ATAU NAMA LENGKAP TARGET..."
            className="tactical-input sm:border-r-0"
          />
          <button type="submit" disabled={loading || !username.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
            {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
            EKSEKUSI
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          <div className="inline-flex border border-cyber-border bg-black/70">
            <button
              type="button"
              onClick={() => setScanMode("standard")}
              className={`min-h-[40px] px-4 py-2 text-[11px] uppercase transition-colors cursor-pointer ${
                scanMode === "standard"
                  ? "bg-cyber-red text-black font-bold"
                  : "text-gray-300 hover:text-white"
              }`}
            >
              Mode Standar (Cepat)
            </button>
            <button
              type="button"
              onClick={() => setScanMode("deep")}
              className={`min-h-[40px] px-4 py-2 text-[11px] uppercase transition-colors cursor-pointer ${
                scanMode === "deep"
                  ? "bg-cyber-red text-black font-bold"
                  : "text-gray-300 hover:text-white"
              }`}
            >
              Mode Deep Permutasi
            </button>
          </div>
          <span className="text-gray-400 text-[11px]">
            {scanMode === "deep"
              ? "Menguji kombinasi pemisah ketat sesuai nama target (., _, -)"
              : "Pemindaian progresif 6 kategori platform"}
          </span>
        </div>
      </form>

      {batchProgress && (
        <div className="max-w-3xl mx-auto flex items-center justify-center gap-2.5 text-xs font-mono text-cyan-300 bg-black/70 border border-cyan-500/40 px-4 py-3 tabular-nums">
          <Loader2 className="size-4 animate-spin shrink-0" />
          <span>{batchProgress}</span>
        </div>
      )}

      {partialWarning && (
        <div className="max-w-3xl mx-auto flex items-center gap-2.5 text-xs font-mono text-amber-300 bg-amber-950/30 border border-amber-500/40 px-4 py-3">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{partialWarning}</span>
        </div>
      )}

      {error && (
        <div className="max-w-3xl mx-auto text-red-400 font-mono text-xs text-center bg-red-500/10 border border-red-500/40 p-4">
          {error}
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-5">
          {variants.length > 0 && (
            <div className="bg-black/60 border border-cyber-red/30 p-4 sm:p-5 space-y-3 font-mono">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
                <span className="text-cyber-red font-bold uppercase">VARIAN HANDLE OTOMATIS:</span>
                {variants.map((v) => (
                  <span key={v} className="px-2.5 py-1 bg-black border border-cyber-border text-white text-[11px]">
                    {v}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-gray-400 flex items-center gap-1.5 uppercase">
                  <Globe className="size-3.5 text-cyber-red" /> Cari Target di Google:
                </span>
                {[
                  { label: "Instagram", domain: "instagram.com" },
                  { label: "Facebook", domain: "facebook.com" },
                  { label: "LinkedIn", domain: "linkedin.com" },
                  { label: "TikTok", domain: "tiktok.com" },
                  { label: "Semua Web", domain: "" }
                ].map((item) => (
                  <a
                    key={item.label}
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      item.domain ? `site:${item.domain} "${searchedTarget}"` : `"${searchedTarget}"`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 py-1.5 bg-cyber-red/10 border border-cyber-red/30 text-cyber-red hover:bg-cyber-red hover:text-black transition-colors inline-flex items-center gap-1.5"
                  >
                    {item.label} <ExternalLink className="size-3" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Aggregated Discovered Pivots */}
          {(aggregatedPivots.emails.length > 0 ||
            aggregatedPivots.urls.length > 0 ||
            aggregatedPivots.handles.length > 0) && (
            <div className="bg-black/70 border border-emerald-500/35 p-4 sm:p-5 space-y-3 font-mono text-xs">
              <div className="text-emerald-400 font-bold uppercase tracking-wider">
                Jejak Pivot Terdeteksi Otomatis
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-gray-300">
                {aggregatedPivots.emails.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Mail className="size-3.5 text-emerald-400" />
                    <span className="text-gray-400">Email:</span>
                    {aggregatedPivots.emails.map((em) => (
                      <span key={em} className="text-emerald-300 select-all">
                        {em}
                      </span>
                    ))}
                  </div>
                )}
                {aggregatedPivots.handles.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <AtSign className="size-3.5 text-cyan-400" />
                    <span className="text-gray-400">Alias:</span>
                    {aggregatedPivots.handles.map((h) => (
                      <span key={h} className="text-cyan-300">
                        @{h}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {aggregatedPivots.urls.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <Link2 className="size-3.5 text-violet-400 shrink-0" />
                  <span className="text-gray-400">Tautan Eksternal:</span>
                  {aggregatedPivots.urls.slice(0, 6).map((u) => (
                    <a
                      key={u}
                      href={u}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-violet-300 hover:underline truncate max-w-xs inline-flex items-center gap-1"
                    >
                      {u.replace(/^https?:\/\//, "")} <ExternalLink className="size-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Deep Web & PDF Document Dossier */}
          {(dossierLoading || dossier) && (
            <div className="tactical-card space-y-5 border-cyan-500/40">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cyber-border pb-3">
                <div className="flex items-center gap-2.5">
                  <Globe className="size-4 text-cyber-red shrink-0" />
                  <div>
                    <h3 className="text-xs sm:text-sm font-mono font-bold text-white uppercase tracking-widest">
                      Ekstraksi Web &amp; Dokumen PDF Target
                    </h3>
                    <p className="text-[11px] font-mono text-gray-400 mt-0.5">
                      {dossierLoading
                        ? "Sedang menarik halaman web, dokumen PDF & mengekstrak kontak..."
                        : `${dossier?.hits?.length ?? 0} Halaman Web · ${dossier?.discoveredPdfs?.length ?? 0} Dokumen PDF · ${dossier?.extractedIntel?.emails?.length ?? 0} Email · ${dossier?.extractedIntel?.phones?.length ?? 0} No. HP`}
                    </p>
                  </div>
                </div>

                {dossier && (dossier.discoveredPdfs?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={handleDownloadAllPdfs}
                    disabled={Boolean(downloadingPdfUrl)}
                    className="px-3.5 py-2 bg-cyber-red text-black font-mono font-bold text-[11px] uppercase tracking-wider hover:bg-white transition-colors flex items-center justify-center gap-1.5 rounded-sm cursor-pointer shrink-0"
                  >
                    <Download className="size-3.5" />
                    <span>Unduh Semua PDF ({Math.min(dossier.discoveredPdfs.length, 5)})</span>
                  </button>
                )}
              </div>

              {dossier && (
                <div className="space-y-5">
                  {/* Extracted Contacts & Intel Summary */}
                  {((dossier.extractedIntel?.emails?.length ?? 0) > 0 ||
                    (dossier.extractedIntel?.phones?.length ?? 0) > 0 ||
                    (dossier.extractedIntel?.handles?.length ?? 0) > 0) && (
                    <div className="p-3.5 bg-black/70 border border-emerald-500/30 rounded-sm space-y-2 font-mono text-xs">
                      <div className="text-emerald-400 font-bold uppercase text-[11px] tracking-wider">
                        Informasi Kontak &amp; Identitas Ditarik dari Web / PDF
                      </div>
                      <div className="flex flex-wrap gap-x-6 gap-y-2">
                        {(dossier.extractedIntel?.emails?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Mail className="size-3.5 text-emerald-400" />
                            <span className="text-gray-400">Email:</span>
                            {dossier.extractedIntel.emails.map((em) => (
                              <span key={em} className="text-emerald-300 select-all bg-emerald-500/10 px-2 py-0.5 border border-emerald-500/30">
                                {em}
                              </span>
                            ))}
                          </div>
                        )}
                        {(dossier.extractedIntel?.phones?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Phone className="size-3.5 text-amber-400" />
                            <span className="text-gray-400">Telepon/WA:</span>
                            {dossier.extractedIntel.phones.map((ph) => (
                              <span key={ph} className="text-amber-300 select-all bg-amber-500/10 px-2 py-0.5 border border-amber-500/30">
                                {ph}
                              </span>
                            ))}
                          </div>
                        )}
                        {(dossier.extractedIntel?.handles?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <AtSign className="size-3.5 text-cyan-400" />
                            <span className="text-gray-400">Handle:</span>
                            {dossier.extractedIntel.handles.slice(0, 8).map((hd) => (
                              <span key={hd} className="text-cyan-300">
                                @{hd}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Discovered PDFs */}
                  {(dossier.discoveredPdfs?.length ?? 0) > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-mono font-bold text-cyber-red uppercase tracking-wider flex items-center gap-2">
                        <FileText className="size-4" />
                        <span>Dokumen PDF Ditemukan ({dossier.discoveredPdfs.length})</span>
                      </div>
                      {pdfDownloadFallback && (
                        <div className="p-3 bg-amber-500/10 border border-amber-500/40 font-mono text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Unduhan proksi gagal untuk &quot;{pdfDownloadFallback.title}&quot;. Buka langsung sumber asli:
                          </span>
                          <a
                            href={pdfDownloadFallback.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 border border-amber-400/60 bg-black text-amber-300 hover:bg-amber-400 hover:text-black inline-flex items-center gap-1 uppercase text-[11px]"
                          >
                            Buka PDF Asli <ExternalLink className="size-3" />
                          </a>
                        </div>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {dossier.discoveredPdfs.map((pdf) => (
                          <div
                            key={pdf.url}
                            className="p-3.5 bg-black/75 border border-cyber-border hover:border-cyber-red/50 rounded-sm space-y-2 font-mono text-xs transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-white font-bold line-clamp-2">{pdf.title}</div>
                                <div className="text-[11px] text-gray-400 mt-0.5">
                                  {pdf.source}
                                  {pdf.sizeBytes ? ` · ${(pdf.sizeBytes / 1024).toFixed(0)} KB` : ""}
                                  {pdf.pageCount ? ` · ${pdf.pageCount} hal` : ""}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDownloadPdf(pdf.url, pdf.title)}
                                disabled={downloadingPdfUrl === pdf.url}
                                className="px-2.5 py-1.5 bg-cyber-red/15 border border-cyber-red/50 text-cyber-red hover:bg-cyber-red hover:text-black text-[11px] uppercase font-bold flex items-center gap-1 rounded-sm shrink-0 cursor-pointer transition-colors"
                              >
                                {downloadingPdfUrl === pdf.url ? (
                                  <Loader2 className="size-3 animate-spin" />
                                ) : (
                                  <Download className="size-3" />
                                )}
                                <span>Unduh</span>
                              </button>
                            </div>

                            {(pdf.author || pdf.creator || pdf.creationDate) && (
                              <div className="text-[11px] text-gray-300 bg-black/60 p-2 border border-cyber-border/50 space-y-0.5">
                                {pdf.author && (
                                  <div>
                                    <span className="text-gray-500">Author PDF: </span>
                                    <span className="text-emerald-300">{pdf.author}</span>
                                  </div>
                                )}
                                {pdf.creator && (
                                  <div>
                                    <span className="text-gray-500">Aplikasi/Creator: </span>
                                    <span>{pdf.creator}</span>
                                  </div>
                                )}
                                {pdf.creationDate && (
                                  <div>
                                    <span className="text-gray-500">Tanggal Buat: </span>
                                    <span>{pdf.creationDate}</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {((pdf.emails?.length ?? 0) > 0 || (pdf.phones?.length ?? 0) > 0) && (
                              <div className="text-[11px] space-y-0.5">
                                {(pdf.emails?.length ?? 0) > 0 && (
                                  <div className="text-emerald-300 truncate">Email: {pdf.emails.join(", ")}</div>
                                )}
                                {(pdf.phones?.length ?? 0) > 0 && (
                                  <div className="text-amber-300 truncate">No. HP: {pdf.phones.join(", ")}</div>
                                )}
                              </div>
                            )}

                            {pdf.textPreview && (
                              <p className="text-[11px] text-gray-400 line-clamp-3 leading-relaxed border-t border-cyber-border/40 pt-1.5">
                                {pdf.textPreview}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Discovered Web Pages */}
                  {(dossier.hits?.length ?? 0) > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-mono font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-2">
                        <Globe className="size-4" />
                        <span>Halaman Web &amp; Artikel Terkait ({dossier.hits.length})</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
                        {dossier.hits.map((hit) => (
                          <div
                            key={hit.url}
                            className="p-3 bg-black/65 border border-cyber-border hover:border-cyan-500/40 rounded-sm space-y-1.5 font-mono text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <a
                                href={hit.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-white hover:text-cyber-red font-bold line-clamp-2 inline-flex items-start gap-1.5"
                              >
                                <span>{hit.title}</span>
                                <ExternalLink className="size-3 shrink-0 mt-1 text-cyber-red" />
                              </a>
                              <span className="text-[11px] px-1.5 py-0.5 border border-cyber-border text-gray-400 shrink-0">
                                {hit.source}
                              </span>
                            </div>

                            {hit.snippet && (
                              <p className="text-[11px] text-gray-400 line-clamp-3 leading-relaxed">{hit.snippet}</p>
                            )}

                            {((hit.emails?.length ?? 0) > 0 || (hit.phones?.length ?? 0) > 0 || (hit.pdfLinks?.length ?? 0) > 0) && (
                              <div className="text-[11px] space-y-0.5 pt-1 border-t border-cyber-border/40">
                                {(hit.emails?.length ?? 0) > 0 && (
                                  <div className="text-emerald-300 truncate">Email: {hit.emails.join(", ")}</div>
                                )}
                                {(hit.phones?.length ?? 0) > 0 && (
                                  <div className="text-amber-300 truncate">No. HP: {hit.phones.join(", ")}</div>
                                )}
                                {(hit.pdfLinks?.length ?? 0) > 0 && (
                                  <div className="text-cyber-red truncate">PDF di halaman: {hit.pdfLinks.length} file</div>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(dossier.hits?.length ?? 0) === 0 && (dossier.discoveredPdfs?.length ?? 0) === 0 && (
                    <p className="text-xs font-mono text-gray-400">
                      Tidak ditemukan dokumen PDF atau artikel web terindeks yang cocok untuk target "{searchedTarget}". Gunakan tautan Google Index di atas untuk penelusuran manual lebih luas.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Filter & Action Toolbar */}
          <div className="flex flex-col lg:flex-row gap-4 justify-between items-stretch lg:items-center bg-black/60 border border-cyber-border p-4">
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveFilter(cat)}
                  className={`min-h-[38px] px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider border transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    activeFilter === cat
                      ? "bg-cyber-red text-black border-cyber-red font-bold"
                      : "bg-black/60 text-gray-300 border-cyber-border hover:text-white"
                  }`}
                >
                  {cat === "DITEMUKAN"
                    ? `DITEMUKAN (${foundCount})`
                    : cat === "TERBATAS"
                    ? `LOGIN WALL (${blockedCount})`
                    : cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-48">
                <Filter className="size-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter situs..."
                  className="w-full min-h-[38px] bg-black border border-cyber-border pl-9 pr-3 py-2 text-xs font-mono text-white placeholder:text-gray-500 focus:border-cyber-red focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleExportJson}
                className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="size-3.5" /> JSON
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="size-3.5" /> CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredResults.map((result) => (
              <div
                key={result.name}
                className={`tactical-card flex flex-col justify-between p-4 sm:p-5 min-w-0 gap-3 ${
                  result.exists
                    ? "border-cyber-red bg-cyber-red/5"
                    : result.blocked
                    ? "border-yellow-500/50 bg-yellow-500/5"
                    : "opacity-45"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {result.exists && result.avatar && (
                      <img
                        src={result.avatar}
                        alt={result.name}
                        referrerPolicy="no-referrer"
                        className="size-9 rounded border border-cyber-red/40 object-cover shrink-0 bg-black"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-tight">
                        <span className={`truncate font-semibold ${result.blocked ? "text-yellow-400" : "text-cyber-red"}`}>
                          {result.name}
                        </span>
                        {result.category && (
                          <span className="text-gray-400 shrink-0">· {result.category}</span>
                        )}
                      </div>
                      <span className="text-xs font-bold truncate text-white tracking-wider block mt-0.5">
                        {result.exists ? result.matchedHandle || searchedTarget : result.blocked ? searchedTarget : "Tidak terdeteksi"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {result.exists || result.blocked ? (
                      <a
                        href={result.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`p-1.5 border border-cyber-border bg-black/70 transition-colors ${
                          result.blocked
                            ? "text-yellow-400 hover:text-white hover:border-yellow-400"
                            : "text-cyber-red hover:text-white hover:border-cyber-red"
                        }`}
                        title="Buka Profil"
                      >
                        <ExternalLink className="size-4" />
                      </a>
                    ) : (
                      <ShieldAlert className="size-4 text-neutral-700" />
                    )}
                    {result.exists && <ShieldCheck className="size-4 text-cyber-red" />}
                    {result.blocked && <AlertTriangle className="size-4 text-yellow-400" />}
                  </div>
                </div>

                {result.exists && (
                  <div className="font-mono text-[11px] tabular-nums text-emerald-400">
                    {result.confidence ?? 75}% · {formatProofLabel(result.proofLevel)}
                  </div>
                )}

                {result.exists && (result.title || result.bio) && (
                  <div className="border-t border-cyber-border/50 pt-2.5 space-y-1 font-mono text-[11px]">
                    {result.title && <p className="text-gray-200 truncate">{result.title}</p>}
                    {result.bio && <p className="text-gray-400 line-clamp-2 leading-relaxed">{result.bio}</p>}
                  </div>
                )}

                {result.exists &&
                  result.pivots &&
                  ((result.pivots.emails?.length ?? 0) > 0 || (result.pivots.urls?.length ?? 0) > 0) && (
                    <div className="border-t border-cyber-border/50 pt-2.5 space-y-1 font-mono text-[11px]">
                      {(result.pivots.emails || []).slice(0, 2).map((em) => (
                        <div key={em} className="text-emerald-300 truncate">
                          Email: {em}
                        </div>
                      ))}
                      {(result.pivots.urls || []).slice(0, 2).map((u) => (
                        <a
                          key={u}
                          href={u}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyan-400 hover:underline truncate block"
                        >
                          Link: {u.replace(/^https?:\/\//, "")}
                        </a>
                      ))}
                    </div>
                  )}

                {result.note && (
                  <div className="border-t border-cyber-border/50 pt-2.5 space-y-1.5 font-mono text-[11px]">
                    <p className={result.blocked ? "text-yellow-300/90 leading-snug" : "text-gray-400 leading-snug"}>
                      {result.note}
                    </p>
                    {result.blocked && (
                      <a
                        href={getGoogleSitePivot(result.name, searchedTarget)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] text-yellow-400 hover:text-white underline py-0.5"
                      >
                        Cek via Google Index <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                )}

                <div className="flex justify-between items-center font-mono text-[11px] text-gray-500 pt-1.5 tabular-nums border-t border-cyber-border/30">
                  <span>{result.blocked ? "LOGIN WALL" : `HTTP ${result.status ?? "-"}`}</span>
                  <span>{typeof result.latencyMs === "number" ? `${result.latencyMs}ms` : "-"}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-black/80 border border-cyber-border p-4 font-mono text-xs text-gray-400 uppercase tracking-wider flex flex-col sm:flex-row justify-between items-center gap-3 tabular-nums">
            <span>
              Ringkasan: {foundCount} Aktif · {blockedCount} Login Wall · {results.length} Diperiksa
            </span>
            <span className="text-cyber-red/80">JAKARTA SEC TEAM · UNIT INTEL</span>
          </div>
        </div>
      )}
    </div>
  );
}
