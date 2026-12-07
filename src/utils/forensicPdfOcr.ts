import * as pdfjsLib from "pdfjs-dist";
import { createWorker } from "tesseract.js";
import { extractPivotsFromText } from "../shared/usernameCatalog";
import { extractPhonesFromText } from "../shared/webDossier";

let pdfWorkerConfigured = false;
function ensurePdfWorker() {
  if (!pdfWorkerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/assets/pdf/pdf.worker.min.mjs";
    pdfWorkerConfigured = true;
  }
}

export interface PdfForensicReport {
  pageCount: number;
  pdfFormatVersion?: string;
  metadata: Record<string, string>;
  extractedText: string;
  firstPageDataUrl?: string;
  isScannedLikely: boolean;
  detectedEntities: {
    emails: string[];
    phones: string[];
    handles: string[];
    urls: string[];
    nikCandidates: string[];
  };
}

export interface OcrForensicResult {
  text: string;
  confidence: number;
  entities: {
    emails: string[];
    phones: string[];
    handles: string[];
    urls: string[];
    nikCandidates: string[];
  };
}

export function extractIntelEntitiesFromText(text: string): OcrForensicResult["entities"] {
  const pivots = extractPivotsFromText([text], "local.forensic");
  const phones = extractPhonesFromText(text);
  const nikMatches = text.match(/\b(?:1[1-9]|21|3[1-6]|5[1-3]|6[1-5]|7[1-6]|8[1-2]|9[1-6])\d{14}\b/g) || [];
  return {
    emails: pivots.emails,
    phones,
    handles: pivots.handles,
    urls: pivots.urls,
    nikCandidates: Array.from(new Set(nikMatches)).slice(0, 10)
  };
}

