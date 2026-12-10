import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Crown,
  Package,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import {
  MARKETPLACE_CATEGORIES,
  MarketplaceCategory,
  MarketplaceItemRecord,
  MarketplaceOrderRecord,
  PublicProfile,
  compressImageFileToDataUrl,
  createMarketplaceItem,
  createMarketplaceOrder,
  deleteMarketplaceItem,
  formatFriendlyError,
  rejectMarketplaceItem,
  restoreMarketplaceItem,
  sanitizeSafeMediaUrl,
  subscribeMarketplaceItems,
  subscribeMyMarketplaceOrders,
  updateMarketplaceItemStatus,
  updateMarketplaceOrderStatus
} from '../../services/communityService';
import { SYSTEM_MODERATOR_BADGE, SYSTEM_TEAM_ADMIN_BADGE } from '../../shared/achievementBadges';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';
import AchievementBadgeSvg from './AchievementBadgeSvg';

interface MarketplacePanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin?: boolean;
  isVerifiedTeamAdmin?: boolean;
  isVerifiedModerator?: boolean;
  teamAdminUids?: Set<string>;
  moderatorUids?: Set<string>;
  onInspectSeller?: (uid: string) => void;
}

type MarketSubTab = 'browse' | 'rejected' | 'sell' | 'orders';

