import React, { useState } from "react";
import { motion } from "motion/react";
import {
  Search,
  ExternalLink,
  ShieldAlert,
  FileCode,
  Database,
  Key,
  HardDrive,
  Terminal as TerminalIcon,
  Copy,
  Check,
  Radar,
  Loader2,
  Download,
  Cloud,
  Landmark
} from "lucide-react";
import { runDomainRecon, downloadExportFile } from "../services/osintService";
import { DomainReconResult } from "../types";
import { copyToClipboard } from "../utils/clipboard";

interface DorkCategory {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  queries: {
    label: string;
    query: (target: string) => string;
  }[];
}

const dorkCategories: DorkCategory[] = [
  {
    id: "files",
    name: "Exposed Files",
    icon: FileCode,
    queries: [
      { label: "PDF Documents", query: (t) => `site:${t} filetype:pdf` },
      { label: "Excel & CSV Sheets", query: (t) => `site:${t} (filetype:xls OR filetype:xlsx OR filetype:csv)` },
      { label: "Word & Presentations", query: (t) => `site:${t} (filetype:doc OR filetype:docx OR filetype:ppt OR filetype:pptx)` },
      { label: "Archive Backups", query: (t) => `site:${t} (filetype:bak OR filetype:old OR filetype:zip OR filetype:tar.gz)` },
      { label: "Confidential Reports", query: (t) => `site:${t} filetype:pdf ("rahasia" OR "confidential" OR "internal use only")` },
      { label: "Invoices & Receipts", query: (t) => `site:${t} (filetype:pdf OR filetype:xlsx) ("invoice" OR "kwitansi" OR "faktur")` }
    ]
  },
  {
    id: "cloud",
    name: "Cloud & Buckets",
    icon: Cloud,
    queries: [
      { label: "AWS S3 Buckets", query: (t) => `(site:s3.amazonaws.com OR site:s3-ap-southeast-1.amazonaws.com) "${t}"` },
      { label: "Google Cloud Storage", query: (t) => `site:storage.googleapis.com "${t}"` },
      { label: "Azure Blob Storage", query: (t) => `site:blob.core.windows.net "${t}"` },
      { label: "DigitalOcean Spaces", query: (t) => `site:digitaloceanspaces.com "${t}"` },
      { label: "Firebase Real-Time DB", query: (t) => `site:firebaseio.com "${t}"` },
      { label: "GitHub / GitLab Leaks", query: (t) => `(site:github.com OR site:gitlab.com) "${t}" ("API_KEY" OR "SECRET" OR "PASSWORD")` }
    ]
  },
  {
    id: "config",
    name: "Configurations",
    icon: HardDrive,
    queries: [
      { label: "Environment Files", query: (t) => `site:${t} (".env" OR ".git/config" OR ".svn/entries")` },
      { label: "PHP & WordPress Configs", query: (t) => `site:${t} ("config.php" OR "wp-config.php" OR "wp-config.bak")` },
      { label: "Web Configs / XML", query: (t) => `site:${t} filetype:config "connectionString"` },
      { label: "Docker & Compose", query: (t) => `site:${t} ("docker-compose.yml" OR "Dockerfile")` },
      { label: "YAML / JSON Secrets", query: (t) => `site:${t} (filetype:yml OR filetype:yaml OR filetype:json) ("token" OR "secret")` },
      { label: "PHP Info Pages", query: (t) => `site:${t} inurl:phpinfo.php OR intitle:"phpinfo()"` }
    ]
  },
  {
    id: "database",
    name: "Database & Logs",
    icon: Database,
    queries: [
      { label: "SQL Dumps", query: (t) => `site:${t} (filetype:sql OR intext:"INSERT INTO" OR intext:"CREATE TABLE")` },
      { label: "Access & Error Logs", query: (t) => `site:${t} filetype:log ("access" OR "error" OR "stack trace")` },
      { label: "MongoDB / Redis URIs", query: (t) => `site:${t} (intext:"MONGODB_URI" OR intext:"REDIS_URL" OR intext:"db_password")` },
      { label: "phpMyAdmin / Adminer", query: (t) => `site:${t} (inurl:phpmyadmin OR inurl:adminer OR intitle:"phpMyAdmin")` },
      { label: "Kibana / Grafana Dashboards", query: (t) => `site:${t} (inurl:kibana OR intitle:"Grafana" OR inurl:app/dashboards)` }
    ]
  },
  {
    id: "vuln",
    name: "Vulnerabilities & Panels",
    icon: ShieldAlert,
    queries: [
      { label: "SQL Syntax Errors", query: (t) => `site:${t} (intext:"sql syntax error" OR intext:"mysql_fetch_array" OR intext:"ODBC Driver")` },
      { label: "Open Redirects", query: (t) => `site:${t} (inurl:redir OR inurl:url=http OR inurl:returnUrl=http)` },
      { label: "Admin & Login Portals", query: (t) => `site:${t} (inurl:admin OR inurl:login OR inurl:signin OR inurl:wp-login)` },
      { label: "Directory Listings", query: (t) => `site:${t} intitle:"index of /" (parent directory OR "last modified")` },
      { label: "Swagger / OpenAPI Docs", query: (t) => `site:${t} (inurl:swagger OR inurl:api-docs OR intitle:"Swagger UI")` },
      { label: "GraphQL Endpoints", query: (t) => `site:${t} (inurl:graphql OR intitle:"GraphiQL")` }
    ]
  },
  {
    id: "auth",
    name: "Credentials & Tokens",
    icon: Key,
    queries: [
      { label: "Public Passwords", query: (t) => `site:${t} (intext:"password" OR intext:"passphrase" OR intext:"kata sandi")` },
      { label: "API / AWS / GCP Keys", query: (t) => `site:${t} (intext:"AKIA" OR intext:"AIza" OR intext:"API_KEY" OR intext:"SECRET_KEY")` },
      { label: "SSH Private Keys", query: (t) => `site:${t} ("-----BEGIN RSA PRIVATE KEY-----" OR "-----BEGIN OPENSSH PRIVATE KEY-----")` },
      { label: "Bearer / JWT Tokens", query: (t) => `site:${t} ("Authorization: Bearer" OR "eyJhbGciOi")` },
      { label: "Pastebin / Paste Leaks", query: (t) => `(site:pastebin.com OR site:rentry.co OR site:ghostbin.site) "${t}"` }
    ]
  },
  {
    id: "id_gov",
    name: "Indonesia Sector OSINT",
    icon: Landmark,
    queries: [
      { label: "Dokumen .go.id", query: (t) => `site:go.id "${t}" filetype:pdf` },
      { label: "Skripsi & Jurnal .ac.id", query: (t) => `site:ac.id "${t}" filetype:pdf` },
      { label: "Tender LPSE & Pengadaan", query: (t) => `(site:lpse.*.go.id OR site:lkpp.go.id) "${t}"` },
      { label: "Direktori AHU / NIB", query: (t) => `(site:ahu.go.id OR site:oss.go.id) "${t}"` },
      { label: "Putusan Mahkamah Agung", query: (t) => `site:putusan3.mahkamahagung.go.id "${t}"` },
      { label: "PDDIKTI / Kemendikbud", query: (t) => `(site:pddikti.kemdikbud.go.id OR site:kemdikbud.go.id) "${t}"` }
    ]
  },
  {
    id: "individual",
    name: "Individual OSINT",
    icon: Search,
    queries: [
      {
        label: "Social Media Profiles",
        query: (t) => `"${t}" (site:linkedin.com OR site:facebook.com OR site:instagram.com OR site:tiktok.com OR site:x.com)`
      },
      { label: "Public Mentions", query: (t) => `"${t}" -site:linkedin.com -site:facebook.com` },
      {
        label: "Resume / CV / Portfolio",
        query: (t) => `"${t}" (filetype:pdf OR filetype:doc OR filetype:docx) ("resume" OR "cv" OR "curriculum vitae" OR "daftar riwayat hidup")`
      },
      { label: "Email Patterns", query: (t) => `"${t}" ("@gmail.com" OR "@yahoo.com" OR "@outlook.com")` },
      { label: "Link Bio Aggregators", query: (t) => `"${t}" (site:linktr.ee OR site:lynk.id OR site:s.id OR site:bento.me)` },
      { label: "Directory Search", query: (t) => `intitle:"index of" "${t}"` }
    ]
  }
];

