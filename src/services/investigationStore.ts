import {
  BatchEnrichItem,
  CryptoWalletResult,
  DeepLifestyleProbeResult,
  EmailIntelResult,
  GeoLocationPoint,
  GoogleGaiaIntelResult,
  IPInfo,
  IntelEdge,
  IntelNode,
  IntelNodeType,
  SocialIntelResult,
  TelegramForensicsResult,
  TimelineEventItem
} from "../types";

export interface InvestigationState {
  caseTitle: string;
  nodes: IntelNode[];
  edges: IntelEdge[];
  locations: GeoLocationPoint[];
  timeline: TimelineEventItem[];
  lastUpdated: string | null;
}

type Listener = (state: InvestigationState) => void;

const listeners = new Set<Listener>();

let state: InvestigationState = {
  caseTitle: "Investigasi Aktif JSTeam",
  nodes: [],
  edges: [],
  locations: [],
  timeline: [],
  lastUpdated: null
};

function notify() {
  state = { ...state, lastUpdated: new Date().toISOString() };
  for (const fn of listeners) fn(state);
}

export function subscribeInvestigation(fn: Listener): () => void {
  listeners.add(fn);
  fn(state);
  return () => {
    listeners.delete(fn);
  };
}

export function getInvestigationState(): InvestigationState {
  return state;
}

function makeNodeId(type: IntelNodeType, label: string): string {
  return `${type}:${label.trim().toLowerCase()}`;
}

