import fs from "fs";
import path from "path";
import https from "https";

const ROOT = process.cwd();
const DB_DIR = path.join(ROOT, "public", "assets", "db");
const OCR_DIR = path.join(ROOT, "public", "assets", "ocr");

const DOWNLOAD_TARGETS = [
  {
    name: "GeoLite2 City IPv4 MMDB",
    dest: path.join(DB_DIR, "geolite2-city-ipv4.mmdb"),
    minBytes: 10_000_000,
    urls: [
      "https://cdn.jsdelivr.net/npm/@ip-location-db/geolite2-city-mmdb/geolite2-city-ipv4.mmdb",
      "https://unpkg.com/@ip-location-db/geolite2-city-mmdb/geolite2-city-ipv4.mmdb"
    ]
  },
  {
    name: "GeoLite2 City IPv6 MMDB",
    dest: path.join(DB_DIR, "geolite2-city-ipv6.mmdb"),
    minBytes: 5_000_000,
    urls: [
      "https://cdn.jsdelivr.net/npm/@ip-location-db/geolite2-city-mmdb/geolite2-city-ipv6.mmdb",
      "https://unpkg.com/@ip-location-db/geolite2-city-mmdb/geolite2-city-ipv6.mmdb"
    ]
  },
  {
    name: "GeoLite2 ASN MMDB",
    dest: path.join(DB_DIR, "asn.mmdb"),
    minBytes: 3_000_000,
    urls: [
      "https://cdn.jsdelivr.net/npm/@ip-location-db/asn-mmdb/asn.mmdb",
      "https://unpkg.com/@ip-location-db/asn-mmdb/asn.mmdb"
    ]
  },
  {
    name: "Tesseract Indonesian Language Data",
    dest: path.join(OCR_DIR, "ind.traineddata.gz"),
    minBytes: 300_000,
    urls: [
      "https://tessdata.projectnaptha.com/4.0.0_fast/ind.traineddata.gz",
      "https://cdn.jsdelivr.net/npm/@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz"
    ]
  },
  {
    name: "Tesseract English Language Data",
    dest: path.join(OCR_DIR, "eng.traineddata.gz"),
    minBytes: 1_000_000,
    urls: [
      "https://tessdata.projectnaptha.com/4.0.0_fast/eng.traineddata.gz",
      "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"
    ]
  }
];

const LOCAL_OCR_COPIES = [
  {
    src: path.join(ROOT, "node_modules", "tesseract.js", "dist", "worker.min.js"),
    dest: path.join(OCR_DIR, "worker.min.js")
  },
  {
    src: path.join(ROOT, "node_modules", "tesseract.js-core", "tesseract-core-lstm.wasm.js"),
    dest: path.join(OCR_DIR, "tesseract-core-lstm.wasm.js")
  },
  {
    src: path.join(ROOT, "node_modules", "tesseract.js-core", "tesseract-core-simd-lstm.wasm.js"),
    dest: path.join(OCR_DIR, "tesseract-core-simd-lstm.wasm.js")
  },
  {
    src: path.join(ROOT, "node_modules", "tesseract.js-core", "tesseract-core-relaxedsimd-lstm.wasm.js"),
    dest: path.join(OCR_DIR, "tesseract-core-relaxedsimd-lstm.wasm.js")
  }
];

function downloadFile(url, dest, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const tmpDest = `${dest}.tmp`;
    const req = https.get(url, { timeout: 120_000 }, (res) => {
      if (
        res.statusCode &&
        res.statusCode >= 300 &&
        res.statusCode < 400 &&
        res.headers.location &&
        redirectsLeft > 0
      ) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        downloadFile(nextUrl, dest, redirectsLeft - 1).then(resolve, reject);
        return;
      }

      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }

      const fileStream = fs.createWriteStream(tmpDest);
      res.pipe(fileStream);
      fileStream.on("finish", () => {
        fileStream.close(() => {
          fs.renameSync(tmpDest, dest);
          resolve();
        });
      });
      fileStream.on("error", (err) => {
        try {
          fs.unlinkSync(tmpDest);
        } catch {
          // ignore cleanup failure
        }
        reject(err);
      });
    });

    req.on("timeout", () => {
      req.destroy(new Error(`Timeout downloading ${url}`));
    });
    req.on("error", (err) => {
      try {
        fs.unlinkSync(tmpDest);
      } catch {
        // ignore cleanup failure
      }
      reject(err);
    });
  });
}

async function ensureDownloaded(target) {
  if (fs.existsSync(target.dest)) {
    const stat = fs.statSync(target.dest);
    if (stat.size >= target.minBytes) {
      console.log(`[OK] ${target.name} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
      return;
    }
  }

  let lastErr = null;
  for (const url of target.urls) {
    try {
      console.log(`[DL] Downloading ${target.name} from ${url} ...`);
      await downloadFile(url, target.dest);
      const stat = fs.statSync(target.dest);
      if (stat.size < target.minBytes) {
        throw new Error(`File too small (${stat.size} bytes < ${target.minBytes})`);
      }
      console.log(`[OK] ${target.name} ready (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
      return;
    } catch (err) {
      lastErr = err;
      console.warn(`[WARN] Failed ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    `Failed to prepare ${target.name}: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`
  );
}

async function main() {
  fs.mkdirSync(DB_DIR, { recursive: true });
  fs.mkdirSync(OCR_DIR, { recursive: true });

  for (const copyItem of LOCAL_OCR_COPIES) {
    if (!fs.existsSync(copyItem.src)) {
      throw new Error(`Missing OCR dependency file: ${copyItem.src}`);
    }
    fs.copyFileSync(copyItem.src, copyItem.dest);
    const stat = fs.statSync(copyItem.dest);
    console.log(`[OK] Copied ${path.basename(copyItem.dest)} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
  }

  for (const target of DOWNLOAD_TARGETS) {
    await ensureDownloaded(target);
  }
}

main().catch((err) => {
  console.error("[FATAL]", err);
  process.exit(1);
});
