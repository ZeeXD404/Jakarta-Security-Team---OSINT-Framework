import React, { useState } from 'react';
import {
  Mail,
  Search,
  AlertTriangle,
  RefreshCw,
  Key,
  Shield,
  Link as LinkIcon,
  Download,
  CheckCircle2,
  XCircle,
  Server,
  Github,
  ShieldAlert,
  Copy,
  Check,
  GitBranch,
  Skull,
  Calendar,
  Fingerprint,
  Globe,
  ExternalLink,
  Clock,
  Lock
} from 'lucide-react';
import { motion } from 'motion/react';
import { getEmailIntel, downloadExportFile } from '../services/osintService';
import { ingestEmailIntel } from '../services/investigationStore';
import { copyToClipboard } from '../utils/clipboard';
import { EmailIntelResult, EmailPlatformProbe } from '../types';

interface Props {
  onOpenWorkspace?: (subTab?: 'graph' | 'map' | 'timeline' | 'gaia') => void;
}

export default function EmailSearch({ onOpenWorkspace }: Props) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [intel, setIntel] = useState<EmailIntelResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncedToWorkspace, setSyncedToWorkspace] = useState(false);
  const [probeFilter, setProbeFilter] = useState<'all' | 'found'>('all');

  const runLookup = async (targetEmail: string) => {
    const clean = targetEmail.trim();
    if (!clean) return;

    setEmail(clean);
    setLoading(true);
    setError('');
    setIntel(null);
    setSyncedToWorkspace(false);

    try {
      const data = await getEmailIntel(clean);
      setIntel(data);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Gagal terhubung ke database. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup(email);
  };

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const handleSyncWorkspace = (openSubTab?: 'graph' | 'map' | 'timeline' | 'gaia') => {
    if (!intel) return;
    ingestEmailIntel(intel);
    setSyncedToWorkspace(true);
    if (openSubTab && onOpenWorkspace) {
      onOpenWorkspace(openSubTab);
    }
  };

  const handleExport = () => {
    if (!intel) return;
    downloadExportFile(
      `jst-osint-email-${(intel.email || email).trim()}.json`,
      JSON.stringify({ target: (intel.email || email).trim(), timestamp: new Date().toISOString(), ...intel }, null, 2),
      'application/json'
    );
  };

  const breaches = intel?.breaches || [];
  const breachDetails = intel?.breachDetails || [];
  const gravatar = intel?.gravatar || null;
  const accountChecks: EmailPlatformProbe[] = intel?.accountChecks || [];
  const foundProbesCount = accountChecks.filter((p) => p.status === 'found').length;
  const visibleProbes =
    probeFilter === 'found' ? accountChecks.filter((p) => p.status === 'found') : accountChecks;

  const pgpKeys = intel?.pgpKeys || [];
  const stealerLogs = intel?.infostealerIntel?.logs || [];

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Reverse Email Forensics
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          DNS/SPF/DMARC · Multi-Platform Account Matrix · Infostealer Cavalier · PGP PKS · Google Ecosystem
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0 group">
        <div className="relative flex-1">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ALAMAT EMAIL TARGET (contoh: user@gmail.com)..."
            className="tactical-input sm:border-r-0 pr-10"
          />
          <Mail className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red/70 transition-colors pointer-events-none" />
        </div>
        <button type="submit" disabled={loading || !email.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
          {loading ? <RefreshCw className="size-5 animate-spin" /> : <Search className="size-5" />}
          {loading ? 'PROSES...' : 'LACAK'}
        </button>
      </form>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-3xl mx-auto bg-red-500/10 border border-red-500/50 p-4 text-red-400 font-mono text-xs flex items-center gap-3"
        >
          <AlertTriangle className="size-5 shrink-0" />
          <span>{error}</span>
        </motion.div>
      )}

      {intel && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-6xl mx-auto space-y-6"
        >
          {/* Top Action & Workspace Sync Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-4">
            <div className="font-mono text-xs text-gray-300">
              TARGET: <span className="text-white font-bold">{intel.email || email}</span>
              {intel.canonicalEmail && intel.canonicalEmail !== (intel.email || email) && (
                <span className="text-cyan-400 ml-3">CANONICAL: {intel.canonicalEmail}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSyncWorkspace()}
                className={`min-h-[38px] px-4 py-2 border font-mono text-[11px] uppercase flex items-center gap-2 transition-colors cursor-pointer ${
                  syncedToWorkspace
                    ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                    : 'border-cyber-red/60 bg-cyber-red/10 text-cyber-red hover:bg-cyber-red hover:text-black'
                }`}
              >
                <GitBranch className="size-3.5" />
                {syncedToWorkspace ? 'Tersinkron ke Graf Intel' : 'Kirim ke Graf & Kronologi'}
              </button>
              {onOpenWorkspace && (
                <button
                  type="button"
                  onClick={() => handleSyncWorkspace('graph')}
                  className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyan-400 hover:text-cyan-300 font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  Buka Graf <ExternalLink className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="size-3.5" /> Export JSON
              </button>
            </div>
          </div>

          {/* Cryptographic Hashes & Derived Handles */}
          {(intel.hashes || (intel.derivedHandles && intel.derivedHandles.length > 0)) && (
            <div className="tactical-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border pb-3">
                <span className="font-mono text-xs text-white uppercase tracking-wider flex items-center gap-2">
                  <Fingerprint className="size-4 text-cyber-red" /> Kanonisasi Gmail &amp; Hash Kriptografi Target
                </span>
                {intel.derivedHandles && intel.derivedHandles.length > 0 && (
                  <span className="font-mono text-[11px] text-gray-400">
                    Kandidat Username: <span className="text-cyan-300">{intel.derivedHandles.join(', ')}</span>
                  </span>
                )}
              </div>
              {intel.hashes && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-[11px]">
                  {(
                    [
                      ['MD5 (Gravatar/Breach)', 'md5', intel.hashes.md5],
                      ['SHA-1', 'sha1', intel.hashes.sha1],
                      ['SHA-256', 'sha256', intel.hashes.sha256]
                    ] as const
                  ).map(([label, key, val]) => (
                    <div key={key} className="bg-black/60 border border-cyber-border p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-gray-400 uppercase">{label}</div>
                        <div className="text-gray-100 truncate tabular-nums mt-0.5">{val}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(key, val)}
                        className="p-1.5 border border-cyber-border text-gray-400 hover:text-white hover:border-cyber-red shrink-0 cursor-pointer"
                        title={`Salin ${label}`}
                      >
                        {copiedKey === key ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Domain, Auth & Risk Infrastructure Grid */}
          {intel.validation && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="tactical-card p-5 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs text-gray-400">
                  <span>MAIL PROVIDER</span>
                  <Server className="size-4 text-cyber-red" />
                </div>
                <p className="font-mono text-sm font-bold text-white uppercase">{intel.validation.provider}</p>
                <p className="font-mono text-[11px] text-gray-400 truncate">Domain: {intel.validation.domain}</p>
              </div>

              <div className="tactical-card p-5 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs text-gray-400">
                  <span>MX &amp; DISPOSABLE</span>
                  {intel.validation.hasMx && !intel.validation.isDisposable ? (
                    <CheckCircle2 className="size-4 text-emerald-400" />
                  ) : (
                    <XCircle className="size-4 text-cyber-red" />
                  )}
                </div>
                <p className="font-mono text-sm font-bold text-white uppercase">
                  {intel.validation.isDisposable
                    ? 'DISPOSABLE / TEMP MAIL'
                    : intel.validation.hasMx
                    ? `VALID (${intel.validation.mxRecords.length} MX)`
                    : 'TIDAK ADA MX'}
                </p>
                <p className="font-mono text-[11px] text-gray-400 truncate">
                  {intel.validation.mxRecords[0] || 'No MX target'}
                </p>
              </div>

              <div className="tactical-card p-5 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs text-gray-400">
                  <span>DNS AUTH &amp; KEAMANAN</span>
                  <Lock className="size-4 text-cyan-400" />
                </div>
                <p className="font-mono text-sm font-bold text-white uppercase tabular-nums">
                  DMARC: {intel.validation.dmarcPolicy ? `p=${intel.validation.dmarcPolicy}` : intel.validation.dmarc ? 'AKTIF' : 'TIDAK ADA'}
                </p>
                <p className="font-mono text-[11px] text-gray-400 truncate">
                  SPF: {intel.validation.spf ? 'TERKONFIGURASI' : 'TIDAK ADA'} · MTA-STS: {intel.validation.hasMtaSts ? 'YA' : 'TIDAK'}
                </p>
              </div>

              <div className="tactical-card p-5 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs text-gray-400">
                  <span>RISK &amp; REPUTASI</span>
                  <ShieldAlert className="size-4 text-cyber-red" />
                </div>
                <p className="font-mono text-sm font-bold text-white uppercase tabular-nums">
                  {intel.riskLabel ? `${intel.riskLabel} (${intel.riskScore ?? 0})` : `${breaches.length} BREACH`}
                </p>
                <p className="font-mono text-[11px] text-gray-400 truncate">
                  {intel.emailRep
                    ? `EmailRep: ${intel.emailRep.reputation} (${intel.emailRep.references} ref)`
                    : `PGP: ${intel.pgpKeyFound ? `${pgpKeys.length} KUNCI` : 'TIDAK ADA'}`}
                </p>
              </div>
            </div>
          )}

          {/* EmailRep Reputation Card */}
          {intel.emailRep && (
            <div className="tactical-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border pb-3">
                <h3 className="font-mono text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Globe className="size-4 text-cyan-400" /> EmailRep.io Intelligence
                </h3>
                <span className="font-mono text-xs text-gray-300 tabular-nums">
                  Reputasi: <strong className="text-white uppercase">{intel.emailRep.reputation}</strong> · Referensi: {intel.emailRep.references}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                <div className="bg-black/50 border border-cyber-border p-3">
                  <span className="text-[11px] text-gray-400 block">Mencurigakan</span>
                  <span className={intel.emailRep.suspicious ? 'text-cyber-red font-bold' : 'text-emerald-400'}>
                    {intel.emailRep.suspicious ? 'YA' : 'TIDAK'}
                  </span>
                </div>
                <div className="bg-black/50 border border-cyber-border p-3">
                  <span className="text-[11px] text-gray-400 block">Kredensial Bocor</span>
                  <span className={intel.emailRep.credentialsLeaked ? 'text-cyber-red font-bold' : 'text-gray-200'}>
                    {intel.emailRep.credentialsLeaked ? 'TERINDIKASI BOCOR' : 'AMAN'}
                  </span>
                </div>
                <div className="bg-black/50 border border-cyber-border p-3">
                  <span className="text-[11px] text-gray-400 block">Reputasi Domain</span>
                  <span className="text-white uppercase">{intel.emailRep.domainReputation || '-'}</span>
                </div>
                <div className="bg-black/50 border border-cyber-border p-3">
                  <span className="text-[11px] text-gray-400 block">Rentang Terlihat</span>
                  <span className="text-gray-200 tabular-nums">
                    {intel.emailRep.firstSeen || '?'} → {intel.emailRep.lastSeen || '?'}
                  </span>
                </div>
              </div>
              {intel.emailRep.profiles && intel.emailRep.profiles.length > 0 && (
                <div className="font-mono text-xs text-gray-300">
                  <span className="text-gray-400 uppercase mr-2">Profil Terindeks:</span>
                  <span className="text-cyan-300">{intel.emailRep.profiles.join(' · ')}</span>
                </div>
              )}
            </div>
          )}

          {/* Live Multi-Platform Account Matrix */}
          {accountChecks.length > 0 && (
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
                <div>
                  <h3 className="font-mono text-base font-bold text-white uppercase tracking-wider">
                    Matriks Deteksi Akun Multi-Platform
                  </h3>
                  <p className="font-mono text-[11px] text-gray-400 tabular-nums mt-0.5">
                    {foundProbesCount} terkonfirmasi aktif dari {accountChecks.length} probe layanan langsung
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-black border border-cyber-border p-1 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setProbeFilter('all')}
                    className={`px-3 py-1.5 uppercase cursor-pointer ${
                      probeFilter === 'all' ? 'bg-cyber-red text-black font-bold' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Semua ({accountChecks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProbeFilter('found')}
                    className={`px-3 py-1.5 uppercase cursor-pointer ${
                      probeFilter === 'found' ? 'bg-emerald-500 text-black font-bold' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Terdaftar ({foundProbesCount})
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {visibleProbes.map((probe) => {
                  const statusColor =
                    probe.status === 'found'
                      ? 'border-l-emerald-500 border-emerald-500/35 bg-emerald-950/10'
                      : probe.status === 'rate_limited'
                      ? 'border-l-amber-500 border-amber-500/30 bg-amber-950/10'
                      : probe.status === 'error'
                      ? 'border-l-red-500 border-red-500/30 bg-red-950/10'
                      : 'border-l-neutral-700 border-cyber-border bg-black/40';

                  const statusLabel =
                    probe.status === 'found'
                      ? 'TERDAFTAR'
                      : probe.status === 'rate_limited'
                      ? 'RATE LIMIT'
                      : probe.status === 'error'
                      ? 'ERROR'
                      : 'TIDAK ADA';

                  const statusTextClass =
                    probe.status === 'found'
                      ? 'text-emerald-400'
                      : probe.status === 'rate_limited'
                      ? 'text-amber-400'
                      : probe.status === 'error'
                      ? 'text-red-400'
                      : 'text-gray-500';

                  return (
                    <div key={probe.id} className={`border border-l-4 p-3.5 font-mono space-y-2 ${statusColor}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{probe.platform}</div>
                          <div className="text-[11px] text-gray-400 uppercase">{probe.category}</div>
                        </div>
                        <span className={`text-[11px] font-bold shrink-0 ${statusTextClass}`}>{statusLabel}</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed break-words">{probe.detail}</p>
                      {(probe.createdAt || probe.url) && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-cyber-border/50 text-[11px]">
                          <span className="text-gray-400 tabular-nums truncate">
                            {probe.createdAt ? `Dibuat: ${probe.createdAt.slice(0, 10)}` : ''}
                          </span>
                          {probe.url && (
                            <a
                              href={probe.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-cyber-red hover:underline inline-flex items-center gap-1 shrink-0"
                            >
                              Buka <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Infostealer Cavalier Section */}
          {intel.infostealerIntel && (
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border pb-3">
                <h3 className="font-mono text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Skull className={`size-5 ${intel.infostealerIntel.compromised ? 'text-red-400' : 'text-emerald-400'}`} />
                  Hudson Rock Cavalier · Infostealer Malware Logs
                </h3>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    intel.infostealerIntel.compromised ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {intel.infostealerIntel.compromised
                    ? `${intel.infostealerIntel.totalLogs} LOG TERINFEKSI DITEMUKAN`
                    : 'BERSIH (0 LOG STEALER)'}
                </span>
              </div>

              {stealerLogs.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                  {stealerLogs.map((log, idx) => (
                    <div key={idx} className="bg-red-950/15 border border-red-500/40 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 border-b border-red-500/25 pb-2">
                        <span className="text-red-300 font-bold uppercase">{log.stealerFamily}</span>
                        <span className="text-[11px] text-gray-300 tabular-nums">{log.dateCompromised}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-gray-400 block">Hostname PC</span>
                          <span className="text-white break-all">{log.computerName || '-'}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">IP Korban</span>
                          <span className="text-amber-300 tabular-nums">{log.ip || '-'}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-gray-400 block">Sistem Operasi</span>
                          <span className="text-gray-200">{log.operatingSystem || '-'}</span>
                        </div>
                        {log.malwarePath && (
                          <div className="col-span-2">
                            <span className="text-gray-400 block">Path Eksekusi</span>
                            <span className="text-gray-300 break-all">{log.malwarePath}</span>
                          </div>
                        )}
                      </div>
                      {log.topLogins && log.topLogins.length > 0 && (
                        <div className="text-[11px] bg-black/50 border border-cyber-border p-2.5">
                          <span className="text-gray-400 uppercase block mb-1">Username/Login Terikat:</span>
                          <span className="text-gray-200 break-all">{log.topLogins.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-mono text-xs text-gray-400">
                  Tidak ada catatan log infostealer (RedLine, Raccoon, Lumma, Vidar, dll.) untuk email ini pada indeks publik Hudson Rock.
                </p>
              )}
            </div>
          )}

          {/* Google Ecosystem & Calendar Intelligence */}
          {intel.googleEcosystem && (
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
                <h3 className="font-mono text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Calendar className="size-5 text-cyan-400" /> Intel Ekosistem Google &amp; Kalender Publik
                </h3>
                {onOpenWorkspace && (
                  <button
                    type="button"
                    onClick={() => handleSyncWorkspace('gaia')}
                    className="min-h-[34px] px-3 py-1.5 border border-cyan-500/50 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500 hover:text-black font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    Analisis Lengkap di GAIA Forensik <ExternalLink className="size-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
                <div className="bg-black/50 border border-cyber-border p-3.5">
                  <span className="text-[11px] text-gray-400 uppercase block">Google / Workspace Hosted</span>
                  <span className={intel.googleEcosystem.isGoogleHosted ? 'text-emerald-400 font-bold' : 'text-gray-300'}>
                    {intel.googleEcosystem.isGoogleHosted ? 'YA (MX GOOGLE / GMAIL)' : 'NON-GOOGLE HOSTED'}
                  </span>
                </div>
                <div className="bg-black/50 border border-cyber-border p-3.5">
                  <span className="text-[11px] text-gray-400 uppercase block">Google Calendar ICS Publik</span>
                  <span className={intel.googleEcosystem.publicCalendarFound ? 'text-emerald-400 font-bold' : 'text-gray-400'}>
                    {intel.googleEcosystem.publicCalendarFound
                      ? `TERBUKA (${intel.googleEcosystem.calendarEvents?.length ?? 0} agenda)`
                      : 'TERTUTUP / PRIVAT'}
                  </span>
                </div>
                <div className="bg-black/50 border border-cyber-border p-3.5">
                  <span className="text-[11px] text-gray-400 uppercase block">Zona Waktu / GAIA ID</span>
                  <span className="text-white tabular-nums">
                    {intel.googleEcosystem.calendarTimezone || intel.googleEcosystem.gaiaId || 'Tidak terekspos publik'}
                  </span>
                </div>
              </div>

              {(intel.googleEcosystem.calendarEvents?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[11px] text-cyan-300 uppercase">Agenda Kalender Publik Ditemukan:</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 font-mono text-xs">
                    {(intel.googleEcosystem.calendarEvents || []).slice(0, 6).map((ev, idx) => (
                      <div key={idx} className="bg-black/60 border border-cyber-border p-3 space-y-1">
                        <div className="text-white font-bold">{ev.summary}</div>
                        <div className="text-[11px] text-gray-400 tabular-nums">{ev.start}</div>
                        {ev.location && <div className="text-[11px] text-amber-300">Lokasi: {ev.location}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Gravatar, GitHub, GitLab, Duolingo & Microsoft Cards */}
          {(gravatar || intel.githubProfile || intel.gitlabProfile || intel.duolingoProfile || intel.microsoftAuth?.checked) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {gravatar && (
                <div className="tactical-card space-y-4">
                  <div className="flex items-center gap-3 border-b border-cyber-border pb-3">
                    <Search className="size-5 text-cyber-red" />
                    <h3 className="font-mono text-base text-white uppercase tracking-wider">Gravatar &amp; Avatar Profile</h3>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-5 items-start">
                    {(gravatar.thumbnailUrl || intel.libravatarUrl) && (
                      <img
                        src={gravatar.thumbnailUrl || intel.libravatarUrl || ''}
                        alt="Gravatar"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded border border-cyber-red/50 shrink-0"
                      />
                    )}
                    <div className="space-y-2 font-mono text-xs max-w-full overflow-hidden">
                      {gravatar.preferredUsername && (
                        <div className="flex gap-2">
                          <span className="text-gray-400 w-24 shrink-0">Username:</span>
                          <span className="text-white">{gravatar.preferredUsername}</span>
                        </div>
                      )}
                      {gravatar.displayName && (
                        <div className="flex gap-2">
                          <span className="text-gray-400 w-24 shrink-0">Nama:</span>
                          <span className="text-white">{gravatar.displayName}</span>
                        </div>
                      )}
                      {gravatar.currentLocation && (
                        <div className="flex gap-2">
                          <span className="text-gray-400 w-24 shrink-0">Lokasi:</span>
                          <span className="text-white">{gravatar.currentLocation}</span>
                        </div>
                      )}
                      {gravatar.aboutMe && <p className="text-gray-300 pt-1 leading-relaxed">{gravatar.aboutMe}</p>}
                      {gravatar.profileUrl && (
                        <div className="flex gap-2">
                          <span className="text-gray-400 w-24 shrink-0">Link:</span>
                          <a href={gravatar.profileUrl} target="_blank" rel="noopener noreferrer" className="text-cyber-red hover:underline truncate">
                            {gravatar.profileUrl}
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {intel.githubProfile && (
                <div className="tactical-card space-y-4">
                  <div className="flex items-center gap-3 border-b border-cyber-border pb-3">
                    <Github className="size-5 text-cyber-red" />
                    <h3 className="font-mono text-base text-white uppercase tracking-wider">GitHub Email &amp; Commit Match</h3>
                  </div>
                  <div className="flex items-center gap-5">
                    {intel.githubProfile.avatarUrl && (
                      <img
                        src={intel.githubProfile.avatarUrl}
                        alt="GitHub"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded border border-cyber-red/50 shrink-0"
                      />
                    )}
                    <div className="space-y-1.5 font-mono text-xs min-w-0">
                      <p className="text-white text-sm font-bold truncate">
                        @{intel.githubProfile.login} {intel.githubProfile.name ? `(${intel.githubProfile.name})` : ''}
                      </p>
                      {intel.githubProfile.createdAt && (
                        <p className="text-[11px] text-gray-400 tabular-nums">
                          Akun dibuat: {intel.githubProfile.createdAt.slice(0, 10)}
                        </p>
                      )}
                      {intel.githubProfile.location && (
                        <p className="text-[11px] text-gray-300">Lokasi: {intel.githubProfile.location}</p>
                      )}
                      {intel.githubProfile.profileUrl && (
                        <a
                          href={intel.githubProfile.profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyber-red hover:underline inline-flex items-center gap-1.5"
                        >
                          Buka Profil GitHub <LinkIcon className="size-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  {intel.githubProfile.commitAuthors && intel.githubProfile.commitAuthors.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-cyber-border font-mono text-[11px]">
                      <span className="text-emerald-400 uppercase block">Riwayat Commit Author Terkait Email:</span>
                      {intel.githubProfile.commitAuthors.map((c, idx) => (
                        <div key={idx} className="bg-black/50 border border-cyber-border px-3 py-2 flex justify-between gap-2">
                          <span className="text-white truncate">{c.name} · {c.repo}</span>
                          <span className="text-gray-400 shrink-0 tabular-nums">{c.date ? c.date.slice(0, 10) : '-'}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(intel.duolingoProfile || intel.gitlabProfile || intel.microsoftAuth?.checked) && (
                <div className="tactical-card space-y-4 lg:col-span-2">
                  <div className="flex items-center gap-3 border-b border-cyber-border pb-3">
                    <Clock className="size-5 text-cyan-400" />
                    <h3 className="font-mono text-base text-white uppercase tracking-wider">
                      Metadata Registrasi Layanan (Microsoft · GitLab · Duolingo)
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
                    <div className="bg-black/50 border border-cyber-border p-4 space-y-1.5">
                      <div className="text-[11px] text-gray-400 uppercase">Microsoft Live / Entra ID</div>
                      {intel.microsoftAuth?.checked ? (
                        <>
                          <div className={intel.microsoftAuth.exists ? 'text-emerald-400 font-bold' : 'text-gray-400'}>
                            {intel.microsoftAuth.exists
                              ? `TERDAFTAR (${intel.microsoftAuth.accountType || 'Active'})`
                              : 'TIDAK TERDAFTAR'}
                          </div>
                          {intel.microsoftAuth.federationBrand && (
                            <div className="text-[11px] text-cyan-300">Org/Brand: {intel.microsoftAuth.federationBrand}</div>
                          )}
                        </>
                      ) : (
                        <div className="text-gray-500">Tidak diperiksa</div>
                      )}
                    </div>

                    <div className="bg-black/50 border border-cyber-border p-4 space-y-1.5">
                      <div className="text-[11px] text-gray-400 uppercase">Duolingo Public API</div>
                      {intel.duolingoProfile ? (
                        <>
                          <div className="text-emerald-400 font-bold">@{intel.duolingoProfile.username}</div>
                          <div className="text-[11px] text-gray-300 tabular-nums">
                            {intel.duolingoProfile.name || '-'} · Streak {intel.duolingoProfile.streak ?? 0} hari
                          </div>
                          {intel.duolingoProfile.creationDate && (
                            <div className="text-[11px] text-cyan-300 tabular-nums">
                              Dibuat: {intel.duolingoProfile.creationDate.slice(0, 10)}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-gray-500">Tidak ditemukan akun publik</div>
                      )}
                    </div>

                    <div className="bg-black/50 border border-cyber-border p-4 space-y-1.5">
                      <div className="text-[11px] text-gray-400 uppercase">GitLab Directory</div>
                      {intel.gitlabProfile ? (
                        <>
                          <div className="text-emerald-400 font-bold">@{intel.gitlabProfile.username}</div>
                          <div className="text-[11px] text-gray-300">{intel.gitlabProfile.name} ({intel.gitlabProfile.state})</div>
                          {intel.gitlabProfile.profileUrl && (
                            <a
                              href={intel.gitlabProfile.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-cyber-red hover:underline inline-flex items-center gap-1 text-[11px]"
                            >
                              Profil GitLab <ExternalLink className="size-3" />
                            </a>
                          )}
                        </>
                      ) : (
                        <div className="text-gray-500">Tidak ditemukan di GitLab</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PGP Keyserver Intelligence */}
          {(pgpKeys.length > 0 || intel.protonKeyInfo?.found) && (
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-cyber-border pb-3">
                <h3 className="font-mono text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Key className="size-5 text-amber-400" /> Kunci PGP Publik &amp; UID Keyserver (Ubuntu · OpenPGP · Proton)
                </h3>
                <span className="font-mono text-xs text-amber-300 tabular-nums">{pgpKeys.length} KUNCI</span>
              </div>

              {intel.protonKeyInfo?.found && (
                <div className="bg-violet-950/20 border border-violet-500/40 p-4 font-mono text-xs flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-violet-300 font-bold uppercase">ProtonMail Keyserver Verified</div>
                    <div className="text-[11px] text-gray-300 tabular-nums mt-1">
                      Fingerprint: {intel.protonKeyInfo.fingerprint || '-'} · {intel.protonKeyInfo.keyBits || 'PGP'}
                    </div>
                  </div>
                  {intel.protonKeyInfo.createdAt && (
                    <div className="text-[11px] text-emerald-300 tabular-nums">
                      Kunci Dibuat: {intel.protonKeyInfo.createdAt}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                {pgpKeys.map((k, idx) => (
                  <div key={`${k.keyId}-${idx}`} className="bg-black/50 border border-cyber-border p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-amber-300 font-bold">{k.source}</span>
                      <span className="text-[11px] text-gray-400 tabular-nums">
                        {k.createdAt ? k.createdAt.slice(0, 10) : '-'} {k.revoked ? '· REVOKED' : ''}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-300 break-all tabular-nums">
                      Key ID: <span className="text-white">{k.keyId}</span>
                      {k.algorithm ? ` (${k.algorithm})` : ''}
                    </div>
                    {(k.uids?.length ?? 0) > 0 && (
                      <div className="space-y-1">
                        <span className="text-[11px] text-gray-400 uppercase block">Identity UIDs:</span>
                        {(k.uids || []).map((uid, uIdx) => (
                          <div key={uIdx} className="text-gray-200 bg-black/60 border border-cyber-border/60 px-2.5 py-1.5 text-[11px] break-all">
                            {uid}
                          </div>
                        ))}
                      </div>
                    )}
                    {(k.emailsFound?.length ?? 0) > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-cyan-400">Pivot Email:</span>
                        {(k.emailsFound || []).map((alt) => (
                          <button
                            key={alt}
                            type="button"
                            onClick={() => void runLookup(alt)}
                            className="px-2 py-1 border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500 hover:text-black text-[11px] cursor-pointer"
                          >
                            {alt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Breach Section */}
          <div className="space-y-4">
            <div className="flex items-center gap-3 border-b border-cyber-border pb-4">
              <Key className="size-5 text-cyber-red" />
              <h3 className="font-mono text-lg text-white uppercase tracking-wider">
                Hasil Pelacakan Kebocoran &amp; Registrasi
              </h3>
            </div>

            {breachDetails.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {breachDetails.map((b, idx) => (
                  <div key={idx} className="tactical-card p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-mono text-cyber-red font-bold uppercase text-sm">{b.name}</h4>
                        <p className="font-mono text-[11px] text-gray-400 tabular-nums">
                          {b.domain || '-'} // {b.date || 'Tanggal tidak diketahui'}
                        </p>
                      </div>
                      {b.passwordRisk && (
                        <span className="font-mono text-[11px] text-cyber-red uppercase font-bold">
                          PWD: {b.passwordRisk}
                        </span>
                      )}
                    </div>
                    {b.dataClasses && (
                      <div className="font-mono text-[11px] text-gray-200 bg-black/60 p-3 border border-cyber-border/50">
                        <span className="text-gray-400 uppercase block mb-1">Data Terekspos:</span>
                        {b.dataClasses}
                      </div>
                    )}
                    {b.details && <p className="font-mono text-[11px] text-gray-400 leading-relaxed line-clamp-3">{b.details}</p>}
                  </div>
                ))}
              </div>
            ) : breaches.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {breaches.map((site, index) => (
                  <div key={index} className="tactical-card p-4 flex flex-col gap-3 group">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-cyber-red font-bold uppercase">{site}</span>
                      <LinkIcon className="size-4 text-gray-500 group-hover:text-cyber-red transition-colors" />
                    </div>
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(site)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-gray-400 hover:text-white transition-colors inline-flex items-center gap-2"
                    >
                      Pencarian Lanjut <Search className="size-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center p-8 bg-black/50 border border-cyber-border border-dashed font-mono">
                <Shield className="size-12 text-cyber-red/50 mx-auto mb-4" />
                <p className="text-gray-400 mb-2 uppercase tracking-widest">TIDAK ADA BREACH DITEMUKAN</p>
                <p className="text-xs text-cyber-red">Email tidak tercatat pada indeks kebocoran publik XposedOrNot.</p>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
}
