import React, { useState } from "react";
import {
  Bot,
  Send,
  GitCommit,
  Disc3,
  BookOpen,
  Webhook,
  Link2,
  GitBranch,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  Clock,
  Mail,
  Hash,
  Search
} from "lucide-react";
import {
  DeepLifestyleProbeResult,
  TelegramForensicsResult
} from "../types";
import {
  runDeepLifestyleProbe,
  runTelegramForensics
} from "../services/osintService";
import {
  ingestLifestyleProbe,
  ingestTelegramForensics
} from "../services/investigationStore";
import { copyToClipboard } from "../utils/clipboard";
import { cn } from "../lib/utils";

interface Props {
  initialSubTab?: ProberSubTab;
  onOpenWorkspace?: (subTab: "graph" | "map" | "timeline" | "gaia") => void;
}

type ProberSubTab = "telegram" | "lifestyle";

export default function DeepProbers({ initialSubTab = "telegram", onOpenWorkspace }: Props) {
  const [subTab, setSubTab] = useState<ProberSubTab>(initialSubTab);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Telegram Forensics state
  const [tgInput, setTgInput] = useState("");
  const [tgLoading, setTgLoading] = useState(false);
  const [tgError, setTgError] = useState<string | null>(null);
  const [tgResult, setTgResult] = useState<TelegramForensicsResult | null>(null);
  const [tgSynced, setTgSynced] = useState(false);

  // Developer & Lifestyle Probers state
  const [lifeInput, setLifeInput] = useState("");
  const [lifeLoading, setLifeLoading] = useState(false);
  const [lifeError, setLifeError] = useState<string | null>(null);
  const [lifeResult, setLifeResult] = useState<DeepLifestyleProbeResult | null>(null);
  const [lifeSynced, setLifeSynced] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const handleRunTelegram = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const target = (preset ?? tgInput).trim();
    if (!target) return;
    if (preset) setTgInput(preset);

    setTgLoading(true);
    setTgError(null);
    setTgSynced(false);
    try {
      const res = await runTelegramForensics(target);
      setTgResult(res);
      if (res.inputType === "bot_token") {
        // Mask bot token in input field immediately after submission to prevent shoulder-surfing
        setTgInput(res.botTokenMasked || "BOT_TOKEN_TERMASKING");
      }
      if (res.status === "invalid" || res.status === "error") {
        setTgError(res.errorDetail || "Permintaan Telegram Forensics gagal diproses.");
      }
    } catch (err: any) {
      setTgError(err?.response?.data?.error || err?.message || "Gagal menghubungi endpoint Telegram Forensics.");
    } finally {
      setTgLoading(false);
    }
  };

  const handleRunLifestyle = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const target = (preset ?? lifeInput).trim();
    if (!target) return;
    if (preset) setLifeInput(preset);

    setLifeLoading(true);
    setLifeError(null);
    setLifeSynced(false);
    try {
      const res = await runDeepLifestyleProbe(target);
      setLifeResult(res);
    } catch (err: any) {
      setLifeError(err?.response?.data?.error || err?.message || "Gagal menjalankan Developer & Lifestyle Probers.");
    } finally {
      setLifeLoading(false);
    }
  };

  const handleSyncTelegram = () => {
    if (!tgResult) return;
    ingestTelegramForensics(tgResult);
    setTgSynced(true);
  };

  const handleSyncLifestyle = () => {
    if (!lifeResult) return;
    ingestLifestyleProbe(lifeResult);
    setLifeSynced(true);
  };

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="border-b border-cyber-border pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] text-white">
            Deep Live Probers
          </h2>
          <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
            Telegram Forensics · GitHub Commit Leak Extractor · Gravatar · Spotify · Duolingo
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-black/70 border border-cyber-border p-1.5">
        <button
          type="button"
          onClick={() => setSubTab("telegram")}
          className={cn(
            "min-h-[44px] px-4 py-2.5 font-mono text-xs uppercase flex items-center justify-center gap-2.5 transition-colors cursor-pointer",
            subTab === "telegram"
              ? "bg-cyber-red text-black font-bold"
              : "bg-transparent text-gray-300 hover:text-white hover:bg-white/5"
          )}
        >
          <Bot className="size-4 shrink-0" />
          <span>01. Telegram Forensics</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("lifestyle")}
          className={cn(
            "min-h-[44px] px-4 py-2.5 font-mono text-xs uppercase flex items-center justify-center gap-2.5 transition-colors cursor-pointer",
            subTab === "lifestyle"
              ? "bg-cyber-red text-black font-bold"
              : "bg-transparent text-gray-300 hover:text-white hover:bg-white/5"
          )}
        >
          <GitCommit className="size-4 shrink-0" />
          <span>02. Developer &amp; Lifestyle Probers</span>
        </button>
      </div>

      {/* SUB-TAB 1: TELEGRAM FORENSICS */}
      {subTab === "telegram" && (
        <div className="space-y-6">
          <form onSubmit={handleRunTelegram} className="tactical-card space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label className="block font-mono text-[11px] uppercase tracking-widest text-gray-400 mb-2">
                  Target Telegram (@username, t.me/+invite, Numeric User ID, atau Bot Token)
                </label>
                <input
                  type="text"
                  value={tgInput}
                  onChange={(e) => setTgInput(e.target.value)}
                  placeholder="Contoh: @durov, 123456789, https://t.me/+AbCdEf, atau 123456789:AAH..."
                  className="tactical-input"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={tgLoading || !tgInput.trim()}
                  className="tactical-btn w-full sm:w-auto whitespace-nowrap"
                >
                  <Send className="size-4" />
                  <span>{tgLoading ? "MEMERIKSA..." : "ANALISIS TELEGRAM"}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-gray-400">
              <span className="uppercase tracking-wider text-gray-500">Contoh Format:</span>
              <button
                type="button"
                onClick={() => handleRunTelegram(undefined, "@telegram")}
                className="px-2.5 py-1 border border-cyber-border bg-black/70 hover:border-cyber-red hover:text-white transition-colors cursor-pointer"
              >
                @telegram
              </button>
              <button
                type="button"
                onClick={() => handleRunTelegram(undefined, "123456789")}
                className="px-2.5 py-1 border border-cyber-border bg-black/70 hover:border-cyber-red hover:text-white transition-colors cursor-pointer tabular-nums"
              >
                ID: 123456789
              </button>
              <button
                type="button"
                onClick={() => handleRunTelegram(undefined, "5800123456")}
                className="px-2.5 py-1 border border-cyber-border bg-black/70 hover:border-cyber-red hover:text-white transition-colors cursor-pointer tabular-nums"
              >
                ID 64-bit: 5800123456
              </button>
              <span className="text-gray-500 ml-auto">
                Bot token disensor otomatis dan tidak disimpan di server.
              </span>
            </div>
          </form>

          {tgError && (
            <div className="tactical-card border-red-500/50 bg-red-950/20 flex items-start gap-3">
              <AlertTriangle className="size-5 text-cyber-red shrink-0 mt-0.5" />
              <div className="font-mono text-xs text-red-200">{tgError}</div>
            </div>
          )}

          {tgResult && (
            <div className="space-y-6">
              {/* Action bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-black/70 border border-cyber-border px-4 py-3">
                <div className="font-mono text-xs text-gray-300 flex flex-wrap items-center gap-4">
                  <span>
                    TIPE: <strong className="text-white uppercase">{(tgResult.inputType || "unknown").replace("_", " ")}</strong>
                  </span>
                  <span>
                    STATUS:{" "}
                    <strong className={tgResult.status === "found" ? "text-emerald-400" : "text-amber-400"}>
                      {(tgResult.status || "not_found").toUpperCase()}
                    </strong>
                  </span>
                  {tgResult.botTokenMasked && (
                    <span className="text-gray-400 tabular-nums">TOKEN: {tgResult.botTokenMasked}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncTelegram}
                    disabled={tgResult.status !== "found"}
                    className="min-h-[36px] px-3.5 py-1.5 border border-cyber-red bg-cyber-red/15 text-cyber-red hover:bg-cyber-red hover:text-black disabled:opacity-40 font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <GitBranch className="size-3.5" />
                    <span>{tgSynced ? "Tersinkron ke Graf" : "Kirim ke Graf & Kronologi"}</span>
                  </button>
                  {tgSynced && onOpenWorkspace && (
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace("graph")}
                      className="min-h-[36px] px-3.5 py-1.5 border border-cyber-border bg-black text-white hover:border-cyber-red font-mono text-[11px] uppercase cursor-pointer"
                    >
                      Buka Graf &amp; Peta
                    </button>
                  )}
                </div>
              </div>

              {/* Bot Forensics View */}
              {tgResult.botInfo && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="tactical-card space-y-4">
                    <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                      <Bot className="size-4" />
                      <span>Identitas Bot (getMe)</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase">Bot ID</span>
                        <span className="text-white tabular-nums">{tgResult.botInfo.id}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase">Username</span>
                        <span className="text-white">@{tgResult.botInfo.username || "-"}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase">Nama Tampilan</span>
                        <span className="text-white">{tgResult.botInfo.firstName}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase">Privacy Mode</span>
                        <span className={tgResult.botInfo.canReadAllGroupMessages ? "text-amber-400" : "text-gray-300"}>
                          {tgResult.botInfo.canReadAllGroupMessages ? "Disabled (Baca Semua Pesan)" : "Aktif (Hanya Command)"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase">Join Groups</span>
                        <span className="text-gray-200">{tgResult.botInfo.canJoinGroups ? "Ya" : "Tidak"}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase">Inline Mode</span>
                        <span className="text-gray-200">{tgResult.botInfo.supportsInlineQueries ? "Ya" : "Tidak"}</span>
                      </div>
                    </div>
                  </div>

                  <div className="tactical-card space-y-4">
                    <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                      <Webhook className="size-4" />
                      <span>Webhook Monitor (getWebhookInfo)</span>
                    </div>
                    {tgResult.webhookInfo ? (
                      <div className="space-y-3 font-mono text-xs">
                        <div>
                          <span className="text-gray-400 block text-[11px] uppercase">Webhook Endpoint URL</span>
                          <span className="text-white break-all">{tgResult.webhookInfo.url || "(Polling Mode / Tidak Ada Webhook)"}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <span className="text-gray-400 block text-[11px] uppercase">IP Server Webhook</span>
                            <span className="text-emerald-400 tabular-nums">{tgResult.webhookInfo.ipAddress || "-"}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[11px] uppercase">Antrean Update</span>
                            <span className="text-white tabular-nums">{tgResult.webhookInfo.pendingUpdateCount}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[11px] uppercase">Custom Certificate</span>
                            <span className="text-gray-200">{tgResult.webhookInfo.hasCustomCertificate ? "Ya" : "Tidak"}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[11px] uppercase">Max Connections</span>
                            <span className="text-gray-200 tabular-nums">{tgResult.webhookInfo.maxConnections ?? "-"}</span>
                          </div>
                        </div>
                        {tgResult.webhookInfo.lastErrorMessage && (
                          <div className="bg-black/70 border border-amber-500/40 p-2.5 text-[11px] text-amber-200">
                            Last Error ({tgResult.webhookInfo.lastErrorDate || "-"}): {tgResult.webhookInfo.lastErrorMessage}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="font-mono text-xs text-gray-400">Data webhook tidak tersedia.</p>
                    )}
                  </div>
                </div>
              )}

              {/* Recent Updates Table */}
              {tgResult.recentUpdates && (
                <div className="tactical-card space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs uppercase tracking-widest text-cyber-red">
                      Ekstraksi Interaksi &amp; Chat ID (getUpdates)
                    </span>
                    <span className="font-mono text-xs text-gray-400 tabular-nums">
                      {tgResult.recentUpdates.length} update ditemukan
                    </span>
                  </div>
                  {tgResult.recentUpdates.length === 0 ? (
                    <p className="font-mono text-xs text-gray-400">
                      Tidak ada update tertunda di antrean getUpdates (biasanya karena webhook aktif atau bot sepi).
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-cyber-border text-gray-400 text-[11px] uppercase">
                            <th className="py-2 pr-3">Waktu (UTC)</th>
                            <th className="py-2 pr-3">Chat ID</th>
                            <th className="py-2 pr-3">Tipe</th>
                            <th className="py-2 pr-3">Pengirim / Chat</th>
                            <th className="py-2">Cuplikan Pesan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cyber-border/50">
                          {tgResult.recentUpdates.map((u, idx) => (
                            <tr key={`${u.updateId}-${u.chatId}-${idx}`} className="hover:bg-white/5">
                              <td className="py-2 pr-3 text-gray-400 tabular-nums whitespace-nowrap">
                                {u.dateIso ? u.dateIso.replace("T", " ").slice(0, 19) : "-"}
                              </td>
                              <td className="py-2 pr-3 text-white tabular-nums">{u.chatId}</td>
                              <td className="py-2 pr-3 text-gray-300 uppercase">{u.chatType}</td>
                              <td className="py-2 pr-3 text-emerald-300">
                                {u.fromUsername ? `@${u.fromUsername}` : u.chatUsername ? `@${u.chatUsername}` : u.fromName || u.chatTitle || "-"}
                              </td>
                              <td className="py-2 text-gray-300 max-w-xs truncate">{u.textPreview || "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Numeric ID Calculator */}
              {tgResult.numericIdAnalysis && (
                <div className="tactical-card space-y-5">
                  <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                    <Clock className="size-4" />
                    <span>Kalkulator Era &amp; Struktur Telegram User ID</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs">
                    <div>
                      <span className="text-gray-400 block text-[11px] uppercase">Numeric User ID</span>
                      <span className="text-white text-base font-bold tabular-nums">{tgResult.numericIdAnalysis.id}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 block text-[11px] uppercase">Arsitektur Bit</span>
                      <span className="text-amber-300">{tgResult.numericIdAnalysis.bitWidth}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 block text-[11px] uppercase">Estimasi Periode Registrasi</span>
                      <span className="text-emerald-400">{tgResult.numericIdAnalysis.estimatedYearRange}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 block text-[11px] uppercase">Kohort</span>
                      <span className="text-gray-200">{tgResult.numericIdAnalysis.estimatedPeriod}</span>
                    </div>
                  </div>
                  <p className="font-mono text-xs text-gray-400 leading-relaxed">
                    {tgResult.numericIdAnalysis.notes}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {tgResult.numericIdAnalysis.deepLinks.map((dl) => (
                      <a
                        key={dl.url}
                        href={dl.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-white font-mono text-[11px] flex items-center gap-1.5"
                      >
                        <ExternalLink className="size-3" />
                        <span>{dl.label}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Public Profile / Channel / Invite View */}
              {tgResult.publicProfile && (
                <div className="tactical-card space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cyber-border pb-4">
                    <div className="flex items-center gap-4">
                      {tgResult.publicProfile.avatarUrl && (
                        <img
                          src={tgResult.publicProfile.avatarUrl}
                          alt={tgResult.publicProfile.title}
                          referrerPolicy="no-referrer"
                          className="size-14 rounded-sm object-cover border border-cyber-border"
                        />
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-lg font-bold text-white">{tgResult.publicProfile.title}</h3>
                          {tgResult.publicProfile.verified && (
                            <span className="font-mono text-[11px] text-emerald-400 uppercase">[TERVERIFIKASI]</span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-gray-400">
                          {tgResult.publicProfile.entityKind.toUpperCase()}
                          {tgResult.publicProfile.extra ? ` · ${tgResult.publicProfile.extra}` : ""}
                          {tgResult.publicProfile.memberCountText ? ` · ${tgResult.publicProfile.memberCountText}` : ""}
                        </p>
                      </div>
                    </div>
                    <a
                      href={tgResult.publicProfile.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-xs flex items-center gap-1.5 self-start sm:self-auto"
                    >
                      <ExternalLink className="size-3.5" />
                      <span>Buka Tautan</span>
                    </a>
                  </div>

                  {tgResult.publicProfile.description && (
                    <p className="font-mono text-xs text-gray-300 whitespace-pre-line leading-relaxed">
                      {tgResult.publicProfile.description}
                    </p>
                  )}

                  {(tgResult.publicProfile.extractedEmails.length > 0 ||
                    tgResult.publicProfile.extractedHandles.length > 0 ||
                    tgResult.publicProfile.extractedUrls.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-cyber-border/60 font-mono text-xs">
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase mb-1">Email Terekspos</span>
                        {tgResult.publicProfile.extractedEmails.length === 0 ? (
                          <span className="text-gray-400">-</span>
                        ) : (
                          <ul className="space-y-1 text-emerald-300">
                            {tgResult.publicProfile.extractedEmails.map((em) => (
                              <li key={em} className="truncate">{em}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase mb-1">Handle Terkait</span>
                        {tgResult.publicProfile.extractedHandles.length === 0 ? (
                          <span className="text-gray-400">-</span>
                        ) : (
                          <ul className="space-y-1 text-gray-200">
                            {tgResult.publicProfile.extractedHandles.slice(0, 8).map((h) => (
                              <li key={h}>@{h}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[11px] uppercase mb-1">Tautan Eksternal</span>
                        {tgResult.publicProfile.extractedUrls.length === 0 ? (
                          <span className="text-gray-400">-</span>
                        ) : (
                          <ul className="space-y-1 text-gray-300">
                            {tgResult.publicProfile.extractedUrls.slice(0, 6).map((u) => (
                              <li key={u} className="truncate">{u}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}

                  {tgResult.publicProfile.recentPosts && tgResult.publicProfile.recentPosts.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-cyber-border/60">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-cyber-red block">
                        Feed Publik Terakhir ({tgResult.publicProfile.recentPosts.length})
                      </span>
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {tgResult.publicProfile.recentPosts.map((post, idx) => (
                          <div key={idx} className="bg-black/60 border border-cyber-border p-3 font-mono text-xs space-y-1">
                            <div className="flex justify-between text-[11px] text-gray-400 tabular-nums">
                              <span>{post.dateIso ? post.dateIso.replace("T", " ").slice(0, 19) : "Tanpa timestamp"}</span>
                              {post.views && <span>Views: {post.views}</span>}
                            </div>
                            <p className="text-gray-300 leading-relaxed">{post.text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: DEVELOPER & LIFESTYLE PROBERS */}
      {subTab === "lifestyle" && (
        <div className="space-y-6">
          <form onSubmit={handleRunLifestyle} className="tactical-card space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label className="block font-mono text-[11px] uppercase tracking-widest text-gray-400 mb-2">
                  Target Prober (Username, Email, atau MD5 / SHA-256 Gravatar Hash)
                </label>
                <input
                  type="text"
                  value={lifeInput}
                  onChange={(e) => setLifeInput(e.target.value)}
                  placeholder="Contoh: torvalds, nama@domain.com, atau MD5 hash"
                  className="tactical-input"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={lifeLoading || !lifeInput.trim()}
                  className="tactical-btn w-full sm:w-auto whitespace-nowrap"
                >
                  <Search className="size-4" />
                  <span>{lifeLoading ? "MEMINDAI..." : "JALANKAN DEEP PROBER"}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-gray-400">
              <span className="uppercase tracking-wider text-gray-500">Uji Cepat:</span>
              <button
                type="button"
                onClick={() => handleRunLifestyle(undefined, "torvalds")}
                className="px-2.5 py-1 border border-cyber-border bg-black/70 hover:border-cyber-red hover:text-white transition-colors cursor-pointer"
              >
                torvalds
              </button>
              <button
                type="button"
                onClick={() => handleRunLifestyle(undefined, "beau@dentedreality.com.au")}
                className="px-2.5 py-1 border border-cyber-border bg-black/70 hover:border-cyber-red hover:text-white transition-colors cursor-pointer"
              >
                beau@dentedreality.com.au
              </button>
            </div>
          </form>

          {lifeError && (
            <div className="tactical-card border-red-500/50 bg-red-950/20 flex items-start gap-3">
              <AlertTriangle className="size-5 text-cyber-red shrink-0 mt-0.5" />
              <div className="font-mono text-xs text-red-200">{lifeError}</div>
            </div>
          )}

          {lifeResult && (
            <div className="space-y-6">
              {/* Sync Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-black/70 border border-cyber-border px-4 py-3">
                <div className="font-mono text-xs text-gray-300 flex flex-wrap items-center gap-4">
                  <span>
                    TARGET: <strong className="text-white">{lifeResult.query}</strong>
                  </span>
                  <span>
                    MODE DETEKSI: <strong className="text-cyber-red uppercase">{lifeResult.queryType}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncLifestyle}
                    className="min-h-[36px] px-3.5 py-1.5 border border-cyber-red bg-cyber-red/15 text-cyber-red hover:bg-cyber-red hover:text-black font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <GitBranch className="size-3.5" />
                    <span>{lifeSynced ? "Tersinkron ke Graf" : "Kirim ke Graf & Kronologi"}</span>
                  </button>
                  {lifeSynced && onOpenWorkspace && (
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace("graph")}
                      className="min-h-[36px] px-3.5 py-1.5 border border-cyber-border bg-black text-white hover:border-cyber-red font-mono text-[11px] uppercase cursor-pointer"
                    >
                      Buka Graf &amp; Peta
                    </button>
                  )}
                </div>
              </div>

              {/* Grid of 4 Deep Probers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. GitHub Commit Email Leak Extractor */}
                <div className="tactical-card space-y-4 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
                    <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                      <GitCommit className="size-4" />
                      <span>01. GitHub Commit Email Leak Extractor</span>
                    </div>
                    <span className="font-mono text-xs text-gray-400 uppercase">
                      Status: <strong className="text-white">{lifeResult.githubLeaks.status}</strong>
                    </span>
                  </div>

                  {lifeResult.githubLeaks.status === "found" ? (
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          {lifeResult.githubLeaks.avatarUrl && (
                            <img
                              src={lifeResult.githubLeaks.avatarUrl}
                              alt={lifeResult.githubLeaks.login}
                              className="size-12 rounded-sm border border-cyber-border"
                            />
                          )}
                          <div className="font-mono text-xs">
                            <div className="text-white font-bold text-sm">
                              @{lifeResult.githubLeaks.login}{" "}
                              {lifeResult.githubLeaks.name ? `(${lifeResult.githubLeaks.name})` : ""}
                            </div>
                            <div className="text-gray-400 tabular-nums">
                              Repos: {lifeResult.githubLeaks.publicRepos ?? 0} · Followers: {lifeResult.githubLeaks.followers ?? 0} · SSH Keys: {lifeResult.githubLeaks.sshKeysCount ?? 0} · GPG Keys: {lifeResult.githubLeaks.gpgKeysCount ?? 0}
                            </div>
                          </div>
                        </div>
                        {lifeResult.githubLeaks.profileUrl && (
                          <a
                            href={lifeResult.githubLeaks.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red font-mono text-xs flex items-center gap-1.5 self-start"
                          >
                            <ExternalLink className="size-3.5" /> Profil GitHub
                          </a>
                        )}
                      </div>

                      {/* Unique Emails Exposed */}
                      <div>
                        <span className="font-mono text-[11px] uppercase tracking-wider text-gray-400 block mb-2">
                          Email Unik Terekspos dari Patch/Event Commit ({lifeResult.githubLeaks?.uniqueEmails?.length ?? 0})
                        </span>
                        {(lifeResult.githubLeaks?.uniqueEmails?.length ?? 0) === 0 ? (
                          <p className="font-mono text-xs text-gray-400">Tidak ada alamat email ditemukan pada event publik terakhir.</p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {(lifeResult.githubLeaks.uniqueEmails || []).map((em) => {
                              const isNoReply = em.toLowerCase().includes("noreply");
                              return (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => handleCopy(`em-${em}`, em)}
                                  className={cn(
                                    "px-3 py-1.5 border font-mono text-xs flex items-center gap-2 cursor-pointer transition-colors",
                                    isNoReply
                                      ? "border-cyber-border bg-black/60 text-gray-400"
                                      : "border-emerald-500/50 bg-emerald-950/20 text-emerald-300 hover:border-emerald-400"
                                  )}
                                >
                                  <Mail className="size-3.5" />
                                  <span>{em}</span>
                                  {copiedKey === `em-${em}` ? (
                                    <Check className="size-3 text-white" />
                                  ) : (
                                    <Copy className="size-3 opacity-60" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Commit Audit Table */}
                      {(lifeResult.githubLeaks?.commits?.length ?? 0) > 0 && (
                        <div className="overflow-x-auto border-t border-cyber-border pt-3">
                          <table className="w-full text-left font-mono text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-cyber-border text-gray-400 text-[11px] uppercase">
                                <th className="py-2 pr-3">SHA</th>
                                <th className="py-2 pr-3">Repositori</th>
                                <th className="py-2 pr-3">Author</th>
                                <th className="py-2 pr-3">Email Commit</th>
                                <th className="py-2">Pesan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-cyber-border/50">
                              {(lifeResult.githubLeaks.commits || []).slice(0, 15).map((c, idx) => (
                                <tr key={`${c.sha}-${c.repo}-${idx}`} className="hover:bg-white/5">
                                  <td className="py-2 pr-3 tabular-nums">
                                    <a
                                      href={c.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-cyber-red hover:underline"
                                    >
                                      {c.sha?.slice(0, 7) || "-"}
                                    </a>
                                  </td>
                                  <td className="py-2 pr-3 text-gray-300">{c.repo}</td>
                                  <td className="py-2 pr-3 text-white">{c.authorName}</td>
                                  <td className={cn("py-2 pr-3", c.isNoReply ? "text-gray-500" : "text-emerald-300")}>
                                    {c.authorEmail}
                                  </td>
                                  <td className="py-2 text-gray-400 max-w-xs truncate">{c.message}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="font-mono text-xs text-gray-400">
                      {lifeResult.githubLeaks.note || "Akun GitHub atau commit publik tidak ditemukan."}
                    </p>
                  )}
                </div>

                {/* 2. Gravatar Hash Resolver */}
                <div className="tactical-card space-y-4">
                  <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                    <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                      <Hash className="size-4" />
                      <span>02. Gravatar Hash Resolver</span>
                    </div>
                    <span className="font-mono text-xs text-gray-400 uppercase">{lifeResult.gravatar.status}</span>
                  </div>

                  <div className="space-y-2 font-mono text-[11px] bg-black/60 border border-cyber-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-500">MD5:</span>
                      <span className="text-gray-200 truncate tabular-nums">{lifeResult.gravatar.md5 || "-"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-500">SHA-256:</span>
                      <span className="text-gray-200 truncate tabular-nums">{lifeResult.gravatar.sha256 || "-"}</span>
                    </div>
                  </div>

                  {lifeResult.gravatar.status === "found" ? (
                    <div className="space-y-3 font-mono text-xs">
                      <div className="flex items-center gap-3">
                        {lifeResult.gravatar.thumbnailUrl && (
                          <img
                            src={lifeResult.gravatar.thumbnailUrl}
                            alt={lifeResult.gravatar.displayName || "Gravatar"}
                            className="size-12 rounded-sm border border-cyber-border"
                          />
                        )}
                        <div>
                          <div className="text-white font-bold">
                            {lifeResult.gravatar.displayName || lifeResult.gravatar.preferredUsername}
                          </div>
                          {lifeResult.gravatar.currentLocation && (
                            <div className="text-gray-400">{lifeResult.gravatar.currentLocation}</div>
                          )}
                        </div>
                      </div>
                      {lifeResult.gravatar.aboutMe && (
                        <p className="text-gray-300 leading-relaxed">{lifeResult.gravatar.aboutMe}</p>
                      )}
                      {(lifeResult.gravatar.accounts?.length ?? 0) > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-cyber-border/60">
                          <span className="text-[11px] uppercase text-gray-400 block">Akun Terhubung Terverifikasi</span>
                          {(lifeResult.gravatar.accounts || []).map((acc, i) => (
                            <div key={i} className="flex items-center justify-between text-xs bg-black/50 px-2.5 py-1.5 border border-cyber-border/60">
                              <span className="text-gray-200">
                                <strong className="text-white uppercase">{acc.shortname}</strong> · {acc.display}
                              </span>
                              {acc.url && (
                                <a
                                  href={acc.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-cyber-red hover:underline flex items-center gap-1"
                                >
                                  <Link2 className="size-3" /> Buka
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="font-mono text-xs text-gray-500">
                      Profil Gravatar tidak ditemukan untuk target ini.
                    </p>
                  )}
                </div>

                {/* 3. Spotify Profile & Playlists */}
                <div className="tactical-card space-y-4">
                  <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                    <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                      <Disc3 className="size-4" />
                      <span>03. Spotify Profile &amp; Playlist Prober</span>
                    </div>
                    <span className="font-mono text-xs text-gray-400 uppercase">{lifeResult.spotify.status}</span>
                  </div>

                  {lifeResult.spotify.status === "found" ? (
                    <div className="space-y-3 font-mono text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {lifeResult.spotify.avatarUrl && (
                            <img
                              src={lifeResult.spotify.avatarUrl}
                              alt={lifeResult.spotify.displayName || "Spotify"}
                              className="size-12 rounded-sm border border-cyber-border object-cover"
                            />
                          )}
                          <div>
                            <div className="text-white font-bold">{lifeResult.spotify.displayName || lifeResult.spotify.username}</div>
                            <div className="text-gray-400">
                              {lifeResult.spotify.followersText || "Profil Publik Terdeteksi"}
                            </div>
                          </div>
                        </div>
                        {lifeResult.spotify.profileUrl && (
                          <a
                            href={lifeResult.spotify.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 border border-cyber-border text-gray-200 hover:border-cyber-red flex items-center gap-1"
                          >
                            <ExternalLink className="size-3" /> Buka
                          </a>
                        )}
                      </div>

                      {(lifeResult.spotify.playlists?.length ?? 0) > 0 ? (
                        <div className="space-y-1.5 pt-2 border-t border-cyber-border/60">
                          <span className="text-[11px] uppercase text-gray-400 block">
                            Playlist Publik ({lifeResult.spotify.playlists.length})
                          </span>
                          <div className="space-y-1.5 max-h-48 overflow-y-auto">
                            {(lifeResult.spotify.playlists || []).map((pl, idx) => (
                              <a
                                key={`${pl.id}-${idx}`}
                                href={pl.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-between gap-2 bg-black/60 border border-cyber-border/70 px-3 py-2 hover:border-cyber-red transition-colors"
                              >
                                <span className="text-gray-200 truncate">{pl.title}</span>
                                <ExternalLink className="size-3 text-gray-400 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-gray-500">Tidak ada playlist publik terekstrak dari halaman profil.</p>
                      )}
                    </div>
                  ) : (
                    <p className="font-mono text-xs text-gray-500">
                      {lifeResult.spotify.note || "Profil publik Spotify tidak ditemukan atau menggunakan email/hash."}
                    </p>
                  )}
                </div>

                {/* 4. Duolingo Language & Streak Prober */}
                <div className="tactical-card space-y-4 lg:col-span-2">
                  <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                    <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest">
                      <BookOpen className="size-4" />
                      <span>04. Duolingo Language, Streak &amp; XP Prober</span>
                    </div>
                    <span className="font-mono text-xs text-gray-400 uppercase">{lifeResult.duolingo.status}</span>
                  </div>

                  {lifeResult.duolingo.status === "found" ? (
                    <div className="space-y-4 font-mono text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                        <div>
                          <span className="text-gray-400 block text-[11px] uppercase">Username</span>
                          <span className="text-white font-bold">@{lifeResult.duolingo.username}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block text-[11px] uppercase">Streak Aktif</span>
                          <span className="text-emerald-400 tabular-nums">{lifeResult.duolingo.streak ?? 0} hari</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block text-[11px] uppercase">Rekor Streak</span>
                          <span className="text-gray-200 tabular-nums">{lifeResult.duolingo.longestStreak ?? "-"} hari</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block text-[11px] uppercase">Total XP</span>
                          <span className="text-amber-300 tabular-nums">{(lifeResult.duolingo.totalXp ?? 0).toLocaleString("id-ID")}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block text-[11px] uppercase">Akun Dibuat</span>
                          <span className="text-gray-200 tabular-nums">
                            {lifeResult.duolingo.creationDate ? lifeResult.duolingo.creationDate.slice(0, 10) : "-"}
                          </span>
                        </div>
                      </div>

                      {(lifeResult.duolingo.courses?.length ?? 0) > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-cyber-border/60">
                          {(lifeResult.duolingo.courses || []).map((c, idx) => (
                            <div key={idx} className="bg-black/60 border border-cyber-border p-2.5">
                              <div className="text-white font-bold truncate">{c.title}</div>
                              <div className="text-gray-400 text-[11px] tabular-nums">{(c.xp ?? 0).toLocaleString("id-ID")} XP</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="font-mono text-xs text-gray-500">
                      {lifeResult.duolingo.note || "Akun Duolingo tidak ditemukan untuk kueri ini."}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
