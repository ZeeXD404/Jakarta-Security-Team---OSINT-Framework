import React, { useEffect, useMemo, useState } from 'react';
import {
  QrCode,
  ArrowLeft,
  CheckCircle2,
  Clock,
  XCircle,
  Download,
  Sparkles,
  ShieldCheck,
  Send,
  Search
} from 'lucide-react';
import {
  AnimatedFrameId,
  DC_FRAME_CATEGORIES,
  DcCategoryKey,
  FRAME_PRICE_IDR,
  PROFILE_FRAMES_CATALOG,
  PaidFrameId,
  ProfileFrameCatalogItem,
  QRIS_MERCHANT_IMAGE_PATH
} from '../../shared/cultivationSystem';
import {
  FrameOrderRecord,
  PublicProfile,
  createQrisFrameOrder,
  formatFriendlyError,
  reviewQrisFrameOrder,
  subscribeAllFrameOrdersAdmin,
  subscribeMyFrameOrders,
  updateMyCosmeticProfile
} from '../../services/communityService';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

interface FrameStoreQrisPanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin?: boolean;
  preselectedFrameId?: PaidFrameId | null;
  onClearPreselected?: () => void;
}

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export default function FrameStoreQrisPanel({
  myProfile,
  isVerifiedAdmin = false,
  preselectedFrameId,
  onClearPreselected
}: FrameStoreQrisPanelProps) {
  const paidFrames = useMemo(
    () =>
      PROFILE_FRAMES_CATALOG.filter(
        (f): f is ProfileFrameCatalogItem & { id: PaidFrameId } =>
          !f.exclusiveOwner && f.id !== 'none'
      ),
    []
  );

  const [selectedCategory, setSelectedCategory] = useState<'all' | DcCategoryKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [checkoutFrameId, setCheckoutFrameId] = useState<PaidFrameId | null>(
    preselectedFrameId || null
  );
  const [payerAccountName, setPayerAccountName] = useState('');
  const [txReference, setTxReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [equippingId, setEquippingId] = useState<AnimatedFrameId | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastCreatedOrder, setLastCreatedOrder] = useState<FrameOrderRecord | null>(null);
  const [myOrders, setMyOrders] = useState<FrameOrderRecord[]>([]);
  const [adminOrders, setAdminOrders] = useState<FrameOrderRecord[]>([]);
  const [adminNotesByOrder, setAdminNotesByOrder] = useState<Record<string, string>>({});
  const [reviewingOrderId, setReviewingOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedFrameId) {
      setCheckoutFrameId(preselectedFrameId);
      setLastCreatedOrder(null);
      setActionError(null);
    }
  }, [preselectedFrameId]);

  useEffect(() => {
    const unsub = subscribeMyFrameOrders(myProfile.uid, setMyOrders);
    return () => unsub();
  }, [myProfile.uid]);

  useEffect(() => {
    if (!isVerifiedAdmin) {
      setAdminOrders([]);
      return;
    }
    const unsub = subscribeAllFrameOrdersAdmin(setAdminOrders);
    return () => unsub();
  }, [isVerifiedAdmin]);

  const filteredFrames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return paidFrames.filter((frame) => {
      if (selectedCategory !== 'all' && frame.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        frame.name.toLowerCase().includes(q) ||
        frame.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [paidFrames, selectedCategory, searchQuery]);

  const checkoutFrame = checkoutFrameId
    ? paidFrames.find((f) => f.id === checkoutFrameId) || null
    : null;

  const handleEquipFrame = async (frameId: AnimatedFrameId) => {
    setActionError(null);
    setEquippingId(frameId);
    try {
      await updateMyCosmeticProfile(
        myProfile.uid,
        myProfile,
        {
          username: myProfile.username,
          bio: myProfile.bio,
          avatarUrl: myProfile.avatarUrl,
          bannerUrl: myProfile.bannerUrl,
          equippedFrame: frameId
        },
        isVerifiedAdmin
      );
    } catch (err: any) {
      setActionError(formatFriendlyError(err, 'Gagal memasang bingkai.'));
    } finally {
      setEquippingId(null);
    }
  };

  const existingPendingForCheckout = checkoutFrame
    ? myOrders.find((o) => o.frameId === checkoutFrame.id && o.status === 'pending') || null
    : null;

  const handleSubmitQrisOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutFrame) return;
    if (existingPendingForCheckout) {
      setActionError(
        `Pesanan bingkai ini (${existingPendingForCheckout.paymentCode}) masih menunggu verifikasi admin.`
      );
      return;
    }
    setActionError(null);
    setSubmitting(true);
    try {
      const order = await createQrisFrameOrder({
        profile: myProfile,
        frameId: checkoutFrame.id,
        payerAccountName,
        txReference
      });
      setLastCreatedOrder(order);
      setPayerAccountName('');
      setTxReference('');
    } catch (err: any) {
      setActionError(formatFriendlyError(err, 'Gagal mengirim konfirmasi pembayaran QRIS.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminReview = async (order: FrameOrderRecord, approve: boolean) => {
    setActionError(null);
    setReviewingOrderId(order.id);
    try {
      await reviewQrisFrameOrder({
        order,
        approve,
        adminNote: adminNotesByOrder[order.id]
      });
    } catch (err: any) {
      setActionError(formatFriendlyError(err, 'Gagal memproses verifikasi pesanan QRIS.'));
    } finally {
      setReviewingOrderId(null);
    }
  };

  if (checkoutFrame) {
    return (
      <div className="space-y-6 text-gray-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
          <button
            type="button"
            onClick={() => {
              setCheckoutFrameId(null);
              setLastCreatedOrder(null);
              setActionError(null);
              onClearPreselected?.();
            }}
            className="min-h-[44px] px-4 py-2 border border-gray-200 bg-white hover:bg-gray-50 text-gray-900 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="size-4 text-gray-700" />
            <span>Kembali ke Katalog Bingkai</span>
          </button>

          <div className="text-xs font-semibold text-gray-900">
            Pembayaran QRIS · {formatRupiah(FRAME_PRICE_IDR)}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* QRIS Merchant Card */}
          <div className="lg:col-span-5 border border-gray-200 bg-white rounded-xl p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                <QrCode className="size-4 text-gray-800" />
                <span>QRIS Resmi Merchant</span>
              </div>
              <span className="text-xs font-bold text-emerald-700 tabular-nums">
                {formatRupiah(FRAME_PRICE_IDR)}
              </span>
            </div>

            <div className="bg-gray-50 p-3 rounded-xl max-w-[300px] mx-auto border border-gray-200">
              <img
                src={QRIS_MERCHANT_IMAGE_PATH}
                alt="QRIS WINTERR STORE NMID ID1026619248689"
                className="w-full h-auto object-contain select-none rounded-lg"
              />
            </div>

            <div className="text-center space-y-1 text-xs">
              <p className="text-gray-900 font-bold">WINTERR STORE</p>
              <p className="text-gray-500">
                NMID: ID1026619248689 · GoPay / BCA / Mandiri / BNI / BRI / E-Wallet
              </p>
            </div>

            <a
              href={QRIS_MERCHANT_IMAGE_PATH}
              download="QRIS_WINTERR_STORE_JST_15000.png"
              className="w-full min-h-[44px] px-4 py-2 border border-gray-200 hover:bg-gray-50 bg-white text-gray-900 text-xs font-semibold flex items-center justify-center gap-2 rounded-lg transition-colors"
            >
              <Download className="size-4 text-gray-700" />
              <span>Simpan Gambar QRIS</span>
            </a>

            <div className="border-t border-gray-100 pt-3 space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <p>1. Pindai atau unggah gambar QRIS di atas melalui aplikasi e-wallet / mobile banking.</p>
              <p>
                2. Transfer sesuai nominal tepat <strong className="text-gray-900">Rp 15.000</strong>.
              </p>
              <p>3. Isi formulir konfirmasi di samping agar pesanan bingkai dapat segera diverifikasi.</p>
            </div>
          </div>

          {/* Order Confirmation Form */}
          <div className="lg:col-span-7 border border-gray-200 bg-white rounded-xl p-5 space-y-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-gray-100 pb-4">
              <div
                className="p-3 rounded-2xl shrink-0 self-start border border-[#383a40] shadow-inner"
                style={{ background: 'radial-gradient(circle, #383a40 0%, #222328 100%)' }}
              >
                <LuxuryAvatarFrame
                  avatarUrl={myProfile.avatarUrl}
                  username={myProfile.username}
                  frameId={checkoutFrame.id}
                  size="lg"
                  isDaoSovereign={myProfile.isDaoSovereign}
                />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-gray-500">
                  {checkoutFrame.rarityLabel}
                </div>
                <h3 className="text-lg font-bold text-gray-900">{checkoutFrame.name}</h3>
                <p className="text-xs text-gray-600 leading-relaxed">
                  {checkoutFrame.subtitle}
                </p>
              </div>
            </div>

            {actionError && (
              <div className="p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700">
                {actionError}
              </div>
            )}

            {lastCreatedOrder || existingPendingForCheckout ? (
              <div className="border border-emerald-200 bg-emerald-50 p-4 rounded-xl space-y-2.5">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                  {lastCreatedOrder ? (
                    <CheckCircle2 className="size-5 shrink-0" />
                  ) : (
                    <Clock className="size-5 shrink-0 text-amber-600" />
                  )}
                  <span>
                    {lastCreatedOrder
                      ? 'Konfirmasi Pembayaran QRIS Terkirim'
                      : 'Pesanan Sedang Menunggu Verifikasi'}
                  </span>
                </div>
                <div className="text-xs text-gray-700 space-y-1">
                  <p>
                    Kode Pesanan:{' '}
                    <strong className="text-gray-900">
                      {(lastCreatedOrder || existingPendingForCheckout)!.paymentCode}
                    </strong>
                  </p>
                  <p>Bingkai: {(lastCreatedOrder || existingPendingForCheckout)!.frameName}</p>
                  <p>
                    Nominal:{' '}
                    {formatRupiah((lastCreatedOrder || existingPendingForCheckout)!.amountIdr)}
                  </p>
                  <p>
                    Pengirim: {(lastCreatedOrder || existingPendingForCheckout)!.payerAccountName}
                  </p>
                  <p className="text-gray-600 pt-1">
                    Pesanan Anda menunggu verifikasi admin DAO SURGAWI. Setelah disetujui, bingkai langsung aktif di profil Anda.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitQrisOrder} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Nama Pengirim / Akun E-Wallet atau Bank
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={64}
                    value={payerAccountName}
                    onChange={(e) => setPayerAccountName(e.target.value)}
                    placeholder="Contoh: DANA - Budi Santoso / BCA - Raka"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-sm text-gray-900 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Nomor Referensi / RRN Transaksi (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={txReference}
                    onChange={(e) => setTxReference(e.target.value)}
                    placeholder="Contoh: 418920331992 atau jam transfer 19:42"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-sm text-gray-900 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] px-5 py-3 bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="size-4" />
                  <span>{submitting ? 'Mengirim Konfirmasi...' : 'Konfirmasi Sudah Bayar Rp 15.000'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 text-gray-900">
      <div className="border-b border-gray-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Sparkles className="size-5 text-amber-500" />
            <span>Katalog Bingkai Profil Animasi ({paidFrames.length} Bingkai)</span>
          </h3>
          <p className="text-xs text-gray-600 mt-1">
            Seluruh {paidFrames.length} koleksi bingkai Avatar Decorations (Animated APNG) tersedia seharga Rp 15.000 via QRIS.
          </p>
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="size-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama bingkai..."
            className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-white border border-gray-200 focus:border-gray-900 rounded-xl text-xs text-gray-900 outline-none"
          />
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            selectedCategory === 'all'
              ? 'bg-gray-900 text-white'
              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
          }`}
        >
          Semua ({paidFrames.length})
        </button>
        {DC_FRAME_CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => setSelectedCategory(cat.key)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              selectedCategory === cat.key
                ? 'bg-gray-900 text-white'
                : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div className="p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700">
          {actionError}
        </div>
      )}

      {/* Animated APNG Frames Grid */}
      {filteredFrames.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-xs text-gray-500">
          Tidak ada bingkai yang cocok dengan kata kunci &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredFrames.map((frame) => {
            const isUnlocked =
              isVerifiedAdmin || myProfile.unlockedFrames.includes(frame.id);
            const isEquipped = myProfile.equippedFrame === frame.id;
            const pendingOrder = myOrders.find(
              (o) => o.frameId === frame.id && o.status === 'pending'
            );

            return (
              <div
                key={frame.id}
                className="border border-gray-200 bg-white rounded-xl p-4 flex flex-col justify-between gap-3.5 shadow-xs hover:border-gray-300 transition-colors"
              >
                <div className="flex flex-col items-center text-center gap-2.5">
                  <div
                    className="p-3 rounded-2xl border border-[#383a40] shadow-inner"
                    style={{ background: 'radial-gradient(circle, #383a40 0%, #222328 100%)' }}
                  >
                    <LuxuryAvatarFrame
                      avatarUrl={myProfile.avatarUrl}
                      username={myProfile.username}
                      frameId={frame.id}
                      size="lg"
                      isDaoSovereign={myProfile.isDaoSovereign}
                    />
                  </div>
                  <div className="space-y-0.5 min-w-0 w-full">
                    <div className="text-[11px] font-medium text-gray-500 truncate">
                      {frame.rarityLabel}
                    </div>
                    <h4 className="text-sm font-bold text-gray-900 truncate">{frame.name}</h4>
                  </div>
                </div>

                {isUnlocked ? (
                  <button
                    type="button"
                    disabled={isEquipped || equippingId === frame.id}
                    onClick={() => void handleEquipFrame(frame.id)}
                    className={`w-full min-h-[42px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      isEquipped
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-700 cursor-default'
                        : 'bg-gray-900 text-white hover:bg-gray-800'
                    }`}
                  >
                    {isEquipped
                      ? 'Sedang Dipakai'
                      : equippingId === frame.id
                        ? 'Memasang...'
                        : 'Pasang Bingkai'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setLastCreatedOrder(null);
                      setCheckoutFrameId(frame.id);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <QrCode className="size-4 shrink-0" />
                    <span className="truncate">
                      {pendingOrder ? 'Menunggu Verifikasi' : `Beli QRIS · ${formatRupiah(frame.priceIdr)}`}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* User's QRIS Order History */}
      {myOrders.length > 0 && (
        <div className="border border-gray-200 bg-white rounded-xl p-4 space-y-3 shadow-xs">
          <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wide">
            Riwayat Pesanan QRIS Anda
          </h4>
          <div className="divide-y divide-gray-100">
            {myOrders.map((ord) => (
              <div
                key={ord.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="text-gray-900 font-semibold">
                    {ord.frameName}{' '}
                    <span className="text-gray-500 font-normal">({ord.paymentCode})</span>
                  </div>
                  <div className="text-gray-600">
                    Pengirim: {ord.payerAccountName}
                    {ord.txReference ? ` · Ref: ${ord.txReference}` : ''}
                  </div>
                  {ord.adminNote && <div className="text-gray-700">Catatan: {ord.adminNote}</div>}
                </div>

                <div className="shrink-0 flex items-center gap-1.5 font-semibold">
                  {ord.status === 'approved' && (
                    <span className="text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="size-4" /> Terverifikasi
                    </span>
                  )}
                  {ord.status === 'pending' && (
                    <span className="text-amber-700 flex items-center gap-1">
                      <Clock className="size-4" /> Menunggu Verifikasi
                    </span>
                  )}
                  {ord.status === 'rejected' && (
                    <span className="text-red-600 flex items-center gap-1">
                      <XCircle className="size-4" /> Ditolak
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Owner DAO SURGAWI QRIS Verification Panel */}
      {isVerifiedAdmin && (
        <div className="border border-amber-300 bg-amber-50/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-amber-200 pb-3">
            <ShieldCheck className="size-5 text-amber-600" />
            <div>
              <h4 className="text-sm font-bold text-gray-900">
                Panel Verifikasi Pembayaran QRIS — DAO SURGAWI
              </h4>
              <p className="text-xs text-gray-600">
                Setujui pembayaran masuk di WINTERR STORE untuk membuka bingkai pembeli secara otomatis.
              </p>
            </div>
          </div>

          {adminOrders.length === 0 ? (
            <p className="text-xs text-gray-600">Belum ada pesanan bingkai QRIS masuk.</p>
          ) : (
            <div className="space-y-3">
              {adminOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="border border-gray-200 bg-white p-4 rounded-xl space-y-3 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-gray-900 font-bold">
                        {ord.buyerName} · {ord.frameName} ({formatRupiah(ord.amountIdr)})
                      </div>
                      <div className="text-gray-600">
                        Kode: {ord.paymentCode} · Pengirim: {ord.payerAccountName}
                        {ord.txReference ? ` · Ref: ${ord.txReference}` : ''}
                      </div>
                    </div>
                    <div className="font-bold uppercase">
                      {ord.status === 'pending' && <span className="text-amber-700">PENDING</span>}
                      {ord.status === 'approved' && <span className="text-emerald-700">APPROVED</span>}
                      {ord.status === 'rejected' && <span className="text-red-600">REJECTED</span>}
                    </div>
                  </div>

                  {ord.status === 'pending' && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={adminNotesByOrder[ord.id] || ''}
                        onChange={(e) =>
                          setAdminNotesByOrder((prev) => ({ ...prev, [ord.id]: e.target.value }))
                        }
                        placeholder="Catatan verifikasi (opsional)"
                        className="flex-1 min-h-[44px] px-3 py-2 bg-gray-50 border border-gray-200 text-gray-900 rounded-lg outline-none focus:border-gray-900"
                      />
                      <button
                        type="button"
                        disabled={reviewingOrderId === ord.id}
                        onClick={() => void handleAdminReview(ord, true)}
                        className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Setujui &amp; Buka Bingkai
                      </button>
                      <button
                        type="button"
                        disabled={reviewingOrderId === ord.id}
                        onClick={() => void handleAdminReview(ord, false)}
                        className="min-h-[44px] px-4 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
