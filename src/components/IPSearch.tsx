import React, { useState } from "react";
import { getIPInfo, downloadExportFile } from "../services/osintService";
import { ingestIpIntel } from "../services/investigationStore";
import { IPInfo } from "../types";
import { Globe, MapPin, Server, Search, Loader2, ShieldAlert, ShieldCheck, Activity, Download, GitBranch, ExternalLink } from "lucide-react";
import { motion } from "motion/react";

interface Props {
  onOpenWorkspace?: (subTab?: "graph" | "map" | "timeline" | "gaia") => void;
}

export default function IPSearch({ onOpenWorkspace }: Props) {
  const [ip, setIp] = useState("");
  const [results, setResults] = useState<IPInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [synced, setSynced] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ip.trim();
    if (!clean) return;

    setLoading(true);
    setError("");
    setResults(null);
    setSynced(false);

    try {
      const data = await getIPInfo(clean);
      setResults(data);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || "NODE_RESOLUTION_FAILED");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!results) return;
    downloadExportFile(
      `jst-osint-ip-${results.ip}.json`,
      JSON.stringify({ timestamp: new Date().toISOString(), ...results }, null, 2),
      "application/json"
    );
  };

  const hasCoords =
    typeof results?.latitude === "number" &&
    typeof results?.longitude === "number" &&
    Number.isFinite(results.latitude) &&
    Number.isFinite(results.longitude) &&
    Math.abs(results.latitude) <= 90 &&
    Math.abs(results.longitude) <= 180 &&
    !(results.latitude === 0 && results.longitude === 0);

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Intel Geografis &amp; Jaringan IP
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Geolokasi, ASN, Reverse DNS, Proxy/Hosting Flag, Blacklist DNSBL &amp; Port Probe
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0">
        <input
          type="text"
          value={ip}
          onChange={(e) => setIp(e.target.value)}
          placeholder="ALAMAT_IP_TARGET (IPv4 / IPv6)..."
          className="tactical-input sm:border-r-0"
        />
        <button type="submit" disabled={loading || !ip.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
          {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
          RESOLUSI
        </button>
      </form>

      {error && (
        <div className="max-w-3xl mx-auto text-red-400 font-mono text-xs text-center bg-red-500/10 border border-red-500/40 p-4">
          [ {error} ]
        </div>
      )}

      {results && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6 max-w-6xl mx-auto"
        >
          {/* Flags & Export */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-black/60 border border-cyber-border p-4">
            <div className="flex flex-wrap gap-2 font-mono text-[11px] uppercase tabular-nums">
              <span className={`px-3 py-1.5 border ${results.is_proxy ? "border-cyber-red text-cyber-red bg-cyber-red/10" : "border-cyber-border text-gray-300"}`}>
                PROXY/VPN: {results.is_proxy ? "TERDETEKSI" : "TIDAK"}
              </span>
              {results.is_tor && (
                <span className="px-3 py-1.5 border border-red-500 text-red-400 bg-red-500/15 font-bold">
                  TOR EXIT NODE
                </span>
              )}
              <span className={`px-3 py-1.5 border ${results.is_hosting ? "border-yellow-500 text-yellow-400 bg-yellow-500/10" : "border-cyber-border text-gray-300"}`}>
                DATACENTER/HOSTING: {results.is_hosting ? "YA" : "TIDAK"}
              </span>
              <span className={`px-3 py-1.5 border ${results.is_mobile ? "border-blue-400 text-blue-400 bg-blue-500/10" : "border-cyber-border text-gray-300"}`}>
                MOBILE CARRIER: {results.is_mobile ? "YA" : "TIDAK"}
              </span>
              {results.cloud_provider && (
                <span className="px-3 py-1.5 border border-cyan-500/60 text-cyan-300 bg-cyan-500/10">
                  CLOUD: {results.cloud_provider}
                </span>
              )}
              {results.asn && (
                <span className="px-3 py-1.5 border border-cyber-border text-white bg-black">
                  {results.asn}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  ingestIpIntel(results);
                  setSynced(true);
                }}
                className={`min-h-[38px] px-3.5 py-2 border font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer ${
                  synced
                    ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                    : "border-cyber-red/50 bg-cyber-red/10 text-cyber-red hover:bg-cyber-red hover:text-black"
                }`}
              >
                <GitBranch className="size-3.5" /> {synced ? "Tersinkron ke Graf & Peta" : "Kirim ke Graf & Peta"}
              </button>
              {onOpenWorkspace && hasCoords && (
                <button
                  type="button"
                  onClick={() => {
                    ingestIpIntel(results);
                    setSynced(true);
                    onOpenWorkspace("map");
                  }}
                  className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-cyan-300 hover:border-cyan-400 font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  Buka Peta <ExternalLink className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="size-3.5" /> Export JSON
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="tactical-card space-y-5">
              <h3 className="flex items-center gap-3 text-white font-sans text-xl tracking-wider">
                <Globe className="size-5 text-cyber-red" /> LOG_LOKASI
              </h3>
              <div className="space-y-4 font-mono text-xs text-gray-400">
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">KOTA:</span>
                  <span className="text-white uppercase tracking-widest text-right break-words">{results.city || "TIDAK_DIKETAHUI"}</span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">WILAYAH:</span>
                  <span className="text-white uppercase tracking-widest text-right break-words">{results.region || "TIDAK_DIKETAHUI"}</span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">NEGARA:</span>
                  <span className="text-white uppercase tracking-widest text-right break-words">
                    {results.country_name || "TIDAK_DIKETAHUI"} {results.country_code ? `(${results.country_code})` : ""}
                  </span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">KODE_POS:</span>
                  <span className="text-white tabular-nums text-right">{results.postal || "____"}</span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">ZONA_WAKTU:</span>
                  <span className="text-white text-right break-all">{results.timezone || "TIDAK_DIKETAHUI"}</span>
                </div>
              </div>
            </div>

            <div className="tactical-card space-y-5">
              <h3 className="flex items-center gap-3 text-white font-sans text-xl tracking-wider">
                <Server className="size-5 text-cyber-red" /> LOG_INFRASTRUKTUR
              </h3>
              <div className="space-y-4 font-mono text-xs text-gray-400">
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">ISP / ORG:</span>
                  <span className="text-white break-all text-right uppercase font-bold">{results.org || results.isp || "____"}</span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">AS_NAME:</span>
                  <span className="text-white break-all text-right">{results.asname || "____"}</span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">REVERSE_DNS:</span>
                  <span className="text-white break-all text-right">
                    {results.reverse_dns && results.reverse_dns.length > 0 ? results.reverse_dns.join(", ") : "TIDAK_ADA_PTR"}
                  </span>
                </div>
                <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                  <span className="shrink-0">KOORDINAT:</span>
                  <span className="text-white tabular-nums">
                    {hasCoords ? `${results.latitude}, ${results.longitude}` : "____"}
                  </span>
                </div>
                {results.geo_source && (
                  <div className="flex justify-between border-b border-cyber-border pb-2 gap-4">
                    <span className="shrink-0">SUMBER_DB:</span>
                    <span className="text-emerald-400 text-right">{results.geo_source}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Blacklist & Open Ports */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {results.blacklists && results.blacklists.length > 0 && (
              <div className="tactical-card space-y-4">
                <h3 className="flex items-center gap-3 text-white font-sans text-lg tracking-wider">
                  <ShieldAlert className="size-5 text-cyber-red" /> REPUTASI_DNSBL
                </h3>
                <div className="space-y-2 font-mono text-xs">
                  {results.blacklists.map((b) => (
                    <div key={b.provider} className="flex justify-between items-center bg-black/50 p-3 border border-cyber-border">
                      <span className="text-gray-300">{b.provider}</span>
                      <span className={`font-bold flex items-center gap-1.5 ${b.listed ? "text-cyber-red" : "text-emerald-400"}`}>
                        {b.listed ? <ShieldAlert className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                        {b.listed ? "LISTED" : "CLEAN"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {results.open_ports && results.open_ports.length > 0 && (
              <div className="tactical-card space-y-4">
                <h3 className="flex items-center gap-3 text-white font-sans text-lg tracking-wider">
                  <Activity className="size-5 text-cyber-red" /> SERVICE_PORT_PROBE
                </h3>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  {results.open_ports.map((p) => (
                    <div
                      key={p.port}
                      className={`p-3 border text-center ${
                        p.open
                          ? "border-cyber-red bg-cyber-red/10 text-white"
                          : "border-cyber-border bg-black/40 text-gray-500"
                      }`}
                    >
                      <div className="font-bold">{p.port}</div>
                      <div className="text-[11px] uppercase mt-0.5">{p.service}</div>
                      <div className={`text-[11px] mt-1 font-semibold ${p.open ? "text-cyber-red" : "text-gray-500"}`}>
                        {p.open ? "OPEN" : "CLOSED"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {results.censys && (
            <div className="tactical-card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
                <h3 className="flex items-center gap-3 text-white font-sans text-lg tracking-wider">
                  <Server className="size-5 text-cyber-red" /> CENSYS_HOST_SCANNER (V3)
                </h3>
                <span className="font-mono text-xs text-gray-400 tabular-nums">
                  {results.censys.serviceCount} layanan terindeks · BGP {results.censys.bgpPrefix || "-"}
                </span>
              </div>

              {(results.censys.whoisNetName || results.censys.whoisCidrs?.length || (results.censys.abuseEmails?.length ?? 0) > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs bg-black/50 border border-cyber-border p-3.5">
                  <div>
                    <span className="text-[11px] uppercase text-gray-400 block">WHOIS Network</span>
                    <span className="text-white">{results.censys.whoisNetName || "-"}</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase text-gray-400 block">CIDR Range</span>
                    <span className="text-gray-200 tabular-nums">
                      {results.censys.whoisCidrs?.join(", ") || results.censys.bgpPrefix || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase text-gray-400 block">Abuse Contacts</span>
                    <span className="text-emerald-300 break-all">
                      {(results.censys.abuseEmails || []).join(", ") || "-"}
                    </span>
                  </div>
                </div>
              )}

              {(results.censys.services?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-gray-400 block">
                    Layanan &amp; Sertifikat TLS Global ({results.censys.services.length})
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
                    {(results.censys.services || []).map((svc, idx) => (
                      <div key={`${svc.port}-${svc.transport}-${idx}`} className="bg-black/60 border border-cyber-border p-3 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-white font-bold tabular-nums">
                            Port {svc.port}/{svc.transport}
                          </span>
                          <span className="text-cyber-red uppercase text-[11px]">{svc.protocol}</span>
                        </div>
                        {svc.software && svc.software.length > 0 && (
                          <div className="text-emerald-300 text-[11px]">Software: {svc.software.join(", ")}</div>
                        )}
                        {svc.certNames && svc.certNames.length > 0 && (
                          <div className="text-gray-300 text-[11px] break-all">
                            TLS SANs: {svc.certNames.join(", ")}
                          </div>
                        )}
                        {svc.bannerPreview && (
                          <div className="text-gray-400 text-[11px] truncate">{svc.bannerPreview}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(results.censys.forwardDnsNames?.length ?? 0) > 0 && (
                <div className="space-y-2 pt-2 border-t border-cyber-border/60">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-gray-400 block">
                    Passive Forward DNS pada IP Ini ({results.censys.forwardDnsNames.length})
                  </span>
                  <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                    {(results.censys.forwardDnsNames || []).slice(0, 24).map((dom, idx) => (
                      <span key={`${dom}-${idx}`} className="px-2.5 py-1 bg-black/70 border border-cyber-border text-gray-200">
                        {dom}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {hasCoords && (
            <div className="tactical-card bg-black p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-white font-sans text-base tracking-wider">
                  <MapPin className="size-4 text-cyber-red" /> PETA_LOKASI_PERKIRAAN
                </h3>
                <a
                  href={`https://www.google.com/maps?q=${results.latitude},${results.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyber-red hover:text-white font-mono text-[11px] uppercase tracking-widest"
                >
                  BUKA GOOGLE MAPS ↗
                </a>
              </div>
              <div className="w-full h-64 border border-cyber-border overflow-hidden bg-neutral-950">
                <iframe
                  title="IP Location Map"
                  className="w-full h-full grayscale contrast-125 invert-[0.9] hue-rotate-180"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(results.longitude) - 0.05},${Number(results.latitude) - 0.05},${Number(results.longitude) + 0.05},${Number(results.latitude) + 0.05}&layer=mapnik&marker=${results.latitude},${results.longitude}`}
                />
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
