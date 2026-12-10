import React, { useMemo, useRef, useState } from 'react';
import {
  Crown,
  ImagePlus,
  Lock,
  Megaphone,
  Pin,
  PinOff,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type {
  ChannelPostRecord,
  ChannelTopic,
  PublicProfile
} from '../../services/communityService';
import {
  CHANNEL_TOPICS,
  compressImageFileToDataUrl,
  deleteChannelPost,
  formatFriendlyError,
  publishChannelPost,
  togglePinChannelPost
} from '../../services/communityService';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

interface ChannelInfoPanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin: boolean;
  isVerifiedOwnerAdmin?: boolean;
  posts: ChannelPostRecord[];
  channelError: string | null;
  onZoomImage?: (url: string) => void;
}

const TOPIC_META: Record<
  ChannelTopic,
  { label: string; tag: string; accent: string; badgeClass: string }
> = {
  pengumuman: {
    label: 'Pengumuman',
    tag: '#pengumuman',
    accent: 'text-amber-300',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35'
  },
  event: {
    label: 'Event & Nobar',
    tag: '#info-event',
    accent: 'text-emerald-300',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
  },
  update: {
    label: 'Update Sistem',
    tag: '#update-sistem',
    accent: 'text-indigo-300',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
  },
  aturan: {
    label: 'Aturan Komunitas',
    tag: '#peraturan',
    accent: 'text-rose-300',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35'
  }
};

function formatPostDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms));
  } catch {
    return 'Baru saja';
  }
}

/**
 * Safely renders plain text with clickable https:// links without dangerouslySetInnerHTML.
 */
