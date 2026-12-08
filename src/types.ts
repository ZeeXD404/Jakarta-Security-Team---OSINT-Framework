export type UsernameProofLevel =
  | "API_CONFIRMED"
  | "MARKER_VERIFIED"
  | "HTML_MATCH"
  | "STATUS_STRICT"
  | "LOGIN_WALL"
  | "NOT_FOUND";

export interface ProfilePivotData {
  emails: string[];
  urls: string[];
  handles: string[];
  realName?: string;
  location?: string;
}

export interface UsernameScanOptions {
  mode?: "standard" | "deep";
  categories?: string[];
}

export interface UsernameScanResult {
  name: string;
  url: string;
  exists: boolean;
  matchedHandle?: string;
  blocked?: boolean;
  note?: string;
  category?: string;
  status?: number;
  latencyMs?: number;
  title?: string;
  bio?: string;
  avatar?: string;
  confidence?: number;
  proofLevel?: UsernameProofLevel;
  pivots?: ProfilePivotData;
}

export interface IPBlacklistEntry {
  provider: string;
  listed: boolean;
}

export interface IPPortEntry {
  port: number;
  service: string;
  open: boolean;
}

export interface CensysHostService {
  port: number;
  protocol: string;
  transport: string;
  software?: string[];
  certNames?: string[];
  tlsVersion?: string;
  bannerPreview?: string;
}

export interface CensysHostIntel {
  source: "Censys Platform v3";
  bgpPrefix?: string;
  serviceCount: number;
  services: CensysHostService[];
  reverseDnsNames: string[];
  forwardDnsNames: string[];
  whoisNetName?: string;
  whoisCidrs?: string[];
  abuseEmails: string[];
}

export interface IPInfo {
  ip: string;
  city: string;
  region: string;
  country_name: string;
  country_code?: string;
  continent?: string;
  latitude: number | null;
  longitude: number | null;
  org: string;
  isp?: string;
  asn?: string;
  asname?: string;
  timezone: string;
  postal?: string;
  is_public?: boolean;
  is_proxy?: boolean;
  is_hosting?: boolean;
  is_mobile?: boolean;
  is_tor?: boolean;
  cloud_provider?: string | null;
  geo_source?: string;
  reverse_dns?: string[];
  blacklists?: IPBlacklistEntry[];
  open_ports?: IPPortEntry[];
  censys?: CensysHostIntel | null;
  [key: string]: any;
}

export interface DNSRecord {
  type: string;
  value?: string;
  address?: string;
  exchange?: string;
  priority?: number;
  [key: string]: any;
}

export interface WhoisResult {
  [key: string]: any;
}

export interface DomainIntelResult {
  domain: string;
  resolvedIp: string;
  resolvedIpInfo?: {
    country_code?: string;
    country_name?: string;
    city?: string;
    asn?: string;
    org?: string;
    cloud_provider?: string | null;
    is_tor?: boolean;
  } | null;
  ssl: {
    subject: string;
    issuer: string;
    validFrom: string | null;
    validTo: string | null;
    daysRemaining: number | null;
    authorized: boolean;
    protocol: string | null;
    cipher: string | null;
    serialNumber: string | null;
    sans: string[];
  } | null;
  http: {
    statusCode: number;
    finalUrl: string;
    server: string | null;
    poweredBy: string | null;
    securityScore: number;
    securityHeaders: {
      key: string;
      label: string;
      present: boolean;
      value: string | null;
    }[];
  } | null;
  subdomains: string[];
  robotsDisallow: string[];
  sitemaps: string[];
  securityTxt: string | null;
}

export interface EmailPlatformProbe {
  id: string;
  platform: string;
  category: "Google" | "Messaging" | "Developer" | "Security" | "Lifestyle" | "Identity" | "Reputation";
  status: "found" | "not_found" | "rate_limited" | "error";
  detail: string;
  url?: string;
  avatar?: string;
  createdAt?: string;
  metadata?: Record<string, string>;
}

