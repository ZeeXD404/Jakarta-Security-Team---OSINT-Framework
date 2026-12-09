export type LegacyFrameId =
  | 'celestial_crimson'
  | 'imperial_dragon'
  | 'void_nebula'
  | 'phoenix_inferno'
  | 'immortal_jade';

export type DcCategoryKey =
  | 'anime'
  | 'cyberpunk'
  | 'scifi'
  | 'fantasy'
  | 'lunar'
  | 'elemental'
  | 'cozy'
  | 'valorant'
  | 'spring'
  | 'cosmic'
  | 'gyoko';

export const DC_FRAME_CATEGORIES: { key: DcCategoryKey; prefix: number; label: string }[] = [
  { key: 'anime', prefix: 1, label: 'Anime & Ekspresi' },
  { key: 'cyberpunk', prefix: 2, label: 'Cyberpunk' },
  { key: 'scifi', prefix: 3, label: 'Sci-Fi & Audio' },
  { key: 'fantasy', prefix: 4, label: 'Fantasi & Sihir' },
  { key: 'lunar', prefix: 5, label: 'Naga & Imlek' },
  { key: 'elemental', prefix: 6, label: 'Elemen Alam' },
  { key: 'cozy', prefix: 7, label: 'Cozy & Lofi' },
  { key: 'valorant', prefix: 8, label: 'Taktis & Agent' },
  { key: 'spring', prefix: 9, label: 'Bunga & Alam' },
  { key: 'cosmic', prefix: 10, label: 'Kosmik & Galaksi' },
  { key: 'gyoko', prefix: 11, label: 'Gyoko' }
];

export const DC_DECORATION_FILENAMES = [
  '1_Angry.png',
  '1_cat-ears.png',
  '1_dismay.png',
  '1_heartbloom.png',
  '1_In-Love.png',
  '1_in-tears.png',
  '1_ki-energy.png',
  '1_Radiating-Energy.png',
  '1_rage.png',
  '1_Shocked.png',
  '1_Soul-Leaving-Body.png',
  '1_Starry-Eyed.png',
  '1_Sweat-Drops.png',
  '2_Cybernetic.png',
  '2_Digital Sunrise.png',
  '2_Glitch.png',
  '2_Implant.png',
  '3_DISXCORE Headset.png',
  '3_Futuristic UI.png',
  '3_Smoke.png',
  '4_Defensive Shield.png',
  '4_Fairy Sprites.png',
  '4_Flaming Sword.png',
  '4_GLowing Runes.png',
  '4_Magical Potion.png',
  '4_Skull Medallion.png',
  '4_Treasure and Key.png',
  "4_Wizard's Staff.png",
  "5_Dragon's Smile.png",
  '5_Fan Fluorish.png',
  '5_Firecrackers.png',
  '5_Koi Pond.png',
  '5_Lucky Envelopes.png',
  '5_Lunar Lanterns.png',
  '6_Air.png',
  '6_Balance.png',
  '6_Earth.png',
  '6_Fire.png',
  '6_Lightning.png',
  '6_Water.png',
  '7_Chromawave.png',
  '7_Cozy-Cat.png',
  '7_Cozy-Headphones.png',
  '7_Doodling.png',
  '7_Oasis.png',
  '7_Rainy-Mood.png',
  '8_a-hint-of-clove.png',
  '8_blade-storm.png',
  '8_frag-out.png',
  '8_omens-cowl.png',
  '8_reynas-leer.png',
  '9_butterflies.png',
  '9_dandelion-duo.png',
  '9_honeyblossom.png',
  '9_hug-the-rainbow.png',
  '9_strawberry-vine.png',
  '9_the-petal-pack.png',
  '10_Astronaut-Helmet.png',
  '10_Black-Hole.png',
  '10_Constellations.png',
  '10_Solar-Orbit.png',
  '10_Stardust.png',
  '10_UFO.png',
  '11_Gyoko-Green.png',
  '11_Gyoko-Pink.png'
] as const;

export type AnimatedFrameId = 'none' | 'dao_supreme' | LegacyFrameId | `dc_${string}`;
export type PaidFrameId = Exclude<AnimatedFrameId, 'none' | 'dao_supreme'>;

export interface ProfileFrameCatalogItem {
  id: AnimatedFrameId;
  name: string;
  subtitle: string;
  category: DcCategoryKey | 'sovereign';
  categoryLabel: string;
  assetFileName?: string;
  assetUrl?: string;
  priceIdr: number;
  exclusiveOwner?: boolean;
  rarityLabel: string;
}

