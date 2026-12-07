import { ipToBytes, MmdbReader } from "./mmdbReader";

export interface IpIntelLists {
  updatedAt?: string;
  torExits: string[];
  cloudCidrs: { provider: string; cidr: string }[];
}

export interface OfflineIpMatch {
  ip: string;
  city: string;
  region: string;
  country_code: string;
  country_name: string;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  postal: string;
  asn: string;
  org: string;
  isp: string;
  asname: string;
  is_tor: boolean;
  is_hosting: boolean;
  is_mobile: boolean;
  is_proxy: boolean;
  cloud_provider: string | null;
  geo_source: string;
}

const HOSTING_ASNS = new Set<number>([
  13335, // Cloudflare
  16509, // Amazon AWS
  14618, // Amazon AWS
  15169, // Google
  396982, // Google Cloud
  8075, // Microsoft Azure
  14061, // DigitalOcean
  24940, // Hetzner
  16276, // OVH
  20473, // Vultr / Choopa
  63949, // Akamai / Linode
  20940, // Akamai
  54113, // Fastly
  31898, // Oracle Cloud
  45102, // Alibaba
  37963, // Alibaba
  132203, // Tencent
  9009, // M247
  60068, // Datacamp
  212238, // Datacamp / CDN77
  51167, // Contabo
  12876, // Scaleway
  46562, // Performive
  36352, // ColoCrossing
  398101, // GoDaddy
  26496, // GoDaddy
  197540 // Netcup
]);

const MOBILE_CARRIER_ASNS = new Set<number>([
  23693, // Telkomsel
  24203, // XL Axiata
  4761, // Indosat Ooredoo
  45727, // Indosat Ooredoo Hutchison / Tri
  18004, // Smartfren
  132119, // Smartfren
  701, // Verizon Wireless / ISP
  21928, // T-Mobile USA
  20057, // AT&T Mobility
  22394 // Verizon Wireless
]);

const HOSTING_KEYWORDS =
  /\b(amazon|aws|google\s*cloud|microsoft|azure|cloudflare|digitalocean|hetzner|ovh|vultr|choopa|linode|akamai|fastly|oracle|alibaba|tencent|m247|datacamp|cdn77|contabo|scaleway|leaseweb|hostinger|godaddy|namecheap|hosting|datacenter|vps|colocation|server|cloud|vpn|proxy|tor\s*exit)\b/i;

const MOBILE_KEYWORDS =
  /\b(telkomsel|xl\s*axiata|indosat|hutchison|smartfren|cellular|mobile|wireless|lte|gprs|t-mobile|verizon\s*wireless|vodafone|singtel\s*mobile|maxis|celcom|digi\s*telecommunications)\b/i;

const VPN_PROXY_KEYWORDS = /\b(mullvad|nordvpn|proton|expressvpn|surfshark|private\s*internet|tor\s*exit|vpn|proxy)\b/i;

const regionDisplay =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["id", "en"], { type: "region" })
    : null;

export function countryCodeToName(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!upper || upper.length !== 2) return "";
  try {
    return regionDisplay?.of(upper) || upper;
  } catch {
    return upper;
  }
}

export function ipMatchesCidr(ipBytes: Uint8Array, ipVer: 4 | 6, cidr: string): boolean {
  const slashIdx = cidr.indexOf("/");
  if (slashIdx <= 0) return false;
  const netStr = cidr.slice(0, slashIdx);
  const prefixLen = parseInt(cidr.slice(slashIdx + 1), 10);
  if (!Number.isFinite(prefixLen) || prefixLen < 0) return false;

  const parsedNet = ipToBytes(netStr);
  if (!parsedNet || parsedNet.version !== ipVer) return false;
  const maxBits = ipVer === 4 ? 32 : 128;
  if (prefixLen > maxBits) return false;

  const fullBytes = prefixLen >> 3;
  const remBits = prefixLen & 7;
  for (let i = 0; i < fullBytes; i++) {
    if (ipBytes[i] !== parsedNet.bytes[i]) return false;
  }
  if (remBits > 0) {
    const mask = (0xff << (8 - remBits)) & 0xff;
    if ((ipBytes[fullBytes] & mask) !== (parsedNet.bytes[fullBytes] & mask)) {
      return false;
    }
  }
  return true;
}

