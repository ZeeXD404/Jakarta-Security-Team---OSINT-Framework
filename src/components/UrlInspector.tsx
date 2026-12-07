import React, { useState } from "react";
import {
  Link2,
  Search,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Lock,
  ArrowRight,
  ExternalLink,
  Download,
  Globe,
  FileCode
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { inspectUrl, downloadExportFile } from "../services/osintService";
import { UrlInspectResult } from "../types";

export default function UrlInspector() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UrlInspectResult | null>(null);

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = url.trim();
    if (!clean) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const data = await inspectUrl(clean);
      setResult(data);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || "Gagal menganalisis URL target.");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!result) return;
    downloadExportFile(
      `url_inspect_${result.finalHost}.json`,
      JSON.stringify({ timestamp: new Date().toISOString(), ...result }, null, 2),
      "application/json"
    );
  };

  const safeGoogleTransparencyUrl = result
    ? `https://transparencyreport.google.com/safe-browsing/search?url=${encodeURIComponent(result.finalUrl)}`
    : "#";

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          URL &amp; Phishing Inspector
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Redirect Chain Tracer, TLS Validation &amp; Phishing Risk Heuristics
        </p>
      </div>

      <form onSubmit={handleInspect} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0 group">
        <div className="relative flex-1">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="MASUKKAN URL / SHORTLINK (https://bit.ly/..., example.com)..."
            className="tactical-input sm:border-r-0 pr-10"
          />
          <Link2 className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red/70 transition-colors pointer-events-none" />
        </div>
        <button type="submit" disabled={loading || !url.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
          {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
          INSPEKSI
        </button>
      </form>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="max-w-3xl mx-auto p-4 bg-cyber-red/10 border border-cyber-red text-cyber-red text-center font-mono text-xs uppercase flex items-center justify-center gap-2"
          >
            <ShieldAlert className="size-4 shrink-0" />
            {error}
          </motion.div>
        )}

        {result && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-6xl mx-auto space-y-6"
          >
            {/* Risk Banner */}
            <div
              className={`tactical-card p-5 sm:p-6 border ${
                result.riskScore >= 50
                  ? "border-red-500/60 bg-red-500/5"
                  : result.riskScore >= 20
                  ? "border-yellow-500/60 bg-yellow-500/5"
                  : "border-emerald-500/40 bg-emerald-500/5"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div
                    className={`p-3 border ${
                      result.riskScore >= 50
                        ? "border-red-500/50 text-red-400 bg-red-500/10"
                        : result.riskScore >= 20
                        ? "border-yellow-500/50 text-yellow-400 bg-yellow-500/10"
                        : "border-emerald-500/50 text-emerald-400 bg-emerald-500/10"
                    }`}
                  >
                    {result.riskScore >= 50 ? (
                      <ShieldAlert className="size-7" />
                    ) : result.riskScore >= 20 ? (
                      <AlertTriangle className="size-7" />
                    ) : (
                      <ShieldCheck className="size-7" />
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] font-mono text-gray-400 uppercase">Status_Risiko_URL</div>
                    <div className="text-xl font-mono font-bold text-white tabular-nums">
                      {result.riskLevel} ({result.riskScore}/100)
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={safeGoogleTransparencyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors"
                  >
                    GOOGLE_SAFE_BROWSING <ExternalLink className="size-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="min-h-[38px] px-4 py-2 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="size-3.5" /> EXPORT_JSON
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-cyber-border/50 grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs tabular-nums">
                <div className="bg-black/40 p-3 border border-cyber-border/50">
                  <div className="text-[11px] text-gray-400 uppercase">Tujuan_Akhir</div>
                  <div className="text-white break-all mt-0.5">{result.finalUrl}</div>
                </div>
                <div className="bg-black/40 p-3 border border-cyber-border/50">
                  <div className="text-[11px] text-gray-400 uppercase">Host, PSL Root &amp; IP</div>
                  <div className="text-white mt-0.5">
                    {result.finalHost} {result.resolvedIp ? `(${result.resolvedIp})` : ""}
                  </div>
                  {result.registrableDomain && (
                    <div className="text-[11px] text-cyan-300 mt-0.5">
                      Domain Registrable (PSL): {result.registrableDomain}
                    </div>
                  )}
                </div>
                <div className="bg-black/40 p-3 border border-cyber-border/50">
                  <div className="text-[11px] text-gray-400 uppercase">Total_Redirect</div>
                  <div className="text-white mt-0.5">{result.redirectCount} LOMPATAN</div>
                </div>
              </div>

              {result.blockedReason && (
                <div className="mt-3 p-3 bg-yellow-500/10 border border-yellow-500/40 text-yellow-300 font-mono text-xs">
                  PERINGATAN PELACAKAN: {result.blockedReason}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Redirect Chain */}
              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2 tabular-nums">
                  <ArrowRight className="size-4" /> Rantai_Redirect ({result.hops?.length ?? 0} Hop)
                </h3>
                <div className="space-y-3 font-mono text-xs max-h-[380px] overflow-y-auto pr-1 tabular-nums">
                  {(result.hops || []).map((hop) => (
                    <div key={hop.step} className="p-3.5 bg-black/40 border border-cyber-border/60 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-cyber-red font-bold">HOP #{hop.step}</span>
                        <div className="flex items-center gap-2 text-[11px]">
                          {hop.resolvedIp && <span className="text-gray-400">{hop.resolvedIp}</span>}
                          <span
                            className={`px-2 py-0.5 border ${
                              hop.status >= 300 && hop.status < 400
                                ? "border-yellow-500/40 text-yellow-400"
                                : hop.status >= 200 && hop.status < 300
                                ? "border-emerald-500/40 text-emerald-400"
                                : "border-red-500/40 text-red-400"
                            }`}
                          >
                            HTTP {hop.status}
                          </span>
                        </div>
                      </div>
                      <div className="text-white break-all text-xs">{hop.url}</div>
                      {hop.server && <div className="text-[11px] text-gray-400">Server: {hop.server}</div>}
                    </div>
                  ))}
                </div>
              </div>

              {/* Risk Findings */}
              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2 tabular-nums">
                  <ShieldAlert className="size-4" /> Indikator_Heuristik ({result.findings?.length ?? 0})
                </h3>
                {(result.findings?.length ?? 0) > 0 ? (
                  <div className="space-y-3 font-mono text-xs">
                    {(result.findings || []).map((f, idx) => (
                      <div key={idx} className="p-3.5 bg-black/40 border border-cyber-border/60 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-white font-bold">{f.label}</span>
                          <span
                            className={`px-2.5 py-0.5 text-[11px] border ${
                              f.severity === "TINGGI"
                                ? "border-red-500/50 bg-red-500/10 text-red-400"
                                : f.severity === "SEDANG"
                                ? "border-yellow-500/50 bg-yellow-500/10 text-yellow-400"
                                : "border-blue-500/50 bg-blue-500/10 text-blue-400"
                            }`}
                          >
                            {f.severity}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-300 leading-relaxed">{f.detail}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 bg-emerald-500/5 border border-emerald-500/30 text-emerald-400 font-mono text-xs flex items-center gap-3">
                    <ShieldCheck className="size-5 shrink-0" />
                    Tidak ditemukan anomali struktur URL, punycode, atau peniruan brand populer.
                  </div>
                )}
              </div>
            </div>

            {/* TLS & Page Metadata */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="tactical-card p-5 sm:p-6 space-y-3 font-mono text-xs tabular-nums">
                <h3 className="text-xs font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2">
                  <Lock className="size-4" /> Sertifikat_TLS_Tujuan
                </h3>
                {result.tls ? (
                  <div className="space-y-2.5">
                    <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-2">
                      <span className="text-gray-400">PENERBIT (ISSUER)</span>
                      <span className="text-white text-right">{result.tls.issuer}</span>
                    </div>
                    <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-2">
                      <span className="text-gray-400">STATUS OTORITAS</span>
                      <span className={result.tls.authorized ? "text-emerald-400" : "text-red-400"}>
                        {result.tls.authorized ? "TERVALIDASI" : "TIDAK VALID / SELF-SIGNED"}
                      </span>
                    </div>
                    <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-2">
                      <span className="text-gray-400">SISA MASA BERLAKU</span>
                      <span className="text-white">{result.tls.daysRemaining ?? "?"} HARI</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-black/30 border border-cyber-border/50 text-gray-400">
                    Tidak ada informasi TLS (koneksi non-HTTPS atau handshake ditolak).
                  </div>
                )}
              </div>

              <div className="tactical-card p-5 sm:p-6 space-y-3 font-mono text-xs tabular-nums">
                <h3 className="text-xs font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2">
                  <FileCode className="size-4" /> Analisis_DOM_Halaman
                </h3>
                <div className="space-y-2.5">
                  <div className="bg-black/30 p-3 border border-cyber-border/50">
                    <div className="text-[11px] text-gray-400 uppercase">Judul Halaman</div>
                    <div className="text-white mt-0.5 break-all">{result.page?.title || "Tidak tersedia"}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-black/30 p-3 border border-cyber-border/50">
                      <div className="text-[11px] text-gray-400 uppercase">Jumlah Form</div>
                      <div className="text-white mt-0.5">{result.page?.formCount ?? 0}</div>
                    </div>
                    <div className="bg-black/30 p-3 border border-cyber-border/50">
                      <div className="text-[11px] text-gray-400 uppercase">Input Password</div>
                      <div className={result.page?.hasPasswordForm ? "text-yellow-400 mt-0.5" : "text-gray-300 mt-0.5"}>
                        {result.page?.hasPasswordForm ? "TERDETEKSI" : "TIDAK ADA"}
                      </div>
                    </div>
                  </div>
                  {(result.page?.externalScripts?.length ?? 0) > 0 && (
                    <div className="bg-black/30 p-3 border border-cyber-border/50">
                      <div className="text-[11px] text-gray-400 uppercase mb-1.5 flex items-center gap-1.5">
                        <Globe className="size-3.5" /> Script Eksternal ({result.page!.externalScripts.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(result.page?.externalScripts || []).map((host) => (
                          <span key={host} className="px-2.5 py-0.5 bg-black border border-cyber-border text-[11px] text-gray-300">
                            {host}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
