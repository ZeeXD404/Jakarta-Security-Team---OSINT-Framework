import React, { useEffect, useState } from 'react';
import {
  CloudUpload,
  Database,
  ExternalLink,
  FileArchive,
  FolderArchive,
  GitBranch,
  HardDrive,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  UploadCloud
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogleDrive
} from '../services/googleDriveAuth';

interface ManifestDatabaseItem {
  name: string;
  path: string;
  sizeBytes: number;
}

interface ProjectManifest {
  totalFiles: number;
  totalBytes: number;
  databases: ManifestDatabaseItem[];
  breakdown: Record<string, number>;
}

interface DriveZipFile {
  id: string;
  name: string;
  size?: string;
  createdTime?: string;
  webViewLink?: string;
  webContentLink?: string;
}

interface PushResult {
  file: DriveZipFile;
  driveUser?: { displayName?: string; emailAddress?: string } | null;
  stats: {
    totalFiles: number;
    databasesCount: number;
    databases: ManifestDatabaseItem[];
    rawBytes: number;
    zipBytes: number;
  };
}

interface GitHubVerifyResult {
  ok: boolean;
  login: string;
  repo: string;
  defaultBranch: string;
  isPrivate: boolean;
  canPush: boolean;
  oauthScopes: string;
}

interface GitHubPushResult {
  ok: boolean;
  commitSha: string;
  commitUrl: string;
  repoUrl: string;
  pushedCount: number;
  offset: number;
  nextOffset: number;
  totalAvailable: number;
  remaining: number;
}