function renderSafeRichText(text: string): React.ReactNode {
  const parts = text.split(/(https:\/\/[^\s<>"]+)/g);
  return parts.map((part, idx) => {
    if (/^https:\/\/[^\s<>"]+$/.test(part)) {
      return (
        <a
          key={`lnk_${idx}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#8ea1ff] hover:underline break-all"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={`txt_${idx}`}>{part}</React.Fragment>;
  });
}

export const ChannelInfoPanel: React.FC<ChannelInfoPanelProps> = ({
  myProfile,
  isVerifiedAdmin,
  isVerifiedOwnerAdmin,
  posts,
  channelError,
  onZoomImage
}) => {
  const isOwner = isVerifiedOwnerAdmin ?? myProfile.isDaoSovereign;
  const [topicFilter, setTopicFilter] = useState<'semua' | ChannelTopic>('semua');

  // Admin / Owner Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [topic, setTopic] = useState<ChannelTopic>('pengumuman');
  const [isPinned, setIsPinned] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredPosts = useMemo(() => {
    if (topicFilter === 'semua') return posts;
    return posts.filter((p) => p.channelTopic === topicFilter);
  }, [posts, topicFilter]);

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    setActionError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 960, 720, 130000);
      setImageUrl(compressed);
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal memproses gambar informasi.'));
    } finally {
      setUploadingImage(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedAdmin || publishing || uploadingImage) return;
    setPublishing(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await publishChannelPost({
        author: myProfile,
        isVerifiedAdmin,
        isVerifiedOwnerAdmin: isOwner,
        channelTopic: topic,
        title,
        content,
        imageUrl,
        isPinned
      });
      setTitle('');
      setContent('');
      setImageUrl('');
      setIsPinned(false);
      setComposerOpen(false);
      setActionSuccess('Informasi resmi berhasil dipublikasikan ke Channel.');
      window.setTimeout(() => setActionSuccess(null), 4000);
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal memposting informasi ke Channel.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleTogglePin = async (post: ChannelPostRecord) => {
    if (!isVerifiedAdmin || busyPostId) return;
    setBusyPostId(post.id);
    setActionError(null);
    try {
      await togglePinChannelPost({
        postId: post.id,
        nextPinned: !post.isPinned,
        isVerifiedAdmin
      });
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal mengubah status sematkan informasi.'));
    } finally {
      setBusyPostId(null);
    }
  };

  const handleDelete = async (postId: string) => {
    if (!isVerifiedAdmin || busyPostId) return;
    setBusyPostId(postId);
    setActionError(null);
    try {
      await deleteChannelPost({ postId, isVerifiedAdmin });
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal menghapus postingan channel.'));
    } finally {
      setBusyPostId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#313338] text-[#f2f3f5] overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6 space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#1e1f22] border border-[#2b2d31] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white">Channel Informasi Resmi</h2>
              <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#2b2d31] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                <Lock className="w-3 h-3 text-amber-300" />
                Baca-Saja Member
              </span>
            </div>
            <p className="text-xs text-[#949ba4] mt-0.5 leading-relaxed">
              Pusat pengumuman, jadwal event, update fitur, dan aturan komunitas. Hanya Administrator / Owner yang dapat memposting di sini.
            </p>
          </div>
        </div>

        {isVerifiedAdmin && (
          <button
            type="button"
            onClick={() => {
              setComposerOpen((o) => !o);
              setActionError(null);
            }}
            className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{composerOpen ? 'Tutup Form' : 'Buat Informasi'}</span>
          </button>
        )}
      </div>

      {/* Topic Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTopicFilter('semua')}
          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border cursor-pointer transition ${
            topicFilter === 'semua'
              ? 'bg-[#5865f2] border-[#5865f2] text-white'
              : 'bg-[#1e1f22] border-[#2b2d31] text-[#b5bac1] hover:text-white'
          }`}
        >
          Semua ({posts.length})
        </button>
        {CHANNEL_TOPICS.map((t) => {
          const meta = TOPIC_META[t];
          const count = posts.filter((p) => p.channelTopic === t).length;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTopicFilter(t)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                topicFilter === t
                  ? 'bg-[#5865f2] border-[#5865f2] text-white'
                  : 'bg-[#1e1f22] border-[#2b2d31] text-[#b5bac1] hover:text-white'
              }`}
            >
              {meta.tag} ({count})
            </button>
          );
        })}
      </div>

      {/* Notices */}
      {(channelError || actionError) && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{actionError || channelError}</span>
          {actionError && (
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-rose-200 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {actionSuccess && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Owner/Admin-Only Composer */}
      {isVerifiedAdmin && composerOpen && (
        <form
          onSubmit={(e) => void handlePublish(e)}
          className="rounded-2xl bg-[#1e1f22] border border-amber-500/35 p-4 space-y-3 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <Crown className="w-4 h-4" />
              <span>Terbitkan Informasi Resmi (Khusus Owner / Admin)</span>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Judul Informasi
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Misal: Jadwal Nobar Mingguan & Update Fitur..."
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#111214] border border-[#2b2d31] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Kategori Saluran
              </label>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value as ChannelTopic)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#111214] border border-[#2b2d31] text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {CHANNEL_TOPICS.map((t) => (
                  <option key={t} value={t} className="bg-[#1e1f22] text-white">
                    {TOPIC_META[t].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Isi Pesan / Pengumuman
            </label>
            <textarea
              required
              minLength={5}
              maxLength={3000}
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Tulis informasi penting untuk seluruh member komunitas..."
              className="w-full p-3 rounded-xl bg-[#111214] border border-[#2b2d31] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 resize-y"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handlePickImage(e)}
            className="hidden"
          />

          {imageUrl && (
            <div className="relative inline-block rounded-xl overflow-hidden border border-white/10 bg-[#111214]">
              <img
                src={imageUrl}
                alt="Lampiran informasi"
                className="max-h-48 object-contain"
              />
              <button
                type="button"
                onClick={() => setImageUrl('')}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-rose-600 cursor-pointer"
                title="Hapus gambar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl bg-[#2b2d31] hover:bg-[#383a40] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-emerald-400" />
                <span>{uploadingImage ? 'Mengompres...' : 'Lampirkan Gambar'}</span>
              </button>

              <label className="min-h-[38px] px-3 rounded-xl bg-[#2b2d31] text-xs text-zinc-200 inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="accent-amber-400"
                />
                <Pin className="w-3.5 h-3.5 text-amber-300" />
                <span>Sematkan di Atas</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={publishing || uploadingImage || !title.trim() || !content.trim()}
              className="min-h-[40px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{publishing ? 'Menerbitkan...' : 'Publikasikan'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Read-only member status bar */}
      {!isVerifiedAdmin && (
        <div className="rounded-xl bg-[#232428] border border-white/[0.06] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#b5bac1]">
          <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            Anda berada dalam mode baca-saja. Pengumuman di saluran ini hanya dipublikasikan oleh Administrator / Owner.
          </span>
        </div>
      )}

      {/* Channel Feed */}
      {filteredPosts.length === 0 ? (
        <div className="rounded-2xl bg-[#1e1f22] border border-[#2b2d31] p-10 text-center space-y-2">
          <Megaphone className="w-8 h-8 text-amber-300/70 mx-auto" />
          <p className="text-sm font-bold text-white">Belum ada informasi di saluran ini</p>
          <p className="text-xs text-[#949ba4] max-w-sm mx-auto">
            {isVerifiedAdmin
              ? 'Klik tombol "Buat Informasi" di atas untuk menyiarkan pengumuman atau pembaruan ke seluruh member.'
              : 'Informasi resmi dari Administrator / Owner akan tampil otomatis di halaman ini.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPosts.map((post) => {
            const meta = TOPIC_META[post.channelTopic] || TOPIC_META.pengumuman;
            const isBusy = busyPostId === post.id;
            return (
              <article
                key={post.id}
                className={`rounded-2xl bg-[#1e1f22] border p-4 space-y-3 transition ${
                  post.isPinned ? 'border-amber-500/45 shadow-lg shadow-amber-950/15' : 'border-[#2b2d31]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LuxuryAvatarFrame
                      avatarUrl=""
                      username={post.authorName}
                      frameId={post.authorFrame}
                      size="xs"
                      isDaoSovereign={post.authorIsDao}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-bold truncate ${
                            post.authorIsDao || post.authorRole === 'owner'
                              ? 'text-amber-300'
                              : 'text-sky-300'
                          }`}
                        >
                          {post.authorName}
                        </span>
                        {post.authorIsDao || post.authorRole === 'owner' ? (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                            <Crown className="w-2.5 h-2.5" />
                            OWNER
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 border border-sky-500/35 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                            <ShieldCheck className="w-2.5 h-2.5" />
                            ADMIN JST
                          </span>
                        )}
                        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
                          {meta.tag}
                        </span>
                        {post.isPinned && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            <Pin className="w-2.5 h-2.5" />
                            Disematkan
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#949ba4] tabular-nums">
                        {formatPostDate(post.createdAtMs)}
                      </div>
                    </div>
                  </div>

                  {(isOwner || (isVerifiedAdmin && post.authorUid === myProfile.uid)) && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTogglePin(post)}
                        title={post.isPinned ? 'Lepas sematan' : 'Sematkan di atas'}
                        className="min-h-[32px] min-w-[32px] px-2 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-amber-300 flex items-center justify-center cursor-pointer disabled:opacity-45"
                      >
                        {post.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>

                      {confirmDeleteId === post.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(post.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[32px] px-2 rounded-lg bg-[#2b2d31] text-zinc-300 text-[11px] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(post.id)}
                          title="Hapus postingan"
                          className="min-h-[32px] min-w-[32px] px-2 rounded-lg bg-[#2b2d31] hover:bg-rose-600/80 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-45"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                    {post.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#dbdee1] leading-relaxed whitespace-pre-wrap break-words">
                    {renderSafeRichText(post.content)}
                  </p>
                </div>

                {post.imageUrl && (
                  <button
                    type="button"
                    onClick={() => onZoomImage?.(post.imageUrl)}
                    className="block rounded-xl overflow-hidden border border-white/10 bg-[#111214] cursor-pointer hover:opacity-95 transition"
                  >
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="max-h-72 w-auto object-contain"
                    />
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