const GoogleDorker: React.FC = () => {
  const [target, setTarget] = useState("");
  const [dorkFilter, setDorkFilter] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<{ cat: string; idx: number } | null>(null);
  const [reconLoading, setReconLoading] = useState(false);
  const [reconError, setReconError] = useState("");
  const [reconResult, setReconResult] = useState<DomainReconResult | null>(null);
  const [customKeyword, setCustomKeyword] = useState("");
  const [customFiletype, setCustomFiletype] = useState("");

  const handleCopy = async (text: string, cat: string, idx: number) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedIndex({ cat, idx });
      setTimeout(() => setCopiedIndex(null), 2000);
    }
  };

  const handleLiveRecon = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = target.trim().replace(/^https?:\/\//i, "").split("/")[0];
    if (!clean) return;
    setReconLoading(true);
    setReconError("");
    setReconResult(null);
    try {
      const data = await runDomainRecon(clean);
      setReconResult(data);
    } catch (err: any) {
      setReconError(err.response?.data?.error || err.message || "Target harus berupa domain aktif untuk Live Recon.");
    } finally {
      setReconLoading(false);
    }
  };

  const effectiveTarget = target.trim() || "example.com";
  const customQuery = [
    effectiveTarget.includes(".") && !effectiveTarget.includes(" ") ? `site:${effectiveTarget}` : `"${effectiveTarget}"`,
    customFiletype.trim() ? `filetype:${customFiletype.trim()}` : "",
    customKeyword.trim() ? `"${customKeyword.trim()}"` : ""
  ]
    .filter(Boolean)
    .join(" ");

  const filterTerm = dorkFilter.trim().toLowerCase();
  const visibleCategories = dorkCategories
    .map((cat) => ({
      ...cat,
      queries: filterTerm
        ? cat.queries.filter(
            (q) =>
              q.label.toLowerCase().includes(filterTerm) ||
              cat.name.toLowerCase().includes(filterTerm) ||
              q.query(effectiveTarget).toLowerCase().includes(filterTerm)
          )
        : cat.queries
    }))
    .filter((cat) => cat.queries.length > 0);

  const totalDorks = dorkCategories.reduce((acc, c) => acc + c.queries.length, 0);

  const handleExportDorks = () => {
    const lines: string[] = [`# JST-OSINT Dorks (${totalDorks} Queries) for: ${effectiveTarget}`, `Custom: ${customQuery}`, ""];
    for (const cat of dorkCategories) {
      lines.push(`## ${cat.name}`);
      for (const q of cat.queries) {
        lines.push(`${q.label}: ${q.query(effectiveTarget)}`);
      }
      lines.push("");
    }
    downloadExportFile(
      `jst-osint-dorks-${effectiveTarget.replace(/[^a-z0-9.-]/gi, "_")}.txt`,
      lines.join("\n"),
      "text/plain;charset=utf-8;"
    );
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.3em] text-white">
          Google Dorking &amp; Live Recon
        </h2>
        <p className="mt-2 font-mono text-[11px] sm:text-xs text-gray-400 uppercase tracking-widest">
          Live Path Probe + {totalDorks} Offline Forensic Dork Matrix + Custom Query Builder
        </p>
      </div>

      <div className="max-w-4xl mx-auto space-y-4">
        <form onSubmit={handleLiveRecon} className="flex flex-col sm:flex-row gap-0">
          <div className="relative flex-1 group">
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="DOMAIN_ATAU_NAMA_TARGET (e.g., target.com atau Nama Seseorang)..."
              className="tactical-input !pr-12 sm:border-r-0"
            />
            <TerminalIcon className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red transition-colors" />
          </div>
          <button
            type="submit"
            disabled={reconLoading || !target.trim()}
            className="tactical-btn sm:w-52 whitespace-nowrap cursor-pointer"
          >
            {reconLoading ? <Loader2 className="animate-spin size-4" /> : <Radar className="size-4" />}
            LIVE RECON
          </button>
        </form>

        {/* Custom Builder + Filter + Export */}
        <div className="bg-black/50 border border-cyber-border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-cyber-red uppercase tracking-widest font-semibold">
              Custom Dork Builder &amp; Filter Matrix
            </span>
            <button
              type="button"
              onClick={handleExportDorks}
              className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="size-3.5" /> Export {totalDorks} Dorks (.TXT)
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={customKeyword}
              onChange={(e) => setCustomKeyword(e.target.value)}
              placeholder="Kata kunci tambahan (opsional)..."
              className="min-h-[40px] bg-black border border-cyber-border px-3 py-2 font-mono text-xs text-white focus:border-cyber-red focus:outline-none"
            />
            <input
              type="text"
              value={customFiletype}
              onChange={(e) => setCustomFiletype(e.target.value)}
              placeholder="Filetype (misal: pdf, sql, env)..."
              className="min-h-[40px] bg-black border border-cyber-border px-3 py-2 font-mono text-xs text-white focus:border-cyber-red focus:outline-none"
            />
            <input
              type="text"
              value={dorkFilter}
              onChange={(e) => setDorkFilter(e.target.value)}
              placeholder="Filter matriks (misal: s3, go.id, env)..."
              className="min-h-[40px] bg-black border border-cyber-border px-3 py-2 font-mono text-xs text-cyan-200 focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-3 bg-black/70 border border-cyber-border/60 p-3">
            <code className="font-mono text-xs text-gray-200 break-all">{customQuery}</code>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy(customQuery, "custom", 0)}
                className="min-h-[36px] min-w-[36px] p-2 border border-cyber-border text-cyber-red hover:border-cyber-red flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Salin query dork kustom"
              >
                {copiedIndex?.cat === "custom" ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(customQuery)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] min-w-[36px] p-2 border border-cyber-border text-white hover:border-white flex items-center justify-center transition-colors"
                aria-label="Buka query di Google"
              >
                <ExternalLink className="size-4" />
              </a>
            </div>
          </div>
        </div>

        {reconError && (
          <div className="p-3.5 bg-cyber-red/10 border border-cyber-red/40 font-mono text-xs text-cyber-red">
            {reconError}
          </div>
        )}

        {reconResult && (
          <div className="tactical-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border pb-3">
              <h3 className="font-mono text-sm text-white uppercase tracking-wider">
                LIVE_PATH_RECON // {reconResult.domain}
              </h3>
              <span className="font-mono text-[11px] text-gray-400 tabular-nums">
                IP: {reconResult.resolvedIp}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs">
              {(reconResult.probes || []).map((p) => (
                <div
                  key={p.path}
                  className={`p-3 border ${
                    p.confirmedExposed
                      ? "border-cyber-red bg-cyber-red/10"
                      : p.accessible
                      ? "border-green-500/40 bg-green-500/5"
                      : "border-cyber-border bg-black/50 opacity-75"
                  }`}
                >
                  <div className="text-[11px] text-gray-400 uppercase">{p.label}</div>
                  <div className="text-white font-bold truncate mt-0.5">{p.path}</div>
                  <div
                    className={`text-[11px] mt-1 tabular-nums ${
                      p.confirmedExposed ? "text-cyber-red font-bold" : "text-gray-400"
                    }`}
                  >
                    HTTP {p.status || "TIMEOUT"} {p.confirmedExposed ? "// EXPOSED" : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {visibleCategories.map((category) => (
          <motion.div
            key={category.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="tactical-card space-y-6"
          >
            <div className="flex items-center gap-4 border-b border-cyber-border pb-4">
              <div className="p-2 bg-cyber-red/5 border border-cyber-red/20">
                <category.icon className="size-5 text-cyber-red" />
              </div>
              <h3 className="text-xl font-sans font-bold uppercase tracking-widest text-white">
                {category.name}
              </h3>
            </div>

            <div className="space-y-3">
              {category.queries.map((q, idx) => {
                const queryText = q.query(effectiveTarget);
                const isCopied = copiedIndex?.cat === category.id && copiedIndex?.idx === idx;

                return (
                  <div key={idx} className="group relative">
                    <div className="flex flex-col gap-2 p-4 bg-black/40 border border-cyber-border transition-all group-hover:border-cyber-red/30 group-hover:bg-black/60">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-mono text-[11px] text-cyber-red uppercase tracking-widest font-semibold">
                          {q.label}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopy(queryText, category.id, idx)}
                            className="min-h-[36px] min-w-[36px] p-2 hover:bg-cyber-red/10 border border-cyber-border/70 hover:border-cyber-red/40 text-cyber-red flex items-center justify-center cursor-pointer transition-colors"
                            aria-label={`Salin query ${q.label}`}
                          >
                            {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </button>
                          <a
                            href={`https://www.google.com/search?q=${encodeURIComponent(queryText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] min-w-[36px] p-2 hover:bg-white/10 border border-cyber-border/70 hover:border-white/30 text-white flex items-center justify-center transition-colors"
                            aria-label={`Cari ${q.label} di Google`}
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                        </div>
                      </div>
                      <code className="font-mono text-[11px] sm:text-xs text-gray-300 break-all whitespace-pre-wrap select-all selection:bg-cyber-red selection:text-white leading-relaxed">
                        {queryText}
                      </code>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
};

export default GoogleDorker;