export interface PgpKeyRecord {
  source: "Ubuntu Keyserver" | "OpenPGP.org" | "ProtonMail Keyserver";
  keyId: string;
  fingerprint: string;
  algorithm?: string;
  createdAt?: string;
  expiresAt?: string;
  revoked?: boolean;
  uids: string[];
  emailsFound: string[];
}

export interface InfostealerRecord {
  stealerFamily: string;
  dateCompromised: string;
  computerName?: string;
  operatingSystem?: string;
  ip?: string;
  malwarePath?: string;
  antiviruses?: string[];
  topLogins?: string[];
  topPasswords?: string[];
}

export interface GoogleCalendarEventSummary {
  summary: string;
  start: string;
  end?: string;
  location?: string;
  organizer?: string;
}

export interface GoogleMapsContribSummary {
  checked: boolean;
  found: boolean;
  rateLimited?: boolean;
  profileUrl: string;
  name?: string | null;
  avatarUrl?: string | null;
  localGuideLevel?: string | null;
  reviewsCount?: number | null;
  photosCount?: number | null;
  points?: number | null;
  places?: string[];
}

export interface YouTubeChannelProbeSummary {
  checked: boolean;
  found: boolean;
  channelId?: string | null;
  title?: string | null;
  handle?: string | null;
  url?: string | null;
  avatarUrl?: string | null;
  subscribers?: string | null;
  description?: string | null;
}

export interface BloggerProfileSummary {
  checked: boolean;
  found: boolean;
  url: string;
  name?: string | null;
  location?: string | null;
  bio?: string | null;
  blogs?: { title: string; url: string }[];
}

export interface GoogleGaiaIntelResult {
  query: string;
  queryType: "email" | "gaia_id";
  gaiaId: string | null;
  email: string | null;
  isGoogleHosted?: boolean;
  providerLabel?: string;
  publicCalendarFound: boolean;
  calendarName?: string | null;
  calendarTimezone?: string | null;
  calendarEvents: GoogleCalendarEventSummary[];
  gravatarMatch?: {
    displayName?: string;
    preferredUsername?: string;
    thumbnailUrl?: string;
    profileUrl?: string;
  } | null;
  resolvedProfile?: {
    displayName?: string | null;
    avatarUrl?: string | null;
    location?: string | null;
    bio?: string | null;
    aliases?: string[];
  } | null;
  youtubeChannel?: YouTubeChannelProbeSummary | null;
  googleMapsContrib?: GoogleMapsContribSummary | null;
  bloggerProfile?: BloggerProfileSummary | null;
  platformHits?: EmailPlatformProbe[];
  breaches?: string[];
  infostealerCount?: number;
  pgpLinkedNames: string[];
  pgpLinkedEmails: string[];
  waybackSnapshots: {
    targetUrl: string;
    label: string;
    snapshotsCount: number;
    firstTimestamp?: string;
    lastTimestamp?: string;
    archiveUrl?: string;
  }[];
  pivotLinks: {
    label: string;
    description: string;
    url: string;
    category: "Maps" | "Calendar" | "Profile" | "Search";
  }[];
}

