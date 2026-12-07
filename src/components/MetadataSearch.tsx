import React, { useState, useCallback, useEffect } from "react";
import { useDropzone } from "react-dropzone";
import CryptoJS from "crypto-js";
import {
  Image as ImageIcon,
  FileSearch,
  Info,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  Download,
  Eraser,
  Hash,
  Camera,
  CheckCircle2,
  FileText,
  ScanText,
  Layers,
  Fingerprint,
  MapPin
} from "lucide-react";
import { motion } from "motion/react";
import exifr from "exifr";
import { downloadExportFile } from "../services/osintService";
import { upsertGeoPoint } from "../services/investigationStore";
import {
  analyzePdfForensics,
  computeImageElaAndDhash,
  runOfflineOcr,
  type OcrForensicResult,
  type PdfForensicReport
} from "../utils/forensicPdfOcr";

interface FileForensicInfo {
  name: string;
  sizeBytes: number;
  sizeLabel: string;
  type: string;
  lastModified: string;
  sha256: string;
  width?: number;
  height?: number;
  isPdf: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function readFileOnce(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") {
    try {
      return await file.arrayBuffer();
    } catch {
      // Fallback to FileReader below
    }
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error("Gagal membaca isi file sebagai buffer biner."));
      }
    };
    reader.onerror = () => {
      reject(reader.error || new Error("File tidak dapat dibaca oleh browser."));
    };
    reader.readAsArrayBuffer(file);
  });
}

async function computeSha256HexFromBuffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  const wordArray = CryptoJS.lib.WordArray.create(new Uint8Array(buffer) as unknown as number[]);
  return CryptoJS.SHA256(wordArray).toString();
}

function getImageDimensions(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function parseExifTimestampIso(raw: unknown): string | undefined {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? undefined : raw.toISOString();
  }
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const exifColon = trimmed.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3");
  const parsed = new Date(exifColon);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function isValidGpsCoords(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    !(lat === 0 && lon === 0)
  );
}

interface Props {
  onOpenWorkspace?: (subTab?: "graph" | "map" | "timeline" | "gaia") => void;
}

