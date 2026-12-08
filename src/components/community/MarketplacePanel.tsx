import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Crown,
  Package,
  Plus,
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
  sanitizeSafeMediaUrl,
  subscribeMarketplaceItems,
  subscribeMyMarketplaceOrders,
  updateMarketplaceItemStatus,
  updateMarketplaceOrderStatus
} from '../../services/communityService';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

interface MarketplacePanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin?: boolean;
  onInspectSeller?: (uid: string) => void;
}

type MarketSubTab = 'browse' | 'sell' | 'orders';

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
  onInspectSeller
}: MarketplacePanelProps) {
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

  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubItems = subscribeMarketplaceItems(setItems);
    const unsubOrders = subscribeMyMarketplaceOrders(myProfile.uid, setOrders);
    return () => {
      unsubItems();
      unsubOrders();
    };
  }, [myProfile.uid]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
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
  }, [items, onlyAvailable, selectedCategory, searchQuery]);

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
    setGlobalError(null);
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

  const handleDeleteListing = async (itemId: string) => {
    if (confirmDeleteId !== itemId) {
      setConfirmDeleteId(itemId);
      return;
    }
    setConfirmDeleteId(null);
    setGlobalError(null);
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

  return (
    <div className="space-y-5 text-gray-900">
      {/* Header & Navigation Tabs */}
      <div className="border-b border-gray-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Store className="size-5 text-gray-900" />
            <span>Marketplace Online JST</span>
          </h3>
          <p className="text-xs text-gray-600 mt-1">
            Jual beli barang fisik, produk digital, dan jasa langsung antar pengguna JST Room Chat.
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSubTab('browse')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              subTab === 'browse'
                ? 'bg-gray-900 text-white'
                : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            <ShoppingBag className="size-3.5" />
            <span>Jelajahi ({items.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setFormSuccess(null);
              setSubTab('sell');
            }}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              subTab === 'sell'
                ? 'bg-gray-900 text-white'
                : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            <Plus className="size-3.5" />
            <span>Jual Barang</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              subTab === 'orders'
                ? 'bg-gray-900 text-white'
                : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            <ShoppingCart className="size-3.5" />
            <span>Pesanan ({pendingOrderCount})</span>
          </button>
        </div>
      </div>

      {globalError && (
        <div className="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">
          {globalError}
        </div>
      )}

      {formSuccess && subTab === 'browse' && (
        <div className="p-3 border border-emerald-200 bg-emerald-50 rounded-xl text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* TAB 1: BROWSE MARKETPLACE ITEMS */}
      {subTab === 'browse' && (
        <div className="space-y-4">
          {/* Search + Filters */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="size-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari barang, jasa, atau nama penjual..."
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-white border border-gray-200 focus:border-gray-900 rounded-xl text-xs text-gray-900 outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => setOnlyAvailable(e.target.checked)}
                className="rounded border-gray-300 text-gray-900"
              />
              <span>Hanya yang masih tersedia</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-gray-900 text-white'
                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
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
                    ? 'bg-gray-900 text-white'
                    : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center space-y-2">
              <Store className="size-8 text-gray-400 mx-auto" />
              <p className="text-sm font-semibold text-gray-800">
                Belum ada barang yang ditampilkan
              </p>
              <p className="text-xs text-gray-500">
                Jadilah yang pertama berjualan di Marketplace JST dengan menekan tombol &ldquo;Jual Barang&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const safeImg = sanitizeSafeMediaUrl(item.imageUrl, 125000);
                const isMine = item.sellerUid === myProfile.uid;
                const canDelete = isMine || isVerifiedAdmin;
                const isBusy = busyActionId === item.id;

                return (
                  <div
                    key={item.id}
                    className="bg-white border border-gray-200 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs hover:border-gray-300 transition-colors"
                  >
                    <div>
                      {/* Product Photo */}
                      <div className="aspect-[4/3] w-full bg-gray-100 relative overflow-hidden border-b border-gray-100">
                        {safeImg ? (
                          <img
                            src={safeImg}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 gap-1">
                            <Package className="size-9" />
                            <span className="text-[11px] font-medium">{item.category}</span>
                          </div>
                        )}

                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          <span className="px-2 py-0.5 bg-white/95 text-gray-900 text-[10px] font-bold rounded-md border border-gray-200 shadow-2xs">
                            {item.condition}
                          </span>
                          <span className="px-2 py-0.5 bg-gray-900/90 text-white text-[10px] font-semibold rounded-md">
                            {item.category}
                          </span>
                        </div>

                        {item.status === 'sold' && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                            <span className="px-3 py-1 bg-white text-gray-900 font-bold text-xs rounded-lg tracking-wide uppercase">
                              TERJUAL
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Details */}
                      <div className="p-4 space-y-2.5">
                        <div className="space-y-1">
                          <div className="text-base font-extrabold text-gray-900 tabular-nums">
                            {formatRupiah(item.priceIdr)}
                          </div>
                          <h4 className="text-sm font-bold text-gray-900 line-clamp-2">
                            {item.title}
                          </h4>
                        </div>

                        <p className="text-xs text-gray-600 line-clamp-3 leading-relaxed">
                          {item.description}
                        </p>

                        <div className="text-[11px] text-gray-500 pt-1">
                          Kontak: <strong className="text-gray-800">{item.contactInfo}</strong>
                        </div>

                        {/* Seller Chip */}
                        <button
                          type="button"
                          onClick={() => onInspectSeller?.(item.sellerUid)}
                          className="w-full pt-2 border-t border-gray-100 flex items-center justify-between gap-2 text-left cursor-pointer hover:opacity-80"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <LuxuryAvatarFrame
                              username={item.sellerName}
                              frameId={item.sellerFrame}
                              size="xs"
                              isDaoSovereign={item.sellerIsDao}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-gray-900 truncate flex items-center gap-1">
                                <span>{item.sellerName}</span>
                                {item.sellerIsDao && (
                                  <Crown className="size-3 text-amber-500 shrink-0" />
                                )}
                              </div>
                              <div className="text-[10px] text-gray-500">
                                Lv. {item.sellerIsDao ? 99999 : item.sellerLevel}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] text-gray-400 shrink-0">
                            {formatDateTime(item.createdAtMs)}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="px-4 pb-4 flex items-center gap-2">
                      {isMine ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleItemStatus(item)}
                          className={`flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50 ${
                            item.status === 'available'
                              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-gray-900 text-white hover:bg-gray-800'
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
                          className="flex-1 min-h-[40px] px-3 py-2 bg-gray-900 hover:bg-gray-800 disabled:bg-gray-200 disabled:text-gray-500 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ShoppingCart className="size-3.5" />
                          <span>{item.status === 'available' ? 'Beli / Pesan' : 'Sudah Terjual'}</span>
                        </button>
                      )}

                      {canDelete && (
                        confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteListing(item.id)}
                              className="min-h-[40px] px-2.5 bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50"
                            >
                              Hapus?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[40px] px-2 border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[11px] font-semibold rounded-xl cursor-pointer"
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
                            className="min-h-[40px] min-w-[40px] border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SELL ITEM FORM */}
      {subTab === 'sell' && (
        <form
          onSubmit={handleCreateListing}
          className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 max-w-2xl space-y-4 shadow-xs"
        >
          <div className="border-b border-gray-100 pb-3">
            <h4 className="text-sm font-bold text-gray-900">Pasang Iklan Barang / Jasa Online</h4>
            <p className="text-xs text-gray-500 mt-0.5">
              Lengkapi detail produk agar pembeli mudah memesan.
            </p>
          </div>

          {formError && (
            <div className="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">
              {formError}
            </div>
          )}

          {/* Product Photo Uploader */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-gray-700">Foto Produk</label>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handlePickProductPhoto(e)}
              className="hidden"
            />
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              {imageUrl ? (
                <div className="relative w-28 h-24 rounded-xl overflow-hidden border border-gray-200 shrink-0">
                  <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="absolute top-1 right-1 p-1 bg-black/70 text-white rounded-full cursor-pointer"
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
                  className="w-full min-h-[42px] px-4 py-2 border border-gray-200 hover:bg-gray-50 bg-white text-gray-900 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="size-4 text-gray-700" />
                  <span>{uploadingPhoto ? 'Mengompres Foto...' : 'Unggah Foto Produk'}</span>
                </button>
                <input
                  type="url"
                  value={imageUrl.startsWith('data:') ? '' : imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Atau tempel URL foto https://..."
                  className="w-full min-h-[38px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-xl text-xs text-gray-900 outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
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
              className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-sm text-gray-900 outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MarketplaceCategory)}
                className="w-full min-h-[44px] px-3 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-xl text-xs text-gray-900 outline-none"
              >
                {MARKETPLACE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Kondisi</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['Baru', 'Bekas'] as const).map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => setCondition(cond)}
                    className={`min-h-[44px] px-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                      condition === cond
                        ? 'bg-gray-900 border-gray-900 text-white'
                        : 'bg-gray-50 border-gray-200 text-gray-700'
                    }`}
                  >
                    {cond}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Harga (Rp)</label>
              <input
                type="number"
                required
                min={1000}
                max={1000000000}
                step={1}
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="50000"
                className="w-full min-h-[44px] px-3 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-sm text-gray-900 outline-none tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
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
              className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-xs text-gray-900 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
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
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-xs text-gray-900 outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={creatingItem || uploadingPhoto}
            className="w-full min-h-[46px] px-5 py-3 bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Tag className="size-4" />
            <span>{creatingItem ? 'Memposting Barang...' : 'Terbitkan Barang ke Marketplace'}</span>
          </button>
        </form>
      )}

      {/* TAB 3: MY BUYER & SELLER ORDERS */}
      {subTab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center space-y-2">
              <ShoppingCart className="size-8 text-gray-400 mx-auto" />
              <p className="text-sm font-semibold text-gray-800">Belum ada riwayat pesanan</p>
              <p className="text-xs text-gray-500">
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
                  className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-xs text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                          isSeller
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {isSeller ? 'PESANAN MASUK' : 'PEMBELIAN SAYA'}
                      </span>
                      <span className="font-bold text-sm text-gray-900">{ord.itemTitle}</span>
                    </div>

                    <div className="font-bold flex items-center gap-1.5 shrink-0">
                      {ord.status === 'pending' && (
                        <span className="text-amber-700 flex items-center gap-1">
                          <Clock className="size-3.5" /> Menunggu Penjual
                        </span>
                      )}
                      {ord.status === 'confirmed' && (
                        <span className="text-blue-700 flex items-center gap-1">
                          <CheckCircle2 className="size-3.5" /> Diproses
                        </span>
                      )}
                      {ord.status === 'completed' && (
                        <span className="text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="size-3.5" /> Selesai
                        </span>
                      )}
                      {ord.status === 'cancelled' && (
                        <span className="text-red-600 flex items-center gap-1">
                          <XCircle className="size-3.5" /> Dibatalkan
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-gray-600">
                    <div>
                      <div>
                        Jumlah: <strong className="text-gray-900">{ord.quantity} unit</strong> · Total:{' '}
                        <strong className="text-gray-900 tabular-nums">
                          {formatRupiah(ord.totalIdr)}
                        </strong>
                      </div>
                      <div>
                        {isSeller ? (
                          <>
                            Pembeli: {ord.buyerName} · Kontak:{' '}
                            <strong className="text-gray-900">{ord.buyerContact}</strong>
                          </>
                        ) : (
                          <>
                            Penjual: {ord.sellerName}
                            {(() => {
                              const liveSellerContact = items.find((i) => i.id === ord.itemId)?.contactInfo;
                              return liveSellerContact ? (
                                <>
                                  {' '}· Kontak Penjual:{' '}
                                  <strong className="text-gray-900">{liveSellerContact}</strong>
                                </>
                              ) : (
                                <>
                                  {' '}· Kontak Anda:{' '}
                                  <strong className="text-gray-900">{ord.buyerContact}</strong>
                                </>
                              );
                            })()}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="sm:text-right text-gray-500">
                      <div>{formatDateTime(ord.createdAtMs)}</div>
                      {ord.shippingNote && (
                        <div className="text-gray-700 truncate">Catatan: {ord.shippingNote}</div>
                      )}
                    </div>
                  </div>

                  {/* Order Workflow Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isSeller && ord.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'confirmed')}
                          className="min-h-[36px] px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          Konfirmasi Pesanan
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'cancelled')}
                          className="min-h-[36px] px-3 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold rounded-lg cursor-pointer"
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
                          className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          Tandai Transaksi Selesai
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOrderStatusChange(ord.id, 'cancelled')}
                          className="min-h-[36px] px-3 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold rounded-lg cursor-pointer"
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
                        className="min-h-[36px] px-3 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold rounded-lg cursor-pointer"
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
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCheckoutItem(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-6 space-y-4 shadow-2xl text-gray-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h4 className="text-base font-bold text-gray-900">Buat Pesanan</h4>
              <button
                type="button"
                onClick={() => setCheckoutItem(null)}
                className="p-1.5 text-gray-500 hover:text-gray-900 rounded-lg cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-1 text-xs">
              <div className="font-bold text-gray-900">{checkoutItem.title}</div>
              <div className="text-gray-600">
                Penjual: {checkoutItem.sellerName} · Harga Satuan:{' '}
                <strong className="text-gray-900 tabular-nums">
                  {formatRupiah(checkoutItem.priceIdr)}
                </strong>
              </div>
            </div>

            {orderError && (
              <div className="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">
                {orderError}
              </div>
            )}

            <form onSubmit={handleSubmitOrder} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Jumlah</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={99}
                  value={orderQty}
                  onChange={(e) => setOrderQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  className="w-full min-h-[42px] px-3 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-xl text-sm text-gray-900 outline-none tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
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
                  className="w-full min-h-[42px] px-3 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-xl text-xs text-gray-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Catatan Alamat / Pengiriman (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={shippingNote}
                  onChange={(e) => setShippingNote(e.target.value)}
                  placeholder="Alamat tujuan, jadwal COD, atau catatan varian..."
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-xl text-xs text-gray-900 outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-sm">
                <span className="font-semibold text-gray-700">Total Pembayaran</span>
                <span className="font-extrabold text-gray-900 tabular-nums">
                  {formatRupiah(checkoutItem.priceIdr * orderQty)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submittingOrder}
                className="w-full min-h-[46px] bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                {submittingOrder ? 'Mengirim Pesanan...' : 'Kirim Pesanan ke Penjual'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
