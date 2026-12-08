import catalogData from './discordNameplatesCatalog.json';

export interface DiscordNameplateItem {
  id: string;
  name: string;
  assetUrl: string;
  posterUrl?: string;
  category: string;
  categoryLabel: string;
  originalFile?: string;
}

export const DISCORD_NAMEPLATE_CATEGORIES = [
  { key: 'all', label: 'Semua (236)' },
  { key: 'gaming_cyber', label: 'Gaming & Cyber' },
  { key: 'cute_anime', label: 'Cute & Anime' },
  { key: 'nature_elements', label: 'Nature & Elements' },
  { key: 'fantasy_magic', label: 'Fantasy & Magic' },
  { key: 'zodiac', label: 'Zodiac & Stars' },
  { key: 'countries', label: 'Flags & Nations' },
  { key: 'special', label: 'Special Discord Shop' }
] as const;

export const DISCORD_NAMEPLATES_CATALOG: DiscordNameplateItem[] =
  catalogData as DiscordNameplateItem[];

const NAMEPLATES_MAP = new Map<string, DiscordNameplateItem>(
  DISCORD_NAMEPLATES_CATALOG.map((item) => [item.id, item])
);

export function getNameplateItem(id?: string | null): DiscordNameplateItem | undefined {
  if (!id || id === 'none') return undefined;
  return NAMEPLATES_MAP.get(id);
}

export function isValidNameplateId(id?: unknown): boolean {
  if (typeof id !== 'string') return false;
  if (id === 'none') return true;
  return NAMEPLATES_MAP.has(id);
}

const CATEGORY_GRADIENTS: Record<string, [string, string, string]> = {
  gaming_cyber: ['#0f172a', '#1d4ed8', '#06b6d4'],
  cute_anime: ['#4c1d95', '#db2777', '#fb7185'],
  nature_elements: ['#064e3b', '#0d9488', '#38bdf8'],
  fantasy_magic: ['#312e81', '#7c3aed', '#c084fc'],
  zodiac: ['#0f172a', '#4338ca', '#f59e0b'],
  countries: ['#1e293b', '#334155', '#64748b'],
  special: ['#451a03', '#b45309', '#f59e0b']
};

export function getNameplateFallbackGradient(id: string, category: string): string {
  const palette = CATEGORY_GRADIENTS[category] || CATEGORY_GRADIENTS.gaming_cyber;
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % 360;
  }
  const angle = 110 + (Math.abs(hash) % 50);
  return `linear-gradient(${angle}deg, ${palette[0]} 0%, ${palette[1]} 55%, ${palette[2]} 100%)`;
}
