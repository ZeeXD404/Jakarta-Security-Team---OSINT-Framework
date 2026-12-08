import React, { useState } from "react";
import {
  Archive,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Fingerprint,
  Globe,
  MapPin,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  UserCheck,
  Youtube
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

  const platformHits = Array.isArray(result?.platformHits) ? result.platformHits : [];
  const foundHits = platformHits.filter((p) => p.status === "found");
  const otherChecks = platformHits.filter((p) => p.status !== "found");
  const breaches = Array.isArray(result?.breaches) ? result.breaches : [];

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearch} className="tactical-card p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="font-mono text-sm text-white uppercase tracking-wider flex items-center gap-2">
            <Fingerprint className="size-4 text-cyber-red" /> Forensik Google GAIA ID &amp; Ekosistem Identitas Live
          </h3>
          <p className="font-mono text-xs text-gray-400">
            Analisis live lintas modul tanpa dorking: Google Calendar publik (.ics), YouTube Channel/Handle, Google Maps
            Contributor, Blogger, GitHub/GitLab/Gravatar, PGP Keyserver, serta deteksi akun terdaftar &amp; kebocoran data.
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
            {loading ? "MEMERIKSA LIVE..." : "ANALISIS GAIA"}
          </button>
        </div>
      </form>

      {error && (
        <div className="bg-red-500/10 border border-red-500/40 p-4 font-mono text-xs text-red-400">{error}</div>
      )}

      {result && (
        <div className="space-y-5">
          {/* OSINT Identity Dossier Banner */}
          <div className="tactical-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-cyber-red/40">
            <div className="flex items-start gap-4 min-w-0">
              {result.resolvedProfile?.avatarUrl ? (
                <img
                  src={result.resolvedProfile.avatarUrl}
                  alt={result.resolvedProfile.displayName || result.query}
                  referrerPolicy="no-referrer"
                  className="size-16 rounded-sm object-cover border border-cyber-red/50 shrink-0 bg-black"
                />
              ) : (
                <div className="size-16 rounded-sm border border-cyber-border bg-black/70 flex items-center justify-center shrink-0">
                  <Fingerprint className="size-7 text-cyber-red/70" />
                </div>
              )}

              <div className="font-mono text-xs space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 bg-cyber-red/15 border border-cyber-red/40 text-cyber-red text-[10px] uppercase">
                    {result.queryType === "gaia_id" ? "GAIA ID" : result.providerLabel || "Email OSINT"}
                  </span>
                  <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] uppercase">
                    {foundHits.length} Modul Terdeteksi
                  </span>
                  {breaches.length > 0 && (
                    <span className="px-2 py-0.5 bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] uppercase">
                      {breaches.length} Kebocoran
                    </span>
                  )}
                  {(result.infostealerCount || 0) > 0 && (
                    <span className="px-2 py-0.5 bg-red-500/20 border border-red-500/50 text-red-300 text-[10px] uppercase">
                      {result.infostealerCount} Log Stealer
                    </span>
                  )}
                </div>

                <div className="text-base font-bold text-white break-all">
                  {result.resolvedProfile?.displayName || result.query}
                </div>

                {result.resolvedProfile?.displayName && (
                  <div className="text-[11px] text-gray-400 break-all">{result.query}</div>
                )}

                {result.gaiaId && (
                  <div className="text-[11px] text-cyan-300 break-all">GAIA ID: {result.gaiaId}</div>
                )}

                {result.resolvedProfile?.aliases && result.resolvedProfile.aliases.length > 0 && (
                  <div className="text-[11px] text-gray-300">
                    Alias: {result.resolvedProfile.aliases.join(" · ")}
                  </div>
                )}

                {result.resolvedProfile?.location && (
                  <div className="text-[11px] text-gray-400 flex items-center gap-1">
                    <MapPin className="size-3 text-cyber-red shrink-0" />
                    <span>{result.resolvedProfile.location}</span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSyncToWorkspace}
              className="min-h-[40px] px-4 py-2 bg-cyber-red text-black font-mono font-bold text-[11px] uppercase hover:bg-white transition-colors flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Share2 className="size-3.5" />
              {synced ? "Tersinkron ke Graf & Kronologi" : "Kirim ke Graf & Kronologi"}
            </button>
          </div>

          {/* Core Summary Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
            <div className="tactical-card p-4 space-y-1.5">
              <div className="text-[11px] text-gray-400 uppercase">Status Ekosistem Google</div>
              <div className="text-sm font-bold text-white">
                {result.queryType === "gaia_id"
                  ? `GAIA ID: ${result.gaiaId}`
                  : result.isGoogleHosted
                  ? "MX Google / Gmail Terverifikasi"
                  : result.providerLabel || "Domain Non-Google MX"}
              </div>
              {result.gaiaId && result.queryType === "email" && (
                <div className="text-[11px] text-emerald-400">GAIA ID Terekspos: {result.gaiaId}</div>
              )}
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
              <div className="text-[11px] text-gray-400 uppercase">Identitas &amp; Kunci PGP</div>
              <div className="text-sm font-bold text-white">
                {result.resolvedProfile?.displayName ||
                  result.gravatarMatch?.displayName ||
                  result.pgpLinkedNames[0] ||
                  "Tidak ada nama publik terbuka"}
              </div>
              {result.pgpLinkedEmails.length > 0 && (
                <div className="text-[11px] text-gray-400 truncate">PGP UID: {result.pgpLinkedEmails.join(", ")}</div>
              )}
            </div>
          </div>

          {/* Live YouTube Channel Card */}
          {result.youtubeChannel?.found && (
            <div className="tactical-card p-5 border-emerald-500/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {result.youtubeChannel.avatarUrl ? (
                    <img
                      src={result.youtubeChannel.avatarUrl}
                      alt={result.youtubeChannel.title || "YouTube"}
                      referrerPolicy="no-referrer"
                      className="size-12 rounded-full object-cover border border-cyber-red/50 shrink-0"
                    />
                  ) : (
                    <Youtube className="size-8 text-cyber-red shrink-0" />
                  )}
                  <div className="font-mono text-xs min-w-0">
                    <div className="flex items-center gap-2 text-emerald-400 text-[10px] uppercase font-bold">
                      <Youtube className="size-3.5" /> Channel YouTube Terdeteksi Live
                    </div>
                    <div className="text-sm font-bold text-white truncate">
                      {result.youtubeChannel.title || result.youtubeChannel.handle}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {result.youtubeChannel.handle} · ID: {result.youtubeChannel.channelId}
                      {result.youtubeChannel.subscribers ? ` · ${result.youtubeChannel.subscribers}` : ""}
                    </div>
                  </div>
                </div>
                {result.youtubeChannel.url && (
                  <a
                    href={result.youtubeChannel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 py-1.5 bg-black/70 border border-cyber-border hover:border-cyber-red font-mono text-[11px] text-white flex items-center gap-1.5 shrink-0"
                  >
                    <span>Buka Channel</span>
                    <ExternalLink className="size-3.5 text-cyber-red" />
                  </a>
                )}
              </div>
              {result.youtubeChannel.description && (
                <p className="font-mono text-[11px] text-gray-400 leading-relaxed border-t border-cyber-border pt-2.5">
                  {result.youtubeChannel.description}
                </p>
              )}
            </div>
          )}

          {/* Live Google Maps Contributor Card */}
          {result.googleMapsContrib?.checked && (
            <div className="tactical-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="font-mono text-sm text-white uppercase flex items-center gap-2">
                  <MapPin className="size-4 text-cyber-red" /> Google Maps Contributor (GAIA Live)
                </h4>
                <a
                  href={result.googleMapsContrib.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[11px] text-cyan-300 hover:text-white flex items-center gap-1"
                >
                  <span>Buka Profil Maps</span>
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
              {result.googleMapsContrib.rateLimited ? (
                <p className="font-mono text-xs text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="size-4 shrink-0" />
                  Google Maps membatasi permintaan otomatis (HTTP 429). Gunakan tombol Buka Profil Maps untuk melihat ulasan &amp; foto secara langsung.
                </p>
              ) : result.googleMapsContrib.found ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                  <div className="bg-black/50 border border-cyber-border p-3">
                    <div className="text-[10px] text-gray-400 uppercase">Nama Kontributor</div>
                    <div className="text-white font-bold mt-1">{result.googleMapsContrib.name || "-"}</div>
                  </div>
                  <div className="bg-black/50 border border-cyber-border p-3">
                    <div className="text-[10px] text-gray-400 uppercase">Local Guide</div>
                    <div className="text-emerald-400 font-bold mt-1">{result.googleMapsContrib.localGuideLevel || "-"}</div>
                  </div>
                  <div className="bg-black/50 border border-cyber-border p-3">
                    <div className="text-[10px] text-gray-400 uppercase">Total Ulasan</div>
                    <div className="text-white font-bold mt-1 tabular-nums">{result.googleMapsContrib.reviewsCount ?? "-"}</div>
                  </div>
                  <div className="bg-black/50 border border-cyber-border p-3">
                    <div className="text-[10px] text-gray-400 uppercase">Total Foto</div>
                    <div className="text-white font-bold mt-1 tabular-nums">{result.googleMapsContrib.photosCount ?? "-"}</div>
                  </div>
                </div>
              ) : (
                <p className="font-mono text-xs text-gray-400">Profil Google Maps Contributor privat atau belum memiliki kontribusi publik.</p>
              )}
            </div>
          )}

          {/* Live Verified Hits (OSINT Industries Style) */}
          {foundHits.length > 0 && (
            <div className="tactical-card p-5 space-y-4 border-emerald-500/30">
              <h4 className="font-mono text-sm text-white uppercase flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-400" /> Akun &amp; Sinyal Terdeteksi Live ({foundHits.length})
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
                {foundHits.map((hit) => (
                  <div
                    key={hit.id}
                    className="p-3.5 bg-black/60 border border-emerald-500/35 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {hit.avatar ? (
                        <img
                          src={hit.avatar}
                          alt={hit.platform}
                          referrerPolicy="no-referrer"
                          className="size-10 rounded-sm object-cover border border-emerald-500/40 shrink-0"
                        />
                      ) : (
                        <div className="size-10 rounded-sm bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
                          <UserCheck className="size-4 text-emerald-400" />
                        </div>
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-white font-bold">{hit.platform}</span>
                          <span className="px-1.5 py-0.5 bg-emerald-500/15 text-emerald-300 text-[10px] uppercase">
                            TERDAFTAR
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-300 break-words">{hit.detail}</p>
                        {hit.createdAt && (
                          <div className="text-[10px] text-gray-500">Terdaftar/Dibuat: {hit.createdAt.slice(0, 10)}</div>
                        )}
                      </div>
                    </div>
                    {hit.url && (
                      <a
                        href={hit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 border border-cyber-border hover:border-cyber-red text-gray-300 hover:text-white shrink-0"
                        title={`Buka ${hit.platform}`}
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Breach Exposure Summary if Found */}
          {breaches.length > 0 && (
            <div className="tactical-card p-5 space-y-3 border-amber-500/40">
              <h4 className="font-mono text-sm text-amber-300 uppercase flex items-center gap-2">
                <ShieldAlert className="size-4 text-amber-400" /> Indeks Kebocoran Data Publik ({breaches.length})
              </h4>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                {breaches.slice(0, 24).map((b) => (
                  <span key={b} className="px-2.5 py-1 bg-amber-500/10 border border-amber-500/30 text-amber-200">
                    {b}
                  </span>
                ))}
                {breaches.length > 24 && (
                  <span className="px-2.5 py-1 bg-black/50 border border-cyber-border text-gray-400">
                    +{breaches.length - 24} lainnya
                  </span>
                )}
              </div>
            </div>
          )}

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

          {/* Blogger Profile */}
          {result.bloggerProfile?.found && (
            <div className="tactical-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-mono text-sm text-white uppercase flex items-center gap-2">
                  <Globe className="size-4 text-cyber-red" /> Profil Blogger: {result.bloggerProfile.name || result.gaiaId}
                </h4>
                <a
                  href={result.bloggerProfile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[11px] text-cyan-300 flex items-center gap-1"
                >
                  <span>Buka Blogger</span>
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
              {result.bloggerProfile.blogs && result.bloggerProfile.blogs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs">
                  {result.bloggerProfile.blogs.map((b) => (
                    <a
                      key={b.url}
                      href={b.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2.5 bg-black/50 border border-cyber-border hover:border-cyber-red flex items-center justify-between gap-2 text-gray-200"
                    >
                      <span className="truncate">{b.title}</span>
                      <ExternalLink className="size-3.5 shrink-0 text-cyber-red" />
                    </a>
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

          {/* Remaining Probed Services Status Grid */}
          {otherChecks.length > 0 && (
            <div className="tactical-card p-5 space-y-3">
              <h4 className="font-mono text-xs text-gray-400 uppercase tracking-wider">
                Status Modul Probe Lainnya ({otherChecks.length})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 font-mono text-[11px]">
                {otherChecks.map((chk) => (
                  <div
                    key={chk.id}
                    className="p-3 bg-black/40 border border-cyber-border flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-gray-200 font-bold truncate">{chk.platform}</div>
                      <div className="text-[10px] text-gray-500 line-clamp-2">{chk.detail}</div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 text-[9px] uppercase shrink-0 border ${
                        chk.status === "rate_limited"
                          ? "border-amber-500/40 text-amber-300 bg-amber-500/10"
                          : chk.status === "error"
                          ? "border-red-500/40 text-red-300 bg-red-500/10"
                          : "border-cyber-border text-gray-400 bg-black/60"
                      }`}
                    >
                      {chk.status === "rate_limited" ? "LIMIT" : chk.status === "error" ? "TIMEOUT" : "NIHIL"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
