import React, { useEffect, useRef, useState } from "react";
import CryptoJS from "crypto-js";
import {
  FileCheck2,
  ShieldCheck,
  ShieldAlert,
  Download,
  Upload,
  Copy,
  Check,
  Hash,
  FileText,
  Clock
} from "lucide-react";
import { EvidentiaryReportManifest } from "../types";
import {
  getInvestigationState,
  InvestigationState,
  subscribeInvestigation
} from "../services/investigationStore";
import { downloadExportFile } from "../services/osintService";
import { buildEvidentiaryPdfBytes } from "../utils/pdfEvidentiaryBuilder";
import { copyToClipboard } from "../utils/clipboard";
import { cn } from "../lib/utils";

interface Props {
  onOpenWorkspace?: (subTab: "graph" | "map" | "timeline" | "gaia") => void;
}

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSort);
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = canonicalSort(obj[key]);
    }
    return sorted;
  }
  return value;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalSort(value));
}

async function computeSha256Hex(text: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(text);
      const digest = await window.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      // Fallback to CryptoJS in non-secure contexts
    }
  }
  return CryptoJS.SHA256(text).toString(CryptoJS.enc.Hex);
}

async function computeManifestDigests(manifest: Omit<EvidentiaryReportManifest, "digests">): Promise<EvidentiaryReportManifest["digests"]> {
  const entitiesSha256 = await computeSha256Hex(
    canonicalJson({ nodes: manifest.evidence.nodes, edges: manifest.evidence.edges })
  );
  const geospatialSha256 = await computeSha256Hex(canonicalJson(manifest.evidence.locations));
  const timelineSha256 = await computeSha256Hex(canonicalJson(manifest.evidence.timeline));

  const masterSealSha256 = await computeSha256Hex(
    canonicalJson({
      schemaVersion: manifest.schemaVersion,
      caseId: manifest.caseId,
      caseTitle: manifest.caseTitle,
      investigatorName: manifest.investigatorName,
      unitOrOrganization: manifest.unitOrOrganization,
      classification: manifest.classification,
      executiveSummary: manifest.executiveSummary,
      generatedAtUtc: manifest.generatedAtUtc,
      generatedAtWib: manifest.generatedAtWib,
      counts: manifest.counts,
      entitiesSha256,
      geospatialSha256,
      timelineSha256
    })
  );

  return {
    entitiesSha256,
    geospatialSha256,
    timelineSha256,
    masterSealSha256
  };
}

function formatWibTimestamp(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(date);
    return `${parts} WIB (UTC+7)`;
  } catch {
    const wib = new Date(date.getTime() + 7 * 3600 * 1000);
    return `${wib.toISOString().replace("T", " ").slice(0, 19)} WIB (UTC+7)`;
  }
}

function defaultCaseId(): string {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `JST-CASE-${d}-${suffix}`;
}

interface VerificationOutcome {
  filename: string;
  valid: boolean;
  caseId: string;
  generatedAtUtc: string;
  checks: {
    label: string;
    recorded: string;
    recomputed: string;
    matched: boolean;
  }[];
  error?: string;
}

