import type { EvidentiaryReportManifest } from "../types";

function toPdfSafeAscii(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    if ((current ? current.length + 1 : 0) + word.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfTextCommand {
  text: string;
  font: "F1" | "F2" | "F3"; // F1=Helvetica, F2=Helvetica-Bold, F3=Courier
  size: number;
  x: number;
  y: number;
  colorRgb?: [number, number, number];
}

export function buildEvidentiaryPdfBytes(manifest: EvidentiaryReportManifest): Uint8Array {
  const PAGE_W = 595.28; // A4 width pt
  const PAGE_H = 841.89; // A4 height pt
  const MARGIN_X = 42;
  const TOP_Y = 795;
  const BOTTOM_Y = 52;

  const pages: PdfTextCommand[][] = [[]];
  let curY = TOP_Y;

  const ensureSpace = (neededPt: number) => {
    if (curY - neededPt < BOTTOM_Y) {
      pages.push([]);
      curY = TOP_Y;
    }
  };

  const addLine = (
    text: string,
    opts: { font?: "F1" | "F2" | "F3"; size?: number; indent?: number; gapAfter?: number; color?: [number, number, number] } = {}
  ) => {
    const font = opts.font || "F1";
    const size = opts.size || 9.5;
    const indent = opts.indent || 0;
    const lineHeight = size * 1.42;
    const maxChars = font === "F3" ? Math.floor((PAGE_W - MARGIN_X * 2 - indent) / (size * 0.6)) : Math.floor((PAGE_W - MARGIN_X * 2 - indent) / (size * 0.52));
    const wrapped = wrapTextLines(text, Math.max(24, maxChars));

    for (const ln of wrapped) {
      ensureSpace(lineHeight + 2);
      pages[pages.length - 1].push({
        text: ln,
        font,
        size,
        x: MARGIN_X + indent,
        y: curY,
        colorRgb: opts.color
      });
      curY -= lineHeight;
    }
    if (opts.gapAfter) curY -= opts.gapAfter;
  };

  const addSectionTitle = (title: string) => {
    curY -= 6;
    ensureSpace(28);
    addLine(title, { font: "F2", size: 11.5, color: [0.75, 0.1, 0.1], gapAfter: 3 });
  };

  // Document Header
  addLine("JSTEAM DIGITAL FORENSICS & OSINT EVIDENTIARY DOSSIER", {
    font: "F2",
    size: 13.5,
    color: [0.75, 0.1, 0.1],
    gapAfter: 2
  });
  addLine(`CHAIN OF CUSTODY RECORD // KLASIFIKASI: ${manifest.classification}`, {
    font: "F3",
    size: 9,
    color: [0.25, 0.25, 0.25],
    gapAfter: 8
  });

  // Case Metadata
  addSectionTitle("01. IDENTITAS KASUS & PENYIDIK");
  addLine(`Nomor Referensi Kasus : ${manifest.caseId}`, { font: "F3", size: 9 });
  addLine(`Judul Investigasi     : ${manifest.caseTitle}`, { font: "F3", size: 9 });
  addLine(`Penyidik / Analis     : ${manifest.investigatorName} (${manifest.unitOrOrganization})`, { font: "F3", size: 9 });
  addLine(`Timestamp Dibuat UTC  : ${manifest.generatedAtUtc}`, { font: "F3", size: 9 });
  addLine(`Timestamp Dibuat WIB  : ${manifest.generatedAtWib}`, { font: "F3", size: 9, gapAfter: 4 });

  if (manifest.executiveSummary.trim()) {
    addSectionTitle("02. RINGKASAN EKSEKUTIF & TEMUAN UTAMA");
    addLine(manifest.executiveSummary.trim(), { font: "F1", size: 9.5, gapAfter: 4 });
  }

  // Cryptographic Seals
  addSectionTitle("03. SEGEL KRIPTOGRAFI CHAIN OF CUSTODY (SHA-256)");
  addLine(`Master Dossier Seal   : ${manifest.digests.masterSealSha256}`, { font: "F3", size: 8.2 });
  addLine(`Entities Graph Digest : ${manifest.digests.entitiesSha256}`, { font: "F3", size: 8.2 });
  addLine(`Geospatial Digest     : ${manifest.digests.geospatialSha256}`, { font: "F3", size: 8.2 });
  addLine(`Timeline Digest       : ${manifest.digests.timelineSha256}`, { font: "F3", size: 8.2, gapAfter: 4 });

  // Summary Counts
  addSectionTitle("04. INVENTARIS ENTITAS TERKORELASI");
  addLine(
    `Total Node: ${manifest.counts.nodes} | Total Relasi: ${manifest.counts.edges} | Titik Geospasial: ${manifest.counts.locations} | Event Kronologi: ${manifest.counts.timelineEvents}`,
    { font: "F3", size: 9, gapAfter: 4 }
  );

  for (const node of manifest.evidence.nodes.slice(0, 80)) {
    addLine(`[${node.type.toUpperCase()}] ${node.label}${node.sublabel ? ` -- ${node.sublabel}` : ""} (Sumber: ${node.source})`, {
      font: "F3",
      size: 8.2,
      indent: 8
    });
  }
  if (manifest.evidence.nodes.length > 80) {
    addLine(`... (${manifest.evidence.nodes.length - 80} node tambahan tercatat pada arsip JSON CoC terlampir)`, {
      font: "F1",
      size: 8.5,
      indent: 8
    });
  }

  if (manifest.evidence.edges.length > 0) {
    addSectionTitle("05. MATRIKS RELASI ANTAR-ENTITAS");
    for (const edge of manifest.evidence.edges.slice(0, 60)) {
      addLine(`${edge.source}  --[${edge.relation} (${edge.confidence}%)]-->  ${edge.target}`, {
        font: "F3",
        size: 8,
        indent: 8
      });
    }
  }

  if (manifest.evidence.locations.length > 0) {
    addSectionTitle("06. LOG KOORDINAT GEOSPASIAL");
    for (const loc of manifest.evidence.locations) {
      addLine(
        `${loc.label} | Lat: ${loc.lat.toFixed(6)}, Lon: ${loc.lon.toFixed(6)} | Kategori: ${loc.category.toUpperCase()} | Sumber: ${loc.source}`,
        { font: "F3", size: 8.2, indent: 8 }
      );
    }
  }

  if (manifest.evidence.timeline.length > 0) {
    addSectionTitle("07. REKONSTRUKSI KRONOLOGI KEJADIAN");
    for (const ev of manifest.evidence.timeline.slice(0, 80)) {
      addLine(`${ev.timestamp} [${ev.category.toUpperCase()}] ${ev.title} -- ${ev.detail} (${ev.source})`, {
        font: "F3",
        size: 8.1,
        indent: 8
      });
    }
  }

  // Build PDF Objects (Catalog, Pages, Fonts, Page + Content stream pairs)
  const objects: string[] = [];
  const totalPages = pages.length;

  // Object 1: Catalog (placeholder kids count filled later)
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  // Object 2: Pages
  const pageObjIds: number[] = [];
  for (let p = 0; p < totalPages; p++) {
    pageObjIds.push(6 + p * 2);
  }
  objects.push(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${totalPages} >>`);
  // Object 3,4,5: Standard Type1 Fonts
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");

  for (let p = 0; p < totalPages; p++) {
    const cmds = pages[p];
    const contentObjId = 6 + p * 2 + 1;

    const streamLines: string[] = [];
    // Top rule line
    streamLines.push("0.75 0.1 0.1 RG 1 w 42 812 m 553 812 l S");
    // Footer rule & page metadata
    streamLines.push("0.65 0.65 0.65 RG 0.5 w 42 36 m 553 36 l S");
    streamLines.push("BT /F3 7.5 Tf 0.35 0.35 0.35 rg");
    streamLines.push(`1 0 0 1 42 24 Tm (${toPdfSafeAscii(`CASE: ${manifest.caseId} | SHA-256: ${manifest.digests.masterSealSha256.slice(0, 24)}...`)}) Tj`);
    streamLines.push(`1 0 0 1 465 24 Tm (${toPdfSafeAscii(`Halaman ${p + 1} / ${totalPages}`)}) Tj ET`);

    for (const cmd of cmds) {
      const [r, g, b] = cmd.colorRgb || [0.08, 0.08, 0.08];
      streamLines.push(`BT /${cmd.font} ${cmd.size.toFixed(1)} Tf ${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg`);
      streamLines.push(`1 0 0 1 ${cmd.x.toFixed(2)} ${cmd.y.toFixed(2)} Tm (${toPdfSafeAscii(cmd.text)}) Tj ET`);
    }

    const streamBody = streamLines.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>`);
    objects.push(`<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream`);
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}