export interface EmailIntelResult {
  email?: string;
  localPart?: string;
  canonicalEmail?: string;
  hashes?: {
    md5: string;
    sha1: string;
    sha256: string;
  };
  breaches: string[];
  breachDetails?: {
    name: string;
    domain: string;
    date: string;
    records: number;
    dataClasses: string;
    industry: string;
    passwordRisk: string;
    details: string;
  }[];
  riskScore?: number | null;
  riskLabel?: string | null;
  gravatar?: any;
  libravatarUrl?: string | null;
  githubProfile?: {
    login: string;
    name?: string;
    avatarUrl?: string;
    profileUrl?: string;
    createdAt?: string;
    location?: string;
    bio?: string;
    commitAuthors?: { name: string; repo: string; date?: string }[];
  } | null;
  gitlabProfile?: {
    id: number;
    username: string;
    name: string;
    state: string;
    avatarUrl?: string;
    profileUrl?: string;
  } | null;
  duolingoProfile?: {
    username: string;
    name?: string;
    id?: number;
    creationDate?: string;
    streak?: number;
    learningLanguage?: string;
    avatarUrl?: string;
  } | null;
  microsoftAuth?: {
    checked: boolean;
    exists: boolean;
    accountType?: "Personal" | "Managed/EntraID" | "Federated" | "Unknown";
    federationBrand?: string;
  } | null;
  protonKeyInfo?: {
    found: boolean;
    fingerprint?: string;
    createdAt?: string;
    keyBits?: string;
  } | null;
  emailRep?: {
    reputation: string;
    suspicious: boolean;
    references: number;
    blacklisted: boolean;
    maliciousActivity: boolean;
    credentialsLeaked: boolean;
    dataBreach: boolean;
    domainExists: boolean;
    domainReputation: string;
    firstSeen?: string;
    lastSeen?: string;
    profiles: string[];
  } | null;
  infostealerIntel?: {
    checked: boolean;
    compromised: boolean;
    totalLogs: number;
    logs: InfostealerRecord[];
  } | null;
  pgpKeyFound?: boolean;
  pgpKeys?: PgpKeyRecord[];
  accountChecks?: EmailPlatformProbe[];
  googleEcosystem?: GoogleGaiaIntelResult | null;
  derivedHandles?: string[];
  validation?: {
    domain: string;
    hasMx: boolean;
    mxRecords: string[];
    isDisposable: boolean;
    provider: string;
    spf?: string | null;
    dmarc?: string | null;
    dmarcPolicy?: string | null;
    hasMtaSts?: boolean;
  };
}

export type IntelNodeType =
  | "email"
  | "username"
  | "phone"
  | "ip"
  | "domain"
  | "gaia"
  | "pgp"
  | "wallet"
  | "breach"
  | "location"
  | "platform";

export interface IntelNode {
  id: string;
  type: IntelNodeType;
  label: string;
  sublabel?: string;
  source: string;
  verified: boolean;
  x: number;
  y: number;
  pinned?: boolean;
  url?: string;
  meta?: Record<string, string>;
}

export interface IntelEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
  confidence: number;
}

export interface GeoLocationPoint {
  id: string;
  label: string;
  category: "ip" | "exif" | "profile" | "calendar" | "manual";
  lat: number;
  lon: number;
  city?: string;
  country?: string;
  timestamp?: string;
  source: string;
  detail?: string;
}

export interface TimelineEventItem {
  id: string;
  timestamp: string;
  sortMs: number;
  precision: "exact" | "day" | "month" | "year";
  category: "creation" | "breach" | "activity" | "geolocation" | "metadata" | "stealer";
  title: string;
  detail: string;
  source: string;
  entityLabel?: string;
  url?: string;
}

export interface GitHubCommitLeak {
  email: string;
  authorName: string;
  repo: string;
  isNoReply: boolean;
}

export interface SocialKeybaseProof {
  proofType: string;
  nametag: string;
  serviceUrl?: string;
  humanUrl?: string;
}

export interface SocialWaybackRecord {
  platform: string;
  targetUrl: string;
  snapshotsCount: number;
  firstTimestamp?: string;
  lastTimestamp?: string;
  archiveUrl?: string;
}

export interface SocialBehavioralProfile {
  combinedHourlyUtc: number[];
  sampleCount: number;
  peakWindowUtc: string | null;
  estimatedTimezone: string | null;
  confidenceNote: string;
  discoveredEmails: string[];
  discoveredDomains: string[];
  discoveredAliases: string[];
  crossLinks: {
    source: string;
    targetType: string;
    targetValue: string;
    url?: string;
    verified: boolean;
  }[];
}