function formatBytes(bytes: number | string | undefined): string {
  const num = typeof bytes === 'string' ? Number(bytes) : bytes;
  if (!num || !Number.isFinite(num)) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export default function GoogleDriveBackup() {
  // Google Drive state
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => getAccessToken());
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [manifest, setManifest] = useState<ProjectManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);

  const [fileName, setFileName] = useState('jst-osint-v1-full-backup');
  const [isPushing, setIsPushing] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushResult, setPushResult] = useState<PushResult | null>(null);

  const [driveFiles, setDriveFiles] = useState<DriveZipFile[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);

  // Direct GitHub Push state (token strictly in React state memory only)
  const [ghRepoSlug, setGhRepoSlug] = useState('ZeeXD404/osin4t');
  const [ghBranch, setGhBranch] = useState('main');
  const [ghToken, setGhToken] = useState('');
  const [ghCommitMsg, setGhCommitMsg] = useState('');
  const [ghBatchMode, setGhBatchMode] = useState<'all' | 'batch30'>('all');
  const [ghOffset, setGhOffset] = useState(0);
  const [ghIncludeWorkflows, setGhIncludeWorkflows] = useState(true);
  const [ghVerifying, setGhVerifying] = useState(false);
  const [ghVerifyInfo, setGhVerifyInfo] = useState<GitHubVerifyResult | null>(null);
  const [ghPushing, setGhPushing] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghPushHistory, setGhPushHistory] = useState<GitHubPushResult[]>([]);

  const loadManifest = async () => {
    try {
      setManifestError(null);
      const res = await fetch('/api/drive/manifest');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Gagal membaca daftar file proyek.');
      setManifest(data);
    } catch (err: any) {
      setManifestError(err?.message || 'Gagal memuat manifest file proyek.');
    }
  };

  const loadDriveFiles = async (activeToken: string) => {
    setIsLoadingFiles(true);
    try {
      const res = await fetch('/api/drive/files', {
        headers: { Authorization: `Bearer ${activeToken}` }
      });
      if (res.status === 401 || res.status === 403) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        return;
      }
      const data = await res.json();
      if (res.ok && Array.isArray(data.files)) {
        setDriveFiles(data.files);
      }
    } catch {
      // Ignore transient list errors
    } finally {
      setIsLoadingFiles(false);
    }
  };

  useEffect(() => {
    loadManifest();
    const unsub = initAuth(
      (authedUser, accessToken) => {
        setUser(authedUser);
        setToken(accessToken);
        setNeedsAuth(false);
        loadDriveFiles(accessToken);
      },
      () => {
        setToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  const handleVerifyGitHub = async () => {
    if (!ghToken.trim()) {
      setGhError('Masukkan GitHub Personal Access Token (PAT) Anda terlebih dahulu.');
      return;
    }
    setGhVerifying(true);
    setGhError(null);
    setGhVerifyInfo(null);
    try {
      const res = await fetch('/api/github/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ghToken.trim()}`
        },
        body: JSON.stringify({
          repoSlug: ghRepoSlug.trim(),
          branch: ghBranch.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal memverifikasi akses repository GitHub.');
      }
      setGhVerifyInfo(data);
    } catch (err: any) {
      setGhError(err?.message || 'Gagal menghubungi GitHub API.');
    } finally {
      setGhVerifying(false);
    }
  };

  const executeGitHubPush = async (customOffset: number, limit: number) => {
    const res = await fetch('/api/github/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ghToken.trim()}`
      },
      body: JSON.stringify({
        repoSlug: ghRepoSlug.trim(),
        branch: ghBranch.trim(),
        message: ghCommitMsg.trim() || undefined,
        includeWorkflows: ghIncludeWorkflows,
        offset: customOffset,
        limit
      })
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || 'Push ke GitHub gagal.');
    }
    return data as GitHubPushResult;
  };

  const handleGitHubPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ghToken.trim()) {
      setGhError('Masukkan GitHub Personal Access Token (PAT) Anda terlebih dahulu.');
      return;
    }
    setGhPushing(true);
    setGhError(null);
    try {
      const limit = ghBatchMode === 'batch30' ? 30 : 0;
      const result = await executeGitHubPush(ghBatchMode === 'batch30' ? ghOffset : 0, limit);
      setGhPushHistory((prev) => [result, ...prev]);
      if (ghBatchMode === 'batch30') {
        setGhOffset(result.remaining > 0 ? result.nextOffset : 0);
      } else {
        setGhOffset(0);
      }
    } catch (err: any) {
      setGhError(err?.message || 'Gagal push file ke GitHub.');
    } finally {
      setGhPushing(false);
    }
  };

  const handleGitHubPushAllBatches30 = async () => {
    if (!ghToken.trim()) {
      setGhError('Masukkan GitHub Personal Access Token (PAT) Anda terlebih dahulu.');
      return;
    }
    setGhPushing(true);
    setGhError(null);
    try {
      let currentOffset = ghOffset;
      while (true) {
        const result = await executeGitHubPush(currentOffset, 30);
        setGhPushHistory((prev) => [result, ...prev]);
        if (result.remaining <= 0) {
          setGhOffset(0);
          break;
        }
        currentOffset = result.nextOffset;
        setGhOffset(currentOffset);
      }
    } catch (err: any) {
      setGhError(err?.message || 'Push bertahap ke GitHub terhenti.');
    } finally {
      setGhPushing(false);
    }
  };

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setPushError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      await loadDriveFiles(result.accessToken);
    } catch (err: any) {
      setPushError(err?.message || 'Login Google gagal. Pastikan pop-up diizinkan.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutGoogleDrive();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setDriveFiles([]);
    setPushResult(null);
  };

  const handlePushZip = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeToken = token || getAccessToken();
    if (!activeToken) {
      setNeedsAuth(true);
      setPushError('Silakan login dengan Google Drive terlebih dahulu.');
      return;
    }

    setIsPushing(true);
    setPushError(null);
    setPushResult(null);

    try {
      const res = await fetch('/api/drive/push-zip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`
        },
        body: JSON.stringify({ fileName: fileName.trim() })
      });

      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        throw new Error(data?.detail || 'Sesi Google Drive kedaluwarsa. Silakan Sign in dengan Google ulang.');
      }
      if (!res.ok || !data?.ok) {
        throw new Error(data?.detail || data?.error || 'Gagal push ZIP ke Google Drive.');
      }

      setPushResult(data);
      await loadDriveFiles(activeToken);
    } catch (err: any) {
      setPushError(err?.message || 'Terjadi kesalahan saat mengirim ZIP ke Google Drive.');
    } finally {
      setIsPushing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Direct GitHub Repo Push Section (Bypasses AI Studio GitHub Sync UI Limits) */}
      <section className="tactical-card space-y-5 border-cyber-red/50">
        <div className="border-b border-cyber-border pb-4 space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-cyber-red uppercase tracking-widest">
            <GitBranch className="size-4" />
            <span>DIRECT GITHUB PUSH (BYPASS SYNC UI)</span>
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight uppercase">
            Push Langsung ke Repository GitHub
          </h2>
          <p className="font-mono text-xs text-gray-400">
            Mengunggah seluruh file proyek dan database langsung ke GitHub via Git Data API menggunakan Personal Access Token Anda (disimpan hanya di memori sementara, tidak disimpan ke disk/server). Bisa push sekaligus atau bertahap per 30 file.
          </p>
        </div>

        <form onSubmit={handleGitHubPush} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-mono text-[11px] text-gray-400 uppercase tracking-wider mb-1.5">
                Repository Target (owner/repo)
              </label>
              <input
                type="text"
                value={ghRepoSlug}
                onChange={(e) => setGhRepoSlug(e.target.value)}
                placeholder="ZeeXD404/osin4t"
                className="tactical-input"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] text-gray-400 uppercase tracking-wider mb-1.5">
                Branch
              </label>
              <input
                type="text"
                value={ghBranch}
                onChange={(e) => setGhBranch(e.target.value)}
                placeholder="main"
                className="tactical-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] text-gray-400 uppercase tracking-wider mb-1.5">
                GitHub Personal Access Token (PAT)
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={ghToken}
                  onChange={(e) => setGhToken(e.target.value)}
                  placeholder="ghp_... atau github_pat_..."
                  autoComplete="off"
                  className="tactical-input pr-10"
                />
                <KeyRound className="size-4 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block font-mono text-[11px] text-gray-400 uppercase tracking-wider mb-1.5">
                Pesan Commit (Opsional)
              </label>
              <input
                type="text"
                value={ghCommitMsg}
                onChange={(e) => setGhCommitMsg(e.target.value)}
                placeholder="Sync JST-OSINT V.1 full project"
                className="tactical-input"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-black/60 border border-cyber-border p-3.5 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer text-gray-200">
                <input
                  type="radio"
                  name="ghBatchMode"
                  checked={ghBatchMode === 'all'}
                  onChange={() => setGhBatchMode('all')}
                  className="accent-red-500"
                />
                <span>Push Semua Sekaligus (1 Commit)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-gray-200">
                <input
                  type="radio"
                  name="ghBatchMode"
                  checked={ghBatchMode === 'batch30'}
                  onChange={() => setGhBatchMode('batch30')}
                  className="accent-red-500"
                />
                <span>Bertahap 30 File (Offset: {ghOffset})</span>
              </label>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer text-gray-300">
              <input
                type="checkbox"
                checked={ghIncludeWorkflows}
                onChange={(e) => setGhIncludeWorkflows(e.target.checked)}
                className="accent-red-500"
              />
              <span>Sertakan `.github/workflows`</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleVerifyGitHub}
              disabled={ghVerifying || ghPushing}
              className="px-4 py-3 border border-cyber-border hover:border-cyber-red bg-black text-gray-200 hover:text-white font-mono text-xs uppercase tracking-wider cursor-pointer transition-colors disabled:opacity-50"
            >
              {ghVerifying ? 'MEMERIKSA...' : '1. CEK AKSES REPO'}
            </button>

            <button
              type="submit"
              disabled={ghPushing}
              className="tactical-btn"
            >
              {ghPushing ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>MENGUNGGAH KE GITHUB...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="size-4" />
                  <span>
                    {ghBatchMode === 'batch30'
                      ? `2. PUSH 30 FILE (MULAI #${ghOffset + 1})`
                      : '2. PUSH SEMUA KE GITHUB SEKARANG'}
                  </span>
                </>
              )}
            </button>

            {ghBatchMode === 'batch30' && (
              <button
                type="button"
                onClick={handleGitHubPushAllBatches30}
                disabled={ghPushing}
                className="px-4 py-3 border border-emerald-500/60 bg-emerald-950/30 hover:bg-emerald-500 hover:text-black text-emerald-300 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors disabled:opacity-50"
              >
                AUTO-PUSH SEMUA PER 30 FILE
              </button>
            )}
          </div>
        </form>

        {ghVerifyInfo && (
          <div className="bg-black/70 border border-emerald-500/50 p-3.5 font-mono text-xs text-gray-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              Akun: <span className="text-white font-bold">{ghVerifyInfo.login}</span> · Repo:{' '}
              <span className="text-emerald-400 font-bold">{ghVerifyInfo.repo}</span> · Akses Push:{' '}
              <span className={ghVerifyInfo.canPush ? 'text-emerald-400 font-bold' : 'text-cyber-red font-bold'}>
                {ghVerifyInfo.canPush ? 'AKTIF (BISA PUSH)' : 'TIDAK ADA IZIN WRITE'}
              </span>
            </div>
            {ghVerifyInfo.oauthScopes && (
              <div className="text-[11px] text-gray-400">Scopes: {ghVerifyInfo.oauthScopes}</div>
            )}
          </div>
        )}

        {ghError && (
          <div className="bg-red-950/60 border border-cyber-red p-4 flex items-start gap-3 font-mono text-xs text-red-200">
            <AlertTriangle className="size-4 text-cyber-red shrink-0 mt-0.5" />
            <span>{ghError}</span>
          </div>
        )}

        {ghPushHistory.length > 0 && (
          <div className="space-y-2 font-mono text-xs">
            {ghPushHistory.map((item) => (
              <div
                key={item.commitSha}
                className="bg-emerald-950/30 border border-emerald-500/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold">
                    <CheckCircle2 className="size-4" />
                    <span>
                      BERHASIL PUSH {item.pushedCount} FILE (Total {item.nextOffset}/{item.totalAvailable}, Sisa: {item.remaining})
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-300">Commit: {item.commitSha.slice(0, 12)}</div>
                </div>
                <a
                  href={item.commitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 text-black font-bold uppercase tracking-wider hover:bg-white transition-colors rounded-sm shrink-0"
                >
                  <span>LIHAT COMMIT DI GITHUB</span>
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Google Drive ZIP Section */}
      <section className="tactical-card space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyber-border pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-cyber-red uppercase tracking-widest">
              <HardDrive className="size-4" />
              <span>GOOGLE DRIVE WORKSPACE BACKUP</span>
            </div>
            <h2 className="text-2xl font-bold text-white tracking-tight uppercase">
              Push Proyek &amp; Database (.ZIP) ke Google Drive
            </h2>
            <p className="font-mono text-xs text-gray-400">
              Mengemas seluruh file source code, aset Android/Capacitor, dan semua file database offline ke dalam satu arsip ZIP lalu mengunggahnya langsung ke Google Drive Anda.
            </p>
          </div>

          {!needsAuth && user && (
            <div className="flex items-center gap-3 bg-black/70 border border-cyber-border px-3.5 py-2.5 rounded-sm shrink-0">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Google Account'}
                  referrerPolicy="no-referrer"
                  className="size-8 rounded-full border border-cyber-red/40"
                />
              )}
              <div className="font-mono text-xs min-w-0">
                <div className="text-white font-semibold truncate max-w-[160px]">
                  {user.displayName || 'Google User'}
                </div>
                <div className="text-[11px] text-gray-400 truncate max-w-[160px]">
                  {user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar dari akun Google"
                className="p-2 border border-cyber-border hover:border-cyber-red text-gray-300 hover:text-cyber-red transition-colors cursor-pointer rounded-sm"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          )}
        </div>

        {/* Auth Gate or Upload Form */}
        {needsAuth || !token ? (
          <div className="bg-black/60 border border-cyber-border p-6 flex flex-col items-center text-center space-y-4">
            <FolderArchive className="size-10 text-cyber-red" />
            <div className="space-y-1 max-w-lg">
              <h3 className="text-base font-bold text-white uppercase">
                Autentikasi Google Drive Diperlukan
              </h3>
              <p className="font-mono text-xs text-gray-400 leading-relaxed">
                Masuk menggunakan akun Google Anda untuk memberi izin pembuatan dan pengunggahan file arsip ZIP lengkap ke Google Drive Anda.
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    xmlnsXlink="http://www.w3.org/1999/xlink"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
                </span>
                <span style={{ display: 'none' }}>Sign in with Google</span>
              </div>
            </button>
          </div>
        ) : (
          <form onSubmit={handlePushZip} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label className="block font-mono text-[11px] text-gray-400 uppercase tracking-wider mb-1.5">
                  Nama File Arsip ZIP di Google Drive
                </label>
                <div className="flex items-center">
                  <input
                    type="text"
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    placeholder="jst-osint-v1-full-backup"
                    className="tactical-input"
                  />
                </div>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={isPushing}
                  className="tactical-btn w-full sm:w-auto whitespace-nowrap"
                >
                  {isPushing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>MENGOMPRES &amp; MENGUNGGAH...</span>
                    </>
                  ) : (
                    <>
                      <CloudUpload className="size-4" />
                      <span>PUSH KE GOOGLE DRIVE (.ZIP)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}

        {pushError && (
          <div className="bg-red-950/60 border border-cyber-red p-4 flex items-start gap-3 font-mono text-xs text-red-200">
            <AlertTriangle className="size-4 text-cyber-red shrink-0 mt-0.5" />
            <span>{pushError}</span>
          </div>
        )}

        {pushResult && (
          <div className="bg-emerald-950/30 border border-emerald-500/60 p-5 space-y-3 font-mono text-xs">
            <div className="flex items-center gap-2 text-emerald-400 font-bold uppercase tracking-wider">
              <CheckCircle2 className="size-4" />
              <span>BERHASIL DIUNGGAH KE GOOGLE DRIVE</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-gray-200">
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-[11px] text-gray-400">Nama File</div>
                <div className="font-bold text-white break-all">{pushResult.file.name}</div>
              </div>
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-[11px] text-gray-400">Ukuran ZIP / Asli</div>
                <div className="font-bold text-white">
                  {formatBytes(pushResult.stats.zipBytes)} / {formatBytes(pushResult.stats.rawBytes)}
                </div>
              </div>
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-[11px] text-gray-400">Isi Paket</div>
                <div className="font-bold text-white">
                  {pushResult.stats.totalFiles} file ({pushResult.stats.databasesCount} database)
                </div>
              </div>
            </div>
            {pushResult.file.webViewLink && (
              <div className="pt-1">
                <a
                  href={pushResult.file.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-500 text-black font-bold uppercase tracking-wider hover:bg-white transition-colors rounded-sm"
                >
                  <span>BUKA ARSIP DI GOOGLE DRIVE</span>
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Live Manifest of Project Files & Databases */}
      <section className="tactical-card space-y-4">
        <div className="flex items-center justify-between border-b border-cyber-border pb-3">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-cyber-red" />
            <h3 className="text-base font-bold text-white uppercase">
              Inventaris File &amp; Database yang Akan Dipush / Di-ZIP
            </h3>
          </div>
          <button
            type="button"
            onClick={loadManifest}
            className="px-3 py-1.5 border border-cyber-border hover:border-cyber-red font-mono text-[11px] text-gray-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="size-3" />
            <span>Segarkan</span>
          </button>
        </div>

        {manifestError && (
          <div className="font-mono text-xs text-cyber-red">{manifestError}</div>
        )}

        {manifest && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-xs">
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-gray-400 text-[11px]">Total File</div>
                <div className="text-lg font-bold text-white tabular-nums">{manifest.totalFiles}</div>
              </div>
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-gray-400 text-[11px]">Ukuran Mentah</div>
                <div className="text-lg font-bold text-cyber-red tabular-nums">
                  {formatBytes(manifest.totalBytes)}
                </div>
              </div>
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-gray-400 text-[11px]">Kode (`src/` + `api/`)</div>
                <div className="text-lg font-bold text-white tabular-nums">
                  {(manifest.breakdown.src || 0) + (manifest.breakdown.api || 0)}
                </div>
              </div>
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-gray-400 text-[11px]">Android (`android/`)</div>
                <div className="text-lg font-bold text-white tabular-nums">
                  {manifest.breakdown.android || 0}
                </div>
              </div>
              <div className="bg-black/60 border border-cyber-border p-3">
                <div className="text-gray-400 text-[11px]">Database (`assets/db/`)</div>
                <div className="text-lg font-bold text-emerald-400 tabular-nums">
                  {manifest.databases.length}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[11px] text-gray-400 uppercase tracking-wider">
                Daftar Database Offline (`public/assets/db/`):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 font-mono text-xs">
                {manifest.databases.map((db) => (
                  <div
                    key={db.path}
                    className="bg-black/70 border border-cyber-border px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-gray-200 truncate">{db.name}</span>
                    <span className="text-cyber-red font-semibold shrink-0 tabular-nums">
                      {formatBytes(db.sizeBytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Google Drive Existing ZIP Backups */}
      {!needsAuth && token && (
        <section className="tactical-card space-y-4">
          <div className="flex items-center justify-between border-b border-cyber-border pb-3">
            <div className="flex items-center gap-2">
              <FileArchive className="size-4 text-cyber-red" />
              <h3 className="text-base font-bold text-white uppercase">
                Arsip ZIP di Google Drive Anda
              </h3>
            </div>
            <button
              type="button"
              onClick={() => loadDriveFiles(token)}
              disabled={isLoadingFiles}
              className="px-3 py-1.5 border border-cyber-border hover:border-cyber-red font-mono text-[11px] text-gray-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`size-3 ${isLoadingFiles ? 'animate-spin' : ''}`} />
              <span>Refresh Drive</span>
            </button>
          </div>

          {isLoadingFiles ? (
            <div className="font-mono text-xs text-gray-400 flex items-center gap-2 py-4">
              <Loader2 className="size-4 animate-spin text-cyber-red" />
              <span>Memuat daftar ZIP dari Google Drive...</span>
            </div>
          ) : driveFiles.length === 0 ? (
            <p className="font-mono text-xs text-gray-400 py-2">
              Belum ada file arsip `.zip` yang ditemukan di Google Drive akun ini.
            </p>
          ) : (
            <div className="space-y-2 font-mono text-xs">
              {driveFiles.map((f) => (
                <div
                  key={f.id}
                  className="bg-black/70 border border-cyber-border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-white font-semibold truncate">{f.name}</div>
                    <div className="text-[11px] text-gray-400">
                      {formatBytes(f.size)} ·{' '}
                      {f.createdTime ? new Date(f.createdTime).toLocaleString('id-ID') : ''}
                    </div>
                  </div>
                  {f.webViewLink && (
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-cyber-border hover:border-cyber-red text-gray-200 hover:text-white shrink-0"
                    >
                      <span>Buka di Drive</span>
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