export async function analyzePdfForensics(bytes: Uint8Array): Promise<PdfForensicReport> {
  ensurePdfWorker();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false
  });
  const doc = await loadingTask.promise;

  const metaRes = await doc.getMetadata().catch(() => null);
  const metadata: Record<string, string> = {};
  if (metaRes?.info && typeof metaRes.info === "object") {
    for (const [k, v] of Object.entries(metaRes.info as Record<string, unknown>)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        metadata[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
      }
    }
  }
  const pdfFormatVersion = metadata.PDFFormatVersion || undefined;

  const maxPages = Math.min(doc.numPages, 25);
  const textParts: string[] = [];
  for (let i = 1; i <= maxPages; i++) {
    try {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((it: any) => (typeof it?.str === "string" ? it.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (pageText) textParts.push(pageText);
    } catch {
      // skip unreadable page
    }
  }

  let firstPageDataUrl: string | undefined;
  try {
    const page1 = await doc.getPage(1);
    const viewport = page1.getViewport({ scale: 1.5 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(1800, Math.max(1, Math.floor(viewport.width)));
    canvas.height = Math.min(2400, Math.max(1, Math.floor(viewport.height)));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      await page1.render({ canvas, canvasContext: ctx, viewport }).promise;
      firstPageDataUrl = canvas.toDataURL("image/png");
    }
  } catch {
    // ignore preview render error
  }

  const extractedText = textParts.join("\n").trim();
  const isScannedLikely = extractedText.length < 30 && doc.numPages > 0;
  const detectedEntities = extractIntelEntitiesFromText(extractedText);

  await doc.cleanup().catch(() => undefined);
  await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);

  return {
    pageCount: doc.numPages,
    pdfFormatVersion,
    metadata,
    extractedText,
    firstPageDataUrl,
    isScannedLikely,
    detectedEntities
  };
}

export async function runOfflineOcr(
  imageSource: string | HTMLCanvasElement,
  onProgress?: (pct: number) => void
): Promise<OcrForensicResult> {
  const origin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
  const ocrBase = `${origin}/assets/ocr`;
  const worker = await createWorker("ind+eng", 1, {
    workerPath: `${ocrBase}/worker.min.js`,
    workerBlobURL: false,
    corePath: ocrBase,
    langPath: ocrBase,
    cacheMethod: "none",
    logger: (m) => {
      if (m?.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(Math.round(m.progress * 100));
      }
    }
  });

  try {
    const res = await worker.recognize(imageSource);
    const text = (res.data?.text || "").trim();
    const confidence = Math.round(res.data?.confidence || 0);
    return {
      text,
      confidence,
      entities: extractIntelEntitiesFromText(text)
    };
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

export async function computeImageElaAndDhash(imageUrl: string): Promise<{
  elaDataUrl: string;
  dhashHex: string;
  elaMaxDiff: number;
} | null> {
  try {
    const img = new window.Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Image load failed"));
      img.src = imageUrl;
    });

    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(16, Math.round((img.naturalWidth || 16) * scale));
    const h = Math.max(16, Math.round((img.naturalHeight || 16) * scale));

    const origCanvas = document.createElement("canvas");
    origCanvas.width = w;
    origCanvas.height = h;
    const origCtx = origCanvas.getContext("2d");
    if (!origCtx) return null;
    origCtx.drawImage(img, 0, 0, w, h);
    const origData = origCtx.getImageData(0, 0, w, h);

    // Recompress as JPEG 90% and compare pixel error levels
    const recompressedDataUrl = origCanvas.toDataURL("image/jpeg", 0.9);
    const compImg = new window.Image();
    await new Promise<void>((resolve, reject) => {
      compImg.onload = () => resolve();
      compImg.onerror = () => reject(new Error("Recompress load failed"));
      compImg.src = recompressedDataUrl;
    });

    const elaCanvas = document.createElement("canvas");
    elaCanvas.width = w;
    elaCanvas.height = h;
    const elaCtx = elaCanvas.getContext("2d");
    if (!elaCtx) return null;
    elaCtx.drawImage(compImg, 0, 0, w, h);
    const compData = elaCtx.getImageData(0, 0, w, h);

    const out = elaCtx.createImageData(w, h);
    let maxDiff = 0;
    const amplify = 14;
    for (let i = 0; i < origData.data.length; i += 4) {
      const dr = Math.abs(origData.data[i] - compData.data[i]);
      const dg = Math.abs(origData.data[i + 1] - compData.data[i + 1]);
      const db = Math.abs(origData.data[i + 2] - compData.data[i + 2]);
      const d = Math.max(dr, dg, db);
      if (d > maxDiff) maxDiff = d;
      out.data[i] = Math.min(255, dr * amplify);
      out.data[i + 1] = Math.min(255, dg * amplify);
      out.data[i + 2] = Math.min(255, db * amplify);
      out.data[i + 3] = 255;
    }
    elaCtx.putImageData(out, 0, 0);

    // 9x8 Difference Hash (64-bit perceptual fingerprint)
    const hashCanvas = document.createElement("canvas");
    hashCanvas.width = 9;
    hashCanvas.height = 8;
    const hashCtx = hashCanvas.getContext("2d");
    let bits = "";
    if (hashCtx) {
      hashCtx.drawImage(img, 0, 0, 9, 8);
      const hPx = hashCtx.getImageData(0, 0, 9, 8).data;
      const lum = (idx: number) => 0.299 * hPx[idx] + 0.587 * hPx[idx + 1] + 0.114 * hPx[idx + 2];
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const left = lum((y * 9 + x) * 4);
          const right = lum((y * 9 + x + 1) * 4);
          bits += left > right ? "1" : "0";
        }
      }
    }
    let dhashHex = "";
    for (let i = 0; i < bits.length; i += 4) {
      dhashHex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }

    return {
      elaDataUrl: elaCanvas.toDataURL("image/png"),
      dhashHex: dhashHex.padStart(16, "0"),
      elaMaxDiff: maxDiff
    };
  } catch {
    return null;
  }
}