export interface SocialIntelResult {
  username: string;
  github: {
    login: string;
    name?: string;
    bio?: string;
    location?: string;
    company?: string;
    blog?: string;
    twitterUsername?: string;
    followers: number;
    following: number;
    publicRepos: number;
    createdAt: string;
    avatar?: string;
    url?: string;
    repos: {
      name: string;
      url?: string;
      description?: string;
      stars: number;
      language?: string;
      updatedAt: string;
    }[];
    orgs?: { login: string; avatar?: string; url: string }[];
    sshKeysCount?: number;
    gpgKeysCount?: number;
    leakedCommitEmails?: GitHubCommitLeak[];
    hourlyUtc?: number[];
    recentEventCount?: number;
  } | null;
  reddit: {
    name: string;
    totalKarma: number;
    createdUtc: number;
    avatar?: string;
    url: string;
    recentComments: {
      subreddit: string;
      body: string;
      score: number;
      permalink?: string;
      createdUtc?: number;
    }[];
    topSubreddits?: { name: string; count: number }[];
    hourlyUtc?: number[];
  } | null;
  hackerNews: {
    id: string;
    karma: number;
    created: number;
    about?: string | null;
    url: string;
  } | null;
  telegram: {
    title: string;
    description: string;
    url: string;
    avatar?: string;
  } | null;
  keybase?: {
    username: string;
    fullName?: string;
    bio?: string;
    location?: string;
    avatar?: string;
    url: string;
    proofs: SocialKeybaseProof[];
    pgpFingerprints: string[];
    btcAddresses: string[];
  } | null;
  gitlab?: {
    id: number;
    username: string;
    name: string;
    state: string;
    avatar?: string;
    url: string;
    bio?: string;
    location?: string;
    organization?: string;
  } | null;
  devto?: {
    username: string;
    name: string;
    summary?: string;
    avatar?: string;
    url: string;
    githubUsername?: string;
    twitterUsername?: string;
    websiteUrl?: string;
    joinedAt?: string;
    articles: { title: string; url: string; publishedAt: string; reactions: number }[];
  } | null;
  linktree?: {
    username: string;
    title?: string;
    description?: string;
    avatar?: string;
    url: string;
    links: { title: string; url: string }[];
  } | null;
  mastodon?: {
    acct: string;
    displayName: string;
    url: string;
    note?: string;
    avatar?: string;
    followersCount: number;
    statusesCount: number;
    fields: { name: string; valueUrl?: string; verifiedAt?: string | null }[];
  } | null;
  wayback?: SocialWaybackRecord[];
  behavioralProfile?: SocialBehavioralProfile;
  sourcesStatus?: { source: string; status: "ok" | "rate_limited" | "blocked"; detail?: string }[];
}

export interface DomainReconResult {
  domain: string;
  resolvedIp: string;
  probes: {
    path: string;
    label: string;
    status: number;
    accessible: boolean;
    confirmedExposed: boolean;
  }[];
}

export interface NikRegionResult {
  provCode: string;
  cityCode: string;
  distCode: string;
  provName: string | null;
  cityName: string | null;
  distName: string | null;
  villages?: string[];
  source: string;
}

export interface UrlInspectResult {
  inputUrl: string;
  finalUrl: string;
  finalHost: string;
  registrableDomain?: string | null;
  resolvedIp: string | null;
  redirectCount: number;
  hops: {
    step: number;
    url: string;
    host: string;
    resolvedIp: string | null;
    status: number;
    server: string | null;
    location: string | null;
  }[];
  tls: {
    issuer: string;
    subject: string;
    validFrom: string | null;
    validTo: string | null;
    daysRemaining: number | null;
    authorized: boolean;
  } | null;
  page: {
    title: string | null;
    description: string | null;
    formCount: number;
    hasPasswordForm: boolean;
    externalScripts: string[];
  };
  riskScore: number;
  riskLevel: string;
  findings: {
    severity: "TINGGI" | "SEDANG" | "RENDAH";
    label: string;
    detail: string;
  }[];
  blockedReason: string | null;
}

export interface CryptoWalletResult {
  chain: "BTC" | "ETH" | "TRX" | "SOL";
  network: string;
  address: string;
  walletType: string;
  ensName?: string | null;
  balance: string;
  totalReceived: string | null;
  totalSent: string | null;
  txCount: number;
  tokens: {
    symbol: string;
    name: string;
    balance: string;
  }[];
  recentTxs: {
    hash: string;
    timestamp: string | null;
    confirmed: boolean;
    direction: string;
    amount: string;
    explorerUrl: string;
  }[];
  explorerUrl: string;
}

export interface PwnedRangeResult {
  prefix: string;
  rangeText: string;
}

