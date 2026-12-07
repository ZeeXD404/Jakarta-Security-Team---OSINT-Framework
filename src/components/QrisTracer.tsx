import React, { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import jsQR from "jsqr";
import {
  QrCode,
  Upload,
  ShieldCheck,
  ShieldAlert,
  Building2,
  MapPin,
  CreditCard,
  ExternalLink,
  Copy,
  Check,
  Download,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Info,
  Search
} from "lucide-react";
import { parseQrisPayload, QrisParsedResult } from "../utils/qrisParser";
import { copyToClipboard } from "../utils/clipboard";
import { downloadExportFile } from "../services/osintService";

async function decodeQrFromImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat file gambar."));
      el.src = objectUrl;
    });

    // Try native BarcodeDetector first if supported (fast & handles tricky angles)
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      try {
        const BarcodeDetectorCtor = (window as unknown as {
          BarcodeDetector: new (opts?: { formats?: string[] }) => {
            detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;
        const detector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
        const detected = await detector.detect(img);
        if (detected && detected[0]?.rawValue) {
          return detected[0].rawValue;
        }
      } catch {
        // Fallback to jsQR canvas multi-pass
      }
    }

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas context tidak tersedia.");

    // Multi-pass scaling (original or capped 1400px, and 800px) to handle high-res screenshots
    const targetWidths = [Math.min(img.width, 1400), Math.min(img.width, 800), Math.min(img.width, 480)];
    const uniqueWidths = Array.from(new Set(targetWidths.filter((w) => w > 40)));

    for (const targetW of uniqueWidths) {
      const scale = targetW / img.width;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const code = jsQR(imageData.data, w, h, { inversionAttempts: "attemptBoth" });
      if (code?.data) {
        return code.data;
      }
    }

    throw new Error(
      "Kode QR tidak terbaca dari gambar ini. Pastikan gambar jelas, tidak terpotong, atau tempel teks payload QRIS secara manual."
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function QrisTracer() {
  const [rawInput, setRawInput] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState<QrisParsedResult | null>(null);
  const [showTlv, setShowTlv] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleAnalyzePayload = (payloadText: string) => {
    setError("");
    try {
      const result = parseQrisPayload(payloadText);
      setParsed(result);
    } catch (err: unknown) {
      setParsed(null);
      setError(err instanceof Error ? err.message : "Gagal mem-parsing payload QRIS.");
    }
  };

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    setDecoding(true);
    setError("");
    setParsed(null);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);

    try {
      const decodedText = await decodeQrFromImageFile(file);
      setRawInput(decodedText);
      handleAnalyzePayload(decodedText);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal membaca QR dari gambar.");
    } finally {
      setDecoding(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "image/*": [] },
    multiple: false,
    useFsAccessApi: false,
    onDragEnter: undefined,
    onDragOver: undefined,
    onDragLeave: undefined
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawInput.trim()) return;
    handleAnalyzePayload(rawInput);
  };

  const copyValue = async (key: string, val: string) => {
    const ok = await copyToClipboard(val);
    if (ok) {
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    }
  };

  const formatRupiah = (amt: string | null): string => {
    if (!amt) return "Dinamis / Diisi Pembayar";
    const num = Number(amt);
    if (Number.isNaN(num)) return amt;
    return `Rp ${num.toLocaleString("id-ID")}`;
  };

  const handleExportJson = () => {
    if (!parsed) return;
    const slug = (parsed.merchantName || parsed.nmid || "qris").replace(/[^a-zA-Z0-9_-]+/g, "_");
    downloadExportFile(
      `jst-osint-qris-${slug}.json`,
      JSON.stringify({ timestamp: new Date().toISOString(), ...parsed }, null, 2),
      "application/json"
    );
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Pelacakan QRIS
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Dekode EMVCo / ASPI · NMID · Bank &amp; E-Wallet Acquirer · Verifikasi CRC-16
        </p>
      </div>

      {/* Upload & Manual Input */}
      <div className="max-w-3xl mx-auto space-y-4">
        <div
          {...getRootProps()}
          className={`tactical-card border-dashed cursor-pointer transition-all text-center py-8 ${
            isDragActive ? "border-cyber-red bg-cyber-red/10" : "hover:border-cyber-red/60"
          }`}
        >
          <input {...getInputProps()} />
          <div className="flex flex-col items-center gap-3">
            {imagePreview ? (
              <img
                src={imagePreview}
                alt="Preview QRIS"
                className="w-28 h-28 object-contain border border-cyber-border bg-white p-1 rounded-sm"
              />
            ) : (
              <div className="size-14 rounded-sm bg-cyber-red/10 border border-cyber-red/30 flex items-center justify-center text-cyber-red">
                <Upload className="size-6" />
              </div>
            )}
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-mono text-white uppercase tracking-wider font-bold">
                {decoding
                  ? "Memindai Kode QR dari Gambar..."
                  : isDragActive
                  ? "Lepaskan Gambar QRIS di Sini..."
                  : "Upload / Tarik Foto atau Screenshot Kode QRIS"}
              </p>
              <p className="text-[11px] font-mono text-gray-400">
                Mendukung PNG, JPG, WebP — Diproses 100% lokal di perangkat tanpa mengirim gambar keluar
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <label className="block text-[11px] font-mono text-gray-400 uppercase tracking-widest">
            Atau Tempel Payload String QRIS (EMVCo TLV)
          </label>
          <div className="flex flex-col sm:flex-row gap-0">
            <input
              type="text"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="00020101021126610014ID.CO.QRIS.WWW..."
              className="tactical-input flex-1 text-xs"
            />
            <button
              type="submit"
              disabled={decoding || !rawInput.trim()}
              className="tactical-btn shrink-0"
            >
              <QrCode className="size-4" />
              <span>ANALISIS QRIS</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="p-4 bg-cyber-red/10 border border-cyber-red/40 text-cyber-red font-mono text-xs flex items-start gap-2.5 rounded-sm">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Results */}
      {parsed && (
        <div className="space-y-5 max-w-5xl mx-auto">
          {/* Integrity & Status Banner */}
          <div className="tactical-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {parsed.crcValid ? (
                <ShieldCheck className="size-7 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="size-7 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold text-white tracking-wider">
                    {parsed.merchantName || "MERCHANT TIDAK TERCANTUM"}
                  </h3>
                  <span
                    className={`status-tag text-[11px] ${
                      parsed.crcValid
                        ? "text-emerald-400 border-emerald-500/40 bg-emerald-500/10"
                        : "text-amber-400 border-amber-500/40 bg-amber-500/10"
                    }`}
                  >
                    {parsed.crcValid ? "CRC-16 VALID" : "CRC-16 TIDAK VALID"}
                  </span>
                  <span className="status-tag text-[11px] text-cyber-red border-cyber-red/40 bg-cyber-red/10">
                    {parsed.initiationMethod === "12" ? "QRIS DINAMIS" : "QRIS STATIS"}
                  </span>
                </div>
                <p className="text-xs font-mono text-gray-400 mt-1">
                  {parsed.merchantCity || "Kota tidak tercantum"}
                  {parsed.postalCode ? ` · Kode Pos ${parsed.postalCode}` : ""}
                  {parsed.countryCode ? ` · Negara ${parsed.countryCode}` : ""}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportJson}
              className="px-4 py-2 border border-cyber-border hover:border-cyber-red text-gray-300 hover:text-white font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 rounded-sm cursor-pointer shrink-0 bg-black/50"
            >
              <Download className="size-3.5" />
              <span>Export JSON</span>
            </button>
          </div>

          {parsed.warnings.length > 0 && (
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono text-xs space-y-1 rounded-sm">
              {parsed.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Primary Intelligence Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Merchant Identity Card */}
            <div className="tactical-card space-y-3">
              <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest font-bold border-b border-cyber-border pb-2">
                <Building2 className="size-4" />
                <span>Identitas Merchant &amp; Kategori</span>
              </div>

              <div className="space-y-2.5 text-xs font-mono">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-400">Nama Terdaftar</span>
                  <div className="flex items-center gap-1.5 text-right text-white font-bold">
                    <span>{parsed.merchantName || "-"}</span>
                    {parsed.merchantName && (
                      <button
                        type="button"
                        onClick={() => copyValue("mname", parsed.merchantName!)}
                        className="min-h-[32px] min-w-[32px] p-1.5 inline-flex items-center justify-center text-gray-400 hover:text-cyber-red cursor-pointer"
                        title="Salin Nama"
                        aria-label="Salin Nama Merchant"
                      >
                        {copiedField === "mname" ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-400">NMID Nasional</span>
                  <div className="flex items-center gap-1.5 text-right text-cyber-red font-bold">
                    <span>{parsed.nmid || "Tidak tercantum di Tag 51"}</span>
                    {parsed.nmid && (
                      <button
                        type="button"
                        onClick={() => copyValue("nmid", parsed.nmid!)}
                        className="min-h-[32px] min-w-[32px] p-1.5 inline-flex items-center justify-center text-gray-400 hover:text-cyber-red cursor-pointer"
                        title="Salin NMID"
                        aria-label="Salin NMID Nasional"
                      >
                        {copiedField === "nmid" ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Skala Usaha</span>
                  <span className="text-gray-200 text-right">
                    {parsed.nationalCriteriaLabel ||
                      parsed.acquirers.find((a) => a.criteriaLabel)?.criteriaLabel ||
                      "Tidak tercantum"}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Kategori (MCC)</span>
                  <span className="text-gray-200 text-right">
                    {parsed.mcc ? `${parsed.mcc} — ${parsed.mccLabel}` : "-"}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Nominal &amp; Mata Uang</span>
                  <span className="text-white text-right">
                    {formatRupiah(parsed.amount)} ({parsed.currencyLabel})
                  </span>
                </div>

                {parsed.tipLabel && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-500">Info Tip / Admin</span>
                    <span className="text-gray-200 text-right">{parsed.tipLabel}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Location & Additional Data */}
            <div className="tactical-card space-y-3">
              <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest font-bold border-b border-cyber-border pb-2">
                <MapPin className="size-4" />
                <span>Lokasi &amp; Metadata Tambahan</span>
              </div>

              <div className="space-y-2.5 text-xs font-mono">
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Kota / Wilayah</span>
                  <span className="text-white text-right">{parsed.merchantCity || "-"}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Kode Pos</span>
                  <span className="text-gray-200 text-right">{parsed.postalCode || "-"}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Terminal ID</span>
                  <span className="text-gray-200 text-right">{parsed.additionalData.terminalLabel || "-"}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Store / Label Toko</span>
                  <span className="text-gray-200 text-right">{parsed.additionalData.storeLabel || "-"}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Bill / Referensi</span>
                  <span className="text-gray-200 text-right">
                    {parsed.additionalData.billNumber || parsed.additionalData.referenceLabel || "-"}
                  </span>
                </div>
                {parsed.additionalData.mobileNumber && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-500">Nomor HP (Tag 62-02)</span>
                    <span className="text-emerald-400 font-bold text-right">
                      {parsed.additionalData.mobileNumber}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Checksum CRC-16</span>
                  <span className={`text-right ${parsed.crcValid ? "text-emerald-400" : "text-amber-400"}`}>
                    {parsed.crcProvided || "-"} (Hitung: {parsed.crcComputed || "-"})
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Acquirers / PJSP / Bank / E-Wallet List */}
          <div className="tactical-card space-y-4">
            <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest font-bold border-b border-cyber-border pb-2">
              <CreditCard className="size-4" />
              <span>Penerbit / Acquirer PJSP ({parsed.acquirers.length} Entri)</span>
            </div>

            {parsed.acquirers.length === 0 ? (
              <p className="text-xs font-mono text-gray-500">Tidak ada sub-tag PJSP (26–51) ditemukan.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {parsed.acquirers.map((acq, idx) => (
                  <div
                    key={`${acq.tag}-${idx}`}
                    className="p-3.5 bg-black/60 border border-cyber-border rounded-sm space-y-2 text-xs font-mono"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white font-bold">{acq.institutionName}</span>
                      <span className="status-tag text-[11px] text-cyber-red border-cyber-red/40">
                        Tag {acq.tag} · {acq.institutionType}
                      </span>
                    </div>
                    <div className="text-gray-400 space-y-1 text-[11px]">
                      <div>
                        <span className="text-gray-500">GUID: </span>
                        <span className="text-gray-200 break-all">{acq.guid || "-"}</span>
                      </div>
                      {acq.mpan && (
                        <div>
                          <span className="text-gray-500">MPAN: </span>
                          <span className="text-gray-200 break-all">{acq.mpan}</span>
                          {acq.iinBankName && (
                            <span className="block text-emerald-400 mt-0.5">↳ Bank/Penerbit IIN: {acq.iinBankName}</span>
                          )}
                        </div>
                      )}
                      {acq.merchantId && (
                        <div>
                          <span className="text-gray-500">{acq.tag === "51" ? "NMID" : "Merchant ID"}: </span>
                          <span className="text-white break-all">{acq.merchantId}</span>
                        </div>
                      )}
                      {acq.criteriaLabel && (
                        <div>
                          <span className="text-gray-500">Kriteria: </span>
                          <span className="text-gray-300">{acq.criteriaLabel}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* OSINT Pivots */}
          <div className="tactical-card space-y-3">
            <div className="flex items-center gap-2 text-cyber-red font-mono text-xs uppercase tracking-widest font-bold border-b border-cyber-border pb-2">
              <Search className="size-4" />
              <span>Penelusuran Jejak Publik (OSINT Pivot)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {parsed.nmid && (
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(`"${parsed.nmid}"`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 bg-black/70 border border-cyber-border hover:border-cyber-red text-xs font-mono text-gray-200 hover:text-white flex items-center gap-2 rounded-sm transition-colors"
                >
                  <span>Cari NMID di Google</span>
                  <ExternalLink className="size-3 text-cyber-red" />
                </a>
              )}
              {parsed.merchantName && (
                <>
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      `"${parsed.merchantName}" ${parsed.merchantCity || ""}`.trim()
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 bg-black/70 border border-cyber-border hover:border-cyber-red text-xs font-mono text-gray-200 hover:text-white flex items-center gap-2 rounded-sm transition-colors"
                  >
                    <span>Cari Nama Merchant + Kota</span>
                    <ExternalLink className="size-3 text-cyber-red" />
                  </a>
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      `"${parsed.merchantName}" (penipuan OR scam OR tipu OR laporan)`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 bg-black/70 border border-cyber-border hover:border-cyber-red text-xs font-mono text-gray-200 hover:text-white flex items-center gap-2 rounded-sm transition-colors"
                  >
                    <span>Cek Riwayat Laporan Penipuan</span>
                    <ExternalLink className="size-3 text-cyber-red" />
                  </a>
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      `site:instagram.com OR site:tiktok.com OR site:facebook.com "${parsed.merchantName}"`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 bg-black/70 border border-cyber-border hover:border-cyber-red text-xs font-mono text-gray-200 hover:text-white flex items-center gap-2 rounded-sm transition-colors"
                  >
                    <span>Lacak Sosmed Merchant</span>
                    <ExternalLink className="size-3 text-cyber-red" />
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Raw TLV Forensic Inspector */}
          <div className="tactical-card space-y-3">
            <button
              type="button"
              onClick={() => setShowTlv(!showTlv)}
              className="w-full flex items-center justify-between text-xs font-mono uppercase tracking-widest text-gray-300 hover:text-white cursor-pointer"
            >
              <span>Inspeksi Struktur TLV Mentah ({parsed.tlvTree.length} Root Tag)</span>
              {showTlv ? <ChevronUp className="size-4 text-cyber-red" /> : <ChevronDown className="size-4 text-cyber-red" />}
            </button>

            {showTlv && (
              <div className="overflow-x-auto border-t border-cyber-border pt-3">
                <table className="w-full text-left font-mono text-[11px] border-collapse">
                  <thead>
                    <tr className="text-gray-500 border-b border-cyber-border">
                      <th className="py-1.5 pr-3">Tag</th>
                      <th className="py-1.5 pr-3">Len</th>
                      <th className="py-1.5 pr-3">Deskripsi</th>
                      <th className="py-1.5">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cyber-border/50">
                    {parsed.tlvTree.map((node, i) => (
                      <React.Fragment key={`${node.tag}-${i}`}>
                        <tr>
                          <td className="py-1.5 pr-3 text-cyber-red font-bold">{node.tag}</td>
                          <td className="py-1.5 pr-3 text-gray-400">{String(node.length).padStart(2, "0")}</td>
                          <td className="py-1.5 pr-3 text-gray-300">{node.label}</td>
                          <td className="py-1.5 text-white break-all">{node.value}</td>
                        </tr>
                        {node.children?.map((sub, j) => (
                          <tr key={`${node.tag}-${sub.tag}-${j}`} className="bg-black/40">
                            <td className="py-1 pr-3 pl-4 text-amber-400">↳ {sub.tag}</td>
                            <td className="py-1 pr-3 text-gray-500">{String(sub.length).padStart(2, "0")}</td>
                            <td className="py-1 pr-3 text-gray-400">{sub.label}</td>
                            <td className="py-1 text-gray-200 break-all">{sub.value}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Scope Transparency Note */}
          <div className="p-3.5 bg-black/50 border border-cyber-border text-gray-400 font-mono text-[11px] flex items-start gap-2.5 rounded-sm">
            <Info className="size-4 text-cyber-red shrink-0 mt-0.5" />
            <span>
              Catatan Forensik: Fitur ini membaca data resmi standar EMVCo/ASPI yang tertanam di dalam QRIS (Nama Merchant, Kota, NMID, PJSP/Bank Penerbit, MPAN, MCC, dan CRC-16). Data perbankan rahasia seperti nomor rekening asli, NIK, atau saldo pemilik tidak tersimpan di dalam QRIS.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
