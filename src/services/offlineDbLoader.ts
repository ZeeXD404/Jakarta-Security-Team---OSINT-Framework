import { MmdbReader, ipToBytes } from "../shared/mmdbReader";
import { IpIntelLists, lookupOfflineIp, OfflineIpMatch } from "../shared/ipIntelligenceDb";

export interface KemendagriDataset {
  p: Record<string, string>;
  r: Record<string, string>;
  d: Record<string, string>;
  v?: Record<string, string[]>;
}

export interface UrlIntelDataset {
  updatedAt?: string;
  maliciousSet: Set<string>;
  shortenersSet: Set<string>;
  trackersSet: Set<string>;
}

export interface CryptoLabelInfo {
  name: string;
  category: string;
  risk: "HIGH" | "MEDIUM" | "INFO";
}

export interface CryptoIntelDataset {
  bip39Words: string[];
  bip39Set: Set<string>;
  knownLabels: Record<string, CryptoLabelInfo>;
  knownLabelsLower: Record<string, CryptoLabelInfo>;
  evmSelectors: Record<string, string>;
}

let cityV4Promise: Promise<MmdbReader | null> | null = null;
let cityV6Promise: Promise<MmdbReader | null> | null = null;
let asnPromise: Promise<MmdbReader | null> | null = null;
let ipListsPromise: Promise<{ lists: IpIntelLists; torSet: Set<string> } | null> | null = null;
let kemendagriPromise: Promise<KemendagriDataset | null> | null = null;
let subdomainsPromise: Promise<string[] | null> | null = null;
let passwordsPromise: Promise<string[] | null> | null = null;
let urlIntelPromise: Promise<UrlIntelDataset | null> | null = null;
let cryptoIntelPromise: Promise<CryptoIntelDataset | null> | null = null;

async function fetchUint8Array(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function safeCreateMmdbReader(bytes: Uint8Array | null): MmdbReader | null {
  if (!bytes || bytes.length === 0) return null;
  try {
    return new MmdbReader(bytes);
  } catch {
    return null;
  }
}

export function loadCityV4Mmdb(): Promise<MmdbReader | null> {
  if (!cityV4Promise) {
    cityV4Promise = fetchUint8Array("/assets/db/geolite2-city-ipv4.mmdb").then(safeCreateMmdbReader);
  }
  return cityV4Promise;
}

export function loadCityV6Mmdb(): Promise<MmdbReader | null> {
  if (!cityV6Promise) {
    cityV6Promise = fetchUint8Array("/assets/db/geolite2-city-ipv6.mmdb").then(safeCreateMmdbReader);
  }
  return cityV6Promise;
}

export function loadAsnMmdb(): Promise<MmdbReader | null> {
  if (!asnPromise) {
    asnPromise = fetchUint8Array("/assets/db/asn.mmdb").then(safeCreateMmdbReader);
  }
  return asnPromise;
}

export function loadIpIntelLists(): Promise<{ lists: IpIntelLists; torSet: Set<string> } | null> {
  if (!ipListsPromise) {
    ipListsPromise = fetch("/assets/db/ip-intel-lists.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: IpIntelLists | null) => {
        if (!data) return null;
        const torSet = new Set((data.torExits || []).map((x) => x.toLowerCase()));
        return { lists: data, torSet };
      })
      .catch(() => null);
  }
  return ipListsPromise;
}

export async function lookupOfflineIpClient(ip: string): Promise<OfflineIpMatch | null> {
  const parsed = ipToBytes(ip);
  if (!parsed) return null;

  const [cityReader, asnReader, listsBundle] = await Promise.all([
    parsed.version === 4 ? loadCityV4Mmdb() : loadCityV6Mmdb(),
    loadAsnMmdb(),
    loadIpIntelLists()
  ]);

  return lookupOfflineIp(ip, {
    cityV4Reader: parsed.version === 4 ? cityReader : null,
    cityV6Reader: parsed.version === 6 ? cityReader : null,
    asnReader,
    lists: listsBundle?.lists ?? null,
    torSet: listsBundle?.torSet
  });
}

export function loadKemendagriDataset(): Promise<KemendagriDataset | null> {
  if (!kemendagriPromise) {
    kemendagriPromise = fetch("/assets/db/kemendagri-wilayah.json")
      .then((res) => (res.ok ? (res.json() as Promise<KemendagriDataset>) : null))
      .catch(() => null);
  }
  return kemendagriPromise;
}

export function loadSubdomainsWordlist(): Promise<string[] | null> {
  if (!subdomainsPromise) {
    subdomainsPromise = fetch("/assets/db/subdomains-wordlist.json")
      .then((res) => (res.ok ? (res.json() as Promise<string[]>) : null))
      .catch(() => null);
  }
  return subdomainsPromise;
}

export function loadPasswordAuditList(): Promise<string[] | null> {
  if (!passwordsPromise) {
    passwordsPromise = fetch("/assets/db/passwords-audit.txt")
      .then((res) => (res.ok ? res.text() : null))
      .then((text) =>
        text
          ? text
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean)
          : null
      )
      .catch(() => null);
  }
  return passwordsPromise;
}

export function loadUrlIntelDb(): Promise<UrlIntelDataset | null> {
  if (!urlIntelPromise) {
    urlIntelPromise = fetch("/assets/db/url-intel-db.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { updatedAt?: string; maliciousHosts?: string[]; shorteners?: string[]; trackers?: string[] } | null) => {
        if (!data) return null;
        return {
          updatedAt: data.updatedAt,
          maliciousSet: new Set((data.maliciousHosts || []).map((x) => x.toLowerCase())),
          shortenersSet: new Set((data.shorteners || []).map((x) => x.toLowerCase())),
          trackersSet: new Set((data.trackers || []).map((x) => x.toLowerCase()))
        };
      })
      .catch(() => null);
  }
  return urlIntelPromise;
}

export function loadCryptoIntelDb(): Promise<CryptoIntelDataset | null> {
  if (!cryptoIntelPromise) {
    cryptoIntelPromise = fetch("/assets/db/crypto-intel-db.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { bip39Words?: string[]; knownLabels?: Record<string, CryptoLabelInfo>; evmSelectors?: Record<string, string> } | null) => {
        if (!data) return null;
        const bip39Words = data.bip39Words || [];
        const knownLabels = data.knownLabels || {};
        const knownLabelsLower: Record<string, CryptoLabelInfo> = {};
        for (const [k, v] of Object.entries(knownLabels)) {
          knownLabelsLower[k.toLowerCase()] = v;
        }
        return {
          bip39Words,
          bip39Set: new Set(bip39Words),
          knownLabels,
          knownLabelsLower,
          evmSelectors: data.evmSelectors || {}
        };
      })
      .catch(() => null);
  }
  return cryptoIntelPromise;
}