export function findMatchingCloudProvider(ip: string, lists: IpIntelLists | null): string | null {
  if (!lists || !lists.cloudCidrs?.length) return null;
  const parsed = ipToBytes(ip);
  if (!parsed) return null;
  for (const item of lists.cloudCidrs) {
    if (ipMatchesCidr(parsed.bytes, parsed.version, item.cidr)) {
      return item.provider;
    }
  }
  return null;
}

export function isTorExitIp(ip: string, lists: IpIntelLists | null, torSet?: Set<string>): boolean {
  const clean = ip.trim().toLowerCase();
  if (torSet) return torSet.has(clean);
  if (!lists?.torExits?.length) return false;
  return lists.torExits.includes(clean);
}

export function lookupOfflineIp(
  ip: string,
  opts: {
    cityV4Reader?: MmdbReader | null;
    cityV6Reader?: MmdbReader | null;
    asnReader?: MmdbReader | null;
    lists?: IpIntelLists | null;
    torSet?: Set<string>;
  }
): OfflineIpMatch | null {
  const parsed = ipToBytes(ip);
  if (!parsed) return null;

  const cityReader = parsed.version === 4 ? opts.cityV4Reader : opts.cityV6Reader;
  const cityRec = cityReader ? cityReader.get<Record<string, any>>(ip) : null;
  const asnRec = opts.asnReader ? opts.asnReader.get<Record<string, any>>(ip) : null;

  const isTor = isTorExitIp(ip, opts.lists ?? null, opts.torSet);
  const cloudProvider = findMatchingCloudProvider(ip, opts.lists ?? null);

  if (!cityRec && !asnRec && !isTor && !cloudProvider) {
    return null;
  }

  const countryCode = String(cityRec?.country_code || "").toUpperCase();
  const countryName = countryCodeToName(countryCode);
  const asnNum = Number(asnRec?.autonomous_system_number || 0);
  const orgName = String(asnRec?.autonomous_system_organization || "");
  const asnTag = asnNum > 0 ? `AS${asnNum}` : "";

  const isMobile = (asnNum > 0 && MOBILE_CARRIER_ASNS.has(asnNum)) || MOBILE_KEYWORDS.test(orgName);
  const isHosting =
    Boolean(cloudProvider) ||
    (asnNum > 0 && HOSTING_ASNS.has(asnNum)) ||
    HOSTING_KEYWORDS.test(orgName);
  const isProxy = isTor || VPN_PROXY_KEYWORDS.test(orgName);

  return {
    ip,
    city: String(cityRec?.city || ""),
    region: String(cityRec?.state1 || cityRec?.state2 || ""),
    country_code: countryCode,
    country_name: countryName,
    latitude: typeof cityRec?.latitude === "number" ? Number(cityRec.latitude.toFixed(5)) : null,
    longitude: typeof cityRec?.longitude === "number" ? Number(cityRec.longitude.toFixed(5)) : null,
    timezone: String(cityRec?.timezone || ""),
    postal: String(cityRec?.postcode || ""),
    asn: asnTag,
    org: orgName || (cloudProvider ? cloudProvider : ""),
    isp: orgName || (cloudProvider ? cloudProvider : ""),
    asname: asnTag && orgName ? `${asnTag} ${orgName}` : orgName || asnTag,
    is_tor: isTor,
    is_hosting: isHosting,
    is_mobile: isMobile,
    is_proxy: isProxy,
    cloud_provider: cloudProvider,
    geo_source: cityRec || asnRec ? "MaxMind GeoLite2 + ASN Offline" : "Offline CIDR / Tor List"
  };
}