export default function MetadataSearch({ onOpenWorkspace }: Props) {
  const [metadata, setMetadata] = useState<Record<string, any> | null>(null);
  const [fileInfo, setFileInfo] = useState<FileForensicInfo | null>(null);
  const [pdfReport, setPdfReport] = useState<PdfForensicReport | null>(null);
  const [geoPlotted, setGeoPlotted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stripping, setStripping] = useState(false);
  const [stripSuccess, setStripSuccess] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // Offline OCR & ELA state
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrResult, setOcrResult] = useState<OcrForensicResult | null>(null);
  const [elaLoading, setElaLoading] = useState(false);
  const [elaResult, setElaResult] = useState<{
    elaDataUrl: string;
    dhashHex: string;
    elaMaxDiff: number;
  } | null>(null);
  const [showElaOverlay, setShowElaOverlay] = useState(false);

  useEffect(() => {
    return () => {
      if (preview && preview.startsWith("blob:")) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    setLoading(true);
    setError(null);
    setMetadata(null);
    setFileInfo(null);
    setPdfReport(null);
    setGeoPlotted(false);
    setStripSuccess(null);
    setOcrResult(null);
    setOcrProgress(0);
    setElaResult(null);
    setShowElaOverlay(false);

    try {
      const buffer = await readFileOnce(file);
      const memoryBytes = new Uint8Array(buffer);
      const isPdfFile =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf") ||
        (memoryBytes.length >= 5 &&
          memoryBytes[0] === 0x25 &&
          memoryBytes[1] === 0x50 &&
          memoryBytes[2] === 0x44 &&
          memoryBytes[3] === 0x46);

      const sha256 = await computeSha256HexFromBuffer(buffer);

      if (isPdfFile) {
        const report = await analyzePdfForensics(memoryBytes);
        setPdfReport(report);
        if (report.firstPageDataUrl) {
          setPreview(report.firstPageDataUrl);
        } else {
          setPreview(null);
        }

        setFileInfo({
          name: file.name,
          sizeBytes: file.size,
          sizeLabel: formatFileSize(file.size),
          type: file.type || "application/pdf",
          lastModified: new Date(file.lastModified).toLocaleString("id-ID"),
          sha256,
          isPdf: true
        });

        const pdfMetaEntries = Object.keys(report.metadata).length
          ? {
              PageCount: report.pageCount,
              ...(report.pdfFormatVersion ? { PDFFormatVersion: report.pdfFormatVersion } : {}),
              ...report.metadata
            }
          : {
              PageCount: report.pageCount,
              _empty: "PDF_INFO_HEADER_MINIMAL"
            };
        setMetadata(pdfMetaEntries);
      } else {
        const memoryBlob = new Blob([memoryBytes], { type: file.type || "image/jpeg" });
        const objectUrl = URL.createObjectURL(memoryBlob);
        setPreview(objectUrl);

        const [dims, parsed] = await Promise.all([
          getImageDimensions(objectUrl),
          exifr
            .parse(memoryBytes, {
              tiff: true,
              xmp: true,
              icc: true,
              iptc: true,
              jfif: true,
              ihdr: true
            })
            .catch(() => null)
        ]);

        setFileInfo({
          name: file.name,
          sizeBytes: file.size,
          sizeLabel: formatFileSize(file.size),
          type: file.type || "image/unknown",
          lastModified: new Date(file.lastModified).toLocaleString("id-ID"),
          sha256,
          width: dims?.width,
          height: dims?.height,
          isPdf: false
        });

        if (!parsed || Object.keys(parsed).length === 0) {
          setMetadata({ _empty: "ZERO_METADATA_DETECTED: FILE_CLEANSED" });
        } else {
          setMetadata(parsed);
        }
      }
    } catch {
      setError(
        "File tidak dapat dibaca atau rusak. Pilih ulang file gambar (JPG/PNG/WebP) atau dokumen PDF langsung dari penyimpanan lokal."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "image/*": [],
      "application/pdf": [".pdf"]
    },
    multiple: false,
    useFsAccessApi: false,
    onDragEnter: undefined,
    onDragOver: undefined,
    onDragLeave: undefined
  });

  const handleRunOcr = async () => {
    if (!preview || ocrLoading) return;
    setOcrLoading(true);
    setOcrProgress(0);
    setError(null);
    try {
      const res = await runOfflineOcr(preview, (pct) => setOcrProgress(pct));
      setOcrResult(res);
    } catch {
      setError("Engine OCR offline gagal menginisialisasi model bahasa IND+ENG.");
    } finally {
      setOcrLoading(false);
    }
  };

  const handleRunEla = async () => {
    if (!preview || elaLoading) return;
    setElaLoading(true);
    setError(null);
    try {
      const res = await computeImageElaAndDhash(preview);
      if (res) {
        setElaResult(res);
        setShowElaOverlay(true);
      } else {
        setError("Gagal menghitung Error Level Analysis & dHash pada gambar ini.");
      }
    } finally {
      setElaLoading(false);
    }
  };

  const handleExportMetadata = () => {
    if (!fileInfo || !metadata) return;
    downloadExportFile(
      `forensic_${fileInfo.name.replace(/\.[^.]+$/, "")}.json`,
      JSON.stringify(
        {
          fileInfo,
          metadata,
          ...(pdfReport
            ? {
                pdfForensics: {
                  pageCount: pdfReport.pageCount,
                  isScannedLikely: pdfReport.isScannedLikely,
                  detectedEntities: pdfReport.detectedEntities,
                  extractedText: pdfReport.extractedText
                }
              }
            : {}),
          ...(ocrResult ? { offlineOcr: ocrResult } : {}),
          ...(elaResult ? { perceptualDhash: elaResult.dhashHex, elaMaxDiff: elaResult.elaMaxDiff } : {})
        },
        null,
        2
      ),
      "application/json"
    );
  };

  const handleStripExif = async () => {
    if (!preview || !fileInfo || fileInfo.isPdf) return;
    setStripping(true);
    setStripSuccess(null);

    try {
      const img = new window.Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Gagal memuat gambar ke kanvas."));
        img.src = preview;
      });

      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context tidak tersedia.");

      ctx.drawImage(img, 0, 0);

      const isPng = fileInfo.type === "image/png" || fileInfo.name.toLowerCase().endsWith(".png");
      const outputMime = isPng ? "image/png" : "image/jpeg";
      const ext = isPng ? "png" : "jpg";
      const baseName = fileInfo.name.replace(/\.[^.]+$/, "");

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, outputMime, 0.95)
      );
      if (!blob) throw new Error("Gagal membuat gambar bersih.");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `clean_${baseName}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setStripSuccess(`clean_${baseName}.${ext} (${formatFileSize(blob.size)})`);
    } catch {
      setError("Gagal memproses gambar bersih pada kanvas.");
    } finally {
      setStripping(false);
    }
  };

  const metadataEntries = metadata
    ? Object.entries(metadata).filter(([k]) => k !== "_empty")
    : [];

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Forensik Digital &amp; OCR Offline
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          EXIF/GPS, PDF.js Inspector, Tesseract OCR (IND+ENG), ELA Tampering &amp; dHash
        </p>
      </div>

      <div
        {...getRootProps()}
        className={`max-w-3xl mx-auto h-52 border border-cyber-border flex flex-col items-center justify-center transition-all cursor-pointer px-4 text-center ${
          isDragActive ? "bg-cyber-red/10 border-cyber-red" : "hover:bg-cyber-red/5 hover:border-cyber-red/40"
        }`}
      >
        <input {...getInputProps()} />
        <div className="flex items-center gap-3 mb-4">
          <ImageIcon
            className={`size-10 transition-all duration-300 ${isDragActive ? "text-cyber-red scale-110" : "text-neutral-400"}`}
          />
          <FileText
            className={`size-10 transition-all duration-300 ${isDragActive ? "text-cyber-red scale-110" : "text-neutral-400"}`}
          />
        </div>
        <p className="font-mono text-xs text-gray-300 uppercase tracking-[0.18em]">
          {isDragActive
            ? "LEPASKAN_FILE_UNTUK_FORENSIK_"
            : "UNGGAH_GAMBAR_(JPG/PNG/WEBP)_ATAU_DOKUMEN_PDF_"}
        </p>
        <p className="font-mono text-[11px] text-gray-400 mt-2">
          100% Diproses Offline di Perangkat: EXIF, PDF Text &amp; Metadata, OCR Bahasa Indonesia/Inggris, ELA &amp; dHash
        </p>
      </div>

      {loading && (
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <Loader2 className="animate-spin size-10 text-cyber-red" />
          <span className="font-mono text-xs text-gray-400 uppercase tracking-widest">
            MENGANALISIS_STRUKTUR_BINER_DAN_METADATA...
          </span>
        </div>
      )}

      {error && (
        <div className="max-w-3xl mx-auto p-4 bg-cyber-red/10 border border-cyber-red text-cyber-red font-mono text-xs uppercase flex items-center gap-3">
          <ShieldAlert className="size-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {fileInfo && metadata && (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="space-y-6 max-w-6xl mx-auto"
        >
          {/* File Integrity & Action Bar */}
          <div className="tactical-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {fileInfo.isPdf ? (
                  <FileText className="size-5 text-cyber-red shrink-0" />
                ) : (
                  <Hash className="size-5 text-cyber-red shrink-0" />
                )}
                <div>
                  <div className="text-xs font-bold text-white uppercase font-mono">{fileInfo.name}</div>
                  <div className="text-[11px] text-gray-400 font-mono tabular-nums">
                    {fileInfo.sizeLabel} • {fileInfo.type}
                    {fileInfo.width && fileInfo.height ? ` • ${fileInfo.width}×${fileInfo.height} px` : ""}
                    {pdfReport ? ` • ${pdfReport.pageCount} Halaman` : ""}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {preview && (
                  <button
                    type="button"
                    onClick={handleRunOcr}
                    disabled={ocrLoading}
                    className="min-h-[40px] px-4 py-2 bg-cyan-500/10 border border-cyan-500/40 hover:bg-cyan-500 hover:text-black text-cyan-300 font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    {ocrLoading ? <Loader2 className="size-3.5 animate-spin" /> : <ScanText className="size-3.5" />}
                    {ocrLoading ? `OCR_OFFLINE (${ocrProgress}%)` : "EKSTRAK_TEKS_OCR (IND+ENG)"}
                  </button>
                )}

                {preview && !fileInfo.isPdf && (
                  <button
                    type="button"
                    onClick={handleRunEla}
                    disabled={elaLoading}
                    className="min-h-[40px] px-4 py-2 bg-amber-500/10 border border-amber-500/40 hover:bg-amber-500 hover:text-black text-amber-300 font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    {elaLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Layers className="size-3.5" />}
                    ANALISIS_ELA &amp; DHASH
                  </button>
                )}

                {!fileInfo.isPdf && (
                  <button
                    type="button"
                    onClick={handleStripExif}
                    disabled={stripping}
                    className="min-h-[40px] px-4 py-2 bg-emerald-500/10 border border-emerald-500/40 hover:bg-emerald-500 hover:text-black text-emerald-400 font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    {stripping ? <Loader2 className="size-3.5 animate-spin" /> : <Eraser className="size-3.5" />}
                    HAPUS_EXIF &amp; UNDUH_BERSIH
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportMetadata}
                  className="min-h-[40px] px-4 py-2 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="size-3.5" /> EXPORT_JSON
                </button>
              </div>
            </div>

            <div className="bg-black/40 border border-cyber-border/60 p-3 font-mono text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-gray-400 uppercase mr-2">SHA-256:</span>
                <span className="text-emerald-400 break-all select-all">{fileInfo.sha256}</span>
              </div>
              {elaResult && (
                <div className="flex items-center gap-2">
                  <Fingerprint className="size-4 text-amber-400" />
                  <span className="text-gray-400 uppercase">dHash (64-bit):</span>
                  <span className="text-amber-300 font-bold select-all">{elaResult.dhashHex}</span>
                </div>
              )}
            </div>

            {stripSuccess && (
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 p-3">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>GAMBAR TANPA METADATA EXIF/GPS BERHASIL DIUNDUH: {stripSuccess}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <div className="tactical-card space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                    <FileSearch className="size-5 text-cyber-red" />{" "}
                    {fileInfo.isPdf ? "PREVIEW_HALAMAN_1_PDF" : "PREVIEW_GAMBAR"}
                  </h3>
                  {elaResult && (
                    <div className="flex gap-1.5 font-mono text-[11px]">
                      <button
                        type="button"
                        onClick={() => setShowElaOverlay(false)}
                        className={`min-h-[34px] px-3 py-1 border cursor-pointer ${
                          !showElaOverlay ? "border-cyber-red bg-cyber-red/20 text-white" : "border-cyber-border text-gray-400"
                        }`}
                      >
                        ASLI
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowElaOverlay(true)}
                        className={`min-h-[34px] px-3 py-1 border cursor-pointer ${
                          showElaOverlay ? "border-amber-400 bg-amber-500/20 text-amber-300" : "border-cyber-border text-gray-400"
                        }`}
                      >
                        HEATMAP_ELA (MAX DIFF: {elaResult.elaMaxDiff})
                      </button>
                    </div>
                  )}
                </div>

                {preview && (
                  <div className="aspect-video bg-black/40 border border-cyber-border overflow-hidden">
                    <img
                      src={showElaOverlay && elaResult ? elaResult.elaDataUrl : preview}
                      alt="Preview"
                      className={`w-full h-full object-contain transition-all duration-500 ${
                        showElaOverlay ? "" : "grayscale hover:grayscale-0"
                      }`}
                    />
                  </div>
                )}

                {elaResult && showElaOverlay && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 font-mono text-[11px] text-amber-200 leading-relaxed">
                    Area yang menyala jauh lebih terang dari latar belakang mengindikasikan perbedaan rasio kompresi JPEG (potensi tempelan teks/objek/manipulasi lokal).
                  </div>
                )}

                {(metadata.Make || metadata.Model || metadata.DateTimeOriginal || metadata.Software || metadata.Producer || metadata.Author) && (
                  <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                    {metadata.Make && (
                      <div className="bg-black/30 p-3 border border-cyber-border/50">
                        <div className="text-[11px] text-gray-400 uppercase flex items-center gap-1">
                          <Camera className="size-3.5 text-cyber-red" /> Perangkat
                        </div>
                        <div className="text-white mt-1">
                          {String(metadata.Make)} {metadata.Model ? String(metadata.Model) : ""}
                        </div>
                      </div>
                    )}
                    {metadata.DateTimeOriginal && (
                      <div className="bg-black/30 p-3 border border-cyber-border/50">
                        <div className="text-[11px] text-gray-400 uppercase">Waktu_Pengambilan</div>
                        <div className="text-white mt-1 tabular-nums">{String(metadata.DateTimeOriginal)}</div>
                      </div>
                    )}
                    {metadata.Author && (
                      <div className="bg-black/30 p-3 border border-cyber-border/50">
                        <div className="text-[11px] text-gray-400 uppercase">Author_Dokumen</div>
                        <div className="text-white mt-1 break-all">{String(metadata.Author)}</div>
                      </div>
                    )}
                    {(metadata.Software || metadata.Producer || metadata.Creator) && (
                      <div className="bg-black/30 p-3 border border-cyber-border/50 col-span-2">
                        <div className="text-[11px] text-gray-400 uppercase">Software / Generator</div>
                        <div className="text-white mt-1 break-all">
                          {[metadata.Software, metadata.Creator, metadata.Producer].filter(Boolean).map(String).join(" • ")}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {isValidGpsCoords(metadata.latitude, metadata.longitude) && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="tactical-card border-cyber-red/40 bg-cyber-red/5 space-y-5"
                >
                  <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                    <ShieldCheck className="size-5 text-cyber-red" /> DATA_GPS_TERDETEKSI
                  </h3>
                  <div className="p-5 bg-black/60 border border-cyber-border space-y-4 text-center">
                    <p className="font-mono text-lg text-white tabular-nums">
                      {metadata.latitude.toFixed(6)}, {metadata.longitude.toFixed(6)}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          upsertGeoPoint({
                            label: `EXIF: ${fileInfo.name}`,
                            category: "exif",
                            lat: metadata.latitude,
                            lon: metadata.longitude,
                            timestamp: parseExifTimestampIso(metadata.DateTimeOriginal),
                            source: "EXIF Forensics",
                            detail: [metadata.Make, metadata.Model].filter(Boolean).join(" ") || fileInfo.name
                          });
                          setGeoPlotted(true);
                          onOpenWorkspace?.("map");
                        }}
                        className="tactical-btn w-full text-xs"
                      >
                        <MapPin className="size-4" />
                        {geoPlotted ? "TERPLOT DI PETA SPASIAL" : "PLOT KE PETA SPASIAL"}
                      </button>
                      <a
                        href={`https://www.google.com/maps?q=${metadata.latitude},${metadata.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-xs uppercase flex items-center justify-center transition-colors"
                      >
                        BUKA GOOGLE MAPS ↗
                      </a>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* PDF Forensic Extracted Text & Entities */}
              {pdfReport && (
                <div className="tactical-card space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-white font-sans text-lg uppercase tracking-widest">
                      <FileText className="size-5 text-cyber-red" /> EKSTRAKSI_TEKS_PDF
                    </h3>
                    {pdfReport.isScannedLikely && (
                      <span className="text-[11px] font-mono px-2 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                        TERINDIKASI_PDF_SCAN (KLIK OCR)
                      </span>
                    )}
                  </div>

                  {(pdfReport.detectedEntities.emails.length > 0 ||
                    pdfReport.detectedEntities.phones.length > 0 ||
                    pdfReport.detectedEntities.nikCandidates.length > 0 ||
                    pdfReport.detectedEntities.handles.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                      {pdfReport.detectedEntities.emails.length > 0 && (
                        <div className="p-2.5 bg-black/40 border border-cyber-border/50">
                          <div className="text-cyan-400 uppercase mb-1">Email Ditemukan:</div>
                          <div className="text-white break-all">{pdfReport.detectedEntities.emails.join(", ")}</div>
                        </div>
                      )}
                      {pdfReport.detectedEntities.phones.length > 0 && (
                        <div className="p-2.5 bg-black/40 border border-cyber-border/50">
                          <div className="text-emerald-400 uppercase mb-1">Telepon Ditemukan:</div>
                          <div className="text-white break-all">{pdfReport.detectedEntities.phones.join(", ")}</div>
                        </div>
                      )}
                      {pdfReport.detectedEntities.nikCandidates.length > 0 && (
                        <div className="p-2.5 bg-black/40 border border-cyber-border/50">
                          <div className="text-amber-400 uppercase mb-1">Kandidat NIK (16 Digit):</div>
                          <div className="text-white break-all">{pdfReport.detectedEntities.nikCandidates.join(", ")}</div>
                        </div>
                      )}
                      {pdfReport.detectedEntities.handles.length > 0 && (
                        <div className="p-2.5 bg-black/40 border border-cyber-border/50">
                          <div className="text-purple-400 uppercase mb-1">Handle / Username:</div>
                          <div className="text-white break-all">{pdfReport.detectedEntities.handles.join(", ")}</div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="max-h-64 overflow-y-auto bg-black/50 border border-cyber-border p-3 font-mono text-xs text-gray-200 whitespace-pre-wrap leading-relaxed select-all">
                    {pdfReport.extractedText || "Tidak ada lapisan teks embedded (dokumen kemungkinan berupa hasil scan gambar — gunakan tombol EKSTRAK_TEKS_OCR di atas)."}
                  </div>
                </div>
              )}

              {/* Offline OCR Result Card */}
              {ocrResult && (
                <div className="tactical-card border-cyan-500/40 bg-cyan-500/5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-white font-sans text-lg uppercase tracking-widest">
                      <ScanText className="size-5 text-cyan-400" /> HASIL_OCR_OFFLINE
                    </h3>
                    <span className="font-mono text-xs text-cyan-300 border border-cyan-500/40 px-2 py-0.5">
                      AKURASI: {ocrResult.confidence}%
                    </span>
                  </div>

                  {(ocrResult.entities.emails.length > 0 ||
                    ocrResult.entities.phones.length > 0 ||
                    ocrResult.entities.nikCandidates.length > 0 ||
                    ocrResult.entities.urls.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                      {ocrResult.entities.nikCandidates.length > 0 && (
                        <div className="p-2.5 bg-black/50 border border-amber-500/40">
                          <div className="text-amber-300 uppercase mb-1">Kandidat NIK (OCR):</div>
                          <div className="text-white break-all">{ocrResult.entities.nikCandidates.join(", ")}</div>
                        </div>
                      )}
                      {ocrResult.entities.phones.length > 0 && (
                        <div className="p-2.5 bg-black/50 border border-emerald-500/40">
                          <div className="text-emerald-300 uppercase mb-1">No. HP / Telepon (OCR):</div>
                          <div className="text-white break-all">{ocrResult.entities.phones.join(", ")}</div>
                        </div>
                      )}
                      {ocrResult.entities.emails.length > 0 && (
                        <div className="p-2.5 bg-black/50 border border-cyan-500/40">
                          <div className="text-cyan-300 uppercase mb-1">Email (OCR):</div>
                          <div className="text-white break-all">{ocrResult.entities.emails.join(", ")}</div>
                        </div>
                      )}
                      {ocrResult.entities.urls.length > 0 && (
                        <div className="p-2.5 bg-black/50 border border-purple-500/40">
                          <div className="text-purple-300 uppercase mb-1">Tautan (OCR):</div>
                          <div className="text-white break-all">{ocrResult.entities.urls.join(", ")}</div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="max-h-64 overflow-y-auto bg-black/60 border border-cyber-border p-3 font-mono text-xs text-white whitespace-pre-wrap leading-relaxed select-all">
                    {ocrResult.text || "(Tidak ada teks terbaca pada gambar ini.)"}
                  </div>
                </div>
              )}
            </div>

            <div className="tactical-card space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-3 text-white font-sans text-xl uppercase tracking-widest">
                  <Info className="size-5 text-cyber-red" /> LOG_EKSTRAKSI
                </h3>
                <span className="font-mono text-xs text-gray-400 tabular-nums">{metadataEntries.length} TAG</span>
              </div>
              <div className="max-h-[550px] overflow-y-auto pr-2 space-y-2.5 font-mono text-xs">
                {metadataEntries.length > 0 ? (
                  metadataEntries.map(([key, value]) => (
                    <div key={key} className="flex flex-col border-b border-cyber-border bg-black/20 p-3">
                      <span className="text-cyber-red/80 uppercase text-[11px] mb-1">{key}</span>
                      <span className="text-white break-all">
                        {typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex flex-col items-center justify-center h-48 border border-emerald-500/20 bg-emerald-500/5 p-6 space-y-4">
                    <ShieldCheck className="size-10 text-emerald-400 opacity-70" />
                    <span className="text-emerald-400 font-bold uppercase tracking-widest text-center">
                      {metadata._empty || "ZERO_METADATA_DETECTED: FILE_CLEANSED"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