function formatRupiah(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

function formatDateTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

export default function MarketplacePanel({
  myProfile,
  isVerifiedAdmin = false,
  isVerifiedTeamAdmin = false,
  isVerifiedModerator = false,
  teamAdminUids,
  moderatorUids,
  onInspectSeller
}: MarketplacePanelProps) {
  const isStaff = isVerifiedAdmin || isVerifiedTeamAdmin || isVerifiedModerator;

  const [subTab, setSubTab] = useState<MarketSubTab>('browse');
  const [items, setItems] = useState<MarketplaceItemRecord[]>([]);
  const [orders, setOrders] = useState<MarketplaceOrderRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | MarketplaceCategory>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  // Create listing form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<MarketplaceCategory>('Elektronik');
  const [condition, setCondition] = useState<'Baru' | 'Bekas'>('Baru');
  const [priceInput, setPriceInput] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [creatingItem, setCreatingItem] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Buy modal state
  const [checkoutItem, setCheckoutItem] = useState<MarketplaceItemRecord | null>(null);
  const [orderQty, setOrderQty] = useState(1);
  const [buyerContact, setBuyerContact] = useState('');
  const [shippingNote, setShippingNote] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Staff Reject modal state
  const [rejectItem, setRejectItem] = useState<MarketplaceItemRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectBusy, setRejectBusy] = useState(false);

  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [globalSuccess, setGlobalSuccess] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubItems = subscribeMarketplaceItems(setItems);
    const unsubOrders = subscribeMyMarketplaceOrders(myProfile.uid, setOrders);
    return () => {
      unsubItems();
      unsubOrders();
    };
  }, [myProfile.uid]);

  const publicBrowseItems = useMemo(
    () => items.filter((item) => item.status !== 'rejected'),
    [items]
  );

  const visibleRejectedItems = useMemo(
    () =>
      items.filter(
        (item) => item.status === 'rejected' && (isStaff || item.sellerUid === myProfile.uid)
      ),
    [items, isStaff, myProfile.uid]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicBrowseItems.filter((item) => {
      if (onlyAvailable && item.status !== 'available') return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.sellerName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [publicBrowseItems, onlyAvailable, selectedCategory, searchQuery]);

  const pendingOrderCount = useMemo(
    () => orders.filter((o) => o.status === 'pending' || o.status === 'confirmed').length,
    [orders]
  );

  const handlePickProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 720, 720, 120000);
      setImageUrl(compressed);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal memproses foto barang.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    const parsedPrice = Math.floor(Number(priceInput));
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1000 || parsedPrice > 1000000000) {
      setFormError('Masukkan harga antara Rp 1.000 hingga Rp 1.000.000.000.');
      return;
    }

    setCreatingItem(true);
    try {
      await createMarketplaceItem({
        profile: myProfile,
        title,
        description,
        category,
        condition,
        priceIdr: parsedPrice,
        imageUrl,
        contactInfo,
        isVerifiedAdmin
      });
      setTitle('');
      setDescription('');
      setPriceInput('');
      setContactInfo('');
      setImageUrl('');
      setFormSuccess('Barang berhasil diposting ke Marketplace JST!');
      setSubTab('browse');
    } catch (err: any) {
      setFormError(formatFriendlyError(err, 'Gagal memposting barang.'));
    } finally {
      setCreatingItem(false);
    }
  };

  const handleToggleItemStatus = async (item: MarketplaceItemRecord) => {
    if (item.status === 'rejected') return;
    setGlobalError(null);
    setGlobalSuccess(null);
    setBusyActionId(item.id);
    try {
      const nextStatus = item.status === 'available' ? 'sold' : 'available';
      await updateMarketplaceItemStatus(item.id, nextStatus);
    } catch (err: any) {
      setGlobalError(formatFriendlyError(err, 'Gagal memperbarui status barang.'));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectItem) return;
    setGlobalError(null);
    setGlobalSuccess(null);
    setRejectBusy(true);
    try {
      await rejectMarketplaceItem({
        itemId: rejectItem.id,
        reason: rejectReason || 'Dagangan melanggar ketentuan Marketplace JST.',
        actorUid: myProfile.uid
      });
      setGlobalSuccess(`Dagangan "${rejectItem.title}" berhasil ditolak.`);
      setRejectItem(null);
      setRejectReason('');
    } catch (err: any) {
      setGlobalError(formatFriendlyError(err, 'Gagal menolak dagangan.'));
    } finally {
      setRejectBusy(false);
    }
  };

  const handleRestoreItem = async (item: MarketplaceItemRecord) => {
    if (!isVerifiedAdmin) return;
    setGlobalError(null);
    setGlobalSuccess(null);
    setBusyActionId(item.id);
    try {
      await restoreMarketplaceItem(item.id);
      setGlobalSuccess(`Dagangan "${item.title}" dipulihkan ke etalase.`);
    } catch (err: any) {
      setGlobalError(formatFriendlyError(err, 'Gagal memulihkan dagangan.'));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteListing = async (itemId: string) => {
    if (confirmDeleteId !== itemId) {
      setConfirmDeleteId(itemId);
      return;
    }
    setConfirmDeleteId(null);
    setGlobalError(null);
    setGlobalSuccess(null);
    setBusyActionId(itemId);
    try {
      await deleteMarketplaceItem(itemId);
    } catch (err: any) {
      setGlobalError(formatFriendlyError(err, 'Gagal menghapus barang.'));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutItem) return;
    setOrderError(null);
    setSubmittingOrder(true);
    try {
      await createMarketplaceOrder({
        item: checkoutItem,
        buyer: myProfile,
        quantity: orderQty,
        buyerContact,
        shippingNote
      });
      setCheckoutItem(null);
      setOrderQty(1);
      setBuyerContact('');
      setShippingNote('');
      setSubTab('orders');
    } catch (err: any) {
      setOrderError(formatFriendlyError(err, 'Gagal membuat pesanan.'));
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleOrderStatusChange = async (
    orderId: string,
    status: 'confirmed' | 'completed' | 'cancelled'
  ) => {
    setGlobalError(null);
    setBusyActionId(orderId);
    try {
      await updateMarketplaceOrderStatus(orderId, status);
    } catch (err: any) {
      setGlobalError(formatFriendlyError(err, 'Gagal memperbarui status pesanan.'));
    } finally {
      setBusyActionId(null);
    }
  };

  const showRejectedTab = isStaff || visibleRejectedItems.length > 0;
  const inputCls =
    'w-full min-h-[42px] px-3.5 py-2 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-xl text-xs sm:text-sm text-[#f2f3f5] placeholder:text-[#80848e] outline-none';

  const renderItemCard = (item: MarketplaceItemRecord) => {
    const safeImg = sanitizeSafeMediaUrl(item.imageUrl, 125000);
    const isMine = item.sellerUid === myProfile.uid;
    const isSellerTeamAdmin = Boolean(teamAdminUids?.has(item.sellerUid)) && !item.sellerIsDao;
    const isSellerMod = !isSellerTeamAdmin && Boolean(moderatorUids?.has(item.sellerUid)) && !item.sellerIsDao;
    const canDelete = isMine || isVerifiedAdmin;
    const canReject =
      item.status !== 'rejected' &&
      (isVerifiedAdmin ||
        ((isVerifiedTeamAdmin || isVerifiedModerator) && !item.sellerIsDao && !isSellerTeamAdmin));
    const isBusy = busyActionId === item.id;

    return (
      <div
        key={item.id}
        className={`bg-[#1e1f22] border rounded-2xl overflow-hidden flex flex-col justify-between transition-colors ${
          item.status === 'rejected'
            ? 'border-[#da373c]/40'
            : 'border-white/[0.07] hover:border-white/[0.16]'
        }`}
      >
        <div>
          <div className="aspect-[4/3] w-full bg-[#111214] relative overflow-hidden border-b border-white/[0.06]">
            {safeImg ? (
              <img
                src={safeImg}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-[#80848e] gap-1">
                <Package className="size-8" />
                <span className="text-[11px] font-medium">{item.category}</span>
              </div>
            )}

            {item.status === 'sold' && (
              <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                <span className="px-3 py-1 bg-[#f2f3f5] text-[#111214] font-extrabold text-xs rounded-lg tracking-wide uppercase">
                  TERJUAL
                </span>
              </div>
            )}

            {item.status === 'rejected' && (
              <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                <span className="px-3 py-1 bg-[#da373c] text-white font-extrabold text-xs rounded-lg tracking-wide uppercase">
                  DITOLAK MODERASI
                </span>
              </div>
            )}
          </div>

          <div className="p-4 space-y-2.5">
            <div className="text-[11px] text-[#949ba4] font-medium">
              {item.condition} · {item.category}
            </div>

            <div className="space-y-0.5">
              <div className="text-base font-extrabold text-[#f2f3f5] tabular-nums">
                {formatRupiah(item.priceIdr)}
              </div>
              <h4 className="text-sm font-bold text-[#f2f3f5] line-clamp-2">{item.title}</h4>
            </div>

            <p className="text-xs text-[#b5bac1] line-clamp-3 leading-relaxed">{item.description}</p>

            {item.status === 'rejected' && (
              <div className="p-2.5 rounded-lg bg-[#da373c]/12 border border-[#da373c]/35 text-[11px] text-[#ff8b8e]">
                <strong>Alasan penolakan:</strong>{' '}
                {item.rejectedReason || 'Melanggar ketentuan Marketplace JST.'}
              </div>
            )}

            <div className="text-[11px] text-[#949ba4] pt-0.5">
              Kontak: <strong className="text-[#dbdee1]">{item.contactInfo}</strong>
            </div>

            <button
              type="button"
              onClick={() => onInspectSeller?.(item.sellerUid)}
              className="w-full pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-left cursor-pointer hover:opacity-85"
            >
              <div className="flex items-center gap-2 min-w-0">
                <LuxuryAvatarFrame
                  username={item.sellerName}
                  frameId={item.sellerFrame}
                  size="xs"
                  isDaoSovereign={item.sellerIsDao}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#f2f3f5] truncate flex items-center gap-1">
                    <span className="truncate">{item.sellerName}</span>
                    {item.sellerIsDao && <Crown className="size-3 text-[#f0b232] shrink-0" />}
                    {isSellerTeamAdmin && (
                      <AchievementBadgeSvg badge={SYSTEM_TEAM_ADMIN_BADGE} variant="compact" />
                    )}
                    {isSellerMod && (
                      <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
                    )}
                  </div>
                  <div className="text-[10px] text-[#80848e] tabular-nums">
                    Lv. {item.sellerIsDao ? 99999 : item.sellerLevel}
                  </div>
                </div>
              </div>
              <span className="text-[10px] text-[#80848e] shrink-0">
                {formatDateTime(item.createdAtMs)}
              </span>
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="px-4 pb-4 flex items-center gap-1.5">
          {item.status === 'rejected' ? (
            isVerifiedAdmin ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRestoreItem(item)}
                className="flex-1 min-h-[40px] px-3 py-2 bg-[#23a55a] hover:bg-[#1f904e] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="size-3.5" />
                <span>Pulihkan Dagangan</span>
              </button>
            ) : (
              <div className="flex-1 min-h-[40px] px-3 py-2 bg-[#111214] border border-white/[0.06] text-[#949ba4] text-[11px] font-medium rounded-xl flex items-center justify-center text-center">
                Ditolak Moderasi
              </div>
            )
          ) : isMine ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleItemStatus(item)}
              className={`flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50 ${
                item.status === 'available'
                  ? 'bg-[#23a55a]/15 border border-[#23a55a]/35 text-[#6ee7a0] hover:bg-[#23a55a]/25'
                  : 'bg-[#5865f2] text-white hover:bg-[#4752c4]'
              }`}
            >
              {item.status === 'available' ? 'Tandai Terjual' : 'Aktifkan Kembali'}
            </button>
          ) : (
            <button
              type="button"
              disabled={item.status !== 'available'}
              onClick={() => {
                setOrderError(null);
                setOrderQty(1);
                setCheckoutItem(item);
              }}
              className="flex-1 min-h-[40px] px-3 py-2 bg-[#5865f2] hover:bg-[#4752c4] disabled:bg-[#2b2d31] disabled:text-[#80848e] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ShoppingCart className="size-3.5" />
              <span>{item.status === 'available' ? 'Beli / Pesan' : 'Sudah Terjual'}</span>
            </button>
          )}

          {canReject && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setRejectItem(item);
                setRejectReason('');
              }}
              title="Tolak Dagangan (Moderasi)"
              className="min-h-[40px] px-2.5 bg-[#f0b232]/15 hover:bg-[#f0b232]/25 border border-[#f0b232]/35 text-[#f0b232] text-xs font-semibold rounded-xl flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
            >
              <XCircle className="size-3.5" />
              <span className="hidden sm:inline">Tolak</span>
            </button>
          )}

          {canDelete && (
            confirmDeleteId === item.id ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDeleteListing(item.id)}
                  className="min-h-[40px] px-2.5 bg-[#da373c] hover:bg-[#be2d32] text-white text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  Hapus?
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="min-h-[40px] px-2 bg-[#2b2d31] text-[#dbdee1] text-[11px] font-semibold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDeleteListing(item.id)}
                title={isMine ? 'Hapus Iklan Saya' : 'Hapus Barang (Admin)'}
                className="min-h-[40px] min-w-[40px] bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Trash2 className="size-4" />
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 text-[#f2f3f5]">
      {/* Header & Navigation Tabs */}
      <div className="border-b border-white/[0.07] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-[#f2f3f5] flex items-center gap-2">
            <Store className="size-5 text-[#5865f2]" />
            <span>Marketplace Online JST</span>
          </h3>
          <p className="text-xs text-[#949ba4] mt-0.5">
            Jual beli barang fisik, produk digital, dan jasa langsung antar member JST Room Chat.
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSubTab('browse')}
            className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              subTab === 'browse'
                ? 'bg-[#5865f2] text-white'
                : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
            }`}
          >
            <ShoppingBag className="size-3.5" />
            <span>Jelajahi ({publicBrowseItems.length})</span>
          </button>

          {showRejectedTab && (
            <button
              type="button"
              onClick={() => setSubTab('rejected')}
              className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                subTab === 'rejected'
                  ? 'bg-[#da373c] text-white'
                  : 'bg-[#1e1f22] border border-white/[0.07] text-[#ff8b8e] hover:bg-[#da373c]/15'
              }`}
            >
              <XCircle className="size-3.5" />
              <span>Ditolak ({visibleRejectedItems.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setFormSuccess(null);
              setSubTab('sell');
            }}
            className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              subTab === 'sell'
                ? 'bg-[#5865f2] text-white'
                : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
            }`}
          >
            <Plus className="size-3.5" />
            <span>Jual Barang</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              subTab === 'orders'
                ? 'bg-[#5865f2] text-white'
                : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
            }`}
          >
            <ShoppingCart className="size-3.5" />
            <span>Pesanan ({pendingOrderCount})</span>
          </button>
        </div>
      </div>

      {globalError && (
        <div className="p-3 border border-[#da373c]/40 bg-[#da373c]/10 rounded-xl text-xs text-[#ff8b8e]">
          {globalError}
        </div>
      )}
      {(globalSuccess || (formSuccess && subTab === 'browse')) && (
        <div className="p-3 border border-[#23a55a]/40 bg-[#23a55a]/10 rounded-xl text-xs text-[#6ee7a0] flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{globalSuccess || formSuccess}</span>
        </div>
      )}

      {/* TAB 1: BROWSE */}
      {subTab === 'browse' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="size-4 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari barang, jasa, atau penjual..."
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-[#1e1f22] border border-white/[0.08] focus:border-[#5865f2] rounded-xl text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#b5bac1] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => setOnlyAvailable(e.target.checked)}
                className="rounded border-white/20 bg-[#111214] accent-[#5865f2]"
              />
              <span>Hanya yang tersedia</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#5865f2] text-white'
                  : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
              }`}
            >
              Semua Kategori
            </button>
            {MARKETPLACE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#5865f2] text-white'
                    : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-[#1e1f22] border border-white/[0.07] rounded-2xl p-10 text-center space-y-2">
              <Store className="size-8 text-[#80848e] mx-auto" />
              <p className="text-sm font-semibold text-[#f2f3f5]">
                Belum ada barang yang ditampilkan
              </p>
              <p className="text-xs text-[#949ba4]">
                Tekan tombol &ldquo;Jual Barang&rdquo; untuk memasang iklan pertama Anda.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems.map(renderItemCard)}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REJECTED ITEMS (Staff + Seller's own rejected items) */}
      {subTab === 'rejected' && showRejectedTab && (
        <div className="space-y-4">
          {visibleRejectedItems.length === 0 ? (
            <div className="bg-[#1e1f22] border border-white/[0.07] rounded-2xl p-10 text-center space-y-2">
              <CheckCircle2 className="size-8 text-[#23a55a] mx-auto" />
              <p className="text-sm font-semibold text-[#f2f3f5]">Tidak ada dagangan yang ditolak</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleRejectedItems.map(renderItemCard)}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SELL FORM */}
      {subTab === 'sell' && (
        <form
          onSubmit={handleCreateListing}
          className="bg-[#1e1f22] border border-white/[0.07] rounded-2xl p-5 sm:p-6 max-w-2xl space-y-4"
        >
          <div className="border-b border-white/[0.06] pb-3">
            <h4 className="text-sm font-bold text-[#f2f3f5]">Pasang Iklan Barang / Jasa Online</h4>
            <p className="text-xs text-[#949ba4] mt-0.5">
              Lengkapi detail produk agar pembeli mudah memesan.
            </p>
          </div>

          {formError && (
            <div className="p-3 border border-[#da373c]/40 bg-[#da373c]/10 rounded-xl text-xs text-[#ff8b8e]">
              {formError}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#b5bac1]">Foto Produk</label>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handlePickProductPhoto(e)}
              className="hidden"
            />
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              {imageUrl ? (
                <div className="relative w-28 h-24 rounded-xl overflow-hidden border border-white/[0.1] shrink-0">
                  <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="absolute top-1 right-1 p-1 bg-black/75 text-white rounded-full cursor-pointer"
                    aria-label="Hapus foto"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ) : null}
              <div className="flex-1 w-full space-y-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full min-h-[42px] px-4 py-2 border border-white/[0.08] bg-[#2b2d31] hover:bg-[#35373c] text-[#f2f3f5] text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="size-4 text-[#b5bac1]" />
                  <span>{uploadingPhoto ? 'Mengompres Foto...' : 'Unggah Foto Produk'}</span>
                </button>
                <input
                  type="url"
                  value={imageUrl.startsWith('data:') ? '' : imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Atau tempel URL foto https://..."
                  className="w-full min-h-[38px] px-3 py-1.5 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-xl text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#b5bac1] mb-1.5">
              Nama / Judul Barang
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: ThinkPad X280 Core i5 / Jasa Audit Web"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#b5bac1] mb-1.5">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MarketplaceCategory)}
                className={inputCls}
              >
                {MARKETPLACE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#b5bac1] mb-1.5">Kondisi</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['Baru', 'Bekas'] as const).map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => setCondition(cond)}
                    className={`min-h-[42px] px-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                      condition === cond
                        ? 'bg-[#5865f2] border-[#5865f2] text-white'
                        : 'bg-[#111214] border-white/[0.08] text-[#b5bac1]'
                    }`}
                  >
                    {cond}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#b5bac1] mb-1.5">Harga (Rp)</label>
              <input
                type="number"
                required
                min={1000}
                max={1000000000}
                step={1}
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="50000"
                className={`${inputCls} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#b5bac1] mb-1.5">
              Kontak Penjual (WhatsApp / Telegram / Metode COD &amp; Kirim)
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder="Contoh: WA 0812xxxx / Bisa Rekber & COD Jakarta"
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#b5bac1] mb-1.5">
              Deskripsi Lengkap
            </label>
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={800}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan spesifikasi, kelengkapan, garansi, atau detail layanan..."
              className="w-full px-3.5 py-2.5 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-xl text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={creatingItem || uploadingPhoto}
            className="w-full min-h-[46px] px-5 py-3 bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Tag className="size-4" />
            <span>{creatingItem ? 'Memposting Barang...' : 'Terbitkan Barang ke Marketplace'}</span>
          </button>
        </form>
      )}

      {/* TAB 4: ORDERS */}
      {subTab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="bg-[#1e1f22] border border-white/[0.07] rounded-2xl p-10 text-center space-y-2">
              <ShoppingCart className="size-8 text-[#80848e] mx-auto" />
              <p className="text-sm font-semibold text-[#f2f3f5]">Belum ada riwayat pesanan</p>
              <p className="text-xs text-[#949ba4]">
                Pesanan pembelian dan penjualan masuk akan tampil otomatis di sini.
              </p>
            </div>
          ) : (
            orders.map((ord) => {
              const isSeller = ord.sellerUid === myProfile.uid;
              const isBuyer = ord.buyerUid === myProfile.uid;
              const isBusy = busyActionId === ord.id;

              return (
                <div
                  key={ord.id}
                  className="bg-[#1e1f22] border border-white/[0.07] rounded-2xl p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          isSeller ? 'text-[#949cf7]' : 'text-[#6ee7a0]'
                        }`}
                      >
                        {isSeller ? 'Pesanan Masuk' : 'Pembelian Saya'}
                      </span>
                      <span className="text-[#80848e]">·</span>
                      <span className="font-bold text-sm text-[#f2f3f5]">{ord.itemTitle}</span>
                    </div>

                    <div className="font-bold flex items-center gap-1.5 shrink-0">
                      {ord.status === 'pending' && (
                        <span className="text-[#f0b232] flex items-center gap-1">
                          <Clock className="size-3.5" /> Menunggu Penjual
                        </span>
                      )}
                      {ord.status === 'confirmed' && (
                        <span className="text-[#949cf7] flex items-center gap-1">
                          <CheckCircle2 className="size-3.5" /> Diproses
                        </span>
                      )}
                      {ord.status === 'completed' && (
                        <span className="text-[#23a55a] flex items-center gap-1">
                          <CheckCircle2 className="size-3.5" /> Selesai
                        </span>
                      )}
                      {ord.status === 'cancelled' && (
                        <span className="text-[#ff8b8e] flex items-center gap-1">
                          <XCircle className="size-3.5" /> Dibatalkan
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#b5bac1]">
                    <div className="space-y-0.5">
                      <div>
                        Jumlah: <strong className="text-[#f2f3f5]">{ord.quantity} unit</strong> · Total:{' '}
                        <strong className="text-[#f2f3f5] tabular-nums">
                          {formatRupiah(ord.totalIdr)}
                        </strong>
                      </div>
                      <div>
                        {isSeller ? (
                          <>
                            Pembeli: {ord.buyerName} · Kontak:{' '}
                            <strong className="text-[#f2f3f5]">{ord.buyerContact}</strong>
                          </>
                        ) : (
                          <>
                            Penjual: {ord.sellerName}
                            {(() => {
                              const liveSellerContact = items.find((i) => i.id === ord.itemId)?.contactInfo;
                              return liveSellerContact ? (
                                <>
                                  {' '}· Kontak Penjual:{' '}
                                  <strong className="text-[#f2f3f5]">{liveSellerContact}</strong>
                                </>
                              ) : (
                                <>
                                  {' '}· Kontak Anda:{' '}
                                  <strong className="text-[#f2f3f5]">{ord.buyerContact}</strong>
                                </>
                              );
                            })()}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="sm:text-right text-[#80848e]">
                      <div>{formatDateTime(ord.createdAtMs)}</div>
                      {ord.shippingNote && (
                        <div className="text-[#b5bac1] truncate">Catatan: {ord.shippingNote}</div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isSeller && ord.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'confirmed')}
                          className="min-h-[36px] px-3 py-1.5 bg-[#5865f2] hover:bg-[#4752c4] text-white font-semibold rounded-lg cursor-pointer"
                        >
                          Konfirmasi Pesanan
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'cancelled')}
                          className="min-h-[36px] px-3 py-1.5 bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] font-semibold rounded-lg cursor-pointer"
                        >
                          Tolak / Batalkan
                        </button>
                      </>
                    )}

                    {isSeller && ord.status === 'confirmed' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'completed')}
                          className="min-h-[36px] px-3 py-1.5 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg cursor-pointer"
                        >
                          Tandai Selesai
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'cancelled')}
                          className="min-h-[36px] px-3 py-1.5 bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] font-semibold rounded-lg cursor-pointer"
                        >
                          Batalkan
                        </button>
                      </>
                    )}

                    {isBuyer && ord.status === 'pending' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleOrderStatusChange(ord.id, 'cancelled')}
                        className="min-h-[36px] px-3 py-1.5 bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] font-semibold rounded-lg cursor-pointer"
                      >
                        Batalkan Pesanan
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* CHECKOUT ORDER MODAL */}
      {checkoutItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCheckoutItem(null)}
        >
          <div
            className="w-full max-w-md bg-[#1e1f22] border border-white/[0.1] rounded-2xl p-6 space-y-4 shadow-2xl text-[#f2f3f5]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h4 className="text-base font-bold text-[#f2f3f5]">Buat Pesanan</h4>
              <button
                type="button"
                onClick={() => setCheckoutItem(null)}
                className="p-1.5 text-[#949ba4] hover:text-white rounded-lg cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="bg-[#111214] border border-white/[0.06] rounded-xl p-3 space-y-1 text-xs">
              <div className="font-bold text-[#f2f3f5]">{checkoutItem.title}</div>
              <div className="text-[#949ba4]">
                Penjual: {checkoutItem.sellerName} · Harga:{' '}
                <strong className="text-[#f2f3f5] tabular-nums">
                  {formatRupiah(checkoutItem.priceIdr)}
                </strong>
              </div>
            </div>

            {orderError && (
              <div className="p-3 border border-[#da373c]/40 bg-[#da373c]/10 rounded-xl text-xs text-[#ff8b8e]">
                {orderError}
              </div>
            )}

            <form onSubmit={handleSubmitOrder} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">Jumlah</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={99}
                  value={orderQty}
                  onChange={(e) => setOrderQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  className={`${inputCls} tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">
                  Kontak Anda (WhatsApp / Telegram / HP)
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={buyerContact}
                  onChange={(e) => setBuyerContact(e.target.value)}
                  placeholder="Contoh: WA 0813xxxx"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">
                  Catatan Alamat / Pengiriman (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={shippingNote}
                  onChange={(e) => setShippingNote(e.target.value)}
                  placeholder="Alamat tujuan, jadwal COD, atau catatan varian..."
                  className="w-full px-3 py-2 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-xl text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-sm">
                <span className="font-semibold text-[#b5bac1]">Total Pembayaran</span>
                <span className="font-extrabold text-[#f2f3f5] tabular-nums">
                  {formatRupiah(checkoutItem.priceIdr * orderQty)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submittingOrder}
                className="w-full min-h-[46px] bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {submittingOrder ? 'Mengirim Pesanan...' : 'Kirim Pesanan ke Penjual'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REJECT LISTING MODAL (Moderator & Admin) */}
      {rejectItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRejectItem(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#1e1f22] border border-white/[0.1] rounded-2xl p-5 space-y-4 shadow-2xl text-[#f2f3f5]"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h4 className="text-sm font-bold text-[#f2f3f5]">Tolak Dagangan</h4>
              <button
                type="button"
                onClick={() => setRejectItem(null)}
                className="p-1 text-[#949ba4] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl text-xs space-y-0.5">
              <div className="font-bold text-[#f2f3f5]">{rejectItem.title}</div>
              <div className="text-[#949ba4]">
                Penjual: {rejectItem.sellerName} · {formatRupiah(rejectItem.priceIdr)}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#b5bac1] mb-1">
                Alasan Penolakan
              </label>
              <textarea
                rows={3}
                required
                maxLength={200}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Produk melanggar ketentuan / terindikasi spam..."
                className="w-full px-3 py-2 bg-[#111214] border border-white/[0.08] focus:border-[#da373c] rounded-xl text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none resize-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectItem(null)}
                className="min-h-[40px] px-4 bg-[#2b2d31] hover:bg-[#35373c] text-[#dbdee1] text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={rejectBusy}
                className="min-h-[40px] px-4 bg-[#da373c] hover:bg-[#be2d32] text-white text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
              >
                {rejectBusy ? 'Menolak...' : 'Tolak Dagangan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