function parseTimestampMs(raw?: string): { sortMs: number; precision: TimelineEventItem["precision"]; valid: boolean } {
  if (!raw) return { sortMs: 0, precision: "year", valid: false };
  const s = raw.trim();
  if (/^\d{8,14}$/.test(s)) {
    const y = s.slice(0, 4);
    const m = s.slice(4, 6) || "01";
    const d = s.slice(6, 8) || "01";
    const hh = s.slice(8, 10) || "00";
    const mm = s.slice(10, 12) || "00";
    const ss = s.slice(12, 14) || "00";
    const ms = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:${ss}Z`);
    if (!Number.isNaN(ms)) return { sortMs: ms, precision: s.length >= 12 ? "exact" : "day", valid: true };
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const precision: TimelineEventItem["precision"] =
      s.includes("T") || s.includes(":") ? "exact" : s.length >= 10 ? "day" : s.length >= 7 ? "month" : "year";
    return { sortMs: parsed, precision, valid: true };
  }
  const ym = s.match(/(\d{4})[-/](\d{2})/);
  if (ym) {
    const ms = Date.parse(`${ym[1]}-${ym[2]}-01T00:00:00Z`);
    if (!Number.isNaN(ms)) return { sortMs: ms, precision: "month", valid: true };
  }
  const yr = s.match(/\b(19\d{2}|20\d{2})\b/);
  if (yr) {
    const ms = Date.parse(`${yr[1]}-01-01T00:00:00Z`);
    if (!Number.isNaN(ms)) return { sortMs: ms, precision: "year", valid: true };
  }
  return { sortMs: 0, precision: "year", valid: false };
}

function nextRadialPos(anchorX: number, anchorY: number, index: number, radius = 190): { x: number; y: number } {
  const angle = (index * 137.5 * Math.PI) / 180;
  const dist = radius + (index % 3) * 45;
  return {
    x: Math.round(anchorX + Math.cos(angle) * dist),
    y: Math.round(anchorY + Math.sin(angle) * dist)
  };
}

function upsertNode(
  draft: InvestigationState,
  input: {
    type: IntelNodeType;
    label: string;
    sublabel?: string;
    source: string;
    verified?: boolean;
    url?: string;
    anchor?: { x: number; y: number };
    meta?: Record<string, string>;
  }
): IntelNode {
  const id = makeNodeId(input.type, input.label);
  const existingIdx = draft.nodes.findIndex((n) => n.id === id);
  if (existingIdx >= 0) {
    const existing = draft.nodes[existingIdx];
    const updated: IntelNode = {
      ...existing,
      sublabel: input.sublabel || existing.sublabel,
      verified: Boolean(existing.verified || input.verified),
      url: input.url || existing.url,
      meta: { ...(existing.meta || {}), ...(input.meta || {}) }
    };
    draft.nodes[existingIdx] = updated;
    return updated;
  }

  const anchor = input.anchor || { x: 480, y: 310 };
  const pos =
    draft.nodes.length === 0
      ? { x: 480, y: 310 }
      : nextRadialPos(anchor.x, anchor.y, draft.nodes.length + 1);

  const created: IntelNode = {
    id,
    type: input.type,
    label: input.label.trim(),
    sublabel: input.sublabel,
    source: input.source,
    verified: Boolean(input.verified ?? true),
    x: pos.x,
    y: pos.y,
    url: input.url,
    meta: input.meta
  };
  draft.nodes.push(created);
  return created;
}

function upsertEdge(draft: InvestigationState, sourceId: string, targetId: string, relation: string, confidence = 90) {
  if (sourceId === targetId) return;
  const id = `${sourceId}--${relation}-->${targetId}`;
  if (!draft.edges.some((e) => e.id === id)) {
    draft.edges.push({ id, source: sourceId, target: targetId, relation, confidence });
  }
}

function upsertTimeline(
  draft: InvestigationState,
  ev: {
    timestamp: string;
    category: TimelineEventItem["category"];
    title: string;
    detail: string;
    source: string;
    entityLabel?: string;
    url?: string;
  }
) {
  const parsed = parseTimestampMs(ev.timestamp);
  if (!parsed.valid) return;
  const id = `${ev.category}:${ev.timestamp}:${ev.title}`.toLowerCase().slice(0, 140);
  if (!draft.timeline.some((t) => t.id === id)) {
    draft.timeline.push({
      id,
      timestamp: ev.timestamp,
      sortMs: parsed.sortMs,
      precision: parsed.precision,
      category: ev.category,
      title: ev.title,
      detail: ev.detail,
      source: ev.source,
      entityLabel: ev.entityLabel,
      url: ev.url
    });
  }
}

export function upsertGeoPoint(point: Omit<GeoLocationPoint, "id"> & { id?: string }) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };
  const id = point.id || `geo:${point.lat.toFixed(4)},${point.lon.toFixed(4)}:${point.label}`.toLowerCase();
  if (!draft.locations.some((l) => l.id === id)) {
    draft.locations.push({ ...point, id });
  }
  if (point.timestamp) {
    upsertTimeline(draft, {
      timestamp: point.timestamp,
      category: "geolocation",
      title: `Lokasi Tercatat: ${point.label}`,
      detail: point.detail || `${point.city || ""} ${point.country || ""} (${point.lat.toFixed(4)}, ${point.lon.toFixed(4)})`,
      source: point.source,
      entityLabel: point.label
    });
  }
  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function updateNodePosition(id: string, x: number, y: number) {
  state = {
    ...state,
    nodes: state.nodes.map((n) => (n.id === id ? { ...n, x, y, pinned: true } : n))
  };
  for (const fn of listeners) fn(state);
}

export function addManualNode(input: {
  type: IntelNodeType;
  label: string;
  sublabel?: string;
  connectToNodeId?: string;
  relation?: string;
}) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };
  const anchorNode = input.connectToNodeId ? draft.nodes.find((n) => n.id === input.connectToNodeId) : undefined;
  const created = upsertNode(draft, {
    type: input.type,
    label: input.label,
    sublabel: input.sublabel,
    source: "Manual Analyst",
    verified: true,
    anchor: anchorNode ? { x: anchorNode.x, y: anchorNode.y } : undefined
  });
  if (anchorNode) {
    upsertEdge(draft, anchorNode.id, created.id, input.relation || "TERHUBUNG_KE", 95);
  }
  state = draft;
  notify();
  return created;
}

export function addManualEdge(sourceId: string, targetId: string, relation: string) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };
  upsertEdge(draft, sourceId, targetId, relation.trim() || "TERHUBUNG_KE", 90);
  state = draft;
  notify();
}

export function removeNodeAndEdges(nodeId: string) {
  state = {
    ...state,
    nodes: state.nodes.filter((n) => n.id !== nodeId),
    edges: state.edges.filter((e) => e.source !== nodeId && e.target !== nodeId)
  };
  notify();
}

export function addManualTimelineEvent(ev: {
  timestamp: string;
  category: TimelineEventItem["category"];
  title: string;
  detail: string;
}) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };
  upsertTimeline(draft, {
    ...ev,
    source: "Manual Analyst"
  });
  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function clearInvestigationCase() {
  state = {
    caseTitle: "Investigasi Aktif JSTeam",
    nodes: [],
    edges: [],
    locations: [],
    timeline: [],
    lastUpdated: new Date().toISOString()
  };
  notify();
}

export function setCaseTitle(title: string) {
  state = { ...state, caseTitle: title };
  notify();
}

export function ingestEmailIntel(intel: EmailIntelResult) {
  const email = intel.email || intel.canonicalEmail;
  if (!email) return;

  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  const root = upsertNode(draft, {
    type: "email",
    label: email,
    sublabel: intel.validation?.provider || "Target Email",
    source: "Reverse Email Lookup",
    verified: true,
    meta: {
      md5: intel.hashes?.md5 || "",
      canonical: intel.canonicalEmail || email
    }
  });

  if (intel.canonicalEmail && intel.canonicalEmail !== email) {
    const canonNode = upsertNode(draft, {
      type: "email",
      label: intel.canonicalEmail,
      sublabel: "Canonical Gmail (Dot-Stripped)",
      source: "Gmail Canonicalizer",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, canonNode.id, "CANONICAL_ALIAS", 100);
  }

  if (intel.validation?.domain) {
    const domNode = upsertNode(draft, {
      type: "domain",
      label: intel.validation.domain,
      sublabel: intel.validation.provider,
      source: "DNS/MX Audit",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, domNode.id, "HOSTED_ON", 100);
  }

  if (intel.githubProfile) {
    const ghNode = upsertNode(draft, {
      type: "username",
      label: intel.githubProfile.login,
      sublabel: `GitHub · ${intel.githubProfile.name || "Verified Email"}`,
      source: "GitHub Email Probe",
      url: intel.githubProfile.profileUrl,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, ghNode.id, "REGISTERED_GITHUB", 98);
  }

  if (intel.gitlabProfile) {
    const glNode = upsertNode(draft, {
      type: "username",
      label: intel.gitlabProfile.username,
      sublabel: `GitLab · ${intel.gitlabProfile.name}`,
      source: "GitLab Directory",
      url: intel.gitlabProfile.profileUrl,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, glNode.id, "REGISTERED_GITLAB", 95);
  }

  if (intel.duolingoProfile?.username) {
    const duoNode = upsertNode(draft, {
      type: "platform",
      label: `Duolingo: ${intel.duolingoProfile.username}`,
      sublabel: intel.duolingoProfile.learningLanguage ? `Belajar ${intel.duolingoProfile.learningLanguage}` : "Duolingo",
      source: "Duolingo Email Probe",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, duoNode.id, "REGISTERED_DUOLINGO", 96);
    if (intel.duolingoProfile.creationDate) {
      upsertTimeline(draft, {
        timestamp: intel.duolingoProfile.creationDate,
        category: "creation",
        title: `Akun Duolingo Dibuat (@${intel.duolingoProfile.username})`,
        detail: `Terdaftar via ${email}${intel.duolingoProfile.streak ? ` · Streak ${intel.duolingoProfile.streak} hari` : ""}`,
        source: "Duolingo API",
        entityLabel: email
      });
    }
  }

  if (intel.gravatar?.preferredUsername || intel.gravatar?.displayName) {
    const gNode = upsertNode(draft, {
      type: "platform",
      label: `Gravatar: ${intel.gravatar.preferredUsername || intel.gravatar.displayName}`,
      sublabel: intel.gravatar.currentLocation || "Automattic Profile",
      source: "Gravatar MD5",
      url: intel.gravatar.profileUrl,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, gNode.id, "GRAVATAR_HASH_MATCH", 99);
  }

  if (intel.microsoftAuth?.exists) {
    const msNode = upsertNode(draft, {
      type: "platform",
      label: `Microsoft (${intel.microsoftAuth.accountType || "Active"})`,
      sublabel: intel.microsoftAuth.federationBrand || "GetCredentialType Verified",
      source: "Microsoft Entra/Live",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, msNode.id, "MICROSOFT_ACCOUNT", 97);
  }

  const dedicatedProbeIds = new Set([
    "google-calendar",
    "microsoft",
    "protonmail",
    "github",
    "gitlab",
    "gravatar",
    "libravatar",
    "duolingo",
    "pgp-keyservers",
    "hudsonrock",
    "emailrep"
  ]);
  for (const probe of intel.accountChecks || []) {
    if (probe.status === "found" && !dedicatedProbeIds.has(probe.id)) {
      const pNode = upsertNode(draft, {
        type: "platform",
        label: probe.platform,
        sublabel: probe.detail,
        source: "Silent Account Probe",
        url: probe.url,
        anchor: { x: root.x, y: root.y }
      });
      upsertEdge(draft, root.id, pNode.id, "REGISTERED_ACCOUNT", 92);
    }
  }

  if (intel.protonKeyInfo?.found && intel.protonKeyInfo.createdAt) {
    upsertTimeline(draft, {
      timestamp: intel.protonKeyInfo.createdAt,
      category: "creation",
      title: `Kunci PGP ProtonMail Dibuat`,
      detail: `Fingerprint: ${intel.protonKeyInfo.fingerprint || "-"} (${intel.protonKeyInfo.keyBits || "PGP"})`,
      source: "ProtonMail PKS",
      entityLabel: email
    });
  }

  for (const key of intel.pgpKeys || []) {
    const pNode = upsertNode(draft, {
      type: "pgp",
      label: `PGP: ${key.keyId}`,
      sublabel: `${key.source} · ${key.uids[0] || ""}`.trim(),
      source: key.source,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, pNode.id, "PGP_PUBLIC_KEY", 98);
    if (key.createdAt) {
      upsertTimeline(draft, {
        timestamp: key.createdAt,
        category: "creation",
        title: `PGP Key Diterbitkan (${key.keyId})`,
        detail: `UID: ${key.uids.join(", ") || email}`,
        source: key.source,
        entityLabel: email
      });
    }
    for (const altEmail of key.emailsFound) {
      if (altEmail.toLowerCase() !== email.toLowerCase()) {
        const altNode = upsertNode(draft, {
          type: "email",
          label: altEmail,
          sublabel: "Email Sekunder dari UID PGP",
          source: key.source,
          anchor: { x: pNode.x, y: pNode.y }
        });
        upsertEdge(draft, pNode.id, altNode.id, "UID_ALTERNATE_EMAIL", 95);
      }
    }
  }

  for (const b of intel.breachDetails || []) {
    const bNode = upsertNode(draft, {
      type: "breach",
      label: b.name,
      sublabel: `${b.date || "?"} · ${b.domain || ""}`,
      source: "XposedOrNot",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, bNode.id, "EXPOSED_IN_BREACH", 92);
    if (b.date) {
      upsertTimeline(draft, {
        timestamp: b.date,
        category: "breach",
        title: `Kebocoran Data: ${b.name}`,
        detail: `${b.dataClasses || "Kredensial terekspos"} (Domain: ${b.domain || "-"})`,
        source: "XposedOrNot",
        entityLabel: email
      });
    }
  }

  for (const log of intel.infostealerIntel?.logs || []) {
    const sNode = upsertNode(draft, {
      type: "breach",
      label: `Stealer: ${log.stealerFamily}`,
      sublabel: `${log.computerName || "Host"} · ${log.dateCompromised}`,
      source: "Hudson Rock Cavalier",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, sNode.id, "COMPROMISED_BY_STEALER", 96);
    if (log.ip) {
      const ipNode = upsertNode(draft, {
        type: "ip",
        label: log.ip,
        sublabel: `Stealer Victim IP (${log.operatingSystem || "OS"})`,
        source: "Hudson Rock Cavalier",
        anchor: { x: sNode.x, y: sNode.y }
      });
      upsertEdge(draft, sNode.id, ipNode.id, "CAPTURED_IP", 88);
    }
    upsertTimeline(draft, {
      timestamp: log.dateCompromised,
      category: "stealer",
      title: `Kompromi Infostealer (${log.stealerFamily})`,
      detail: `PC: ${log.computerName || "-"} · OS: ${log.operatingSystem || "-"} · IP: ${log.ip || "-"}`,
      source: "Hudson Rock Cavalier",
      entityLabel: email
    });
  }

  if (intel.googleEcosystem?.gaiaId) {
    const gaiaNode = upsertNode(draft, {
      type: "gaia",
      label: intel.googleEcosystem.gaiaId,
      sublabel: "Google GAIA ID",
      source: "Google Ecosystem",
      url: `https://www.google.com/maps/contrib/${intel.googleEcosystem.gaiaId}`,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, gaiaNode.id, "GOOGLE_GAIA_ID", 99);
  }

  for (const ev of intel.googleEcosystem?.calendarEvents || []) {
    upsertTimeline(draft, {
      timestamp: ev.start,
      category: "activity",
      title: `Agenda Google Calendar: ${ev.summary}`,
      detail: ev.location ? `Lokasi: ${ev.location}` : `Kalender publik ${intel.googleEcosystem?.calendarName || email}`,
      source: "Google Calendar ICS",
      entityLabel: email
    });
  }

  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function ingestSocialIntel(intel: SocialIntelResult) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  const root = upsertNode(draft, {
    type: "username",
    label: intel.username,
    sublabel: intel.behavioralProfile?.estimatedTimezone || "Target Handle",
    source: "Social Intelligence",
    verified: true
  });

  if (intel.github) {
    const gh = upsertNode(draft, {
      type: "platform",
      label: `GitHub: ${intel.github.login}`,
      sublabel: intel.github.name || `${intel.github.publicRepos} repos`,
      source: "GitHub API",
      url: intel.github.url,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, gh.id, "HAS_ACCOUNT", 99);

    if (intel.github.createdAt) {
      upsertTimeline(draft, {
        timestamp: intel.github.createdAt,
        category: "creation",
        title: `Akun GitHub Dibuat (@${intel.github.login})`,
        detail: `${intel.github.publicRepos} repositori · ${intel.github.followers} pengikut`,
        source: "GitHub API",
        entityLabel: intel.username,
        url: intel.github.url
      });
    }

    for (const leak of intel.github.leakedCommitEmails || []) {
      if (!leak.isNoReply) {
        const emNode = upsertNode(draft, {
          type: "email",
          label: leak.email,
          sublabel: `Commit: ${leak.repo}`,
          source: "GitHub Commit Patch",
          anchor: { x: gh.x, y: gh.y }
        });
        upsertEdge(draft, gh.id, emNode.id, "COMMIT_EMAIL_LEAK", 98);
      }
    }
  }

  if (intel.reddit) {
    const rd = upsertNode(draft, {
      type: "platform",
      label: `Reddit: u/${intel.reddit.name}`,
      sublabel: `${intel.reddit.totalKarma} karma`,
      source: "Reddit JSON",
      url: intel.reddit.url,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, rd.id, "HAS_ACCOUNT", 97);
    if (intel.reddit.createdUtc) {
      upsertTimeline(draft, {
        timestamp: new Date(intel.reddit.createdUtc * 1000).toISOString(),
        category: "creation",
        title: `Akun Reddit Dibuat (u/${intel.reddit.name})`,
        detail: `Total karma: ${intel.reddit.totalKarma}`,
        source: "Reddit API",
        entityLabel: intel.username,
        url: intel.reddit.url
      });
    }
  }

  if (intel.keybase) {
    const kb = upsertNode(draft, {
      type: "platform",
      label: `Keybase: ${intel.keybase.username}`,
      sublabel: intel.keybase.fullName || "Cryptographic Proofs",
      source: "Keybase API",
      url: intel.keybase.url,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, kb.id, "KEYBASE_IDENTITY", 98);
    for (const btc of intel.keybase.btcAddresses) {
      const wNode = upsertNode(draft, {
        type: "wallet",
        label: btc,
        sublabel: "BTC Address (Keybase Proof)",
        source: "Keybase API",
        anchor: { x: kb.x, y: kb.y }
      });
      upsertEdge(draft, kb.id, wNode.id, "CRYPTO_PROOF", 99);
    }
  }

  for (const em of intel.behavioralProfile?.discoveredEmails || []) {
    const eNode = upsertNode(draft, {
      type: "email",
      label: em,
      sublabel: "Ekstrak Profil Sosial",
      source: "Social Cross-Link",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, eNode.id, "LINKED_EMAIL", 92);
  }

  for (const dom of intel.behavioralProfile?.discoveredDomains || []) {
    const dNode = upsertNode(draft, {
      type: "domain",
      label: dom,
      sublabel: "Website / Proof Domain",
      source: "Social Cross-Link",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, dNode.id, "OWNS_OR_LINKS", 90);
  }

  for (const wb of intel.wayback || []) {
    if (wb.firstTimestamp) {
      upsertTimeline(draft, {
        timestamp: wb.firstTimestamp,
        category: "activity",
        title: `Arsip Pertama Wayback: ${wb.platform}`,
        detail: `${wb.snapshotsCount} snapshot tersimpan (${wb.targetUrl})`,
        source: "Wayback CDX",
        entityLabel: intel.username,
        url: wb.archiveUrl
      });
    }
  }

  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function ingestIpIntel(ipInfo: IPInfo) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  const ipNode = upsertNode(draft, {
    type: "ip",
    label: ipInfo.ip,
    sublabel: `${ipInfo.isp || ipInfo.org || "IP"} · ${ipInfo.city || "?"}`,
    source: ipInfo.geo_source || "IP Search",
    verified: true
  });

  if (ipInfo.asn || ipInfo.org) {
    const orgNode = upsertNode(draft, {
      type: "platform",
      label: ipInfo.asn ? `${ipInfo.asn} (${ipInfo.org})` : ipInfo.org,
      sublabel: ipInfo.is_hosting ? "Datacenter / Hosting" : ipInfo.is_mobile ? "Mobile Carrier" : "ISP / ASN",
      source: "ASN Lookup",
      anchor: { x: ipNode.x, y: ipNode.y }
    });
    upsertEdge(draft, ipNode.id, orgNode.id, "ANNOUNCED_BY", 98);
  }

  if (typeof ipInfo.latitude === "number" && typeof ipInfo.longitude === "number") {
    const locLabel = [ipInfo.city, ipInfo.country_name].filter(Boolean).join(", ") || `${ipInfo.latitude}, ${ipInfo.longitude}`;
    const locNode = upsertNode(draft, {
      type: "location",
      label: locLabel,
      sublabel: `${ipInfo.latitude.toFixed(4)}, ${ipInfo.longitude.toFixed(4)}`,
      source: ipInfo.geo_source || "IP Geo",
      anchor: { x: ipNode.x, y: ipNode.y }
    });
    upsertEdge(draft, ipNode.id, locNode.id, "GEOLOCATED_AT", 90);

    const geoId = `geo:ip:${ipInfo.ip}`.toLowerCase();
    if (!draft.locations.some((l) => l.id === geoId)) {
      draft.locations.push({
        id: geoId,
        label: `IP ${ipInfo.ip}`,
        category: "ip",
        lat: ipInfo.latitude,
        lon: ipInfo.longitude,
        city: ipInfo.city,
        country: ipInfo.country_name,
        timestamp: new Date().toISOString(),
        source: ipInfo.geo_source || "IP Search",
        detail: `${ipInfo.isp || ipInfo.org || ""}${ipInfo.is_proxy ? " · Proxy/VPN" : ""}`
      });
    }
  }

  if (ipInfo.censys) {
    for (const dom of ipInfo.censys.forwardDnsNames.slice(0, 8)) {
      const dNode = upsertNode(draft, {
        type: "domain",
        label: dom,
        sublabel: "Censys Passive Forward DNS",
        source: "Censys Platform v3",
        anchor: { x: ipNode.x, y: ipNode.y }
      });
      upsertEdge(draft, ipNode.id, dNode.id, "HOSTS_DOMAIN", 95);
    }
    for (const abEmail of ipInfo.censys.abuseEmails.slice(0, 3)) {
      const eNode = upsertNode(draft, {
        type: "email",
        label: abEmail,
        sublabel: "WHOIS Abuse Contact",
        source: "Censys Platform v3",
        anchor: { x: ipNode.x, y: ipNode.y }
      });
      upsertEdge(draft, ipNode.id, eNode.id, "ABUSE_CONTACT", 98);
    }
  }

  state = draft;
  notify();
}

export function ingestGaiaIntel(gaia: GoogleGaiaIntelResult) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  const root = upsertNode(draft, {
    type: gaia.queryType === "gaia_id" ? "gaia" : "email",
    label: gaia.query,
    sublabel: gaia.queryType === "gaia_id" ? "Google GAIA ID" : "Google Ecosystem",
    source: "Google GAIA Forensics",
    url: gaia.gaiaId ? `https://www.google.com/maps/contrib/${gaia.gaiaId}` : undefined
  });

  if (gaia.gaiaId && gaia.email) {
    const gNode = upsertNode(draft, {
      type: "gaia",
      label: gaia.gaiaId,
      sublabel: "Google GAIA ID",
      source: "Google GAIA Forensics",
      url: `https://www.google.com/maps/contrib/${gaia.gaiaId}`,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, gNode.id, "GOOGLE_GAIA_ID", 99);
  }

  for (const name of gaia.pgpLinkedNames) {
    const pNode = upsertNode(draft, {
      type: "platform",
      label: `Identitas: ${name}`,
      sublabel: "Dari UID Keyserver PGP",
      source: "Google/PGP Correlation",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, pNode.id, "LINKED_REAL_NAME", 95);
  }

  if (gaia.youtubeChannel?.found) {
    const ytNode = upsertNode(draft, {
      type: "platform",
      label: `YouTube: ${gaia.youtubeChannel.title || gaia.youtubeChannel.handle}`,
      sublabel: gaia.youtubeChannel.channelId || "Channel Terverifikasi",
      source: "Google GAIA Forensics",
      url: gaia.youtubeChannel.url || undefined,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, ytNode.id, "YOUTUBE_CHANNEL", 94);
  }

  for (const hit of gaia.platformHits || []) {
    if (hit.status !== "found" || hit.id === "youtube-channel") continue;
    const hNode = upsertNode(draft, {
      type: "platform",
      label: hit.platform,
      sublabel: hit.detail.slice(0, 60),
      source: "OSINT Live Probe",
      url: hit.url,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, hNode.id, "VERIFIED_ACCOUNT", 92);
  }

  for (const ev of gaia.calendarEvents) {
    upsertTimeline(draft, {
      timestamp: ev.start,
      category: "activity",
      title: `Agenda Kalender: ${ev.summary}`,
      detail: ev.location ? `Lokasi: ${ev.location}` : gaia.calendarName || "Google Calendar",
      source: "Google Calendar ICS",
      entityLabel: gaia.query
    });
  }

  for (const wb of gaia.waybackSnapshots) {
    if (wb.firstTimestamp) {
      upsertTimeline(draft, {
        timestamp: wb.firstTimestamp,
        category: "activity",
        title: wb.label,
        detail: `${wb.snapshotsCount} snapshot Wayback`,
        source: "Wayback Machine",
        entityLabel: gaia.query,
        url: wb.archiveUrl
      });
    }
  }

  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function ingestCryptoIntel(wallet: CryptoWalletResult) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  const wNode = upsertNode(draft, {
    type: "wallet",
    label: wallet.address,
    sublabel: `${wallet.chain} · ${wallet.balance}`,
    source: "Crypto Tracer",
    url: wallet.explorerUrl
  });

  if (wallet.ensName) {
    const ensNode = upsertNode(draft, {
      type: "domain",
      label: wallet.ensName,
      sublabel: "Ethereum Name Service (ENS)",
      source: "Crypto Tracer",
      anchor: { x: wNode.x, y: wNode.y }
    });
    upsertEdge(draft, wNode.id, ensNode.id, "ENS_DOMAIN", 99);
  }

  for (const tx of wallet.recentTxs.slice(0, 8)) {
    if (tx.timestamp) {
      upsertTimeline(draft, {
        timestamp: tx.timestamp,
        category: "activity",
        title: `Transaksi ${wallet.chain} (${tx.direction}) · ${tx.amount}`,
        detail: `Hash: ${tx.hash.slice(0, 22)}...`,
        source: `${wallet.network}`,
        entityLabel: wallet.address,
        url: tx.explorerUrl
      });
    }
  }

  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function ingestTelegramForensics(tg: TelegramForensicsResult) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  if (tg.inputType === "bot_token" && tg.botInfo) {
    const botNode = upsertNode(draft, {
      type: "platform",
      label: `TG Bot: @${tg.botInfo.username || tg.botInfo.id}`,
      sublabel: `${tg.botInfo.firstName} (ID ${tg.botInfo.id})`,
      source: "Telegram Bot Forensics",
      url: tg.botInfo.username ? `https://t.me/${tg.botInfo.username}` : undefined
    });

    if (tg.webhookInfo?.url) {
      let host = tg.webhookInfo.url;
      try {
        host = new URL(tg.webhookInfo.url).hostname;
      } catch {
        // ignore
      }
      const whNode = upsertNode(draft, {
        type: "domain",
        label: host,
        sublabel: `Webhook URL${tg.webhookInfo.ipAddress ? ` · ${tg.webhookInfo.ipAddress}` : ""}`,
        source: "Telegram getWebhookInfo",
        anchor: { x: botNode.x, y: botNode.y }
      });
      upsertEdge(draft, botNode.id, whNode.id, "BOT_WEBHOOK_HOST", 99);

      if (tg.webhookInfo.ipAddress) {
        const ipNode = upsertNode(draft, {
          type: "ip",
          label: tg.webhookInfo.ipAddress,
          sublabel: "Telegram Webhook Server IP",
          source: "Telegram getWebhookInfo",
          anchor: { x: whNode.x, y: whNode.y }
        });
        upsertEdge(draft, whNode.id, ipNode.id, "WEBHOOK_IP", 99);
      }
    }

    for (const upd of tg.recentUpdates || []) {
      const chatLabel = upd.fromUsername
        ? `@${upd.fromUsername}`
        : upd.chatUsername
        ? `@${upd.chatUsername}`
        : `TG ID ${upd.fromId || upd.chatId}`;
      const chatNode = upsertNode(draft, {
        type: "username",
        label: chatLabel,
        sublabel: `${upd.chatType} · chat_id ${upd.chatId}`,
        source: "Telegram getUpdates",
        anchor: { x: botNode.x, y: botNode.y }
      });
      upsertEdge(draft, botNode.id, chatNode.id, "BOT_INTERACTION", 95);
      if (upd.dateIso) {
        upsertTimeline(draft, {
          timestamp: upd.dateIso,
          category: "activity",
          title: `Interaksi Bot Telegram (${chatLabel})`,
          detail: upd.textPreview || `Chat ID ${upd.chatId} (${upd.chatType})`,
          source: "Telegram getUpdates",
          entityLabel: `@${tg.botInfo.username || tg.botInfo.id}`
        });
      }
    }
  } else if (tg.numericIdAnalysis) {
    upsertNode(draft, {
      type: "username",
      label: `TG ID ${tg.numericIdAnalysis.id}`,
      sublabel: `${tg.numericIdAnalysis.bitWidth} · Est. ${tg.numericIdAnalysis.estimatedYearRange}`,
      source: "Telegram ID Forensics"
    });
  } else if (tg.publicProfile) {
    const pNode = upsertNode(draft, {
      type: "platform",
      label: `Telegram: ${tg.publicProfile.title}`,
      sublabel: `${tg.publicProfile.entityKind.toUpperCase()} · ${tg.publicProfile.extra || tg.query}`,
      source: "Telegram Web Preview",
      url: tg.publicProfile.url
    });
    for (const em of tg.publicProfile.extractedEmails) {
      const eNode = upsertNode(draft, {
        type: "email",
        label: em,
        sublabel: "Diekstrak dari Profil/Kanal Telegram",
        source: "Telegram Forensics",
        anchor: { x: pNode.x, y: pNode.y }
      });
      upsertEdge(draft, pNode.id, eNode.id, "EXTRACTED_EMAIL", 92);
    }
    for (const post of tg.publicProfile.recentPosts || []) {
      if (post.dateIso) {
        upsertTimeline(draft, {
          timestamp: post.dateIso,
          category: "activity",
          title: `Postingan Telegram (${tg.publicProfile.title})`,
          detail: post.text.slice(0, 140),
          source: "Telegram Feed",
          entityLabel: tg.query,
          url: tg.publicProfile.url
        });
      }
    }
  }

  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function ingestLifestyleProbe(probe: DeepLifestyleProbeResult) {
  const draft: InvestigationState = {
    ...state,
    nodes: [...state.nodes],
    edges: [...state.edges],
    locations: [...state.locations],
    timeline: [...state.timeline]
  };

  const root = upsertNode(draft, {
    type: probe.queryType === "email" ? "email" : "username",
    label: probe.query,
    sublabel: "Deep Prober Seed",
    source: "Deep Live Probers",
    verified: true
  });

  if (probe.githubLeaks.status === "found") {
    const ghNode = upsertNode(draft, {
      type: "platform",
      label: `GitHub: ${probe.githubLeaks.login || probe.query}`,
      sublabel: `${probe.githubLeaks.uniqueEmails.length} email ditemukan di commit`,
      source: "GitHub Commit Prober",
      url: probe.githubLeaks.profileUrl,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, ghNode.id, "GITHUB_PROFILE", 98);
    if (probe.githubLeaks.createdAt) {
      upsertTimeline(draft, {
        timestamp: probe.githubLeaks.createdAt,
        category: "creation",
        title: `Akun GitHub Dibuat (@${probe.githubLeaks.login || probe.query})`,
        detail: `${probe.githubLeaks.publicRepos ?? 0} repositori publik`,
        source: "GitHub API",
        entityLabel: probe.query,
        url: probe.githubLeaks.profileUrl
      });
    }
    for (const em of probe.githubLeaks.uniqueEmails) {
      if (!em.includes("noreply")) {
        const emNode = upsertNode(draft, {
          type: "email",
          label: em,
          sublabel: "Commit Patch Email Leak",
          source: "GitHub Commit Prober",
          anchor: { x: ghNode.x, y: ghNode.y }
        });
        upsertEdge(draft, ghNode.id, emNode.id, "COMMIT_EMAIL_LEAK", 98);
      }
    }
  }

  if (probe.gravatar.status === "found") {
    const grNode = upsertNode(draft, {
      type: "platform",
      label: `Gravatar: ${probe.gravatar.preferredUsername || probe.gravatar.displayName || probe.gravatar.md5.slice(0, 10)}`,
      sublabel: probe.gravatar.currentLocation || "Gravatar Profile",
      source: "Gravatar Hash Resolver",
      url: probe.gravatar.profileUrl,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, grNode.id, "GRAVATAR_HASH_MATCH", 98);
    for (const acc of probe.gravatar.accounts) {
      const accNode = upsertNode(draft, {
        type: "platform",
        label: `${acc.shortname}: ${acc.display}`,
        sublabel: "Gravatar Linked Account",
        source: "Gravatar Profile",
        url: acc.url || undefined,
        anchor: { x: grNode.x, y: grNode.y }
      });
      upsertEdge(draft, grNode.id, accNode.id, "LINKED_ACCOUNT", 95);
    }
  }

  if (probe.spotify.status === "found") {
    const spNode = upsertNode(draft, {
      type: "platform",
      label: `Spotify: ${probe.spotify.displayName || probe.spotify.username}`,
      sublabel: `${probe.spotify.playlists.length} playlist publik`,
      source: "Spotify Web Prober",
      url: probe.spotify.profileUrl,
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, spNode.id, "SPOTIFY_PROFILE", 94);
  }

  if (probe.duolingo.status === "found") {
    const duoNode = upsertNode(draft, {
      type: "platform",
      label: `Duolingo: @${probe.duolingo.username}`,
      sublabel: `Streak ${probe.duolingo.streak ?? 0} hari · ${probe.duolingo.totalXp ?? 0} XP`,
      source: "Duolingo API",
      anchor: { x: root.x, y: root.y }
    });
    upsertEdge(draft, root.id, duoNode.id, "DUOLINGO_PROFILE", 96);
    if (probe.duolingo.creationDate) {
      upsertTimeline(draft, {
        timestamp: probe.duolingo.creationDate,
        category: "creation",
        title: `Akun Duolingo Dibuat (@${probe.duolingo.username})`,
        detail: `${probe.duolingo.learningLanguage || "Multi-language"} · ${probe.duolingo.totalXp ?? 0} XP`,
        source: "Duolingo API",
        entityLabel: probe.query
      });
    }
  }

  draft.timeline.sort((a, b) => a.sortMs - b.sortMs);
  state = draft;
  notify();
}

export function ingestBatchItems(items: BatchEnrichItem[]) {
  for (const item of items) {
    if (item.status !== "done") continue;
    if (item.rawEmailIntel) ingestEmailIntel(item.rawEmailIntel);
    if (item.rawSocialIntel) ingestSocialIntel(item.rawSocialIntel);
    if (item.rawIpInfo) ingestIpIntel(item.rawIpInfo);
  }
}
