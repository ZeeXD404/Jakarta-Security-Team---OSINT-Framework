export type AnimeMediaKind = 'Donghua' | 'Anime' | 'Movie' | 'Drakor' | 'Special';

export type VideoResolutionLabel = '1080p' | '720p' | '480p' | '360p' | 'Auto';

export type AnimeProviderId =
  | 'sanka-donghua'
  | 'sanka-otakudesu'
  | 'sanka-samehadaku'
  | 'sanka-oploverz'
  | 'themesia-donghua'
  | 'rebahin-movie'
  | 'dutafilm-movie'
  | 'sohib21-movie'
  | 'oppadrama-movie'
  | 'drakorcute-movie'
  | 'samehadaku-movie'
  | 'drakorcute-drakor'
  | 'oppadrama-drakor'
  | 'dutafilm-drakor'
  | 'sohib21-drakor'
  | 'drakorindo-drakor';

export interface AnimeCardItem {
  slug: string;
  seriesSlug?: string;
  title: string;
  type: AnimeMediaKind;
  status: string;
  episode: string;
  posterUrl: string;
  url: string;
  score: string;
  sourceBaseUrl: string;
  provider?: AnimeProviderId;
  sourceLabel?: string;
}

export interface AnimeHomePayload {
  popular: AnimeCardItem[];
  latest: AnimeCardItem[];
  page: number;
  hasNextPage: boolean;
  sourceBaseUrl: string;
  activeSources?: string[];
  failedSources?: string[];
}

export interface AnimeSearchPayload {
  items: AnimeCardItem[];
  query: string;
  page: number;
  hasNextPage: boolean;
  sourceBaseUrl: string;
  activeSources?: string[];
}

export interface AnimeEpisodeLink {
  slug: string;
  episodeNumber: string;
  title: string;
  url: string;
  releaseDate: string;
  provider?: AnimeProviderId;
}

export interface AnimeSeriesDetail {
  slug: string;
  title: string;
  altTitle: string;
  posterUrl: string;
  synopsis: string;
  status: string;
  type: AnimeMediaKind;
  studio: string;
  released: string;
  duration: string;
  rating: string;
  genres: string[];
  episodes: AnimeEpisodeLink[];
  sourceBaseUrl: string;
  provider?: AnimeProviderId;
  sourceLabel?: string;
}

export interface AnimeStreamMirror {
  id: string;
  label: string;
  serverName: string;
  resolution: VideoResolutionLabel;
  embedUrl: string;
  directVideoUrl: string;
  streamKind: 'hls' | 'mp4' | 'iframe';
  lazyServerId?: string;
  lazyProvider?: AnimeProviderId;
}

export interface AnimeWatchData {
  episodeSlug: string;
  seriesSlug: string;
  seriesTitle: string;
  episodeTitle: string;
  posterUrl: string;
  mirrors: AnimeStreamMirror[];
  prevEpisodeSlug: string;
  nextEpisodeSlug: string;
  episodes: AnimeEpisodeLink[];
  sourceBaseUrl: string;
  provider?: AnimeProviderId;
  sourceLabel?: string;
}