export type BurnerProvider = "mail.tm" | "mail.gw" | "guerrillamail";

export interface BurnerDomain {
  id: string;
  domain: string;
  isActive: boolean;
  provider?: BurnerProvider;
}

export interface BurnerMailboxSession {
  accountId: string;
  address: string;
  password: string;
  token: string;
  provider?: BurnerProvider;
  createdAt: string;
}

export interface BurnerMessageSummary {
  id: string;
  fromAddress: string;
  fromName: string;
  subject: string;
  intro: string;
  seen: boolean;
  hasAttachments: boolean;
  createdAt: string;
}

export interface BurnerMessageDetail {
  id: string;
  fromAddress: string;
  fromName: string;
  toAddress: string;
  subject: string;
  text: string;
  createdAt: string;
  detectedCodes: string[];
}

export interface OpsecChecklistState {
  dedicatedBrowserProfile: boolean;
  vpnExitMatchedRegion: boolean;
  timezoneAligned: boolean;
  localeKeyboardAligned: boolean;
  activeHoursDisciplined: boolean;
  avatarMetadataStripped: boolean;
  avatarHashShifted: boolean;
  uniqueEmailIsolated: boolean;
  uniquePasswordStored: boolean;
  totp2faEnabled: boolean;
  zeroCrossPosting: boolean;
  noPersonalRecoveryLinks: boolean;
}

export interface SockPuppetPersona {
  id: string;
  codename: string;
  fullName: string;
  firstName: string;
  lastName: string;
  gender: "Pria" | "Wanita";
  age: number;
  birthDate: string;
  regionLabel: string;
  country: string;
  city: string;
  postalArea: string;
  timezone: string;
  utcOffset: string;
  locale: string;
  keyboardLayout: string;
  activeWindow: string;
  suggestedUserAgent: string;
  profession: string;
  workplaceContext: string;
  interests: string[];
  toneStyle: string;
  bio: string;
  backstoryNote: string;
  usernameCandidates: string[];
  burnerEmail?: string;
  burnerPassword?: string;
  vaultPassword?: string;
  totpSecret?: string;
  assignedPlatforms: string[];
  opsecChecklist: OpsecChecklistState;
  createdAt: string;
}

export interface DiscoveredPdfDoc {
  title: string;
  url: string;
  source: string;
  sizeBytes?: number;
  pageCount?: number;
  author?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  emails: string[];
  phones: string[];
  handles: string[];
  textPreview?: string;
  verifiedPdf: boolean;
}

export interface WebDossierHit {
  title: string;
  url: string;
  source: string;
  type: "web" | "pdf" | "profile";
  snippet?: string;
  publishedAt?: string;
  crawled: boolean;
  emails: string[];
  phones: string[];
  handles: string[];
  pdfLinks: string[];
}

export interface WebDossierResult {
  target: string;
  hits: WebDossierHit[];
  discoveredPdfs: DiscoveredPdfDoc[];
  extractedIntel: {
    emails: string[];
    phones: string[];
    handles: string[];
    domains: string[];
  };
  sourcesQueried: { name: string; count: number; status: "ok" | "error" }[];
}

export interface TelegramBotUpdateEntry {
  updateId: number;
  chatId: string;
  chatType: string;
  chatTitle?: string;
  chatUsername?: string;
  fromId?: string;
  fromUsername?: string;
  fromName?: string;
  dateIso?: string;
  textPreview?: string;
}

