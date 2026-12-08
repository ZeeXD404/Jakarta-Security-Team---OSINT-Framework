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
