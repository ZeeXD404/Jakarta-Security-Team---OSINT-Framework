import React, { useState, useRef } from "react";
import { getDNSRecords, getWhoisInfo, getDomainIntel, downloadExportFile } from "../services/osintService";
import { DNSRecord, WhoisResult, DomainIntelResult } from "../types";
import { loadSubdomainsWordlist } from "../services/offlineDbLoader";
import { extractRegistrableDomain } from "../shared/urlThreatAnalyzer";
import { runWithConcurrency } from "../shared/usernameCatalog";
import { Database, Loader2, Search, Zap, Lock, Globe, FileText, ShieldCheck, ShieldAlert, Download, Radar } from "lucide-react";
import { motion } from "motion/react";

type SubTab = "dns_whois" | "ssl_headers" | "subdomains" | "robots";

interface BruteforceHit {
  fqdn: string;
  ip: string;
}

async function resolveSubdomainDoh(fqdn: string): Promise<string | null> {
  try {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(fqdn)}&type=A`);
    if (!res.ok) return null;
    const data = (await res.json()) as { Status?: number; Answer?: { type: number; data: string }[] };
    if (data.Status === 0 && Array.isArray(data.Answer) && data.Answer.length > 0) {
      const aRec = data.Answer.find((a) => a.type === 1) || data.Answer[0];
      return aRec?.data || "RESOLVED";
    }
    return null;
  } catch {
    return null;
  }
}

export default function NetworkTools() {
  const [domain, setDomain] = useState("");
  const [dnsResults, setDnsResults] = useState<DNSRecord[]>([]);
  const [whoisResults, setWhoisResults] = useState<WhoisResult | null>(null);
  const [domainIntel, setDomainIntel] = useState<DomainIntelResult | null>(null);
  const [subTab, setSubTab] = useState<SubTab>("dns_whois");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Active Subdomain Bruteforce state
  const [lastProbedDomain, setLastProbedDomain] = useState("");
  const [bruteRunning, setBruteRunning] = useState(false);
  const [bruteProgress, setBruteProgress] = useState(0);
  const [bruteHits, setBruteHits] = useState<BruteforceHit[]>([]);
  const bruteCancelRef = useRef(false);
  const bruteRunIdRef = useRef(0);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDomain = domain.trim().replace(/^https?:\/\//i, "").split("/")[0].split("?")[0];
    if (!cleanDomain) return;

    bruteCancelRef.current = true;
    bruteRunIdRef.current++;
    setLastProbedDomain(cleanDomain);
    setBruteRunning(false);
    setBruteHits([]);
    setBruteProgress(0);
    setLoading(true);
    setError("");
    setDnsResults([]);
    setWhoisResults(null);
    setDomainIntel(null);

    try {
      const [dnsData, whoisData, intelData] = await Promise.allSettled([
        getDNSRecords(cleanDomain),
        getWhoisInfo(cleanDomain),
        getDomainIntel(cleanDomain)
      ]);

      if (dnsData.status === "fulfilled") setDnsResults(dnsData.value);
      if (whoisData.status === "fulfilled") setWhoisResults(whoisData.value);
      if (intelData.status === "fulfilled") setDomainIntel(intelData.value);

      if (dnsData.status === "rejected" && whoisData.status === "rejected" && intelData.status === "rejected") {
        setError("CORE_INFRA_UNREACHABLE: PROBE_TIMEOUT_OR_DNS_SEC_VIOLATION");
      }
    } catch {
      setError("CORE_INFRA_UNREACHABLE: PROBE_TIMEOUT_OR_DNS_SEC_VIOLATION");
    } finally {
      setLoading(false);
    }
  };

  const handleActiveSubdomainBrute = async (limit: 150 | 1000) => {
    const cleanDomain = (lastProbedDomain || domain).trim().replace(/^https?:\/\//i, "").split("/")[0].split("?")[0];
    if (!cleanDomain || bruteRunning) return;

    const runId = ++bruteRunIdRef.current;
    const rootDomain = extractRegistrableDomain(cleanDomain).registrableDomain || cleanDomain;
    const wordlist = await loadSubdomainsWordlist();
    if (bruteRunIdRef.current !== runId || !wordlist || wordlist.length === 0) return;

    const subset = wordlist.slice(0, limit);
    bruteCancelRef.current = false;
    setBruteRunning(true);
    setBruteProgress(0);
    setBruteHits([]);

    let done = 0;
    const found: BruteforceHit[] = [];

    await runWithConcurrency(subset, 12, async (sub) => {
      if (bruteCancelRef.current || bruteRunIdRef.current !== runId) return;
      const fqdn = `${sub}.${rootDomain}`;
      const ip = await resolveSubdomainDoh(fqdn);
      if (bruteCancelRef.current || bruteRunIdRef.current !== runId) return;
      done++;
      if (ip) {
        found.push({ fqdn, ip });
        setBruteHits([...found]);
      }
      if (done % 10 === 0 || done === subset.length) {
        setBruteProgress(Math.round((done / subset.length) * 100));
      }
    });

    if (bruteRunIdRef.current === runId) {
      setBruteRunning(false);
      setBruteProgress(100);
    }
  };

  const handleExport = () => {
    const targetDomain = (lastProbedDomain || domain).trim();
    downloadExportFile(
      `jst-osint-domain-${targetDomain}.json`,
      JSON.stringify({ timestamp: new Date().toISOString(), domain: targetDomain, dnsResults, whoisResults, domainIntel, activeSubdomains: bruteHits }, null, 2),
      "application/json"
    );
  };

  const hasAnyResult = dnsResults.length > 0 || Boolean(whoisResults) || Boolean(domainIntel);
  const totalSubdomainsCount = new Set([
    ...(domainIntel?.subdomains || []),
    ...bruteHits.map((b) => b.fqdn)
  ]).size;

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Arsitektur Domain &amp; SSL
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          DNS Stack, RDAP WHOIS, TLS/SSL Inspection, Passive CT &amp; Active 3k-Wordlist Bruteforcer
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0">
        <input
          type="text"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="DOMAIN_TARGET (contoh: example.com)..."
          className="tactical-input sm:border-r-0"
        />
        <button type="submit" disabled={loading || !domain.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
          {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
          PROBE
        </button>
      </form>

      {error && (
        <div className="max-w-3xl mx-auto text-red-400 font-mono text-xs text-center bg-red-500/10 border border-red-500/40 p-4">
          [ {error} ]
        </div>
      )}

      {hasAnyResult && (
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-black/60 border border-cyber-border p-3.5">
            <div className="flex flex-wrap gap-2">
              {[
                { id: "dns_whois", label: "DNS & WHOIS", icon: Zap },
                { id: "ssl_headers", label: "SSL & Headers", icon: Lock },
                { id: "subdomains", label: `Subdomains (${totalSubdomainsCount})`, icon: Globe },
                { id: "robots", label: "Robots & Security.txt", icon: FileText }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id as SubTab)}
                  className={`min-h-[40px] px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider border flex items-center gap-2 transition-colors cursor-pointer tabular-nums ${
                    subTab === t.id
                      ? "bg-cyber-red text-black border-cyber-red font-bold"
                      : "bg-black/60 text-gray-300 border-cyber-border hover:text-white"
                  }`}
                >
                  <t.icon className="size-3.5" />
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExport}
              className="min-h-[40px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="size-3.5" /> Export JSON
            </button>
          </div>

          {domainIntel?.resolvedIp && (
            <div className="flex flex-wrap items-center gap-2 bg-black/50 border border-cyber-border px-4 py-3 font-mono text-[11px] uppercase tabular-nums">
              <span className="text-gray-400">IP_SERVER:</span>
              <span className="text-white font-bold">{domainIntel.resolvedIp}</span>
              {domainIntel.resolvedIpInfo?.asn && (
                <span className="px-2 py-0.5 border border-cyber-border text-gray-200">
                  {domainIntel.resolvedIpInfo.asn}
                </span>
              )}
              {domainIntel.resolvedIpInfo?.org && (
                <span className="text-gray-300 truncate max-w-xs">{domainIntel.resolvedIpInfo.org}</span>
              )}
              {domainIntel.resolvedIpInfo?.country_name && (
                <span className="px-2 py-0.5 border border-cyber-border text-cyan-300">
                  {domainIntel.resolvedIpInfo.city ? `${domainIntel.resolvedIpInfo.city}, ` : ""}
                  {domainIntel.resolvedIpInfo.country_name}
                </span>
              )}
              {domainIntel.resolvedIpInfo?.cloud_provider && (
                <span className="px-2 py-0.5 border border-cyan-500/50 bg-cyan-500/10 text-cyan-300">
                  {domainIntel.resolvedIpInfo.cloud_provider}
                </span>
              )}
              {domainIntel.resolvedIpInfo?.is_tor && (
                <span className="px-2 py-0.5 border border-red-500 bg-red-500/15 text-red-400 font-bold">
                  TOR EXIT
                </span>
              )}
            </div>
          )}

          {subTab === "dns_whois" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="tactical-card space-y-5">
                <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                  <Zap className="size-5 text-cyber-red" /> DNS_STACK
                </h3>
                <div className="space-y-3 font-mono text-xs max-h-[500px] overflow-y-auto pr-2">
                  {dnsResults.map((record, i) => (
                    <div key={i} className="bg-black/50 p-3 border border-cyber-border flex gap-4 transition-colors hover:border-cyber-red/40">
                      <span className="text-cyber-red font-bold w-14 shrink-0">{record.type}</span>
                      <span className="text-gray-300 break-all">{record.value || record.address || record.exchange || "NULL"}</span>
                    </div>
                  ))}
                  {dnsResults.length === 0 && <p className="text-gray-400 italic">Tidak ada rekaman DNS ditemukan.</p>}
                </div>
              </motion.div>

              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="tactical-card space-y-5">
                <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                  <Database className="size-5 text-cyber-red" /> DATA_PENDAFTAR
                </h3>
                <div className="max-h-[500px] overflow-y-auto pr-2 space-y-2.5 font-mono text-xs">
                  {whoisResults ? (
                    Object.entries(whoisResults).map(([key, value]) => {
                      if (value === null || value === undefined || key === "rdapConformance" || key === "notices" || key === "links") return null;
                      let displayValue = "";
                      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
                        displayValue = String(value);
                      } else if (Array.isArray(value)) {
                        if (value.length === 0) return null;
                        displayValue = value
                          .map((item) => {
                            if (typeof item === "string") return item;
                            if (item?.ldhName) return item.ldhName;
                            if (item?.eventAction && item?.eventDate) return `${item.eventAction}: ${item.eventDate}`;
                            if (item?.roles) return `${item.roles.join(", ")} (${item.handle || "entity"})`;
                            return JSON.stringify(item);
                          })
                          .join(" | ");
                      } else {
                        displayValue = JSON.stringify(value);
                      }
                      return (
                        <div key={key} className="flex flex-col border-b border-cyber-border bg-black/20 p-3 gap-1 overflow-hidden">
                          <span className="text-cyber-red/80 uppercase text-[11px] tracking-wider">{key}</span>
                          <span className="text-white break-all leading-snug">{displayValue}</span>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-gray-400 italic font-mono uppercase text-xs">Data RDAP tidak tersedia untuk domain ini.</p>
                  )}
                </div>
              </motion.div>
            </div>
          )}

          {subTab === "ssl_headers" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="tactical-card space-y-5">
                <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                  <Lock className="size-5 text-cyber-red" /> SERTIFIKAT_TLS_SSL
                </h3>
                {domainIntel?.ssl ? (
                  <div className="space-y-3 font-mono text-xs">
                    <div className="flex justify-between border-b border-cyber-border pb-2 gap-3">
                      <span className="text-gray-400 shrink-0">SUBJECT:</span>
                      <span className="text-white text-right break-all">{domainIntel.ssl.subject}</span>
                    </div>
                    <div className="flex justify-between border-b border-cyber-border pb-2 gap-3">
                      <span className="text-gray-400 shrink-0">ISSUER:</span>
                      <span className="text-white text-right break-all">{domainIntel.ssl.issuer}</span>
                    </div>
                    <div className="flex justify-between border-b border-cyber-border pb-2 gap-3 tabular-nums">
                      <span className="text-gray-400 shrink-0">VALIDITAS:</span>
                      <span className={domainIntel.ssl.daysRemaining !== null && domainIntel.ssl.daysRemaining > 14 ? "text-emerald-400" : "text-cyber-red"}>
                        {domainIntel.ssl.daysRemaining !== null ? `${domainIntel.ssl.daysRemaining} HARI TERSISA` : "-"}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-cyber-border pb-2 gap-3">
                      <span className="text-gray-400 shrink-0">PROTOKOL / CIPHER:</span>
                      <span className="text-white text-right">{domainIntel.ssl.protocol} // {domainIntel.ssl.cipher || "-"}</span>
                    </div>
                    {(domainIntel.ssl.sans?.length ?? 0) > 0 && (
                      <div className="pt-2">
                        <span className="text-gray-400 text-[11px] block mb-2 tabular-nums">SAN DOMAINS ({domainIntel.ssl.sans.length}):</span>
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                          {(domainIntel.ssl.sans || []).map((san) => (
                            <span key={san} className="px-2.5 py-1 bg-black border border-cyber-border text-[11px] text-gray-300">
                              {san}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-gray-400">Tidak ada sertifikat TLS aktif pada port 443.</p>
                )}
              </div>

              <div className="tactical-card space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                    <ShieldCheck className="size-5 text-cyber-red" /> HTTP_SECURITY_HEADERS
                  </h3>
                  {domainIntel?.http && (
                    <span className={`font-mono text-xs font-bold px-3 py-1 border tabular-nums ${domainIntel.http.securityScore >= 70 ? "border-emerald-500 text-emerald-400" : "border-yellow-500 text-yellow-400"}`}>
                      SCORE: {domainIntel.http.securityScore}%
                    </span>
                  )}
                </div>
                {domainIntel?.http ? (
                  <div className="space-y-3 font-mono text-xs">
                    <div className="flex justify-between text-[11px] text-gray-400 bg-black/50 p-3 border border-cyber-border tabular-nums">
                      <span>HTTP STATUS: <strong className="text-white">{domainIntel.http.statusCode}</strong></span>
                      <span>SERVER: <strong className="text-white">{domainIntel.http.server || "HIDDEN"}</strong></span>
                    </div>
                    <div className="space-y-2">
                      {(domainIntel.http.securityHeaders || []).map((h) => (
                        <div key={h.key} className="flex items-center justify-between bg-black/40 p-2.5 border border-cyber-border">
                          <span className="text-gray-200">{h.label}</span>
                          <span className={`flex items-center gap-1.5 font-bold text-[11px] ${h.present ? "text-emerald-400" : "text-cyber-red"}`}>
                            {h.present ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                            {h.present ? "PRESENT" : "MISSING"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="font-mono text-xs text-gray-400">Endpoint HTTPS tidak merespons.</p>
                )}
              </div>
            </div>
          )}

          {subTab === "subdomains" && (
            <div className="tactical-card space-y-5">
              <div className="flex flex-wrap justify-between items-center gap-3 border-b border-cyber-border pb-3">
                <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                  <Globe className="size-5 text-cyber-red" /> SUBDOMAIN DISCOVERY (CT + ACTIVE WORDLIST)
                </h3>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => void handleActiveSubdomainBrute(150)}
                    disabled={bruteRunning}
                    className="min-h-[36px] px-3 py-1.5 bg-cyan-500/10 border border-cyan-500/40 hover:bg-cyan-500 hover:text-black text-cyan-300 uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {bruteRunning ? <Loader2 className="size-3.5 animate-spin" /> : <Radar className="size-3.5" />}
                    {bruteRunning ? `BRUTEFORCE (${bruteProgress}%)` : "ACTIVE SCAN (TOP 150)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleActiveSubdomainBrute(1000)}
                    disabled={bruteRunning}
                    className="min-h-[36px] px-3 py-1.5 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Radar className="size-3.5" /> DEEP BRUTE (1.000)
                  </button>
                </div>
              </div>

              {bruteHits.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[11px] text-cyan-300 uppercase">
                    Active DoH Wordlist Discoveries ({bruteHits.length}):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-2 font-mono text-xs">
                    {bruteHits.map((hit) => (
                      <div key={hit.fqdn} className="bg-cyan-500/5 border border-cyan-500/40 p-3 flex items-center justify-between gap-2">
                        <span className="text-white truncate">{hit.fqdn}</span>
                        <span className="text-[11px] text-cyan-300 shrink-0 tabular-nums">{hit.ip}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="font-mono text-[11px] text-gray-400 uppercase">
                  Certificate Transparency Log (crt.sh — {domainIntel?.subdomains?.length ?? 0}):
                </div>
                {domainIntel && (domainIntel.subdomains?.length ?? 0) > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[380px] overflow-y-auto pr-2 font-mono text-xs">
                    {(domainIntel.subdomains || []).map((sub) => (
                      <div key={sub} className="bg-black/50 border border-cyber-border p-3 text-gray-200 truncate hover:border-cyber-red/50">
                        {sub}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-gray-400">
                    Tidak ada subdomain publik tercatat di crt.sh (coba tombol Active Scan DoH di atas).
                  </p>
                )}
              </div>
            </div>
          )}

          {subTab === "robots" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="tactical-card space-y-4">
                <h3 className="text-white font-sans text-lg uppercase tracking-widest">ROBOTS.TXT DISALLOW &amp; SITEMAPS</h3>
                {domainIntel && ((domainIntel.robotsDisallow?.length ?? 0) > 0 || (domainIntel.sitemaps?.length ?? 0) > 0) ? (
                  <div className="space-y-2 max-h-80 overflow-y-auto font-mono text-xs">
                    {(domainIntel.robotsDisallow || []).map((path, idx) => (
                      <div key={idx} className="bg-black/50 border border-cyber-border p-2.5 text-cyber-red">
                        Disallow: {path}
                      </div>
                    ))}
                    {(domainIntel.sitemaps || []).map((sm, idx) => (
                      <div key={idx} className="bg-black/50 border border-cyber-border p-2.5 text-emerald-400 break-all">
                        Sitemap: {sm}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-gray-400">Tidak ada aturan Disallow/Sitemap pada robots.txt.</p>
                )}
              </div>

              <div className="tactical-card space-y-4">
                <h3 className="text-white font-sans text-lg uppercase tracking-widest">.WELL-KNOWN/SECURITY.TXT</h3>
                {domainIntel?.securityTxt ? (
                  <pre className="bg-black/60 border border-cyber-border p-4 font-mono text-xs text-gray-200 whitespace-pre-wrap max-h-80 overflow-y-auto">
                    {domainIntel.securityTxt}
                  </pre>
                ) : (
                  <p className="font-mono text-xs text-gray-400">File security.txt tidak ditemukan.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
