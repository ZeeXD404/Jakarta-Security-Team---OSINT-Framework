import React, { useMemo, useState } from "react";
import {
  Search,
  Loader2,
  MessageSquare,
  Instagram,
  ExternalLink,
  ShieldAlert,
  AtSign,
  Github,
  Send,
  Terminal,
  Download,
  Clock,
  KeyRound,
  Link2,
  Archive,
  ShieldCheck,
  Mail,
  GitBranch
} from "lucide-react";
import { getSocialIntel, downloadExportFile } from "../services/osintService";
import { ingestSocialIntel } from "../services/investigationStore";
import { SocialIntelResult } from "../types";

function formatWaybackTs(raw?: string): string {
  if (!raw || raw.length < 8) return "-";
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

interface Props {
  onOpenWorkspace?: (subTab?: "graph" | "map" | "timeline" | "gaia") => void;
}

const SocialIntelligence: React.FC<Props> = ({ onOpenWorkspace }) => {
  const [target, setTarget] = useState("");
  const [submittedTarget, setSubmittedTarget] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [intel, setIntel] = useState<SocialIntelResult | null>(null);
  const [synced, setSynced] = useState(false);

  const getCommentDorks = (username: string) => {
    const cleanUsername = username.replace(/^@+/, "").trim();
    return [
      {
        platform: "Instagram",
        icon: Instagram,
        dorks: [
          { label: "Comment Mentions", query: `site:instagram.com "${cleanUsername}" "comment"` },
          { label: "Profile Discussions", query: `site:instagram.com "at ${cleanUsername}"` },
          { label: "Public Mentions", query: `"${cleanUsername}" site:instagram.com` }
        ]
      },
      {
        platform: "TikTok",
        icon: MessageSquare,
        dorks: [
          { label: "Comment Search", query: `site:tiktok.com "@${cleanUsername}" "comment"` },
          { label: "Video Tags", query: `site:tiktok.com "@${cleanUsername}"` },
          { label: "User Interactions", query: `site:tiktok.com intext:"${cleanUsername}"` }
        ]
      }
    ];
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = target.trim().replace(/^@+/, "");
    if (!clean) return;

    setLoading(true);
    setError("");
    setIntel(null);
    setSynced(false);
    setSubmittedTarget(clean);

    try {
      const data = await getSocialIntel(clean);
      setIntel(data);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || "Gagal mengambil intelijen sosial.");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!intel) return;
    downloadExportFile(
      `jst-osint-social-${intel.username}.json`,
      JSON.stringify({ timestamp: new Date().toISOString(), ...intel }, null, 2),
      "application/json"
    );
  };

  const hasLiveMatches = Boolean(
    intel &&
      (intel.github ||
        intel.reddit ||
        intel.hackerNews ||
        intel.telegram ||
        intel.keybase ||
        intel.gitlab ||
        intel.devto ||
        intel.linktree ||
        intel.mastodon ||
        (intel.wayback && intel.wayback.length > 0))
  );

  const maxHourly = useMemo(() => {
    const arr = intel?.behavioralProfile?.combinedHourlyUtc || [];
    return Math.max(1, ...arr);
  }, [intel]);

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Intel Sosmed &amp; Profil Perilaku
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          GitHub Commit Leaks · Keybase Proofs · Reddit &amp; UTC Timezone Profiler · Wayback CDX
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0 group">
        <div className="relative flex-1">
          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="USERNAME (TANPA @)..."
            className="tactical-input sm:border-r-0 pr-10"
          />
          <AtSign className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red/70 transition-colors pointer-events-none" />
        </div>
        <button type="submit" disabled={loading || !target.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
          {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
          IDENTIFIKASI
        </button>
      </form>

      {error && (
        <div className="max-w-3xl mx-auto text-red-400 font-mono text-xs text-center bg-red-500/10 border border-red-500/40 p-4">
          {error}
        </div>
      )}

      {intel && (
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
            <h3 className="font-mono text-sm text-white uppercase tracking-widest">
              Hasil Intelijen Mendalam · @{intel.username}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  ingestSocialIntel(intel);
                  setSynced(true);
                }}
                className={`min-h-[38px] px-3.5 py-2 border font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  synced
                    ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                    : "border-cyber-red/50 bg-cyber-red/10 text-cyber-red hover:bg-cyber-red hover:text-black"
                }`}
              >
                <GitBranch className="size-3.5" /> {synced ? "Tersinkron ke Graf" : "Kirim ke Graf & Kronologi"}
              </button>
              {onOpenWorkspace && (
                <button
                  type="button"
                  onClick={() => {
                    ingestSocialIntel(intel);
                    setSynced(true);
                    onOpenWorkspace("graph");
                  }}
                  className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-cyan-300 hover:border-cyan-400 font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Buka Graf <ExternalLink className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="size-3.5" /> Export JSON
              </button>
            </div>
          </div>

          {intel.sourcesStatus && intel.sourcesStatus.length > 0 && (
            <div className="bg-amber-950/25 border border-amber-500/35 px-4 py-3 font-mono text-xs text-amber-200 space-y-1.5">
              {intel.sourcesStatus.map((st, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <ShieldAlert className="size-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-amber-300">{st.source}:</strong> {st.detail}
                  </span>
                </div>
              ))}
            </div>
          )}

          {!hasLiveMatches && (
            <div className="p-6 bg-black/50 border border-cyber-border text-center font-mono text-xs text-gray-400">
              Tidak ditemukan profil publik langsung pada 10 sumber API terbuka untuk @{intel.username}. Gunakan Google
              Index Scouring di bawah untuk jejak Instagram/TikTok.
            </div>
          )}

          {/* Behavioral Profile & 24h UTC Activity Histogram */}
          {intel.behavioralProfile &&
            ((intel.behavioralProfile.sampleCount ?? 0) > 0 ||
              (intel.behavioralProfile.discoveredEmails?.length ?? 0) > 0 ||
              (intel.behavioralProfile.discoveredDomains?.length ?? 0) > 0 ||
              (intel.behavioralProfile.crossLinks?.length ?? 0) > 0) && (
              <div className="tactical-card space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-cyber-border pb-3">
                  <div className="flex items-center gap-2.5">
                    <Clock className="size-4 text-cyan-400" />
                    <h4 className="font-mono text-sm font-bold text-white uppercase tracking-wider">
                      Analisis Temporal UTC &amp; Jejak Lintas Akun
                    </h4>
                  </div>
                  <div className="font-mono text-xs tabular-nums text-cyan-300">
                    {intel.behavioralProfile.estimatedTimezone || "Zona Waktu Belum Konklusif"}
                  </div>
                </div>

                {(intel.behavioralProfile.sampleCount ?? 0) > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-gray-400 tabular-nums">
                      <span>Distribusi Aktivitas 24 Jam (UTC) · {intel.behavioralProfile.sampleCount} Event</span>
                      {intel.behavioralProfile.peakWindowUtc && (
                        <span className="text-emerald-400">Puncak: {intel.behavioralProfile.peakWindowUtc}</span>
                      )}
                    </div>
                    <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-1 items-end h-20 bg-black/60 border border-cyber-border p-2.5">
                      {(intel.behavioralProfile.combinedHourlyUtc || []).map((count, hour) => {
                        const pct = count === 0 ? 4 : Math.max(12, Math.round((count / maxHourly) * 100));
                        return (
                          <div
                            key={hour}
                            className="flex flex-col items-center justify-end h-full group"
                            title={`${String(hour).padStart(2, "0")}:00 UTC — ${count} event`}
                          >
                            <div
                              style={{ height: `${pct}%` }}
                              className={`w-full transition-colors ${
                                count > 0 ? "bg-cyan-500/80 group-hover:bg-cyan-300" : "bg-slate-800/70"
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex justify-between font-mono text-[11px] text-gray-400 tabular-nums">
                      <span>00:00 UTC</span>
                      <span>06:00 UTC</span>
                      <span>12:00 UTC</span>
                      <span>18:00 UTC</span>
                      <span>23:00 UTC</span>
                    </div>
                    <p className="font-mono text-[11px] text-gray-400">{intel.behavioralProfile.confidenceNote}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs pt-1">
                  <div className="bg-black/50 border border-cyber-border p-3.5 space-y-2">
                    <div className="text-[11px] text-emerald-400 uppercase flex items-center gap-1.5 font-semibold">
                      <Mail className="size-3.5" /> Email Terungkap ({intel.behavioralProfile.discoveredEmails?.length ?? 0})
                    </div>
                    {(intel.behavioralProfile.discoveredEmails?.length ?? 0) > 0 ? (
                      <div className="space-y-1">
                        {(intel.behavioralProfile.discoveredEmails || []).map((em) => (
                          <div key={em} className="text-gray-200 break-all select-all text-xs">
                            {em}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-500">Tidak ada email non-noreply.</p>
                    )}
                  </div>

                  <div className="bg-black/50 border border-cyber-border p-3.5 space-y-2">
                    <div className="text-[11px] text-violet-400 uppercase flex items-center gap-1.5 font-semibold">
                      <Link2 className="size-3.5" /> Domain Terkait ({intel.behavioralProfile.discoveredDomains?.length ?? 0})
                    </div>
                    {(intel.behavioralProfile.discoveredDomains?.length ?? 0) > 0 ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {(intel.behavioralProfile.discoveredDomains || []).map((dom) => (
                          <span key={dom} className="text-gray-200 text-xs">
                            {dom}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-500">Belum ada domain eksternal.</p>
                    )}
                  </div>

                  <div className="bg-black/50 border border-cyber-border p-3.5 space-y-2">
                    <div className="text-[11px] text-cyan-400 uppercase flex items-center gap-1.5 font-semibold">
                      <GitBranch className="size-3.5" /> Alias &amp; Nama ({intel.behavioralProfile.discoveredAliases?.length ?? 0})
                    </div>
                    {(intel.behavioralProfile.discoveredAliases?.length ?? 0) > 0 ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {(intel.behavioralProfile.discoveredAliases || []).map((al) => (
                          <span key={al} className="text-gray-200 text-xs">
                            {al}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-500">Tidak ada alias tambahan.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* GitHub Deep Card */}
            {intel.github && (
              <div className="tactical-card space-y-4">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {intel.github.avatar && (
                      <img
                        src={intel.github.avatar}
                        alt={intel.github.login}
                        referrerPolicy="no-referrer"
                        className="size-10 rounded border border-cyber-red/40 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="font-mono text-sm font-bold text-white flex items-center gap-2 truncate">
                        <Github className="size-4 text-cyber-red shrink-0" /> {intel.github.name || intel.github.login}
                      </h4>
                      <p className="font-mono text-[11px] text-gray-400 tabular-nums">
                        @{intel.github.login} · {intel.github.followers} followers · {intel.github.publicRepos} repos ·{" "}
                        {intel.github.sshKeysCount ?? 0} SSH · {intel.github.gpgKeysCount ?? 0} GPG
                      </p>
                    </div>
                  </div>
                  {intel.github.url && (
                    <a
                      href={intel.github.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                      title="Buka GitHub"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                  )}
                </div>

                {intel.github.bio && <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.github.bio}</p>}
                {(intel.github.location || intel.github.company) && (
                  <p className="font-mono text-[11px] text-gray-400">
                    {[intel.github.company, intel.github.location].filter(Boolean).join(" · ")}
                  </p>
                )}

                {intel.github.leakedCommitEmails && intel.github.leakedCommitEmails.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="font-mono text-[11px] text-emerald-400 uppercase font-semibold">
                      Email &amp; Author dari Commit Publik:
                    </span>
                    <div className="space-y-1.5">
                      {intel.github.leakedCommitEmails.map((leak) => (
                        <div
                          key={leak.email}
                          className="bg-black/60 border border-cyber-border px-3 py-2 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className={leak.isNoReply ? "text-gray-400" : "text-emerald-300 font-semibold select-all"}>
                            {leak.email}
                          </span>
                          <span className="text-[11px] text-gray-400">
                            {leak.authorName} · {leak.repo}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {intel.github.orgs && intel.github.orgs.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-mono text-[11px] text-cyan-400 uppercase font-semibold">Organisasi:</span>
                    <div className="flex flex-wrap gap-2">
                      {intel.github.orgs.map((org) => (
                        <a
                          key={org.login}
                          href={org.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-2.5 py-1.5 bg-black/50 border border-cyber-border hover:border-cyan-500 font-mono text-[11px] text-gray-200 inline-flex items-center gap-1.5"
                        >
                          {org.login} <ExternalLink className="size-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {(intel.github.repos?.length ?? 0) > 0 && (
                  <div className="space-y-2 pt-1">
                    <span className="font-mono text-[11px] text-cyber-red uppercase font-semibold">Repositori Terbaru:</span>
                    {(intel.github.repos || []).slice(0, 5).map((r) => (
                      <div key={r.name} className="bg-black/50 border border-cyber-border p-3 font-mono text-xs flex justify-between gap-2">
                        <div className="min-w-0">
                          <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-white hover:text-cyber-red font-bold truncate block">
                            {r.name}
                          </a>
                          {r.description && <p className="text-[11px] text-gray-400 truncate mt-0.5">{r.description}</p>}
                        </div>
                        <span className="text-[11px] text-gray-400 shrink-0 tabular-nums">
                          {r.language || "-"} · ★{r.stars}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Keybase Cryptographic Proofs */}
            {intel.keybase && (
              <div className="tactical-card space-y-4">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {intel.keybase.avatar && (
                      <img
                        src={intel.keybase.avatar}
                        alt={intel.keybase.username}
                        referrerPolicy="no-referrer"
                        className="size-10 rounded border border-emerald-500/40 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="font-mono text-sm font-bold text-white flex items-center gap-2 truncate">
                        <KeyRound className="size-4 text-emerald-400 shrink-0" /> Keybase: @{intel.keybase.username}
                      </h4>
                      <p className="font-mono text-[11px] text-gray-400 tabular-nums">
                        {intel.keybase.fullName || "Tanpa Nama"} · {intel.keybase.proofs?.length ?? 0} Bukti Terverifikasi
                      </p>
                    </div>
                  </div>
                  <a
                    href={intel.keybase.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka Keybase"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>

                {intel.keybase.bio && <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.keybase.bio}</p>}

                {(intel.keybase.proofs?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-mono text-[11px] text-emerald-400 uppercase font-semibold">
                      Bukti Kriptografis Lintas Akun:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(intel.keybase.proofs || []).map((p, idx) => (
                        <a
                          key={idx}
                          href={p.humanUrl || p.serviceUrl || intel.keybase?.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-black/60 border border-emerald-500/30 hover:border-emerald-400 p-2.5 font-mono text-[11px] flex items-center justify-between gap-2"
                        >
                          <span className="text-gray-200 truncate">
                            <strong className="text-emerald-400 uppercase">{p.proofType}:</strong> {p.nametag}
                          </span>
                          <ShieldCheck className="size-3.5 text-emerald-400 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {(intel.keybase.pgpFingerprints?.length ?? 0) > 0 && (
                  <div className="font-mono text-[11px] text-gray-300 break-all bg-black/50 border border-cyber-border p-3">
                    PGP Fingerprint: <span className="text-cyan-300">{intel.keybase.pgpFingerprints.join(", ")}</span>
                  </div>
                )}

                {(intel.keybase.btcAddresses?.length ?? 0) > 0 && (
                  <div className="font-mono text-[11px] text-yellow-300 break-all bg-black/50 border border-cyber-border p-3">
                    BTC Terikat: {intel.keybase.btcAddresses.join(", ")}
                  </div>
                )}
              </div>
            )}

            {/* Reddit Behavioral Card */}
            {intel.reddit && (
              <div className="tactical-card space-y-4">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {intel.reddit.avatar && (
                      <img
                        src={intel.reddit.avatar}
                        alt={intel.reddit.name}
                        referrerPolicy="no-referrer"
                        className="size-10 rounded border border-cyber-red/40 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="font-mono text-sm font-bold text-white truncate">Reddit u/{intel.reddit.name}</h4>
                      <p className="font-mono text-[11px] text-gray-400 tabular-nums">
                        Total Karma: {intel.reddit.totalKarma}
                      </p>
                    </div>
                  </div>
                  <a
                    href={intel.reddit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka Reddit"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>

                {intel.reddit.topSubreddits && intel.reddit.topSubreddits.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-mono text-[11px] text-cyan-400 uppercase font-semibold">Komunitas Paling Aktif:</span>
                    <div className="flex flex-wrap gap-2 font-mono text-[11px] text-gray-200 tabular-nums">
                      {intel.reddit.topSubreddits.map((s) => (
                        <span key={s.name} className="bg-black/60 border border-cyber-border px-2.5 py-1">
                          r/{s.name} ({s.count})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {(intel.reddit.recentComments?.length ?? 0) > 0 ? (
                  <div className="space-y-2">
                    <span className="font-mono text-[11px] text-cyber-red uppercase font-semibold">Komentar Publik Terbaru:</span>
                    {(intel.reddit.recentComments || []).slice(0, 5).map((c, idx) => (
                      <div key={idx} className="bg-black/50 border border-cyber-border p-3 font-mono text-[11px] space-y-1">
                        <div className="flex justify-between text-gray-400 tabular-nums">
                          <span>r/{c.subreddit}</span>
                          <span>Score: {c.score}</span>
                        </div>
                        <p className="text-gray-200 leading-relaxed">{c.body}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-gray-400">Tidak ada komentar publik terbaru.</p>
                )}
              </div>
            )}

            {/* Linktree Hub Card */}
            {intel.linktree && (
              <div className="tactical-card space-y-4">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {intel.linktree.avatar && (
                      <img
                        src={intel.linktree.avatar}
                        alt={intel.linktree.username}
                        referrerPolicy="no-referrer"
                        className="size-10 rounded border border-emerald-500/40 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="font-mono text-sm font-bold text-white truncate">
                        Linktree: {intel.linktree.title || `@${intel.linktree.username}`}
                      </h4>
                      <p className="font-mono text-[11px] text-gray-400 tabular-nums">
                        {intel.linktree.links?.length ?? 0} Tautan Keluar Diekstrak
                      </p>
                    </div>
                  </div>
                  <a
                    href={intel.linktree.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka Linktree"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>
                {intel.linktree.description && (
                  <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.linktree.description}</p>
                )}
                {(intel.linktree.links?.length ?? 0) > 0 && (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {(intel.linktree.links || []).map((lk, idx) => (
                      <a
                        key={idx}
                        href={lk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-black/50 border border-cyber-border hover:border-cyan-500 px-3 py-2.5 font-mono text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-gray-200 truncate">{lk.title}</div>
                          <div className="text-[11px] text-cyan-400 truncate">{lk.url}</div>
                        </div>
                        <ExternalLink className="size-3.5 text-gray-400 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Dev.to Card */}
            {intel.devto && (
              <div className="tactical-card space-y-3">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {intel.devto.avatar && (
                      <img
                        src={intel.devto.avatar}
                        alt={intel.devto.username}
                        referrerPolicy="no-referrer"
                        className="size-10 rounded border border-cyber-border shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="font-mono text-sm font-bold text-white truncate">
                        Dev.to: {intel.devto.name} (@{intel.devto.username})
                      </h4>
                      <p className="font-mono text-[11px] text-gray-400">
                        {[
                          intel.devto.githubUsername ? `GitHub: @${intel.devto.githubUsername}` : "",
                          intel.devto.twitterUsername ? `X: @${intel.devto.twitterUsername}` : ""
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Developer Community"}
                      </p>
                    </div>
                  </div>
                  <a
                    href={intel.devto.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka Dev.to"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>
                {intel.devto.summary && <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.devto.summary}</p>}
                {(intel.devto.articles?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-mono text-[11px] text-cyan-400 uppercase font-semibold">Artikel Terbaru:</span>
                    {(intel.devto.articles || []).map((art, i) => (
                      <a
                        key={i}
                        href={art.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-black/50 border border-cyber-border px-3 py-2 font-mono text-xs flex justify-between gap-2 hover:border-cyan-500"
                      >
                        <span className="text-gray-200 truncate">{art.title}</span>
                        <span className="text-gray-400 shrink-0 tabular-nums">♥ {art.reactions}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Mastodon Card */}
            {intel.mastodon && (
              <div className="tactical-card space-y-3">
                <div className="flex items-center justify-between border-b border-cyber-border pb-3 gap-3">
                  <div className="min-w-0">
                    <h4 className="font-mono text-sm font-bold text-white truncate">
                      Mastodon: {intel.mastodon.displayName}
                    </h4>
                    <p className="font-mono text-[11px] text-gray-400 tabular-nums">
                      @{intel.mastodon.acct} · {intel.mastodon.followersCount} followers · {intel.mastodon.statusesCount} posts
                    </p>
                  </div>
                  <a
                    href={intel.mastodon.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka Mastodon"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>
                {intel.mastodon.note && <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.mastodon.note}</p>}
                {(intel.mastodon.fields?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    {(intel.mastodon.fields || []).map((f, i) => (
                      <div key={i} className="bg-black/50 border border-cyber-border px-3 py-2 font-mono text-[11px] flex items-center justify-between gap-2">
                        <span className="text-gray-400">{f.name}</span>
                        <span className="text-cyan-300 truncate">
                          {f.valueUrl || "-"} {f.verifiedAt ? "· Terverifikasi rel=me" : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* GitLab Card */}
            {intel.gitlab && (
              <div className="tactical-card space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="font-mono text-sm font-bold text-white">
                    GitLab: {intel.gitlab.name} (@{intel.gitlab.username})
                  </h4>
                  <a
                    href={intel.gitlab.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka GitLab"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>
                <p className="font-mono text-[11px] text-gray-400">
                  Status: {intel.gitlab.state}
                  {intel.gitlab.organization ? ` · ${intel.gitlab.organization}` : ""}
                  {intel.gitlab.location ? ` · ${intel.gitlab.location}` : ""}
                </p>
                {intel.gitlab.bio && <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.gitlab.bio}</p>}
              </div>
            )}

            {/* Telegram Card */}
            {intel.telegram && (
              <div className="tactical-card space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="font-mono text-sm font-bold text-white flex items-center gap-2">
                    <Send className="size-4 text-[#0088cc]" /> Telegram: {intel.telegram.title}
                  </h4>
                  <a
                    href={intel.telegram.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka Telegram"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>
                {intel.telegram.description && (
                  <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.telegram.description}</p>
                )}
              </div>
            )}

            {/* HackerNews Card */}
            {intel.hackerNews && (
              <div className="tactical-card space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="font-mono text-sm font-bold text-white flex items-center gap-2">
                    <Terminal className="size-4 text-cyber-red" /> HackerNews: {intel.hackerNews.id}
                  </h4>
                  <a
                    href={intel.hackerNews.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-cyber-border text-cyber-red hover:text-white hover:border-cyber-red shrink-0"
                    title="Buka HackerNews"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>
                <p className="font-mono text-[11px] text-gray-400 tabular-nums">Karma: {intel.hackerNews.karma}</p>
                {intel.hackerNews.about && (
                  <p className="font-mono text-xs text-gray-300 leading-relaxed">{intel.hackerNews.about}</p>
                )}
              </div>
            )}

            {/* Wayback Machine CDX Historical Snapshots */}
            {intel.wayback && intel.wayback.length > 0 && (
              <div className="tactical-card space-y-3 lg:col-span-2">
                <div className="flex items-center gap-2 border-b border-cyber-border pb-2.5">
                  <Archive className="size-4 text-amber-400" />
                  <h4 className="font-mono text-sm font-bold text-white uppercase tracking-wider">
                    Arsip Historis Wayback Machine (CDX)
                  </h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
                  {intel.wayback.map((wb) => (
                    <a
                      key={wb.targetUrl}
                      href={wb.archiveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-black/50 border border-cyber-border hover:border-amber-400 p-3.5 space-y-1.5 transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-300">{wb.platform}</span>
                        <span className="text-[11px] text-gray-400 tabular-nums">{wb.snapshotsCount} snapshot</span>
                      </div>
                      <div className="text-[11px] text-gray-400 truncate">{wb.targetUrl}</div>
                      <div className="text-[11px] text-gray-300 tabular-nums">
                        Rentang: {formatWaybackTs(wb.firstTimestamp)} → {formatWaybackTs(wb.lastTimestamp)}
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {(submittedTarget || target.trim()) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-6xl mx-auto">
          {getCommentDorks(submittedTarget || target).map((section, idx) => (
            <div key={idx} className="space-y-4">
              <h3 className="text-lg font-sans font-bold text-cyber-red flex items-center gap-2 uppercase tracking-widest leading-none">
                <section.icon className="size-5" /> {section.platform} Discovery
              </h3>
              <div className="space-y-3">
                {section.dorks.map((d, i) => (
                  <div key={i} className="tactical-card p-4 sm:p-5 flex flex-col gap-3 group hover:border-cyber-red/50 transition-colors bg-black/40">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-[11px] font-mono text-gray-300 uppercase tracking-wider">{d.label}</span>
                      <a
                        href={`https://www.google.com/search?q=${encodeURIComponent(d.query)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 py-1.5 border border-cyber-red/40 bg-cyber-red/10 text-cyber-red hover:bg-cyber-red hover:text-black inline-flex items-center gap-1.5 text-[11px] font-mono font-bold transition-colors"
                      >
                        <ExternalLink className="size-3.5" /> JELAJAHI
                      </a>
                    </div>
                    <code className="text-xs font-mono text-gray-200 break-all border-l-2 border-cyber-red pl-3 py-1">
                      {d.query}
                    </code>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {!target && !intel && (
        <div className="max-w-xl mx-auto py-16 text-center opacity-40">
          <ShieldAlert className="size-14 mx-auto mb-4 text-cyber-border" />
          <p className="font-mono text-xs uppercase tracking-[0.25em] text-gray-400">Menunggu target intelijen...</p>
        </div>
      )}
    </div>
  );
};

export default SocialIntelligence;