export const OWNER_DAO_EMAIL = 'lolzedever@gmail.com';
export const FRAME_PRICE_IDR = 15000;
export const EXP_PER_CHAT_MESSAGE = 25;
export const EXP_PER_ANIME_EPISODE = 100;
export const MAX_CHAT_VISIBLE_LIMIT = 50;
export const MAX_GROUP_CALL_PARTICIPANTS = 5;
export const QRIS_MERCHANT_IMAGE_PATH = '/assets/aistudio/1796741381532_ab1c28ac.png';

function toFrameIdFromFilename(fileName: string): `dc_${string}` {
  const base = fileName.replace(/\.png$/i, '');
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `dc_${slug}`;
}

function toDisplayNameFromFilename(fileName: string): string {
  const withoutExt = fileName.replace(/\.png$/i, '');
  const withoutPrefix = withoutExt.replace(/^\d+_/, '');
  return withoutPrefix
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function encodeDecorationAssetUrl(fileName: string): string {
  return `/assets/dc-decorations/${encodeURIComponent(fileName).replace(/'/g, '%27')}`;
}

const DC_CATALOG_ITEMS: ProfileFrameCatalogItem[] = DC_DECORATION_FILENAMES.map((fileName) => {
  const prefixMatch = /^(\d+)_/.exec(fileName);
  const prefixNum = prefixMatch ? Number(prefixMatch[1]) : 1;
  const catMeta =
    DC_FRAME_CATEGORIES.find((c) => c.prefix === prefixNum) || DC_FRAME_CATEGORIES[0];
  return {
    id: toFrameIdFromFilename(fileName),
    name: toDisplayNameFromFilename(fileName),
    subtitle: `Koleksi ${catMeta.label} · Animated APNG`,
    category: catMeta.key,
    categoryLabel: catMeta.label,
    assetFileName: fileName,
    assetUrl: encodeDecorationAssetUrl(fileName),
    priceIdr: FRAME_PRICE_IDR,
    rarityLabel: `${catMeta.label} · Rp 15.000`
  };
});

export const PROFILE_FRAMES_CATALOG: ProfileFrameCatalogItem[] = [
  ...DC_CATALOG_ITEMS,
  {
    id: 'dao_supreme',
    name: 'DAO SURGAWI — Lotus Takhta Langit',
    subtitle: 'Mahkota ilahi khusus Pemilik JST Framework Level 99999 DAO SURGAWI',
    category: 'sovereign',
    categoryLabel: 'Eksklusif DAO SURGAWI',
    priceIdr: 0,
    exclusiveOwner: true,
    rarityLabel: 'Eksklusif DAO SURGAWI'
  }
];

export const PAID_FRAME_IDS: PaidFrameId[] = DC_CATALOG_ITEMS.map(
  (item) => item.id as PaidFrameId
);

const FRAME_ASSET_MAP = new Map<string, ProfileFrameCatalogItem>(
  PROFILE_FRAMES_CATALOG.map((item) => [item.id, item])
);

export function getFrameCatalogItem(frameId: string | undefined | null): ProfileFrameCatalogItem | undefined {
  if (!frameId) return undefined;
  return FRAME_ASSET_MAP.get(frameId);
}

const LEGACY_FRAME_IDS: string[] = [
  'none',
  'dao_supreme',
  'celestial_crimson',
  'imperial_dragon',
  'void_nebula',
  'phoenix_inferno',
  'immortal_jade'
];

export function isValidFrameId(val: unknown): val is AnimatedFrameId {
  if (typeof val !== 'string' || val.length === 0 || val.length > 64) return false;
  if (LEGACY_FRAME_IDS.includes(val)) return true;
  return FRAME_ASSET_MAP.has(val);
}

export interface CultivationProgress {
  level: number;
  realmName: string;
  realmBadgeHex: string;
  currentExp: number;
  expIntoLevel: number;
  expNeededForNextLevel: number;
  progressPercent: number;
  isDaoSovereign: boolean;
}

/**
 * EXP needed to step from level L -> L + 1.
 * Scales progressively steeper at higher cultivation realms.
 */
export function getExpRequiredForStep(level: number): number {
  const safeLevel = Math.max(1, Math.min(100, Math.floor(level)));
  return 50 + Math.floor(25 * Math.pow(safeLevel, 1.35));
}

/**
 * Total cumulative EXP required to reach a target level (1..100).
 */
export function getTotalExpForLevel(targetLevel: number): number {
  const safeTarget = Math.max(1, Math.min(100, Math.floor(targetLevel)));
  let total = 0;
  for (let lvl = 1; lvl < safeTarget; lvl += 1) {
    total += getExpRequiredForStep(lvl);
  }
  return total;
}

export function getRealmForLevel(level: number, isDaoSovereign = false): {
  realmName: string;
  realmBadgeHex: string;
} {
  if (isDaoSovereign || level >= 99999) {
    return { realmName: 'DAO SURGAWI', realmBadgeHex: '#fde047' };
  }
  if (level <= 10) {
    return { realmName: 'Alam Pembangunan Fondasi', realmBadgeHex: '#94a3b8' };
  }
  if (level <= 20) {
    return { realmName: 'Alam Inti Emas', realmBadgeHex: '#fbbf24' };
  }
  if (level <= 30) {
    return { realmName: 'Alam Jiwa Baru Lahir', realmBadgeHex: '#38bdf8' };
  }
  if (level <= 40) {
    return { realmName: 'Alam Zenith', realmBadgeHex: '#2dd4bf' };
  }
  if (level <= 50) {
    return { realmName: 'Alam Quasi-Saint', realmBadgeHex: '#a78bfa' };
  }
  if (level <= 59) {
    return { realmName: 'Puncak Quasi-Saint', realmBadgeHex: '#c084fc' };
  }
  if (level <= 70) {
    return { realmName: 'Alam Saint', realmBadgeHex: '#f472b6' };
  }
  if (level <= 80) {
    return { realmName: 'Alam Saint King', realmBadgeHex: '#fb7185' };
  }
  if (level <= 90) {
    return { realmName: 'Immortal King', realmBadgeHex: '#fb923c' };
  }
  if (level <= 95) {
    return { realmName: 'HALF STEP IMMORTAL EMPEROR', realmBadgeHex: '#f97316' };
  }
  if (level === 96) {
    return { realmName: 'Puncak Half Step Immortal Emperor', realmBadgeHex: '#ef4444' };
  }
  return { realmName: 'IMMORTAL EMPEROR VENERABLE', realmBadgeHex: '#dc2626' };
}

export function calculateCultivationProgress(
  totalExpInput: number,
  isDaoSovereign = false
): CultivationProgress {
  const safeExp = Math.max(0, Math.floor(Number.isFinite(totalExpInput) ? totalExpInput : 0));

  if (isDaoSovereign) {
    return {
      level: 99999,
      realmName: 'DAO SURGAWI',
      realmBadgeHex: '#fde047',
      currentExp: safeExp,
      expIntoLevel: safeExp,
      expNeededForNextLevel: 0,
      progressPercent: 100,
      isDaoSovereign: true
    };
  }

  let level = 1;
  let remainingExp = safeExp;
  while (level < 100) {
    const stepCost = getExpRequiredForStep(level);
    if (remainingExp < stepCost) {
      const realm = getRealmForLevel(level, false);
      return {
        level,
        realmName: realm.realmName,
        realmBadgeHex: realm.realmBadgeHex,
        currentExp: safeExp,
        expIntoLevel: remainingExp,
        expNeededForNextLevel: stepCost,
        progressPercent: Math.min(100, Math.round((remainingExp / stepCost) * 100)),
        isDaoSovereign: false
      };
    }
    remainingExp -= stepCost;
    level += 1;
  }

  const maxRealm = getRealmForLevel(100, false);
  return {
    level: 100,
    realmName: maxRealm.realmName,
    realmBadgeHex: maxRealm.realmBadgeHex,
    currentExp: safeExp,
    expIntoLevel: remainingExp,
    expNeededForNextLevel: 0,
    progressPercent: 100,
    isDaoSovereign: false
  };
}

export const CULTIVATION_REALMS_OVERVIEW = [
  { range: 'Lv. 1 – 10', name: 'Alam Pembangunan Fondasi', color: '#94a3b8' },
  { range: 'Lv. 11 – 20', name: 'Alam Inti Emas', color: '#fbbf24' },
  { range: 'Lv. 21 – 30', name: 'Alam Jiwa Baru Lahir', color: '#38bdf8' },
  { range: 'Lv. 31 – 40', name: 'Alam Zenith', color: '#2dd4bf' },
  { range: 'Lv. 41 – 50', name: 'Alam Quasi-Saint', color: '#a78bfa' },
  { range: 'Lv. 51 – 59', name: 'Puncak Quasi-Saint', color: '#c084fc' },
  { range: 'Lv. 60 – 80', name: 'Alam Saint & Saint King', color: '#f472b6' },
  { range: 'Lv. 81 – 90', name: 'Immortal King', color: '#fb923c' },
  { range: 'Lv. 91 – 95', name: 'HALF STEP IMMORTAL EMPEROR', color: '#f97316' },
  { range: 'Lv. 96', name: 'Puncak Half Step Immortal Emperor', color: '#ef4444' },
  { range: 'Lv. 97 – 100', name: 'IMMORTAL EMPEROR VENERABLE', color: '#dc2626' },
  { range: 'Lv. 99999', name: 'DAO SURGAWI (Eksklusif)', color: '#fde047' }
];