export default function ForensicReportGenerator({ onOpenWorkspace }: Props) {
  const [caseState, setCaseState] = useState<InvestigationState>(() => getInvestigationState());

  const [caseId, setCaseId] = useState<string>(() => defaultCaseId());
  const [caseTitle, setCaseTitle] = useState<string>(() => getInvestigationState().caseTitle || "Investigasi Aktif JSTeam");
  const [investigatorName, setInvestigatorName] = useState("Tim Investigasi JakartaSec");
  const [unitOrOrganization, setUnitOrOrganization] = useState("Divisi Forensik Digital & OSINT");
  const [classification, setClassification] = useState<EvidentiaryReportManifest["classification"]>("TERBATAS");
  const [executiveSummary, setExecutiveSummary] = useState("");

  const [manifest, setManifest] = useState<EvidentiaryReportManifest | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  // Verifier state
  const [verification, setVerification] = useState<VerificationOutcome | null>(null);
  const verifyInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeInvestigation((next) => {
      setCaseState(next);
    });
  }, []);

  // Invalidate cached manifest whenever dossier metadata or workspace evidence changes
  useEffect(() => {
    setManifest(null);
  }, [caseId, caseTitle, investigatorName, unitOrOrganization, classification, executiveSummary, caseState]);

  const handleCopy = async (key: string, val: string) => {
    const ok = await copyToClipboard(val);
    if (ok) {
      setCopiedHash(key);
      setTimeout(() => setCopiedHash(null), 1800);
    }
  };

  const buildCurrentManifest = async (): Promise<EvidentiaryReportManifest> => {
    const now = new Date();
    const baseManifest: Omit<EvidentiaryReportManifest, "digests"> = {
      schemaVersion: "JST-COC-1.0",
      caseId: caseId.trim() || defaultCaseId(),
      caseTitle: caseTitle.trim() || "Investigasi Tanpa Judul",
      investigatorName: investigatorName.trim() || "Analis JSTeam",
      unitOrOrganization: unitOrOrganization.trim() || "Unit Forensik Digital",
      classification,
      executiveSummary:
        executiveSummary.trim() ||
        `Laporan korelasi bukti digital yang menghimpun ${caseState.nodes.length} entitas, ${caseState.edges.length} relasi, ${caseState.locations.length} titik koordinat, dan ${caseState.timeline.length} catatan kronologi.`,
      generatedAtUtc: now.toISOString(),
      generatedAtWib: formatWibTimestamp(now),
      counts: {
        nodes: caseState.nodes.length,
        edges: caseState.edges.length,
        locations: caseState.locations.length,
        timelineEvents: caseState.timeline.length
      },
      evidence: {
        nodes: caseState.nodes,
        edges: caseState.edges,
        locations: caseState.locations,
        timeline: caseState.timeline
      }
    };

    const digests = await computeManifestDigests(baseManifest);
    return { ...baseManifest, digests };
  };

  const handleSealManifest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setGenerating(true);
    try {
      const sealed = await buildCurrentManifest();
      setManifest(sealed);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    setGenerating(true);
    try {
      const target = manifest || (await buildCurrentManifest());
      if (!manifest) setManifest(target);
      const pdfBytes = buildEvidentiaryPdfBytes(target);
      const safeBytes = new Uint8Array(pdfBytes.length);
      safeBytes.set(pdfBytes);
      const blob = new Blob([safeBytes.buffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${target.caseId.replace(/[^a-zA-Z0-9._-]+/g, "_")}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadJson = async () => {
    setGenerating(true);
    try {
      const target = manifest || (await buildCurrentManifest());
      if (!manifest) setManifest(target);
      downloadExportFile(
        `${target.caseId.replace(/[^a-zA-Z0-9._-]+/g, "_")}.coc.json`,
        JSON.stringify(target, null, 2),
        "application/json"
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleVerifyFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as EvidentiaryReportManifest;
      if (!parsed || parsed.schemaVersion !== "JST-COC-1.0" || !parsed.digests || !parsed.evidence) {
        setVerification({
          filename: file.name,
          valid: false,
          caseId: parsed?.caseId || "-",
          generatedAtUtc: parsed?.generatedAtUtc || "-",
          checks: [],
          error: "Format berkas tidak sesuai skema JST-COC-1.0 atau blok evidence/digests hilang."
        });
        return;
      }

      const recomputed = await computeManifestDigests({
        schemaVersion: parsed.schemaVersion,
        caseId: parsed.caseId,
        caseTitle: parsed.caseTitle,
        investigatorName: parsed.investigatorName,
        unitOrOrganization: parsed.unitOrOrganization,
        classification: parsed.classification,
        executiveSummary: parsed.executiveSummary,
        generatedAtUtc: parsed.generatedAtUtc,
        generatedAtWib: parsed.generatedAtWib,
        counts: parsed.counts,
        evidence: parsed.evidence
      });

      const checks = [
        {
          label: "Master Dossier Seal (SHA-256)",
          recorded: parsed.digests.masterSealSha256,
          recomputed: recomputed.masterSealSha256,
          matched: parsed.digests.masterSealSha256 === recomputed.masterSealSha256
        },
        {
          label: "Entities & Graph Digest",
          recorded: parsed.digests.entitiesSha256,
          recomputed: recomputed.entitiesSha256,
          matched: parsed.digests.entitiesSha256 === recomputed.entitiesSha256
        },
        {
          label: "Geospatial Coordinates Digest",
          recorded: parsed.digests.geospatialSha256,
          recomputed: recomputed.geospatialSha256,
          matched: parsed.digests.geospatialSha256 === recomputed.geospatialSha256
        },
        {
          label: "Timeline Events Digest",
          recorded: parsed.digests.timelineSha256,
          recomputed: recomputed.timelineSha256,
          matched: parsed.digests.timelineSha256 === recomputed.timelineSha256
        }
      ];

      setVerification({
        filename: file.name,
        valid: checks.every((c) => c.matched),
        caseId: parsed.caseId,
        generatedAtUtc: parsed.generatedAtUtc,
        checks
      });
    } catch {
      setVerification({
        filename: file.name,
        valid: false,
        caseId: "-",
        generatedAtUtc: "-",
        checks: [],
        error: "Berkas JSON tidak valid atau rusak."
      });
    } finally {
      if (verifyInputRef.current) verifyInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="border-b border-cyber-border pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] text-white">
            Laporan Forensik Chain of Custody
          </h2>
          <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
            Generator Berkas PDF &amp; Manifest JSON dengan Timestamp Presisi dan Segel Kriptografi SHA-256
          </p>
        </div>
        {onOpenWorkspace && (
          <button
            type="button"
            onClick={() => onOpenWorkspace("graph")}
            className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-xs uppercase cursor-pointer self-start sm:self-auto"
          >
            Lihat Graf &amp; Peta Kasus
          </button>
        )}
      </div>

      {/* Live Inventory Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono">
        <div className="tactical-card py-4">
          <div className="text-[11px] text-gray-400 uppercase">Entitas Graf</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{caseState.nodes.length}</div>
        </div>
        <div className="tactical-card py-4">
          <div className="text-[11px] text-gray-400 uppercase">Relasi Terpetakan</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{caseState.edges.length}</div>
        </div>
        <div className="tactical-card py-4">
          <div className="text-[11px] text-gray-400 uppercase">Titik Geospasial</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{caseState.locations.length}</div>
        </div>
        <div className="tactical-card py-4">
          <div className="text-[11px] text-gray-400 uppercase">Event Kronologi</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{caseState.timeline.length}</div>
        </div>
      </div>

      {/* Metadata & Seal Form */}
      <form onSubmit={handleSealManifest} className="tactical-card space-y-5">
        <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest border-b border-cyber-border pb-3">
          <FileCheck2 className="size-4" />
          <span>Identitas Dossier &amp; Parameter Audit</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-mono text-xs">
          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Nomor Referensi Kasus</label>
            <input
              type="text"
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              className="tactical-input py-2.5 text-xs tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Klasifikasi Keamanan</label>
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value as EvidentiaryReportManifest["classification"])}
              className="tactical-input py-2.5 text-xs"
            >
              <option value="RAHASIA">RAHASIA (CONFIDENTIAL)</option>
              <option value="TERBATAS">TERBATAS (RESTRICTED)</option>
              <option value="INTERNAL AUDIT">INTERNAL AUDIT</option>
              <option value="PUBLIK">PUBLIK / TERBUKA</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Judul Investigasi</label>
            <input
              type="text"
              value={caseTitle}
              onChange={(e) => setCaseTitle(e.target.value)}
              className="tactical-input py-2.5 text-xs"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Nama Penyidik / Analis</label>
            <input
              type="text"
              value={investigatorName}
              onChange={(e) => setInvestigatorName(e.target.value)}
              className="tactical-input py-2.5 text-xs"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Unit / Instansi</label>
            <input
              type="text"
              value={unitOrOrganization}
              onChange={(e) => setUnitOrOrganization(e.target.value)}
              className="tactical-input py-2.5 text-xs"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-gray-400 uppercase mb-1.5">Ringkasan Eksekutif &amp; Catatan Penyidik</label>
            <textarea
              rows={3}
              value={executiveSummary}
              onChange={(e) => setExecutiveSummary(e.target.value)}
              placeholder="Ringkasan temuan kunci, korelasi identitas, dan kesimpulan investigasi..."
              className="tactical-input py-2.5 text-xs leading-relaxed"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="submit" disabled={generating} className="tactical-btn min-h-[44px] py-2 px-5">
            <Hash className="size-4" />
            <span>{generating ? "MENGHITUNG SEGEL..." : "Hitung Segel SHA-256 & Buat Manifest"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={generating}
            className="min-h-[44px] px-4 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
          >
            <FileText className="size-4 text-cyber-red" />
            <span>Unduh Laporan Resmi (.PDF)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            disabled={generating}
            className="min-h-[44px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
          >
            <Download className="size-4 text-cyber-red" />
            <span>Unduh Manifest CoC (.coc.json)</span>
          </button>
        </div>
      </form>

      {/* Generated SHA-256 Seals Preview */}
      {manifest && (
        <div className="tactical-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border pb-3">
            <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs uppercase tracking-widest">
              <ShieldCheck className="size-4" />
              <span>Segel Kriptografi Chain of Custody Terbentuk</span>
            </div>
            <div className="font-mono text-[11px] text-gray-400 flex items-center gap-3 tabular-nums">
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" /> UTC: {manifest.generatedAtUtc}
              </span>
              <span>WIB: {manifest.generatedAtWib}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 font-mono text-xs">
            {[
              { key: "master", label: "Master Dossier Seal (SHA-256)", value: manifest.digests.masterSealSha256 },
              { key: "entities", label: "Entities & Graph Digest", value: manifest.digests.entitiesSha256 },
              { key: "geo", label: "Geospatial Digest", value: manifest.digests.geospatialSha256 },
              { key: "timeline", label: "Timeline Events Digest", value: manifest.digests.timelineSha256 }
            ].map((row) => (
              <div
                key={row.key}
                className="bg-black/70 border border-cyber-border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <span className="text-gray-400 text-[11px] uppercase shrink-0">{row.label}</span>
                <div className="flex items-center gap-2 min-w-0">
                  <code className="text-emerald-300 text-[11px] truncate tabular-nums">{row.value}</code>
                  <button
                    type="button"
                    onClick={() => handleCopy(row.key, row.value)}
                    className="min-h-[32px] min-w-[32px] p-1.5 inline-flex items-center justify-center text-gray-400 hover:text-white shrink-0 cursor-pointer"
                    title="Salin SHA-256"
                    aria-label={`Salin ${row.label}`}
                  >
                    {copiedHash === row.key ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Integrity Tamper Verifier */}
      <div className="tactical-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cyber-border pb-3">
          <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
            <ShieldCheck className="size-4" />
            <span>Verifikator Integritas Berkas Bukti (.coc.json)</span>
          </div>
          <div>
            <input
              ref={verifyInputRef}
              type="file"
              accept=".json,.coc.json,application/json"
              onChange={handleVerifyFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => verifyInputRef.current?.click()}
              className="min-h-[36px] px-3.5 py-1.5 border border-cyber-border bg-black text-white hover:border-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="size-3.5" />
              <span>Uji Keaslian Berkas .coc.json</span>
            </button>
          </div>
        </div>

        {!verification ? (
          <p className="font-mono text-xs text-gray-500">
            Unggah berkas manifest <code className="text-gray-300">.coc.json</code> untuk menghitung ulang seluruh hash SHA-256 dan mendeteksi ada tidaknya modifikasi bukti pasca-ekspor.
          </p>
        ) : (
          <div className="space-y-4 font-mono text-xs">
            <div
              className={cn(
                "p-3.5 border flex items-start gap-3",
                verification.valid
                  ? "border-emerald-500/50 bg-emerald-950/20 text-emerald-200"
                  : "border-red-500/60 bg-red-950/25 text-red-200"
              )}
            >
              {verification.valid ? (
                <ShieldCheck className="size-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="size-5 text-red-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-bold uppercase">
                  {verification.valid
                    ? "TERVERIFIKASI ASLI — CHAIN OF CUSTODY UTUH"
                    : "TERINDIKASI PERUBAHAN / TAMPER DETECTED"}
                </div>
                <div className="text-[11px] opacity-80 tabular-nums">
                  Berkas: {verification.filename} · Kasus: {verification.caseId} · Timestamp UTC: {verification.generatedAtUtc}
                </div>
                {verification.error && <div className="text-red-300">{verification.error}</div>}
              </div>
            </div>

            {verification.checks.length > 0 && (
              <div className="space-y-2">
                {verification.checks.map((c) => (
                  <div key={c.label} className="bg-black/70 border border-cyber-border p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-300 uppercase text-[11px]">{c.label}</span>
                      <span className={cn("text-[11px] font-bold", c.matched ? "text-emerald-400" : "text-red-400")}>
                        {c.matched ? "COCOK / VALID" : "TIDAK COCOK"}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-400 truncate tabular-nums">Tercatat: {c.recorded}</div>
                    <div className="text-[11px] text-gray-300 truncate tabular-nums">Hitung Ulang: {c.recomputed}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
