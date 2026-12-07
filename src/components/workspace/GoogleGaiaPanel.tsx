import React, { useState } from "react";
import {
  Calendar,
  ExternalLink,
  Fingerprint,
  MapPin,
  RefreshCw,
  Search,
  Share2,
  UserCheck,
  Archive
} from "lucide-react";
import { GoogleGaiaIntelResult } from "../../types";
import { resolveGoogleGaia } from "../../services/osintService";
import { ingestGaiaIntel } from "../../services/investigationStore";

interface Props {
  onSynced?: () => void;
}

export default function GoogleGaiaPanel({ onSynced }: Props) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GoogleGaiaIntelResult | null>(null);
  const [synced, setSynced] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setSynced(false);
    try {
      const data = await resolveGoogleGaia(clean);
      setResult(data);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || "Gagal memeriksa ekosistem Google / GAIA.");
    } finally {
      setLoading(false);
    }
  };

  const handleSyncToWorkspace = () => {
    if (!result) return;
    ingestGaiaIntel(result);
    setSynced(true);
    onSynced?.();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearch} className="tactical-card p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="font-mono text-sm text-white uppercase tracking-wider flex items-center gap-2">
            <Fingerprint className="size-4 text-cyber-red" /> Forensik Google GAIA ID &amp; Ekosistem Google
          </h3>
          <p className="font-mono text-xs text-gray-400">
            Masukkan alamat Email (Gmail / Google Workspace) atau 21-digit Google GAIA ID untuk memeriksa Google Calendar
            publik (.ics), arsip Google+ / Maps Contributor, identitas PGP terkait, serta pivot lintas layanan Google.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Contoh: target@gmail.com atau 108294726192038471625"
            className="tactical-input flex-1 py-3 text-xs"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="tactical-btn min-h-[44px] sm:w-52 whitespace-nowrap shrink-0"
          >
            {loading ? <RefreshCw className="size-4 animate-spin" /> : <Search className="size-4" />}
            {loading ? "MEMERIKSA..." : "ANALISIS GAIA"}
          </button>
        </div>
      </form>

      {error && (
        <div className="bg-red-500/10 border border-red-500/40 p-4 font-mono text-xs text-red-400">{error}</div>
      )}

      {result && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-black/60 border border-cyber-border p-4">
            <div className="font-mono text-xs space-y-1">
              <div className="text-gray-400">
                Mode: {result.queryType === "gaia_id" ? "Numerik GAIA ID" : "Email Google / Workspace"}
              </div>
              <div className="text-sm font-bold text-white break-all">{result.query}</div>
            </div>
            <button
              type="button"
              onClick={handleSyncToWorkspace}
              className="min-h-[40px] px-4 py-2 bg-cyber-red text-black font-mono font-bold text-[11px] uppercase hover:bg-white transition-colors flex items-center gap-2 cursor-pointer"
            >
              <Share2 className="size-3.5" />
              {synced ? "Tersinkron ke Graf & Kronologi" : "Kirim ke Graf & Kronologi"}
            </button>
          </div>

          {/* Core Summary Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
            <div className="tactical-card p-4 space-y-1.5">
              <div className="text-[11px] text-gray-400 uppercase">Status Hosting Google</div>
              <div className="text-sm font-bold text-white">
                {result.queryType === "gaia_id"
                  ? `GAIA ID: ${result.gaiaId}`
                  : result.isGoogleHosted
                  ? "MX Google / Gmail Terverifikasi"
                  : "Domain Non-Google MX"}
              </div>
            </div>

            <div className="tactical-card p-4 space-y-1.5">
              <div className="text-[11px] text-gray-400 uppercase">Google Calendar Publik</div>
              <div className={`text-sm font-bold ${result.publicCalendarFound ? "text-emerald-400" : "text-gray-300"}`}>
                {result.publicCalendarFound ? "TERBUKA (PUBLIC ICS)" : "PRIVAT / TIDAK AKTIF"}
              </div>
              {result.calendarTimezone && (
                <div className="text-[11px] text-gray-400">Zona Waktu: {result.calendarTimezone}</div>
              )}
            </div>

            <div className="tactical-card p-4 space-y-1.5">
              <div className="text-[11px] text-gray-400 uppercase">Identitas Terkorelasi</div>
              <div className="text-sm font-bold text-white">
                {result.gravatarMatch?.displayName ||
                  result.pgpLinkedNames[0] ||
                  "Belum ada nama terbuka"}
              </div>
              {result.pgpLinkedEmails.length > 0 && (
                <div className="text-[11px] text-gray-400 truncate">PGP UID: {result.pgpLinkedEmails.join(", ")}</div>
              )}
            </div>
          </div>

          {/* Public Google Calendar Events */}
          {result.publicCalendarFound && (
            <div className="tactical-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                <h4 className="font-mono text-sm text-white uppercase flex items-center gap-2">
                  <Calendar className="size-4 text-emerald-400" />
                  Kalender Publik: {result.calendarName || result.email}
                </h4>
                <span className="font-mono text-xs text-gray-400 tabular-nums">
                  {result.calendarEvents.length} agenda diekstrak
                </span>
              </div>
              {result.calendarEvents.length === 0 ? (
                <p className="font-mono text-xs text-gray-400">Kalender publik aktif tetapi tidak berisi event mendatang/terbaru.</p>
              ) : (
                <div className="divide-y divide-cyber-border font-mono text-xs">
                  {result.calendarEvents.map((ev, i) => (
                    <div key={i} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-white font-bold">{ev.summary}</div>
                        {ev.location && <div className="text-gray-400 text-[11px]">Lokasi: {ev.location}</div>}
                      </div>
                      <div className="text-cyan-300 tabular-nums text-[11px] shrink-0">{ev.start}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Wayback Snapshots */}
          {result.waybackSnapshots.length > 0 && (
            <div className="tactical-card p-5 space-y-3">
              <h4 className="font-mono text-sm text-white uppercase flex items-center gap-2">
                <Archive className="size-4 text-cyber-red" /> Arsip Historis Wayback Machine
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
                {result.waybackSnapshots.map((wb) => (
                  <a
                    key={wb.targetUrl}
                    href={wb.archiveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3.5 bg-black/50 border border-cyber-border hover:border-cyber-red transition-colors flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-white font-bold">{wb.label}</div>
                      <div className="text-[11px] text-gray-400 tabular-nums">
                        {wb.snapshotsCount} snapshot · Pertama: {wb.firstTimestamp?.slice(0, 8)}
                      </div>
                    </div>
                    <ExternalLink className="size-4 text-cyber-red shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Google Ecosystem Pivot Matrix */}
          <div className="tactical-card p-5 space-y-4">
            <h4 className="font-mono text-sm text-white uppercase flex items-center gap-2">
              <UserCheck className="size-4 text-cyber-red" /> Pivot Ekosistem Google (Maps Contributor, Docs &amp; YouTube)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
              {result.pivotLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 bg-black/50 border border-cyber-border hover:border-cyber-red transition-colors flex items-start justify-between gap-3 group"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-white font-bold group-hover:text-cyber-red transition-colors flex items-center gap-1.5">
                      {link.category === "Maps" && <MapPin className="size-3.5 text-cyber-red shrink-0" />}
                      {link.label}
                    </div>
                    <p className="text-[11px] text-gray-400 leading-relaxed">{link.description}</p>
                  </div>
                  <ExternalLink className="size-4 text-gray-400 group-hover:text-cyber-red shrink-0 mt-0.5" />
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
