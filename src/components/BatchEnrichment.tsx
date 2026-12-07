import React, { useRef, useState } from "react";
import {
  Layers,
  Upload,
  Play,
  Pause,
  Square,
  RotateCcw,
  Trash2,
  Download,
  GitBranch,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  ChevronRight
} from "lucide-react";
import { BatchEnrichItem } from "../types";
import {
  downloadExportFile,
  getEmailIntel,
  getIPInfo,
  getSocialIntel,
  scanUsername
} from "../services/osintService";
import { ingestBatchItems } from "../services/investigationStore";
import { cn } from "../lib/utils";

interface Props {
  onOpenWorkspace?: (subTab: "graph" | "map" | "timeline" | "gaia") => void;
}

type KindOverride = "auto" | "email" | "username" | "ip";

const MAX_BATCH_TARGETS = 100;
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HEADER_WORDS = new Set(["target", "email", "username", "handle", "user", "ip", "ip_address", "query", "identifier"]);

function detectKind(raw: string, override: KindOverride): "email" | "username" | "ip" {
  if (override !== "auto") return override;
  if (IPV4_REGEX.test(raw)) return "ip";
  if (EMAIL_REGEX.test(raw)) return "email";
  return "username";
}

function parseBatchInput(rawText: string, override: KindOverride): BatchEnrichItem[] {
  const tokens = rawText
    .split(/[\r\n,;\t]+/)
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);

  const seen = new Set<string>();
  const items: BatchEnrichItem[] = [];

  for (const tok of tokens) {
    if (HEADER_WORDS.has(tok.toLowerCase())) continue;
    const kind = detectKind(tok, override);
    const cleaned = kind === "username" ? tok.replace(/^@+/, "") : tok;
    if (!cleaned || cleaned.length > 160) continue;

    const key = `${kind}:${cleaned.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({
      id: `${key}-${items.length}`,
      target: cleaned,
      kind,
      status: "queued",
      summary: "Menunggu antrean...",
      highlights: []
    });

    if (items.length >= MAX_BATCH_TARGETS) break;
  }
  return items;
}

function escapeCsvCell(val: string | number | undefined): string {
  const str = String(val ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function BatchEnrichment({ onOpenWorkspace }: Props) {
  const [rawInput, setRawInput] = useState("");
  const [kindOverride, setKindOverride] = useState<KindOverride>("auto");
  const [delayMs, setDelayMs] = useState<number>(800);
  const [concurrency, setConcurrency] = useState<1 | 2>(1);
  const [items, setItems] = useState<BatchEnrichItem[]>([]);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [synced, setSynced] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [parseNotice, setParseNotice] = useState<string | null>(null);

  const abortRef = useRef(false);
  const pausedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${content}` : content));
      setParseNotice(`Berkas "${file.name}" dimuat. Klik "Muat ke Antrean" untuk memproses.`);
    } catch {
      setParseNotice("Gagal membaca isi berkas teks/CSV.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLoadQueue = () => {
    const parsed = parseBatchInput(rawInput, kindOverride);
    setItems(parsed);
    setSynced(false);
    setSelectedId(null);
    if (parsed.length === 0) {
      setParseNotice("Tidak ada target valid yang terdeteksi dari input.");
    } else if (parsed.length >= MAX_BATCH_TARGETS) {
      setParseNotice(`Antrean dibatasi maksimal ${MAX_BATCH_TARGETS} target per sesi.`);
    } else {
      setParseNotice(`${parsed.length} target unik siap diproses.`);
    }
  };

  const processSingleItem = async (item: BatchEnrichItem): Promise<BatchEnrichItem> => {
    const t0 = performance.now();
    try {
      if (item.kind === "email") {
        const res = await getEmailIntel(item.target);
        const highlights: string[] = [];
        if (res.breaches?.length) highlights.push(`${res.breaches.length} kebocoran data`);
        if (res.infostealerIntel?.compromised) highlights.push(`${res.infostealerIntel.totalLogs} log infostealer`);
        if (res.githubProfile?.login) highlights.push(`GitHub: @${res.githubProfile.login}`);
        if (res.gravatar?.preferredUsername || res.gravatar?.displayName) {
          highlights.push(`Gravatar: ${res.gravatar.preferredUsername || res.gravatar.displayName}`);
        }
        if (res.duolingoProfile?.username) highlights.push(`Duolingo: @${res.duolingoProfile.username}`);
        if (res.pgpKeys?.length) highlights.push(`${res.pgpKeys.length} kunci PGP`);
        if (res.microsoftAuth?.exists) highlights.push(`Microsoft: ${res.microsoftAuth.accountType || "Aktif"}`);
        if (res.validation?.provider) highlights.push(`MX: ${res.validation.provider}`);

        return {
          ...item,
          status: "done",
          latencyMs: Math.round(performance.now() - t0),
          summary: highlights.length > 0 ? highlights.slice(0, 3).join(" · ") : "Email valid, tidak ada anomali publik.",
          highlights,
          rawEmailIntel: res
        };
      }

      if (item.kind === "ip") {
        const res = await getIPInfo(item.target);
        const highlights: string[] = [];
        const loc = [res.city, res.country_name].filter(Boolean).join(", ");
        if (loc) highlights.push(`Lokasi: ${loc}`);
        if (res.isp || res.org) highlights.push(`ISP: ${res.isp || res.org}`);
        if (res.asn) highlights.push(`ASN: ${res.asn}`);
        if (res.is_tor) highlights.push("Tor Exit Node");
        if (res.is_proxy) highlights.push("Terindikasi Proxy/VPN");
        if (res.is_hosting) highlights.push("Datacenter/Hosting");
        const listedCount = (res.blacklists || []).filter((b) => b.listed).length;
        if (listedCount > 0) highlights.push(`${listedCount} DNSBL listed`);

        return {
          ...item,
          status: "done",
          latencyMs: Math.round(performance.now() - t0),
          summary: highlights.slice(0, 3).join(" · ") || "Lookup IP selesai.",
          highlights,
          rawIpInfo: res
        };
      }

      // Username enrichment
      const [socialSettled, scanSettled] = await Promise.allSettled([
        getSocialIntel(item.target),
        scanUsername(item.target, { mode: "standard" })
      ]);
      const socialRes = socialSettled.status === "fulfilled" ? socialSettled.value : undefined;
      const scanRes = scanSettled.status === "fulfilled" ? scanSettled.value : [];
      const foundSites = scanRes.filter((r) => r.exists);

      const highlights: string[] = [];
      if (foundSites.length > 0) highlights.push(`${foundSites.length} platform terkonfirmasi`);
      if (socialRes?.github) highlights.push(`GitHub (${socialRes.github.publicRepos} repo)`);
      if (socialRes?.github?.leakedCommitEmails?.length) {
        highlights.push(`${socialRes.github.leakedCommitEmails.length} email commit`);
      }
      if (socialRes?.reddit) highlights.push(`Reddit (${socialRes.reddit.totalKarma} karma)`);
      if (socialRes?.telegram) highlights.push(`Telegram: ${socialRes.telegram.title}`);
      if (socialRes?.keybase) highlights.push(`Keybase (${socialRes.keybase.proofs.length} proof)`);
      if (socialRes?.behavioralProfile?.estimatedTimezone) {
        highlights.push(`Est. Zona Waktu: ${socialRes.behavioralProfile.estimatedTimezone}`);
      }

      if (!socialRes && scanSettled.status === "rejected") {
        throw new Error("Semua probe username gagal merespons.");
      }

      return {
        ...item,
        status: "done",
        latencyMs: Math.round(performance.now() - t0),
        summary: highlights.slice(0, 3).join(" · ") || `${foundSites.length} jejak ditemukan`,
        highlights,
        rawSocialIntel: socialRes,
        rawUsernameHits: foundSites
      };
    } catch (err: any) {
      return {
        ...item,
        status: "error",
        latencyMs: Math.round(performance.now() - t0),
        summary: "Gagal memproses target",
        highlights: [],
        errorMessage: err?.response?.data?.error || err?.message || "Timeout / Network error"
      };
    }
  };

  const runQueue = async (targetItems: BatchEnrichItem[]) => {
    const queueIndices = targetItems
      .map((it, idx) => (it.status === "queued" ? idx : -1))
      .filter((idx) => idx >= 0);

    if (queueIndices.length === 0) return;

    abortRef.current = false;
    pausedRef.current = false;
    setRunning(true);
    setPaused(false);
    setSynced(false);

    let cursor = 0;
    const worker = async () => {
      while (cursor < queueIndices.length) {
        if (abortRef.current) break;
        while (pausedRef.current && !abortRef.current) {
          await new Promise((r) => setTimeout(r, 250));
        }
        if (abortRef.current) break;

        const idx = queueIndices[cursor++];
        if (idx === undefined) break;

        const currentItem = targetItems[idx];
        setItems((prev) =>
          prev.map((it, i) => (i === idx ? { ...it, status: "running", summary: "Sedang memindai..." } : it))
        );

        const finished = await processSingleItem(currentItem);
        if (abortRef.current) {
          setItems((prev) =>
            prev.map((it, i) =>
              i === idx && it.status === "running"
                ? { ...it, status: "queued", summary: "Dihentikan (siap dilanjutkan)" }
                : it
            )
          );
          break;
        }
        setItems((prev) => prev.map((it, i) => (i === idx ? finished : it)));

        if (cursor < queueIndices.length && delayMs > 0 && !abortRef.current) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    };

    const workerCount = Math.min(concurrency, queueIndices.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    setRunning(false);
    setPaused(false);
  };

  const handleStart = () => {
    let working = items;
    if (working.length === 0 && rawInput.trim()) {
      working = parseBatchInput(rawInput, kindOverride);
      setItems(working);
    }
    if (!working.some((i) => i.status === "queued")) return;
    runQueue(working);
  };

  const handleTogglePause = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  const handleCancel = () => {
    abortRef.current = true;
    pausedRef.current = false;
    setItems((prev) =>
      prev.map((it) =>
        it.status === "running"
          ? { ...it, status: "queued", summary: "Dihentikan (siap dilanjutkan)" }
          : it
      )
    );
    setRunning(false);
    setPaused(false);
  };

  const handleRetryFailed = () => {
    const reset = items.map((it) =>
      it.status === "error" ? { ...it, status: "queued" as const, errorMessage: undefined, summary: "Antrean ulang..." } : it
    );
    setItems(reset);
    runQueue(reset);
  };

  const handleClearAll = () => {
    if (running) return;
    setItems([]);
    setSelectedId(null);
    setSynced(false);
    setParseNotice(null);
  };

  const handleSyncToWorkspace = () => {
    ingestBatchItems(items);
    setSynced(true);
  };

  const handleExportCsv = () => {
    const header = "target,kind,status,latency_ms,summary,highlights";
    const rows = items.map((it) =>
      [
        escapeCsvCell(it.target),
        escapeCsvCell(it.kind),
        escapeCsvCell(it.status),
        escapeCsvCell(it.latencyMs ?? ""),
        escapeCsvCell(it.summary),
        escapeCsvCell(it.highlights.join(" | "))
      ].join(",")
    );
    downloadExportFile(`jst-batch-enrichment-${Date.now()}.csv`, [header, ...rows].join("\n"), "text/csv;charset=utf-8");
  };

  const handleExportJson = () => {
    downloadExportFile(
      `jst-batch-enrichment-${Date.now()}.json`,
      JSON.stringify({ exportedAt: new Date().toISOString(), total: items.length, items }, null, 2),
      "application/json"
    );
  };

  const doneCount = items.filter((i) => i.status === "done").length;
  const errorCount = items.filter((i) => i.status === "error").length;
  const completedCount = doneCount + errorCount;
  const progressPct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
  const selectedItem = items.find((i) => i.id === selectedId) || null;

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="border-b border-cyber-border pb-5">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] text-white">
          Bulk Target Batch Enrichment
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Pemrosesan Antrean Otomatis CSV / Multi-Baris (Email · Username · Alamat IP)
        </p>
      </div>

      {/* Input & Queue Controls */}
      <div className="tactical-card space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="font-mono text-xs uppercase tracking-widest text-gray-300 flex items-center gap-2">
            <Layers className="size-4 text-cyber-red" />
            <span>Daftar Target Investigasi (Maks. {MAX_BATCH_TARGETS} Entitas)</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={running}
              className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Upload className="size-3.5" />
              <span>Unggah CSV / TXT</span>
            </button>
          </div>
        </div>

        <textarea
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          disabled={running}
          rows={5}
          placeholder={"Tempel daftar target per baris atau dipisah koma...\nContoh:\nalice@example.com\njohn_doe99\n8.8.8.8"}
          className="tactical-input font-mono text-xs leading-relaxed"
          spellCheck={false}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Tipe Target</label>
            <select
              value={kindOverride}
              onChange={(e) => setKindOverride(e.target.value as KindOverride)}
              disabled={running}
              className="tactical-input py-2.5 text-xs"
            >
              <option value="auto">Deteksi Otomatis (Email / IP / Username)</option>
              <option value="email">Paksa Mode Email</option>
              <option value="username">Paksa Mode Username</option>
              <option value="ip">Paksa Mode Alamat IP</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Jeda Rate-Limit</label>
            <select
              value={delayMs}
              onChange={(e) => setDelayMs(Number(e.target.value))}
              disabled={running}
              className="tactical-input py-2.5 text-xs"
            >
              <option value={500}>500 ms (Cepat)</option>
              <option value={800}>800 ms (Seimbang)</option>
              <option value={1500}>1500 ms (Aman API Publik)</option>
              <option value={2500}>2500 ms (Anti-Throttle Ketat)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Konkurensi Antrean</label>
            <select
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value) as 1 | 2)}
              disabled={running}
              className="tactical-input py-2.5 text-xs"
            >
              <option value={1}>1 Worker (Sekuensial Aman)</option>
              <option value={2}>2 Worker (Paralel Terkontrol)</option>
            </select>
          </div>
        </div>

        {parseNotice && (
          <p className="font-mono text-xs text-gray-300 bg-black/60 border border-cyber-border px-3 py-2">
            {parseNotice}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleLoadQueue}
            disabled={running || !rawInput.trim()}
            className="min-h-[42px] px-4 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red font-mono text-xs uppercase cursor-pointer disabled:opacity-40"
          >
            Muat ke Antrean
          </button>

          {!running ? (
            <button
              type="button"
              onClick={handleStart}
              disabled={
                items.length > 0
                  ? !items.some((i) => i.status === "queued")
                  : !rawInput.trim()
              }
              className="tactical-btn min-h-[42px] py-2 px-5"
            >
              <Play className="size-4" />
              <span>Mulai Proses Batch</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleTogglePause}
                className="min-h-[42px] px-4 py-2 border border-amber-500/60 bg-amber-950/30 text-amber-200 hover:bg-amber-500 hover:text-black font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
              >
                <Pause className="size-4" />
                <span>{paused ? "Lanjutkan" : "Jeda Antrean"}</span>
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[42px] px-4 py-2 border border-red-500/60 bg-red-950/30 text-red-200 hover:bg-red-500 hover:text-black font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
              >
                <Square className="size-4" />
                <span>Hentikan</span>
              </button>
            </>
          )}

          {errorCount > 0 && !running && (
            <button
              type="button"
              onClick={handleRetryFailed}
              className="min-h-[42px] px-4 py-2 border border-cyber-border bg-black text-amber-300 hover:border-amber-400 font-mono text-xs uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>Ulangi Gagal ({errorCount})</span>
            </button>
          )}

          {items.length > 0 && !running && (
            <button
              type="button"
              onClick={handleClearAll}
              className="min-h-[42px] px-3.5 py-2 border border-cyber-border bg-black text-gray-400 hover:text-red-400 font-mono text-xs uppercase flex items-center gap-1.5 ml-auto cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              <span>Bersihkan</span>
            </button>
          )}
        </div>
      </div>

      {/* Queue Progress & Actions */}
      {items.length > 0 && (
        <div className="space-y-6">
          <div className="tactical-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
              <div className="flex flex-wrap items-center gap-5 tabular-nums">
                <span className="text-gray-300">
                  PROGRES: <strong className="text-white">{completedCount}/{items.length} ({progressPct}%)</strong>
                </span>
                <span className="text-emerald-400">BERHASIL: {doneCount}</span>
                <span className="text-red-400">GAGAL: {errorCount}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncToWorkspace}
                  disabled={doneCount === 0}
                  className="min-h-[36px] px-3.5 py-1.5 border border-cyber-red bg-cyber-red/15 text-cyber-red hover:bg-cyber-red hover:text-black disabled:opacity-40 font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <GitBranch className="size-3.5" />
                  <span>{synced ? "Tersinkron ke Graf" : "Sinkron ke Graf & Kronologi"}</span>
                </button>
                {synced && onOpenWorkspace && (
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace("graph")}
                    className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-white hover:border-cyber-red font-mono text-[11px] uppercase cursor-pointer"
                  >
                    Buka Graf
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="size-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="size-3.5" /> JSON
                </button>
              </div>
            </div>

            <div className="w-full h-2 bg-black border border-cyber-border overflow-hidden">
              <div
                className="h-full bg-cyber-red transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Results Table & Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className={cn("tactical-card overflow-x-auto", selectedItem ? "lg:col-span-2" : "lg:col-span-3")}>
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-cyber-border text-gray-400 text-[11px] uppercase">
                    <th className="py-2.5 pr-3">Target</th>
                    <th className="py-2.5 pr-3">Tipe</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3">Latensi</th>
                    <th className="py-2.5 pr-2">Ringkasan Temuan</th>
                    <th className="py-2.5 w-6"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyber-border/50">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedId(item.id === selectedId ? null : item.id)}
                      className={cn(
                        "cursor-pointer transition-colors",
                        selectedId === item.id ? "bg-cyber-red/10" : "hover:bg-white/5"
                      )}
                    >
                      <td className="py-2.5 pr-3 text-white font-bold">{item.target}</td>
                      <td className="py-2.5 pr-3 text-gray-400 uppercase">{item.kind}</td>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1.5">
                          {item.status === "done" && <CheckCircle2 className="size-3.5 text-emerald-400" />}
                          {item.status === "error" && <XCircle className="size-3.5 text-red-400" />}
                          {item.status === "running" && <Loader2 className="size-3.5 text-amber-300 animate-spin" />}
                          {item.status === "queued" && <Clock className="size-3.5 text-gray-500" />}
                          <span
                            className={cn(
                              "uppercase text-[11px]",
                              item.status === "done"
                                ? "text-emerald-400"
                                : item.status === "error"
                                ? "text-red-400"
                                : item.status === "running"
                                ? "text-amber-300"
                                : "text-gray-500"
                            )}
                          >
                            {item.status}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-gray-400 tabular-nums whitespace-nowrap">
                        {typeof item.latencyMs === "number" ? `${item.latencyMs} ms` : "-"}
                      </td>
                      <td className="py-2.5 pr-2 text-gray-300 max-w-md truncate">
                        {item.errorMessage ? `${item.summary} (${item.errorMessage})` : item.summary}
                      </td>
                      <td className="py-2.5 text-gray-500">
                        <ChevronRight className="size-4" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedItem && (
              <div className="tactical-card space-y-4">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                  <div>
                    <div className="font-mono text-xs text-cyber-red uppercase">Inspektor Entitas</div>
                    <div className="text-white font-bold text-sm mt-0.5 break-all">{selectedItem.target}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="font-mono text-xs text-gray-400 hover:text-white cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>

                {selectedItem.highlights.length > 0 ? (
                  <div className="space-y-1.5 font-mono text-xs">
                    <span className="text-[11px] uppercase text-gray-400 block">Sorotan Intelijen</span>
                    <ul className="space-y-1">
                      {selectedItem.highlights.map((h, idx) => (
                        <li key={idx} className="bg-black/60 border border-cyber-border px-2.5 py-1.5 text-gray-200">
                          {h}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="font-mono text-xs text-gray-400">Belum ada sorotan detail untuk target ini.</p>
                )}

                <div className="space-y-1.5">
                  <span className="font-mono text-[11px] uppercase text-gray-400 block">Payload Mentah</span>
                  <pre className="bg-black/80 border border-cyber-border p-3 font-mono text-[11px] text-gray-300 max-h-72 overflow-auto">
                    {JSON.stringify(
                      selectedItem.rawEmailIntel ||
                        (selectedItem.rawSocialIntel || selectedItem.rawUsernameHits?.length
                          ? {
                              socialIntel: selectedItem.rawSocialIntel || null,
                              platformHits: selectedItem.rawUsernameHits || []
                            }
                          : null) ||
                        selectedItem.rawIpInfo || {
                          target: selectedItem.target,
                          status: selectedItem.status,
                          error: selectedItem.errorMessage || null
                        },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
