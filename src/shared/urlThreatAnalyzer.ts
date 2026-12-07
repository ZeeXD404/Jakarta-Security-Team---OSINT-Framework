import psl from "psl";

export interface UrlThreatDbSets {
  maliciousSet: Set<string>;
  shortenersSet: Set<string>;
  trackersSet: Set<string>;
}

export interface UrlThreatFinding {
  severity: "TINGGI" | "SEDANG" | "RENDAH";
  label: string;
  detail: string;
  scoreDelta: number;
}

export function extractRegistrableDomain(host: string): {
  registrableDomain: string | null;
  tld: string | null;
  subdomain: string | null;
} {
  const clean = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!clean || /^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean.includes(":")) {
    return { registrableDomain: null, tld: null, subdomain: null };
  }
  const parsed = psl.parse(clean);
  if (!("domain" in parsed) || parsed.error) {
    return { registrableDomain: null, tld: null, subdomain: null };
  }
  return {
    registrableDomain: parsed.domain || clean,
    tld: parsed.tld || null,
    subdomain: parsed.subdomain || null
  };
}

export function analyzeUrlWithThreatDb(
  finalHost: string,
  hopHosts: string[],
  externalScripts: string[],
  db: UrlThreatDbSets | null
): {
  registrableDomain: string | null;
  findings: UrlThreatFinding[];
} {
  const { registrableDomain } = extractRegistrableDomain(finalHost);
  const findings: UrlThreatFinding[] = [];

  if (!db) {
    return { registrableDomain, findings };
  }

  const hostLower = finalHost.toLowerCase();
  const rootLower = (registrableDomain || hostLower).toLowerCase();

  // Check against 45,000 malicious/phishing hosts (URLHaus + Phishing Army)
  if (db.maliciousSet.has(hostLower) || (rootLower !== hostLower && db.maliciousSet.has(rootLower))) {
    findings.push({
      severity: "TINGGI",
      label: "Terdaftar di Threat DB (Phishing / Malware)",
      detail: `Host ${hostLower} tercatat dalam database offline ancaman aktif (URLHaus / Phishing Army).`,
      scoreDelta: 65
    });
  } else {
    // Check intermediate redirect hops against malicious list
    for (const hopHost of hopHosts) {
      const hh = hopHost.toLowerCase();
      const hopRoot = extractRegistrableDomain(hh).registrableDomain || hh;
      if (db.maliciousSet.has(hh) || db.maliciousSet.has(hopRoot)) {
        findings.push({
          severity: "TINGGI",
          label: "Rantai Redirect Mengandung Host Berbahaya",
          detail: `Salah satu hop redirect (${hh}) tercatat dalam database phishing/malware offline.`,
          scoreDelta: 45
        });
        break;
      }
    }
  }

  // Check if any hop or final host uses a known URL shortener
  const shortenerHit = [hostLower, ...hopHosts.map((h) => h.toLowerCase())].find((h) => {
    const r = extractRegistrableDomain(h).registrableDomain || h;
    return db.shortenersSet.has(h) || db.shortenersSet.has(r);
  });
  if (shortenerHit) {
    findings.push({
      severity: "RENDAH",
      label: `URL Shortener Terdeteksi (${shortenerHit})`,
      detail: "Tautan melewati layanan pemendek URL yang sering digunakan untuk menyamarkan tujuan asli.",
      scoreDelta: 5
    });
  }

  // Check external scripts loaded from known tracking domains
  const trackerHits = externalScripts.filter((s) => {
    const sl = s.toLowerCase();
    const sr = extractRegistrableDomain(sl).registrableDomain || sl;
    return db.trackersSet.has(sl) || db.trackersSet.has(sr);
  });
  if (trackerHits.length > 0) {
    findings.push({
      severity: "RENDAH",
      label: `Pelacak / Analytics Pihak Ketiga (${trackerHits.length})`,
      detail: `Halaman memuat skrip pelacak eksternal: ${trackerHits.slice(0, 4).join(", ")}.`,
      scoreDelta: 5
    });
  }

  return { registrableDomain, findings };
}