export interface TelegramForensicsResult {
  query: string;
  inputType: "bot_token" | "numeric_id" | "invite_link" | "handle";
  status: "found" | "not_found" | "invalid" | "error";
  botTokenMasked?: string;
  botInfo?: {
    id: number;
    isBot: boolean;
    firstName: string;
    username: string;
    canJoinGroups?: boolean;
    canReadAllGroupMessages?: boolean;
    supportsInlineQueries?: boolean;
  } | null;
  webhookInfo?: {
    url: string;
    hasCustomCertificate: boolean;
    pendingUpdateCount: number;
    ipAddress?: string;
    lastErrorDate?: string;
    lastErrorMessage?: string;
    maxConnections?: number;
  } | null;
  recentUpdates?: TelegramBotUpdateEntry[];
  numericIdAnalysis?: {
    id: string;
    bitWidth: "32-bit Legacy" | "64-bit Modern";
    estimatedPeriod: string;
    estimatedYearRange: string;
    notes: string;
    deepLinks: { label: string; url: string }[];
  } | null;
  publicProfile?: {
    title: string;
    extra?: string;
    description?: string;
    avatarUrl?: string;
    entityKind: "user" | "channel" | "group" | "bot" | "invite";
    memberCountText?: string;
    verified?: boolean;
    url: string;
    inviteValid?: boolean;
    extractedEmails: string[];
    extractedUrls: string[];
    extractedHandles: string[];
    recentPosts?: {
      dateIso?: string;
      text: string;
      views?: string;
    }[];
  } | null;
  errorDetail?: string;
}

export interface GitHubDeepCommitRecord {
  sha: string;
  repo: string;
  authorName: string;
  authorEmail: string;
  committerEmail?: string;
  date?: string;
  message: string;
  isNoReply: boolean;
  githubIdHint?: string;
  url: string;
}

export interface DeepLifestyleProbeResult {
  query: string;
  queryType: "username" | "email" | "hash";
  githubLeaks: {
    status: "found" | "not_found" | "rate_limited" | "error";
    login?: string;
    name?: string;
    avatarUrl?: string;
    profileUrl?: string;
    createdAt?: string;
    location?: string;
    publicRepos?: number;
    followers?: number;
    sshKeysCount?: number;
    gpgKeysCount?: number;
    uniqueEmails: string[];
    commits: GitHubDeepCommitRecord[];
    note?: string;
  };
  gravatar: {
    status: "found" | "not_found" | "error";
    md5: string;
    sha256: string;
    displayName?: string;
    preferredUsername?: string;
    aboutMe?: string;
    currentLocation?: string;
    thumbnailUrl?: string;
    profileUrl?: string;
    accounts: { shortname: string; display: string; url: string; verified?: boolean }[];
    urls: { title: string; value: string }[];
  };
  spotify: {
    status: "found" | "not_found" | "rate_limited" | "error";
    username?: string;
    displayName?: string;
    profileUrl?: string;
    avatarUrl?: string;
    followersText?: string;
    playlists: { id: string; title: string; url: string; thumbnailUrl?: string }[];
    note?: string;
  };
  duolingo: {
    status: "found" | "not_found" | "rate_limited" | "error";
    id?: number;
    username?: string;
    name?: string;
    creationDate?: string;
    streak?: number;
    longestStreak?: number;
    totalXp?: number;
    learningLanguage?: string;
    avatarUrl?: string;
    bio?: string;
    hasPlus?: boolean;
    courses: { title: string; xp: number; crowns?: number }[];
    note?: string;
  };
}

export interface BatchEnrichItem {
  id: string;
  target: string;
  kind: "email" | "username" | "ip";
  status: "queued" | "running" | "done" | "error";
  latencyMs?: number;
  summary: string;
  highlights: string[];
  errorMessage?: string;
  rawEmailIntel?: EmailIntelResult;
  rawSocialIntel?: SocialIntelResult;
  rawUsernameHits?: UsernameScanResult[];
  rawIpInfo?: IPInfo;
}

export interface EvidentiaryReportManifest {
  schemaVersion: "JST-COC-1.0";
  caseId: string;
  caseTitle: string;
  investigatorName: string;
  unitOrOrganization: string;
  classification: "RAHASIA" | "TERBATAS" | "INTERNAL AUDIT" | "PUBLIK";
  executiveSummary: string;
  generatedAtUtc: string;
  generatedAtWib: string;
  counts: {
    nodes: number;
    edges: number;
    locations: number;
    timelineEvents: number;
  };
  digests: {
    entitiesSha256: string;
    geospatialSha256: string;
    timelineSha256: string;
    masterSealSha256: string;
  };
  evidence: {
    nodes: IntelNode[];
    edges: IntelEdge[];
    locations: GeoLocationPoint[];
    timeline: TimelineEventItem[];
  };
}
