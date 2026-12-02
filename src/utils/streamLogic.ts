export type HubId = 'netflix' | 'prime' | 'disney' | 'cinema' | 'turkish';

export type AudioTrackId = 'en_dub' | 'tr_dub' | 'original';

export type SubtitleMode = 'dual' | 'tr' | 'en' | 'off';

export interface SubtitleStyleConfig {
  position: 'bottom' | 'lower-mid' | 'top';
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  color: '#FFFFFF' | '#FDE047' | '#F59E0B' | '#38BDF8' | '#4ADE80';
  bgStyle: 'none' | 'translucent' | 'solid';
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleConfig = {
  position: 'bottom',
  fontSize: 'md',
  color: '#FFFFFF',
  bgStyle: 'translucent',
};

export interface StreamVariant {
  serverId: string;
  serverName: string;
  resolution: 1080 | 720 | 480 | 360;
  bitrateKbps: number;
  url: string;
  codec: string;
  lowLatency: boolean;
}

export interface DualSubtitleCue {
  id: string;
  startTime: number; // in seconds
  endTime: number;   // in seconds
  tr: string;
  en: string;
}

export interface AudioTrackOption {
  id: AudioTrackId;
  label: string;
  languageCode: string;
  streamUrl?: string;
  voicePitch?: number;
  voiceLang?: string;
}

export interface EpisodeItem {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  durationSeconds: number;
  synopsis: string;
  thumbnailUrl?: string;
  airDate?: string;
  variants: StreamVariant[];
  subtitles: DualSubtitleCue[];
}

export interface MediaItem {
  id: string;
  tvmazeId?: number;
  tmdbId?: number;
  imdbId?: string;
  archiveId?: string;
  hub: HubId;
  type: 'series' | 'movie';
  title: string;
  originalTitle: string;
  year: number;
  rating: string;
  imdbScore: string;
  genres: string[];
  synopsis: string;
  posterUrl?: string;
  backdropUrl: string;
  directorOrCreator: string;
  sourceProvider: string;
  totalSeasons?: number;
  collections?: string[];
  languageOrigin?: 'tr' | 'en' | 'other';
  audioTracks: AudioTrackOption[];
  episodes: EpisodeItem[];
}

export interface WatchProgressEntry {
  mediaId: string;
  episodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  currentTime: number;
  duration: number;
  updatedAt: number;
  audioTrack: AudioTrackId;
  subtitleMode: SubtitleMode;
}

export interface ExternalArchiveItem {
  id: string;
  tvmazeId?: number;
  tmdbId?: number;
  imdbId?: string;
  archiveId?: string;
  youtubeVideoId?: string;
  title: string;
  originalTitle: string;
  year: number;
  hub: HubId;
  type: 'series' | 'movie';
  sourceSite:
    | 'RARCHIVE Global'
    | 'Cinemeta Live API'
    | 'TVMaze Live API'
    | 'YouTube HD Tam Bölüm'
    | 'TR HD Sinema Havuzu'
    | 'Archive.org Direct'
    | 'Anadolu Yerli Arşiv'
    | 'Rutube 1080p/720p Arşiv';
  detectedQuality: 1080 | 720;
  streamUrl: string;
  genres: string[];
  imdbScore: string;
  synopsis: string;
  backdropUrl: string;
  hasTrDub: boolean;
  hasEnDub: boolean;
  hasDualSub: boolean;
}

export interface DirectEmbedSource {
  id: string;
  label: string;
  url: string;
  quality?: '4K' | '1440p' | '1080p' | '720p';
  kind?: 'embed' | 'youtube' | 'hls' | 'mp4';
  durationSeconds?: number;
  isTurkishDub?: boolean;
  isTurkishSub?: boolean;
  isFallback?: boolean;
  provider?: string;
}

export type RealQualityTier = '4K' | '1440p' | '1080p' | '720p' | '480p' | '380p' | 'HD';

export interface NativeStreamOption {
  id: string;
  label: string;
  url: string;
  quality: RealQualityTier;
  kind: 'hls' | 'mp4' | 'dash';
  durationSeconds?: number;
  provider?: string;
  actualHeight?: number;
  actualWidth?: number;
  actualResolutionLabel?: string;
  isFullLength?: boolean;
  isTurkishDub?: boolean;
  isDualAudio?: boolean;
  isHevc?: boolean;
  verified?: boolean;
}

export interface BlockedEmbedFallback {
  provider: 'youtube';
  videoId: string;
  title: string;
  watchUrl: string;
  durationSeconds?: number;
  reason: string;
}

export interface SubtitleReleaseOption {
  id: string;
  releaseName: string;
  source: 'opensubtitles-rest' | 'opensubtitles-v3' | 'filmmodu-vtt' | 'auto-translated-full';
  encoding?: string;
  downloadsCount?: number;
  autoTranslated?: boolean;
}

export interface SubtitleResponsePayload {
  cues: DualSubtitleCue[];
  autoTranslated: boolean;
  source?: string;
  activeSubId?: string;
  versions?: SubtitleReleaseOption[];
}

export type DebridProviderId = 'none' | 'realdebrid' | 'torbox' | 'alldebrid';

export interface UserSourceConfig {
  stremioAddonUrls: string[];
  debridProvider: DebridProviderId;
  debridApiKey: string;
  allowExternalEmbedFallback: boolean;
}

export const DEFAULT_USER_SOURCE_CONFIG: UserSourceConfig = {
  stremioAddonUrls: [],
  debridProvider: 'none',
  debridApiKey: '',
  allowExternalEmbedFallback: true,
};

export interface ResolvedPlaybackBundle {
  imdbId?: string;
  tmdbId?: number;
  nativeHlsUrl?: string;
  nativeMp4Url?: string;
  nativeQuality?: RealQualityTier;
  nativeActualHeight?: number;
  nativeStreams?: NativeStreamOption[];
  embedSources: DirectEmbedSource[];
  recommendedMode: 'embed' | 'native';
  recommendedEmbedIndex: number;
  resolvedTitle?: string;
  bilingualTitles?: string[];
  isTurkishContent?: boolean;
  isAnimationMovie?: boolean;
  hasTurkishDubAvailable?: boolean;
  syncedSubtitleVttUrl?: string;
  blockedEmbedFallback?: BlockedEmbedFallback;
  isPartial?: boolean;
}

/**
 * Formats a real pixel height into an honest, user-readable quality tier and Turkish label.
 * Never fakes "1080p" or "4K" for 380p/480p streams.
 */
export function formatRealQualityLabel(height?: number, width?: number): {
  quality: RealQualityTier;
  label: string;
} {
  const rawH = Number(height || 0);
  const rawW = Number(width || 0);
  const h =
    rawW >= 3600
      ? Math.max(rawH, 2160)
      : rawW >= 1860
      ? Math.max(rawH, 1080)
      : rawW >= 1200
      ? Math.max(rawH, 720)
      : rawH;
  if (h >= 2000) return { quality: '4K', label: '4K Ultra HD' };
  if (h >= 1350) return { quality: '1440p', label: '1440p QHD' };
  if (h >= 1000) return { quality: '1080p', label: '1080p Full HD' };
  if (h >= 680) return { quality: '720p', label: '720p HD' };
  if (h >= 420) return { quality: '480p', label: '480p SD' };
  if (h > 0) return { quality: '380p', label: `${h}p SD` };
  return { quality: 'HD', label: 'HD Akış' };
}

/**
 * Parses an HLS master playlist (#EXTM3U) to extract the true highest available RESOLUTION=WxH.
 */
export function parseHlsMasterMaxResolution(manifestText: string): {
  maxWidth: number;
  maxHeight: number;
  quality: RealQualityTier;
  label: string;
} {
  let maxWidth = 0;
  let maxHeight = 0;
  const resRegex = /RESOLUTION=(\d+)x(\d+)/gi;
  let match: RegExpExecArray | null;
  while ((match = resRegex.exec(manifestText)) !== null) {
    const w = Number(match[1] || 0);
    const h = Number(match[2] || 0);
    if (h > maxHeight || (h === maxHeight && w > maxWidth)) {
      maxWidth = w;
      maxHeight = h;
    }
  }

  // Fallback: check NAME="1080" / NAME="720" if RESOLUTION wasn't present
  if (maxHeight === 0) {
    const nameRegex = /NAME="(\d{3,4})p?"/gi;
    while ((match = nameRegex.exec(manifestText)) !== null) {
      const h = Number(match[1] || 0);
      if (h > maxHeight && h <= 2160) {
        maxHeight = h;
      }
    }
  }

  const formatted = formatRealQualityLabel(maxHeight, maxWidth);
  return {
    maxWidth,
    maxHeight,
    quality: formatted.quality,
    label: formatted.label,
  };
}

/**
 * Parses an MPEG-DASH MPD XML manifest to extract max video pixel dimensions and HEVC flag.
 */
export function parseDashMpdMaxResolution(mpdXml: string): {
  maxWidth: number;
  maxHeight: number;
  quality: RealQualityTier;
  label: string;
  isHevc: boolean;
} {
  let maxWidth = 0;
  let maxHeight = 0;
  let isHevc = false;

  const repRegex = /<Representation\b([^>]+)>/gi;
  let m: RegExpExecArray | null;
  while ((m = repRegex.exec(mpdXml)) !== null) {
    const attrs = m[1] || '';
    const wMatch = attrs.match(/\bwidth="(\d+)"/i);
    const hMatch = attrs.match(/\bheight="(\d+)"/i);
    const codecMatch = attrs.match(/\bcodecs="([^"]+)"/i);
    const w = Number(wMatch?.[1] || 0);
    const h = Number(hMatch?.[1] || 0);
    if (codecMatch && /(hev1|hvc1|hevc)/i.test(codecMatch[1])) {
      isHevc = true;
    }
    if (h > maxHeight || (h === maxHeight && w > maxWidth)) {
      maxWidth = w;
      maxHeight = h;
    }
  }

  if (maxHeight === 0) {
    const adaptMatch = mpdXml.match(/\bmaxWidth="(\d+)"[^>]*\bmaxHeight="(\d+)"/i);
    if (adaptMatch) {
      maxWidth = Number(adaptMatch[1] || 0);
      maxHeight = Number(adaptMatch[2] || 0);
    }
  }

  // Widescreen 2.39:1 1080p BluRay crops have width >= 1900 even when height is ~800-1080
  const effectiveHeight = maxHeight >= 800 && maxWidth >= 1900 ? Math.max(maxHeight, 1080) : maxHeight;
  const formatted = formatRealQualityLabel(effectiveHeight, maxWidth);
  return {
    maxWidth,
    maxHeight: effectiveHeight,
    quality: formatted.quality,
    label: formatted.label,
    isHevc,
  };
}

function encodeUtf8Base64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Rewrites <BaseURL> entries inside an MPEG-DASH MPD manifest so dash.js fetches segments through /api/dash-seg/.
 */
export function rewriteDashMpdUrls(mpdXml: string, baseMpdUrl: string, proxyPrefix: string): string {
  return mpdXml.replace(/<BaseURL>([^<]+)<\/BaseURL>/gi, (_, rawTarget: string) => {
    const trimmed = rawTarget.trim();
    if (!trimmed) return `<BaseURL>${rawTarget}</BaseURL>`;
    try {
      const resolved = new URL(trimmed, baseMpdUrl).toString();
      if (proxyPrefix.endsWith('/')) {
        return `<BaseURL>${proxyPrefix}${encodeUtf8Base64Url(resolved)}/</BaseURL>`;
      }
      const proxied = `${proxyPrefix}${encodeURIComponent(resolved)}`.replace(/&/g, '&amp;');
      return `<BaseURL>${proxied}</BaseURL>`;
    } catch {
      return `<BaseURL>${rawTarget}</BaseURL>`;
    }
  });
}

function qualityTierToPixelHeight(quality: RealQualityTier): number {
  switch (quality) {
    case '4K':
      return 2160;
    case '1440p':
      return 1440;
    case '1080p':
      return 1080;
    case '720p':
      return 720;
    case '480p':
      return 480;
    case '380p':
      return 380;
    default:
      return 720;
  }
}

/**
 * Sorts verified native streams strictly prioritizing:
 * 1) Full-length single-part episodes/movies over short split clips
 * 2) Higher real verified pixel height (4K 2160p > 1440p > 1080p > 720p > 480p > 380p)
 * 3) Turkish dubbed mirrors when resolution tier matches
 * 4) Longer episode duration
 */
export function sortVerifiedNativeStreams(
  streams: NativeStreamOption[],
  supportsHevc: boolean = true
): NativeStreamOption[] {
  return [...streams].sort((a, b) => {
    const aCompat = !a.isHevc || supportsHevc ? 1 : 0;
    const bCompat = !b.isHevc || supportsHevc ? 1 : 0;
    if (bCompat !== aCompat) return bCompat - aCompat;

    const aFull = (a.isFullLength ?? ((a.durationSeconds || 0) >= 2400 || a.kind === 'mp4')) ? 1 : 0;
    const bFull = (b.isFullLength ?? ((b.durationSeconds || 0) >= 2400 || b.kind === 'mp4')) ? 1 : 0;
    if (bFull !== aFull) return bFull - aFull;

    const aHeight = a.actualHeight ?? qualityTierToPixelHeight(a.quality);
    const bHeight = b.actualHeight ?? qualityTierToPixelHeight(b.quality);
    // Treat 1080p/4K Turkish Dublaj with top priority over non-dub same-or-lower tier
    const aTier = aHeight >= 2000 ? 4 : aHeight >= 1000 ? 3 : aHeight >= 680 ? 2 : 1;
    const bTier = bHeight >= 2000 ? 4 : bHeight >= 1000 ? 3 : bHeight >= 680 ? 2 : 1;
    if (bTier !== aTier) return bTier - aTier;

    const aDub = a.isTurkishDub ? 1 : 0;
    const bDub = b.isTurkishDub ? 1 : 0;
    if (bDub !== aDub) return bDub - aDub;

    if (bHeight !== aHeight) return bHeight - aHeight;

    return (b.durationSeconds || 0) - (a.durationSeconds || 0);
  });
}

export interface UnifiedPlayableSource {
  id: string;
  engine: 'native' | 'embed';
  index: number;
  label: string;
  quality: RealQualityTier;
  actualHeight: number;
  isTurkishDub: boolean;
  isHevc: boolean;
  isYoutube: boolean;
  durationSeconds?: number;
  provider?: string;
}

/**
 * Ranks all verified playable sources (TR Dublaj, 4K/1080p H.264 Native, 1080p Global Embeds)
 * and returns primary, backups, AND the full ordered list for side-by-side single-row display.
 */
export function partitionPrimaryAndBackupStreams(opts: {
  nativeStreams: NativeStreamOption[];
  embedSources: DirectEmbedSource[];
  supportsHevcMse: boolean;
  preferTurkishContent?: boolean;
  preferTurkishDub?: boolean;
  isAnimationMovie?: boolean;
}): {
  primary: UnifiedPlayableSource | null;
  backups: UnifiedPlayableSource[];
  allRanked: UnifiedPlayableSource[];
} {
  const candidates: UnifiedPlayableSource[] = [];

  opts.nativeStreams.forEach((s, idx) => {
    const h = s.actualHeight ?? qualityTierToPixelHeight(s.quality);
    candidates.push({
      id: s.id,
      engine: 'native',
      index: idx,
      label: s.label,
      quality: s.quality,
      actualHeight: h,
      isTurkishDub: Boolean(s.isTurkishDub),
      isHevc: Boolean(s.isHevc),
      isYoutube: false,
      durationSeconds: s.durationSeconds,
      provider: s.provider,
    });
  });

  opts.embedSources.forEach((e, idx) => {
    const q: RealQualityTier = e.quality || '1080p';
    const h = qualityTierToPixelHeight(q);
    candidates.push({
      id: e.id,
      engine: 'embed',
      index: idx,
      label: e.label,
      quality: q,
      actualHeight: h,
      isTurkishDub: Boolean(e.isTurkishDub),
      isHevc: false,
      isYoutube: e.kind === 'youtube' || Boolean(e.isFallback),
      durationSeconds: e.durationSeconds,
      provider: e.provider || (e.kind === 'youtube' ? 'YouTube HD' : 'Canlı Oynatıcı'),
    });
  });

  if (candidates.length === 0) {
    return { primary: null, backups: [], allRanked: [] };
  }

  const maxNativeDur = candidates
    .filter((c) => c.engine === 'native')
    .reduce((acc, c) => Math.max(acc, c.durationSeconds || 0), 0);

  const stronglyPreferTrDub = Boolean(opts.preferTurkishDub || opts.isAnimationMovie);

  const scoreCandidate = (c: UnifiedPlayableSource): number => {
    let score = 0;
    // Incompatible HEVC on non-HEVC browser gets severely penalized so H.264 / Global 1080p wins automatically
    if (c.isHevc && !opts.supportsHevcMse) score -= 5000;

    // Resolution tier dominance: 4K/1080p ALWAYS beats 720p/480p/380p
    if (c.actualHeight >= 2000) score += 2400;
    else if (c.actualHeight >= 1350) score += 2200;
    else if (c.actualHeight >= 1000) score += 2000;
    else if (c.actualHeight >= 680) score += 1100;
    else score += 200; // 480p/380p strictly demoted

    // Native proxy streams beat external iframes at the same resolution tier
    if (c.engine === 'native') {
      score += 320;
    } else if (!c.isYoutube) {
      // Verified global 1080p/4K players (VidRock, VidSrc, 2Embed, VidSpark) beat 720p native & YouTube
      score += 210;
    } else {
      // YouTube is secondary UNLESS it is a substantially longer Turkish full episode (>= 4800s & 1.25x longer than native)
      // OR a Turkish-dubbed animation/cartoon when no other TR dub exists
      const isMuchLongerTurkishEp =
        Boolean(opts.preferTurkishContent) &&
        (c.durationSeconds || 0) >= Math.max(4800, Math.round(maxNativeDur * 1.25));
      score += isMuchLongerTurkishEp ? 650 : -120;
    }

    // Turkish Dublaj bonus: mandatory top priority for animation movies or when user selected TR Dublaj!
    if (c.isTurkishDub && c.actualHeight >= 680) {
      score += stronglyPreferTrDub ? 1600 : 420;
    } else if (c.isTurkishDub && stronglyPreferTrDub) {
      score += 900;
    }

    // Longer full-length runtime preference for Turkish series
    if (opts.preferTurkishContent && c.durationSeconds) {
      if (c.durationSeconds >= 4500) score += 260;
      else if (c.durationSeconds >= 2700) score += 140;
    }

    return score;
  };

  const ranked = [...candidates].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
  return {
    primary: ranked[0],
    backups: ranked.slice(1),
    allRanked: ranked,
  };
}

/**
 * Rewrites #EXT-X-MEDIA:TYPE=AUDIO lines in an HLS master playlist so the requested language
 * (e.g. 'tur' for Turkish Dublaj or 'eng' for Original English) becomes DEFAULT=YES,AUTOSELECT=YES.
 */
export function rewriteHlsMasterDefaultAudio(
  manifestText: string,
  preferLang: 'tur' | 'eng'
): string {
  if (!manifestText || !manifestText.includes('#EXT-X-MEDIA:TYPE=AUDIO')) {
    return manifestText;
  }
  const targetRx =
    preferLang === 'tur'
      ? /LANGUAGE="(?:tur|tr|turkish)"|NAME="[^"]*(?:turk|türk)/i
      : /LANGUAGE="(?:eng|en|english)"|NAME="[^"]*(?:eng|ing|orig)/i;

  const lines = manifestText.split(/\r?\n/);
  const hasTarget = lines.some((l) => l.startsWith('#EXT-X-MEDIA:TYPE=AUDIO') && targetRx.test(l));
  if (!hasTarget) return manifestText;

  return lines
    .map((line) => {
      if (!line.startsWith('#EXT-X-MEDIA:TYPE=AUDIO')) return line;
      const isMatch = targetRx.test(line);
      let updated = line
        .replace(/DEFAULT=(?:YES|NO)/gi, `DEFAULT=${isMatch ? 'YES' : 'NO'}`)
        .replace(/AUTOSELECT=(?:YES|NO)/gi, `AUTOSELECT=${isMatch ? 'YES' : 'NO'}`);
      if (!/DEFAULT=/i.test(updated)) {
        updated += `,DEFAULT=${isMatch ? 'YES' : 'NO'}`;
      }
      if (!/AUTOSELECT=/i.test(updated)) {
        updated += `,AUTOSELECT=${isMatch ? 'YES' : 'NO'}`;
      }
      return updated;
    })
    .join('\n');
}

/**
 * Decodes raw subtitle file bytes cleanly, auto-detecting Windows-1254 (Turkish ANSI)
 * when UTF-8 decoding produces U+FFFD replacement glyphs.
 */
export function decodeSubtitleBuffer(rawBytes: Uint8Array | ArrayBuffer, declaredEncoding?: string): string {
  const bytes = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
  const enc = (declaredEncoding || '').toLowerCase();
  if (enc.includes('1254') || enc.includes('latin5') || enc.includes('iso-8859-9')) {
    return new TextDecoder('windows-1254').decode(bytes);
  }
  const utf8Text = new TextDecoder('utf-8').decode(bytes);
  if (utf8Text.includes('\uFFFD')) {
    return new TextDecoder('windows-1254').decode(bytes);
  }
  return utf8Text;
}

/**
 * Enforces automatic highest quality lock:
 * Strictly selects 1080p if available; otherwise falls back to 720p.
 * Never selects lower bitrates (480p/360p) when 1080p or 720p exists.
 */
export function selectLockedHighestQuality(
  variants: StreamVariant[],
  preferredServerId?: string
): StreamVariant {
  if (!variants || variants.length === 0) {
    throw new Error('No stream variants available');
  }

  if (preferredServerId) {
    const serverMatch = variants.find((v) => v.serverId === preferredServerId);
    if (serverMatch) return serverMatch;
  }

  const sorted = [...variants].sort((a, b) => {
    if (b.resolution !== a.resolution) {
      return b.resolution - a.resolution;
    }
    return b.bitrateKbps - a.bitrateKbps;
  });

  const best1080 = sorted.find((v) => v.resolution === 1080);
  if (best1080) return best1080;

  const best720 = sorted.find((v) => v.resolution === 720);
  if (best720) return best720;

  return sorted[0];
}

/**
 * Always picks the index of the highest resolution / bitrate level in an HLS manifest.
 * Prevents falling back to Level 0 (e.g., 224x100 144p) when widescreen heights (e.g. 720 or 1080) exist.
 */
export function pickHighestHlsLevelIndex(
  levels: Array<{ width?: number; height?: number; bitrate?: number }>
): number {
  if (!levels || levels.length === 0) return -1;

  let bestIndex = levels.length - 1;
  let bestScore = -1;

  levels.forEach((lvl, idx) => {
    const pixels = (lvl.width || 0) * (lvl.height || 0);
    const heightScore = (lvl.height || 0) * 10000;
    const bitrateScore = Math.floor((lvl.bitrate || 0) / 1000);
    const score = pixels + heightScore + bitrateScore;
    if (score >= bestScore) {
      bestScore = score;
      bestIndex = idx;
    }
  });

  return bestIndex;
}

/**
 * Normalizes common user typos and phonetic spellings for Turkish, global, and anime searches.
 */
export function normalizeSearchQuery(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  const typoMap: Record<string, string> = {
    doreamon: 'doraemon',
    doramon: 'doraemon',
    doraeman: 'doraemon',
    doremon: 'doraemon',
    ertugrul: 'Diriliş Ertuğrul',
    'dirilis ertugrul': 'Diriliş Ertuğrul',
    'diriliş ertugrul': 'Diriliş Ertuğrul',
    'kurtlar vadisi': 'Kurtlar Vadisi',
    'stranger thing': 'Stranger Things',
    'breaking bad': 'Breaking Bad',
    interstelar: 'Interstellar',
    incepsion: 'Inception',
    'la casa de papel': 'Money Heist',
  };
  const sortedEntries = Object.entries(typoMap).sort((a, b) => b[0].length - a[0].length);
  for (const [wrong, right] of sortedEntries) {
    if (lower === wrong || lower.includes(wrong)) {
      return lower.replace(wrong, right);
    }
  }
  return trimmed;
}

/**
 * Folds Turkish diacritics to ASCII equivalents for resilient matching.
 */
export function foldTurkishText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Bidirectional Turkish <-> English title alias pairs for classic and modern Turkish series
 * plus popular global shows so searching in either language always matches both catalogs and streams.
 */
export const TURKISH_SHOW_BILINGUAL_ALIASES: Array<[string, string]> = [
  ['Elveda Rumeli', 'Farewell Rumelia'],
  ['Aslan Ailem', 'My Lion Family'],
  ['Diriliş Ertuğrul', 'Resurrection: Ertugrul'],
  ['Kuruluş Osman', 'The Ottoman'],
  ['Muhteşem Yüzyıl', 'Magnificent Century'],
  ['Aşk-ı Memnu', 'Forbidden Love'],
  ['Kurtlar Vadisi', 'Valley of the Wolves'],
  ['Şahsiyet', 'Persona'],
  ['Bir Başkadır', 'Ethos'],
  ['Avrupa Yakası', 'European Side'],
  ['Yaprak Dökümü', 'The Fall of Leaves'],
  ['Kuzey Güney', 'North South'],
  ['Kara Sevda', 'Endless Love'],
  ['Kara Para Aşk', 'Black Money Love'],
  ['Kiralık Aşk', 'Love for Rent'],
  ['Çukur', 'The Pit'],
  ['İçerde', 'Insider'],
  ['Leyla ile Mecnun', 'Leyla and Mecnun'],
  ['Behzat Ç.', 'Behzat C.'],
  ['Ezel', 'Ezel'],
  ['Canım Ailem', 'My Dear Family'],
  ['Yabancı Damat', 'Foreign Groom'],
  ['Sen Çal Kapımı', 'Love Is in the Air'],
  ['Yargı', 'Family Secrets'],
  ['Kızılcık Şerbeti', 'Cranberry Sorbet'],
  ['Yalı Çapkını', 'Golden Boy'],
  ['Süper Baba', 'Super Dad'],
  ['Bizimkiler', 'Our Folks'],
  ['Adını Feriha Koydum', 'I Named Her Feriha'],
  ['Fatmagülün Suçu Ne', 'What is Fatmaguls Fault'],
  ['Gibi', 'As If'],
];

export const GLOBAL_BILINGUAL_ALIASES: Array<[string, string]> = [
  ['La Casa de Papel', 'Money Heist'],
  ['Taht Oyunları', 'Game of Thrones'],
  ['Harry Potter ve Felsefe Taşı', "Harry Potter and the Philosopher's Stone"],
  ['Harry Potter ve Felsefe Taşı', "Harry Potter and the Sorcerer's Stone"],
  ['Harry Potter ve Sırlar Odası', 'Harry Potter and the Chamber of Secrets'],
  ['Harry Potter ve Azkaban Tutsağı', 'Harry Potter and the Prisoner of Azkaban'],
  ['Harry Potter ve Ateş Kadehi', 'Harry Potter and the Goblet of Fire'],
  ['Harry Potter ve Zümrüdüanka Yoldaşlığı', 'Harry Potter and the Order of the Phoenix'],
  ['Harry Potter ve Melez Prens', 'Harry Potter and the Half-Blood Prince'],
  ['Harry Potter ve Ölüm Yadigarları', 'Harry Potter and the Deathly Hallows'],
  ['Yıldızlararası', 'Interstellar'],
  ['Başlangıç', 'Inception'],
  ['Esaretin Bedeli', 'The Shawshank Redemption'],
  ['Kara Şövalye', 'The Dark Knight'],
  ['Baba', 'The Godfather'],
  ['Yüzüklerin Efendisi', 'The Lord of the Rings'],
  ['Dövüş Kulübü', 'Fight Club'],
  ['Ucuz Roman', 'Pulp Fiction'],
  ['Sürekli Dizi', 'Regular Show'],
  ['Bakugan', 'Bakugan Battle Brawlers'],
  ['Yedi Ölümcül Günah', 'The Seven Deadly Sins'],
  ['Nanatsu no Taizai', 'The Seven Deadly Sins'],
  ['Muhteşem Gumball', 'The Amazing World of Gumball'],
  ['Gumball', 'The Amazing World of Gumball'],
  ['Esrarengiz Kasaba', 'Gravity Falls'],
  ['Macera Zamanı', 'Adventure Time'],
  ['SüngerBob KarePantolon', 'SpongeBob SquarePants'],
  ['Sünger Bob', 'SpongeBob SquarePants'],
  ['Kafadar Ayılar', 'We Bare Bears'],
  ['Genç Titanlar', 'Teen Titans Go!'],
  ['Samuray Jack', 'Samurai Jack'],
  ['Avatar: Son Havabükücü', 'Avatar: The Last Airbender'],
  ['Kaptan Tsubasa', 'Captain Tsubasa'],
  ['Saldırı Titanı', 'Attack on Titan'],
  ['Shingeki no Kyojin', 'Attack on Titan'],
  ['Ölüm Defteri', 'Death Note'],
  ['İblis Keser', 'Demon Slayer'],
  ['Kimetsu no Yaiba', 'Demon Slayer'],
  ['Şirinler', 'The Smurfs'],
  ['Tom ve Jerry', 'Tom and Jerry'],
  ['Örümcek Adam', 'Spider-Man'],
  ['Ejderha Topu', 'Dragon Ball'],
  // Popular Animation Movies (Mandatory Turkish Dublaj matching!)
  ['Şrek', 'Shrek'],
  ['Şrek 2', 'Shrek 2'],
  ['Şrek 3', 'Shrek the Third'],
  ['Şrek Üç', 'Shrek the Third'],
  ['Şrek: Sonsuza Dek Mutlu', 'Shrek Forever After'],
  ['Ters Yüz', 'Inside Out'],
  ['Ters Yüz 2', 'Inside Out 2'],
  ['Oyuncak Hikayesi', 'Toy Story'],
  ['Oyuncak Hikayesi 2', 'Toy Story 2'],
  ['Oyuncak Hikayesi 3', 'Toy Story 3'],
  ['Oyuncak Hikayesi 4', 'Toy Story 4'],
  ['Karlar Ülkesi', 'Frozen'],
  ['Karlar Ülkesi 2', 'Frozen II'],
  ['Buz Devri', 'Ice Age'],
  ['Buz Devri 2: Erime Başlıyor', 'Ice Age: The Meltdown'],
  ['Buz Devri 3: Dinozorların Şafağı', 'Ice Age: Dawn of the Dinosaurs'],
  ['Buz Devri 4: Kıtalar Ayrılıyor', 'Ice Age: Continental Drift'],
  ['Buz Devri 5: Büyük Çarpışma', 'Ice Age: Collision Course'],
  ['Kayıp Balık Nemo', 'Finding Nemo'],
  ['Kayıp Balık Dori', 'Finding Dory'],
  ['Ejderhanı Nasıl Eğitirsin', 'How to Train Your Dragon'],
  ['Ejderhanı Nasıl Eğitirsin 2', 'How to Train Your Dragon 2'],
  ['Kung Fu Panda', 'Kung Fu Panda'],
  ['Arabalar', 'Cars'],
  ['Arabalar 2', 'Cars 2'],
  ['Arabalar 3', 'Cars 3'],
  ['Ratatuy', 'Ratatouille'],
  ['Yukarı Bak', 'Up'],
  ['Sevimli Canavarlar', 'Monsters, Inc.'],
  ['Sevimli Canavarlar Üniversitesi', 'Monsters University'],
  ['İnanılmaz Aile', 'The Incredibles'],
  ['İnanılmaz Aile 2', 'Incredibles 2'],
  ['Çılgın Hırsız', 'Despicable Me'],
  ['Çılgın Hırsız 2', 'Despicable Me 2'],
  ['Minyonlar', 'Minions'],
  ['Örümcek-Adam: Örümcek Evreninde', 'Spider-Man: Into the Spider-Verse'],
  ['Örümcek-Adam: Örümcek Evrenine Geçiş', 'Spider-Man: Across the Spider-Verse'],
  ['Koko', 'Coco'],
  ['Zootropolis: Hayvanlar Şehri', 'Zootopia'],
  ['Zootropolis', 'Zootopia'],
  ['Moana', 'Moana'],
  ['Cesur', 'Brave'],
  ['Karmakarışık', 'Tangled'],
  ['Aslan Kral', 'The Lion King'],
  ['Güzel ve Çirkin', 'Beauty and the Beast'],
  ['Ruhların Kaçışı', 'Spirited Away'],
  ['Yürüyen Şato', "Howl's Moving Castle"],
  ['Komşum Totoro', 'My Neighbor Totoro'],
  ['Süper Mario Kardeşler Filmi', 'The Super Mario Bros. Movie'],
  ['Çizmeli Kedi', 'Puss in Boots'],
  ['Çizmeli Kedi: Son Dilek', 'Puss in Boots: The Last Wish'],
  ['Madagaskar', 'Madagascar'],
  ['Vol-İ', 'WALL-E'],
  ['Büyük Kahraman 6', 'Big Hero 6'],
  ['Oyunbozan Ralph', 'Wreck-It Ralph'],
  ['Enkanto: Sihirli Dünya', 'Encanto'],
  ['Luka', 'Luca'],
  ['Ruh', 'Soul'],
  ['Elemental: Doğanın Güçleri', 'Elemental'],
  ['Vahşi Robot', 'The Wild Robot'],
  ['Koralin ve Gizli Dünya', 'Coraline'],
  ['Ölü Gelin', 'Corpse Bride'],
];

/**
 * Bidirectional Turkish <-> English title alias pairs across Turkish series, cartoons, anime & popular global films.
 */
export const BILINGUAL_TITLE_ALIASES: Array<[string, string]> = [
  ...TURKISH_SHOW_BILINGUAL_ALIASES,
  ...GLOBAL_BILINGUAL_ALIASES,
];

/**
 * Detects whether a title or genres represent an anime, animated cartoon series, or animated feature film.
 */
export function isAnimeOrCartoonTitle(
  title: string,
  originalTitle?: string,
  genres?: string[]
): boolean {
  const combined = foldTurkishText(`${title || ''} ${originalTitle || ''} ${(genres || []).join(' ')}`);
  if (!combined.trim()) return false;
  return /\b(bakugan|surekli dizi|regular show|nanatsu|seven deadly sins|yedi olumcul gunah|doraemon|doreamon|gumball|esrarengiz kasaba|gravity falls|macera zamani|adventure time|sungerbob|sunger bob|spongebob|ben 10|kafadar ayilar|bare bears|teen titans|genc titanlar|samurai jack|samuray jack|avatar|tsubasa|naruto|one piece|dragon ball|pokemon|attack on titan|shingeki|death note|demon slayer|kimetsu|bleach|jujutsu|my hero academia|hunter x hunter|fullmetal|tokyo ghoul|sirinler|smurfs|tom and jerry|tom ve jerry|scooby|cedric|keloglan|rafadan tayfa|kral sakir|pepee|cizgi|anime|animation|animasyon|shrek|srek|inside out|ters yuz|toy story|oyuncak hikayesi|frozen|karlar ulkesi|ice age|buz devri|finding nemo|finding dory|kayip balik|how to train your dragon|ejderhani|kung fu panda|ratatouille|ratatuy|monsters inc|monsters university|sevimli canavarlar|incredibles|inanilmaz aile|despicable me|cilgin hirsiz|minions|minyonlar|spider-verse|spiderverse|zootopia|zootropolis|moana|tangled|karmakarisik|lion king|aslan kral|spirited away|ruhlarin kacisi|moving castle|totoro|puss in boots|cizmeli kedi|madagascar|madagaskar|wall-e|vol-i|encanto|enkanto|coco|koko|big hero 6|wreck-it ralph|pixar|dreamworks|ghibli|wild robot|vahsi robot|super mario|coraline|koralin|corpse bride|olu gelin|arabalar|cars|yukari bak)\b/.test(
    combined
  );
}

/**
 * Detects whether a movie is an animation feature film where Turkish dubbing is mandatory priority.
 */
export function isAnimationMovieTitle(
  title: string,
  type: 'series' | 'movie',
  originalTitle?: string,
  genres?: string[]
): boolean {
  if (type !== 'movie') return false;
  return isAnimeOrCartoonTitle(title, originalTitle, genres);
}

/**
 * Returns bilingual TR + EN title variants for a query or title (e.g. "Farewell Rumelia" -> ["Farewell Rumelia", "Elveda Rumeli"]).
 */
export function getBilingualTitleVariants(rawTitle: string): string[] {
  const cleaned = (rawTitle || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const normalized = normalizeSearchQuery(cleaned);
  const foldedCleaned = foldTurkishText(cleaned);
  const foldedNorm = foldTurkishText(normalized);

  const variants: string[] = [];
  const pushUnique = (val: string) => {
    const t = val.trim();
    if (!t) return;
    const f = foldTurkishText(t);
    if (!variants.some((v) => foldTurkishText(v) === f)) {
      variants.push(t);
    }
  };

  pushUnique(cleaned);
  if (normalized && foldedNorm !== foldedCleaned) {
    pushUnique(normalized);
  }

  for (const [trTitle, enTitle] of BILINGUAL_TITLE_ALIASES) {
    const fTr = foldTurkishText(trTitle);
    const fEn = foldTurkishText(enTitle);
    if (
      foldedCleaned === fTr ||
      foldedCleaned === fEn ||
      foldedNorm === fTr ||
      foldedNorm === fEn ||
      (fTr.length >= 5 && foldedCleaned.includes(fTr)) ||
      (fEn.length >= 5 && foldedCleaned.includes(fEn)) ||
      (fEn.length >= 6 && foldedCleaned.length >= 6 && levenshteinDistance(foldedCleaned, fEn) <= 2) ||
      (fTr.length >= 6 && foldedCleaned.length >= 6 && levenshteinDistance(foldedCleaned, fTr) <= 2)
    ) {
      pushUnique(trTitle);
      pushUnique(enTitle);
    }
  }

  return variants;
}

/**
 * Detects whether a title refers to a Turkish production (excluding global Hollywood films translated into Turkish).
 */
export function isTurkishSeriesTitle(title: string, originalTitle?: string): boolean {
  const combined = foldTurkishText(`${title || ''} ${originalTitle || ''}`);
  if (!combined.trim()) return false;

  for (const [trTitle, enTitle] of TURKISH_SHOW_BILINGUAL_ALIASES) {
    const fTr = foldTurkishText(trTitle);
    const fEn = foldTurkishText(enTitle);
    if (combined.includes(fTr) || (fEn.length >= 5 && combined.includes(fEn))) {
      return true;
    }
  }

  return /\b(ertugrul|kurtlar|ezel|behzat|leyla|mecnun|sahsiyet|dirilis|masum|atiye|kulup|baskadir|osman|aslan ailem|elveda rumeli|rumelia|cukur|icerde|avrupa yakasi|yaprak dokumu|ask-i memnu|aski memnu|muhtesem yuzyil|kuzey guney|kara sevda|yargi|kizilcik|yali capkini|gibi|canim ailem|yerli|trt|atv|kanal d|show tv|star tv)\b/.test(
    combined
  );
}

/**
 * Ranks search results so exact full-title matches (e.g. movie "Pulsar" for query "Pulsar")
 * ALWAYS appear ahead of loose prefix/partial matches (e.g. series "Pulse").
 */
export function scoreSearchResultExactness(
  itemTitle: string,
  originalTitle: string | undefined,
  queryVariants: string[]
): number {
  const stripParens = (s: string) =>
    foldTurkishText(s)
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const cleanTitle = stripParens(itemTitle);
  const cleanOrig = stripParens(originalTitle || '');
  let best = 0;

  for (const q of queryVariants) {
    const cleanQ = stripParens(q);
    if (!cleanQ) continue;

    if (cleanTitle === cleanQ || cleanOrig === cleanQ) {
      best = Math.max(best, 1000);
      continue;
    }

    const qWords = cleanQ.split(' ').filter(Boolean);
    const titleWords = cleanTitle.split(' ').filter(Boolean);

    if (cleanTitle.startsWith(`${cleanQ} `) || cleanOrig.startsWith(`${cleanQ} `)) {
      best = Math.max(best, 800);
    } else if (
      qWords.length > 0 &&
      qWords.every((w) => titleWords.includes(w))
    ) {
      const lengthPenalty = Math.max(0, titleWords.length - qWords.length) * 35;
      best = Math.max(best, 650 - lengthPenalty);
    } else if (cleanTitle.includes(cleanQ) || cleanOrig.includes(cleanQ)) {
      best = Math.max(best, 400);
    } else if (
      qWords.length > 0 &&
      qWords.every((w) => cleanTitle.includes(w) || cleanOrig.includes(w))
    ) {
      best = Math.max(best, 220);
    } else {
      best = Math.max(best, 50);
    }
  }

  return best;
}

/**
 * Scores an OpenSubtitles release candidate so modern 1080p/4K BluRay & WEB-DL releases
 * outrank legacy 25fps XviD/DVD rips (eliminating systematic subtitle sync drift).
 */
export function scoreSubtitleReleaseMatch(
  releaseName: string = '',
  downloadsCount: number | string = 0
): number {
  const lower = releaseName.toLowerCase();
  const dl = Number(downloadsCount || 0) || 0;
  let score = Math.min(50000, dl);
  if (/(2160p|4k|uhd)/.test(lower)) score += 90000;
  if (/1080p/.test(lower)) score += 85000;
  if (/(bluray|bdrip|brrip|remux)/.test(lower)) score += 70000;
  if (/(web-dl|webdl|webrip|amzn|nf|dsnp|hmax)/.test(lower)) score += 65000;
  if (/720p/.test(lower)) score += 45000;
  if (/(yify|yts|rarbg|sparks|framestor)/.test(lower)) score += 20000;
  if (/(xvid|dvdrip|dvdscr|cam|hdcam|telesync|\bts\b)/.test(lower)) score -= 35000;
  return score;
}

/**
 * Normalizes a Stremio addon manifest URL (supports stremio://, https://.../manifest.json, or base URL).
 */
export function normalizeStremioAddonBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const httpUrl = trimmed.replace(/^stremio:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(httpUrl)) return '';
  return httpUrl.replace(/\/manifest\.json\/?$/i, '').replace(/\/+$/, '');
}

/**
 * Parses a Stremio stream object's name & description for honest pixel resolution and Turkish dub flags.
 */
export function parseStremioStreamMetadata(
  name: string = '',
  description: string = ''
): {
  actualHeight: number;
  quality: RealQualityTier;
  isTurkishDub: boolean;
  label: string;
} {
  const combined = `${name} ${description}`;
  const lower = combined.toLowerCase();

  let actualHeight = 1080;
  if (/(2160p|\b4k\b|uhd)/i.test(combined)) actualHeight = 2160;
  else if (/1440p|\b2k\b/i.test(combined)) actualHeight = 1440;
  else if (/1080p|fhd/i.test(combined)) actualHeight = 1080;
  else if (/720p|\bhd\b/i.test(combined)) actualHeight = 720;
  else if (/480p|\bsd\b/i.test(combined)) actualHeight = 480;

  const fmt = formatRealQualityLabel(actualHeight);
  const isTurkishDub =
    /🇹🇷|\[tr\]|\b(turkish|turkce|türkçe|tr[ ._-]?dub|dublaj|dual[ ._-]?tr|multi[ ._-]?tur)\b/i.test(
      lower
    );

  const label = isTurkishDub ? `TR Dublaj · ${fmt.quality}` : `Stremio · ${fmt.quality}`;
  return {
    actualHeight,
    quality: fmt.quality,
    isTurkishDub,
    label,
  };
}

/**
 * Hard-rejects Hindi/Indian/South Asian/unrelated foreign dubs and fan uploads when the user is searching in Turkish/English.
 */
export function hasForbiddenForeignLanguageSignal(
  videoTitle: string,
  langCode?: string,
  allowLatinForeign: boolean = false
): boolean {
  const raw = videoTitle || '';
  // Reject Devanagari (Hindi/Marathi), Tamil, Telugu, Malayalam, Kannada, Bengali, Arabic, Thai scripts
  if (/[\u0900-\u0D7F\u0600-\u06FF\u0E00-\u0E7F]/.test(raw)) {
    return true;
  }
  const lc = (langCode || '').toLowerCase().trim();
  if (['hi', 'ur', 'ta', 'te', 'ml', 'kn', 'bn', 'mr', 'gu', 'pa', 'id', 'vi', 'th', 'ar'].includes(lc)) {
    return true;
  }
  const folded = foldTurkishText(raw);
  if (
    /\b(hindi|urdu|tamil|telugu|malayalam|kannada|bengali|marathi|punjabi|bhojpuri|hindistanca|in hindi|hindi dubbed|bahasa|indonesian|tagalog|vietnamese|thai dub|arabic sub|arabic dub)\b/.test(
      folded
    )
  ) {
    return true;
  }
  if (
    !allowLatinForeign &&
    /\b(dublado|legendado|no brasil|temporada|en espanol|sub espanol|latino|capitulo|озвучка|на русском|русская)\b/.test(
      folded
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Rejects non-movie/non-episode uploads such as video game walkthroughs, Minecraft/Roblox maps,
 * mobile gacha games (e.g. 7DS Grand Cross), streamers/Twitch/Kick VODs, manga chapter reactions,
 * AMVs, audiobooks, reviews, behind-the-scenes, trailers, and concert clips.
 */
export function isValidVideoCandidateTitle(videoTitle: string): boolean {
  const folded = foldTurkishText(videoTitle);
  if (!folded) return false;
  if (
    /\b(fragman|tanitim|teaser|trailer|ozet|kamera arkasi|klip|walkthrough|gameplay|game play|ps2|ps3|ps4|ps5|xbox|nintendo|pc game|mobile game|remastered 4k 60fps|minecraft|roblox|fortnite|valorant|grand cross|7dsgc|7ds|gacha|speedrun|lets play|let s play|playthrough|boss fight|summon|summons|tier list|pvp|modpack|harita|haritasi|oyun|oyunu|oynuyoruz|oynadik|yayin|yayinci|twitch|kick|canli yayin|review|reviews|facts|details and|explained|breakdown|recap|summary|easter eggs|audiobook|sesli kitap|reaction|reactions|tepki|live reaction|chapter|manga|spoiler|spoilers|amv|nightcore|soundtrack|ost|karaoke|ambience|ambient|meditation|live concert|full concert|concert live|symphony concert|festival|fest|live at|dj set|remix|podcast|analiz|inceleme|elestiri|teori|kesit|kesitleri|komik anlar|en iyi anlar|unboxing|kutu acilimi|oyuncak|toy review|lego|parodi|parody|shorts|opening|ending)\b/.test(
      folded
    )
  ) {
    return false;
  }
  return !/(аудиокнига|аудиоспектакль|разбор пол|за кадром|музыка и атмосфера|прохождение|геймплей|стрим)/.test(folded);
}

/**
 * Scores a Dailymotion/Rutube/Mail.ru video title against target show/movie names and requested episode number.
 * Strictly prevents false positives like "Canım Ailem", "Minecraft Regular Show", "7DS Grand Cross", Hindi dubs, or wrong episodes.
 */
export function scoreDailymotionEpisodeMatch(
  videoTitle: string,
  showTitles: string[],
  episode: number,
  durationSeconds: number,
  options?: {
    minDurationSeconds?: number;
    langCode?: string;
    isTurkishShow?: boolean;
    isCartoonOrAnime?: boolean;
    season?: number;
    episodeTitle?: string;
  }
): number {
  const foldedVideo = foldTurkishText(videoTitle);
  if (!foldedVideo) return -1;

  const minDur = options?.minDurationSeconds ?? (options?.isCartoonOrAnime ? 540 : 720);
  if (durationSeconds < minDur) return -1;
  if (!isValidVideoCandidateTitle(videoTitle)) {
    return -1;
  }
  if (hasForbiddenForeignLanguageSignal(videoTitle, options?.langCode, false)) {
    // Allow long Portuguese/Spanish Turkish-drama archives ONLY if duration >= 45 min AND Turkish show
    const isLongTrSoapArchive =
      Boolean(options?.isTurkishShow) &&
      durationSeconds >= 2700 &&
      !hasForbiddenForeignLanguageSignal(videoTitle, options?.langCode, true);
    if (!isLongTrSoapArchive) {
      return -1;
    }
  }
  if (/\b(resumen|highlights|compilation|montage|derleme|best moments|tum bolumler|butun bolumler|maraton|marathon)\b/.test(foldedVideo)) {
    return -1;
  }

  // Must match at least one show title as an exact bounded phrase (or all whole significant words for long 4+ word titles)
  const normalizedVideo = foldedVideo.replace(/[^a-z0-9]+/g, ' ').trim();
  let matchedTitle = false;
  let matchedSingleWordTitle = false;
  for (const st of showTitles) {
    const foldedShow = foldTurkishText(st);
    if (!foldedShow) continue;
    const normalizedShow = foldedShow.replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normalizedShow) continue;
    const allWords = normalizedShow.split(' ').filter(Boolean);
    const sigWords = allWords.filter((w) => w.length >= 3);

    if (allWords.length <= 1) {
      const targetWord = allWords[0];
      if (targetWord && new RegExp(`(?:^|\\s)${targetWord}(?:$|\\s)`).test(normalizedVideo)) {
        matchedSingleWordTitle = true;
        matchedTitle = true;
        break;
      }
      continue;
    }

    if (new RegExp(`(?:^|\\s)${normalizedShow}(?:$|\\s)`).test(normalizedVideo)) {
      matchedTitle = true;
      break;
    }

    if (allWords.length >= 4 && sigWords.length >= 3) {
      if (sigWords.every((w) => new RegExp(`(?:^|\\s)${w}(?:$|\\s)`).test(normalizedVideo))) {
        matchedTitle = true;
        break;
      }
    }
  }
  if (!matchedTitle) return -1;

  // Reject explicit season mismatch (e.g. "2. sezon" or "S02E01" when user requested season 1)
  const reqSeason = options?.season ?? 1;
  const seasonNumMatch = foldedVideo.match(
    /(?:^|[^0-9])(\d{1,2})\s*\.?\s*sezon\b|\bsezon\s*0?(\d{1,2})\b|\bs0?(\d{1,2})[ ._x-]*e0?\d{1,3}\b|\bseason\s*0?(\d{1,2})\b/
  );
  const foundSeasonNum = Number(
    seasonNumMatch?.[1] || seasonNumMatch?.[2] || seasonNumMatch?.[3] || seasonNumMatch?.[4] || 0
  );
  if (foundSeasonNum > 0 && foundSeasonNum !== reqSeason) {
    return -1;
  }

  let score = 50;

  // Check explicit episode number match (e.g., "2. bolum", "2 blm", "birinci bolum", "episode 2", "ep 2", "s01e02")
  const epStr = String(episode);
  const explicitEpPatterns = [
    new RegExp(`(?:^|[^0-9])0?${epStr}\\s*\\.?\\s*(?:bolum|blm)\\b`),
    new RegExp(`\\b(?:bolum|blm|episode|ep|capitulo|cap)\\s*\\.?\\s*0?${epStr}(?:$|[^0-9])`),
    new RegExp(`\\bs0?${reqSeason}[ ._x-]*e0?${epStr}(?:$|[^0-9])`),
    ...(reqSeason === 1 ? [new RegExp(`\\bs0?1[ ._x-]*e0?${epStr}(?:$|[^0-9])`)] : []),
    new RegExp(`(?:^|\\s)#0?${epStr}(?:$|[^0-9])`),
    ...(episode === 1 ? [/\b(?:birinci|ilk)\s+bolum\b/] : []),
  ];

  const isExplicitExactEp = explicitEpPatterns.some((rx) => rx.test(foldedVideo));
  const otherNumMatch = foldedVideo.match(
    /(?:^|[^0-9])(\d{1,3})\s*\.?\s*(?:bolum|blm)\b|\b(?:bolum|blm|capitulo|cap|episode|ep)\s*(?:no\s*)?\.?\s*0?(\d{1,3})(?:$|[^0-9])|\bs0?\d+[ ._x-]*e0?(\d{1,3})(?:$|[^0-9])/
  );
  const foundExplicitEpNum = Number(otherNumMatch?.[1] || otherNumMatch?.[2] || otherNumMatch?.[3] || 0);

  // Also check explicit "Parte N" / "Part N" ONLY if no bolum/capitulo/episode marker was found
  const parteMatch = foldedVideo.match(/\b(?:parte|part)\s*0?(\d{1,2})\b/);
  const foundParteNum = foundExplicitEpNum === 0 && parteMatch ? Number(parteMatch[1] || 0) : 0;

  if (foundExplicitEpNum > 0 && foundExplicitEpNum !== episode && !isExplicitExactEp) {
    return -1;
  }
  if (foundParteNum > 0 && foundParteNum !== episode) {
    return -1;
  }

  // Check episode title match (critical for Regular Show / cartoons where YouTube uploads use episode titles!)
  let matchedEpisodeTitle = false;
  if (options?.episodeTitle) {
    const cleanEpTitle = foldTurkishText(options.episodeTitle)
      .replace(/^\d+\s*\.?\s*bolum\s*[:\-–—]?\s*/i, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const epWords = cleanEpTitle.split(' ').filter((w) => w.length >= 3 && !/^(the|and|for|with|bolum|episode|pilot)$/.test(w));
    if (cleanEpTitle.length >= 4 && normalizedVideo.includes(cleanEpTitle)) {
      matchedEpisodeTitle = true;
    } else if (epWords.length >= 2 && epWords.every((w) => new RegExp(`(?:^|\\s)${w}(?:$|\\s)`).test(normalizedVideo))) {
      matchedEpisodeTitle = true;
    }
  }

  const hasLooseEpNum = new RegExp(`(?:^|\\s|-|\\|)0?${epStr}(?:$|\\s|-|\\|)`).test(foldedVideo);

  // CRITICAL DEDUP GUARD:
  // 1) Single-word titles (like "Pulsar" or "Bakugan") require explicit episode marker or episode title match.
  // 2) Cartoons/Anime (like Regular Show / Sürekli Dizi) ALWAYS require an explicit episode marker OR episode title match
  //    so a generic unnumbered upload NEVER repeats across Episode 1, 2, 3, 4!
  // 3) Any episode > 1 requires explicit episode marker, part number, loose episode number, or episode title match!
  if (matchedSingleWordTitle && !isExplicitExactEp && foundExplicitEpNum !== episode && !matchedEpisodeTitle) {
    return -1;
  }
  if (options?.isCartoonOrAnime && !isExplicitExactEp && !matchedEpisodeTitle) {
    return -1;
  }
  if (episode > 1 && !isExplicitExactEp && foundParteNum !== episode && !matchedEpisodeTitle && !hasLooseEpNum) {
    return -1;
  }

  if (isExplicitExactEp) {
    score += 140;
  } else if (matchedEpisodeTitle) {
    score += 135;
  } else if (foundParteNum === episode) {
    score += 110;
  } else if (hasLooseEpNum) {
    score += 80;
  }

  if (matchedEpisodeTitle && isExplicitExactEp) {
    score += 45;
  }
  if (foundSeasonNum === reqSeason) {
    score += 25;
  }

  // Strong Turkish audio/title priority (especially for cartoons/anime like Bakugan & Sürekli Dizi!)
  const hasTurkishSignal =
    (options?.langCode || '').toLowerCase() === 'tr' ||
    /\b(turkce|turkce dublaj|tr dublaj|dublaj|tam bolum|tek parca|bolum|blm|cizgi film)\b/.test(foldedVideo);
  if (hasTurkishSignal) {
    score += options?.isCartoonOrAnime ? 95 : 45;
  }
  if (/\b(turkce dublaj|tr dublaj|dublaj)\b/.test(foldedVideo)) {
    score += 45;
  }
  if (/\b(atv|trt|kanal d|star tv|show tv|cartoon network|full|tam bolum|tek parca|full hd|1080p|720p|4k)\b/.test(foldedVideo)) {
    score += 35;
  }

  // Heavily prioritize full-length single-part Turkish episodes (60-150 min) over short split parts
  if (!options?.isCartoonOrAnime) {
    if (durationSeconds >= 4200) {
      score += 85;
    } else if (durationSeconds >= 2700) {
      score += 50;
    } else if (durationSeconds >= 2100) {
      score += 18;
    } else if (durationSeconds < 1800) {
      score -= 25;
    }
  } else {
    // Cartoons/anime ideal single episode length: 10–30 min (penalize 60+ min multi-episode compilations!)
    if (durationSeconds >= 600 && durationSeconds <= 1800) {
      score += 35;
    } else if (durationSeconds > 2700) {
      score -= 50;
    }
  }

  // Prefer Part 1 over Part 2/3 when multi-part exists
  if (/\b(1\s*part|part\s*1|1\.\s*parca|1\.\s*kisim)\b/.test(foldedVideo)) {
    score += 12;
  } else if (/\b([234]\s*part|part\s*[234]|[234]\.\s*parca|[234]\.\s*kisim)\b/.test(foldedVideo)) {
    score -= 14;
  }

  return score;
}

/**
 * Scores a full-length movie stream candidate (Rutube, Mail.ru, Dailymotion) cleanly without requiring episode markers.
 */
export function scoreMovieStreamMatch(
  videoTitle: string,
  showTitles: string[],
  durationSeconds: number
): number {
  const foldedVideo = foldTurkishText(videoTitle);
  if (!foldedVideo || durationSeconds < 2400) return -1;
  if (!isValidVideoCandidateTitle(videoTitle)) return -1;
  if (/\b(full album|album|playlist|mixtape|soundtrack|bgm|best of|compilation)\b/.test(foldedVideo)) {
    return -1;
  }

  const normalizedVideo = foldedVideo.replace(/[^a-z0-9]+/g, ' ').trim();
  let matchedTitle = false;
  for (const st of showTitles) {
    const foldedShow = foldTurkishText(st);
    const normalizedShow = foldedShow.replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normalizedShow) continue;
    const allWords = normalizedShow.split(' ').filter(Boolean);
    const sigWords = allWords.filter((w) => w.length >= 3);
    if (new RegExp(`(?:^|\\s)${normalizedShow}(?:$|\\s)`).test(normalizedVideo)) {
      matchedTitle = true;
      break;
    }
    if (allWords.length >= 3 && sigWords.length >= 2) {
      if (sigWords.every((w) => new RegExp(`(?:^|\\s)${w}(?:$|\\s)`).test(normalizedVideo))) {
        matchedTitle = true;
        break;
      }
    }
  }
  if (!matchedTitle) return -1;

  let score = 80;
  if (/\b(turkce dublaj|tr dublaj|dublaj)\b/.test(foldedVideo)) score += 65;
  if (/\b(full hd|1080p|4k|2160p|720p|bluray|web-dl)\b/.test(foldedVideo)) score += 30;
  if (/\b(full film|full movie|pelicula completa|tam film|tek parca)\b/.test(foldedVideo)) score += 25;
  if (durationSeconds >= 4500) score += 35;
  else if (durationSeconds >= 3600) score += 20;
  return score;
}

const prefetchedMediaKeySet = new Set<string>();
const clientBundleCache = new Map<string, { ts: number; bundle: ResolvedPlaybackBundle }>();
const clientSubtitleCache = new Map<string, { ts: number; payload: SubtitleResponsePayload }>();

export function buildEpisodeCacheKey(
  mediaId: string,
  season: number,
  episode: number,
  sourceConfig?: UserSourceConfig,
  preferDub: boolean = false
): string {
  const cfgSig = sourceConfig
    ? `${sourceConfig.allowExternalEmbedFallback !== false ? 1 : 0}:${sourceConfig.debridProvider}:${sourceConfig.stremioAddonUrls.length}`
    : '1:none:0';
  return `v2:${mediaId}:${season}:${episode}:${cfgSig}:${preferDub ? 'tr' : 'std'}`;
}

export function getCachedEpisodeBundle(key: string): ResolvedPlaybackBundle | null {
  const entry = clientBundleCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > 10 * 60 * 1000) {
    clientBundleCache.delete(key);
    return null;
  }
  return entry.bundle;
}

export function setCachedEpisodeBundle(key: string, bundle: ResolvedPlaybackBundle): void {
  if (clientBundleCache.size > 80) {
    const first = clientBundleCache.keys().next().value;
    if (first) clientBundleCache.delete(first);
  }
  clientBundleCache.set(key, { ts: Date.now(), bundle });
}

export function getCachedSubtitlePayload(key: string): SubtitleResponsePayload | null {
  const entry = clientSubtitleCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > 15 * 60 * 1000) {
    clientSubtitleCache.delete(key);
    return null;
  }
  return entry.payload;
}

export function setCachedSubtitlePayload(key: string, payload: SubtitleResponsePayload): void {
  if (clientSubtitleCache.size > 80) {
    const first = clientSubtitleCache.keys().next().value;
    if (first) clientSubtitleCache.delete(first);
  }
  clientSubtitleCache.set(key, { ts: Date.now(), payload });
}

/**
 * Prefetches a specific episode (or movie) into BOTH server and client memory caches so switching/opening takes 0ms.
 */
export function prefetchEpisodeBundle(
  item: {
    id: string;
    title: string;
    type: 'series' | 'movie';
    hub: string;
    imdbId?: string;
    tmdbId?: number;
    archiveId?: string;
    genres?: string[];
  },
  season: number,
  episode: number,
  sourceConfig?: UserSourceConfig,
  episodeTitle?: string
): void {
  if (typeof window === 'undefined') return;
  const key = buildEpisodeCacheKey(item.id, season, episode, sourceConfig);
  if (prefetchedMediaKeySet.has(key) || getCachedEpisodeBundle(key)) return;
  prefetchedMediaKeySet.add(key);

  const params = new URLSearchParams({
    title: item.title,
    type: item.type,
    season: String(season),
    episode: String(episode),
    hub: item.hub,
  });
  if (item.imdbId) params.set('imdb', item.imdbId);
  if (item.tmdbId) params.set('tmdb', String(item.tmdbId));
  if (item.archiveId) params.set('archiveId', item.archiveId);
  if (episodeTitle) params.set('epTitle', episodeTitle);
  if (item.genres?.length) params.set('genres', item.genres.join(','));
  params.set('allowExternal', sourceConfig?.allowExternalEmbedFallback === false ? '0' : '1');

  const headers: Record<string, string> = {};
  if (sourceConfig?.stremioAddonUrls?.length) {
    headers['x-stremio-addons'] = JSON.stringify(sourceConfig.stremioAddonUrls);
  }
  if (sourceConfig && sourceConfig.debridProvider !== 'none' && sourceConfig.debridApiKey.trim()) {
    headers['x-debrid-provider'] = sourceConfig.debridProvider;
    headers['x-debrid-key'] = sourceConfig.debridApiKey.trim();
  }

  fetch(`/api/resolve-sources?${params.toString()}`, { headers })
    .then((r) => (r.ok ? r.json() : null))
    .then((bundle: ResolvedPlaybackBundle | null) => {
      if (bundle && (bundle.nativeStreams?.length || bundle.embedSources?.length || bundle.blockedEmbedFallback)) {
        setCachedEpisodeBundle(key, bundle);
      }
    })
    .catch(() => {
      prefetchedMediaKeySet.delete(key);
    });

  if (item.imdbId) {
    const subKey = item.type === 'series' ? `${item.imdbId}:${season}:${episode}` : item.imdbId;
    if (!getCachedSubtitlePayload(subKey)) {
      const subParams =
        item.type === 'series'
          ? `imdb=${encodeURIComponent(item.imdbId)}&season=${season}&episode=${episode}`
          : `imdb=${encodeURIComponent(item.imdbId)}`;
      fetch(`/api/opensubtitles?${subParams}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((payload: SubtitleResponsePayload | null) => {
          if (payload && Array.isArray(payload.cues) && payload.cues.length > 0) {
            setCachedSubtitlePayload(subKey, payload);
          }
        })
        .catch(() => {});
    }
  }
}

/**
 * Warms BOTH /api/resolve-sources and /api/opensubtitles caches in parallel on hover so playback & Turkish subtitles appear instantaneously on click.
 */
export function warmMediaPrefetch(
  item: {
    id: string;
    title: string;
    type: 'series' | 'movie';
    hub: string;
    imdbId?: string;
    tmdbId?: number;
    archiveId?: string;
    genres?: string[];
    episodes?: Array<{ seasonNumber: number; episodeNumber: number; title?: string }>;
  },
  sourceConfig?: UserSourceConfig
): void {
  const ep = item.episodes?.[0];
  const season = ep?.seasonNumber || 1;
  const episode = ep?.episodeNumber || 1;
  prefetchEpisodeBundle(item, season, episode, sourceConfig, ep?.title);
}

/**
 * Matches a search query against media text with Turkish diacritic folding, bilingual TR/EN alias expansion,
 * typo normalization, and bounded Levenshtein fuzzy word matching.
 */
export function matchesSearchQuery(haystack: string, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;
  const foldedHay = foldTurkishText(haystack);
  const queryVariants = getBilingualTitleVariants(trimmed);

  for (const variant of queryVariants) {
    const foldedVar = foldTurkishText(variant);
    if (foldedVar && foldedHay.includes(foldedVar)) {
      return true;
    }
  }

  const foldedNorm = foldTurkishText(normalizeSearchQuery(trimmed));
  const hayWords = foldedHay.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const queryWords = foldedNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  if (queryWords.length === 0) return false;

  return queryWords.every((qw) => {
    if (foldedHay.includes(qw)) return true;
    if (qw.length < 4) return false;
    const maxDist = qw.length >= 7 ? 2 : 1;
    return hayWords.some(
      (hw) => Math.abs(hw.length - qw.length) <= maxDist && levenshteinDistance(qw, hw) <= maxDist
    );
  });
}

/**
 * Sanitizes a media title into a safe attachment filename.
 */
export function sanitizeDownloadFilename(name: string): string {
  return (
    foldTurkishText(name)
      .replace(/[^a-z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'cineverse_video'
  );
}

/**
 * Parses YouTube/video duration text like "2:09:47", "29:08", or "0:23" into total seconds.
 */
export function parseDurationTextToSeconds(text: string): number {
  if (!text) return 0;
  const clean = text.trim();
  if (!/^\d+(:\d{2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

/**
 * Rewrites all relative & absolute media URLs and URI="..." attributes inside an HLS .m3u8 manifest
 * so every audio track, sub-playlist, AES-128 key, and segment streams cleanly through /api/hls-proxy.
 */
export function rewriteHlsManifestUrls(
  manifestText: string,
  baseUrl: string,
  proxyPrefix: string = '/api/hls-proxy?url='
): string {
  const toProxied = (rawRef: string): string => {
    try {
      const abs = new URL(rawRef.trim(), baseUrl).toString();
      return `${proxyPrefix}${encodeURIComponent(abs)}`;
    } catch {
      return rawRef;
    }
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uriVal: string) => {
          return `URI="${toProxied(uriVal)}"`;
        });
      }
      return toProxied(trimmed);
    })
    .join('\n');
}

/**
 * Builds verified multi-provider 1080p embed URLs prioritizing live, sandbox-compatible providers
 * (VidLink, VidFast, VidRock, VidNest) without relying on dead vaplayer.ru or sandbox-blocked domains.
 */
export function buildImdbEmbedUrls(
  imdbId: string | undefined,
  type: 'series' | 'movie',
  seasonNumber: number = 1,
  episodeNumber: number = 1,
  tmdbId?: number
): DirectEmbedSource[] {
  const cleanImdb = imdbId && /^tt\d+$/.test(imdbId.trim()) ? imdbId.trim() : '';
  const validTmdb = tmdbId && Number.isFinite(tmdbId) && tmdbId > 0 ? Math.floor(tmdbId) : 0;
  const sources: DirectEmbedSource[] = [];

  if (validTmdb > 0) {
    sources.push(
      {
        id: 'vidlink-1080',
        label: 'VidLink 1080p',
        url:
          type === 'movie'
            ? `https://vidlink.pro/movie/${validTmdb}?primaryColor=e50914&autoplay=true`
            : `https://vidlink.pro/tv/${validTmdb}/${seasonNumber}/${episodeNumber}?primaryColor=e50914&autoplay=true`,
        quality: '1080p',
        kind: 'embed',
      },
      {
        id: 'vidfast-1080',
        label: 'VidFast 1080p',
        url:
          type === 'movie'
            ? `https://vidfast.pro/movie/${validTmdb}?autoPlay=true`
            : `https://vidfast.pro/tv/${validTmdb}/${seasonNumber}/${episodeNumber}?autoPlay=true`,
        quality: '1080p',
        kind: 'embed',
      },
      {
        id: 'vidrock-1080',
        label: 'VidRock 1080p',
        url:
          type === 'movie'
            ? `https://vidrock.net/movie/${validTmdb}`
            : `https://vidrock.net/tv/${validTmdb}/${seasonNumber}/${episodeNumber}`,
        quality: '1080p',
        kind: 'embed',
      },
      {
        id: 'vidnest-1080',
        label: 'VidNest 1080p',
        url:
          type === 'movie'
            ? `https://vidnest.fun/movie/${validTmdb}`
            : `https://vidnest.fun/tv/${validTmdb}/${seasonNumber}/${episodeNumber}`,
        quality: '1080p',
        kind: 'embed',
      }
    );
  }

  if (cleanImdb) {
    sources.push({
      id: 'vidspark-hd',
      label: 'VidSpark HD',
      url:
        type === 'movie'
          ? `https://cdn.vidspark.to/movie/${cleanImdb}`
          : `https://cdn.vidspark.to/tv/${cleanImdb}/${seasonNumber}/${episodeNumber}`,
      quality: '1080p',
      kind: 'embed',
    });
  }

  return sources;
}

/**
 * Returns the active bilingual subtitle cue at currentTime (adjusted by offsetSeconds).
 */
export function getActiveSubtitleCue(
  cues: DualSubtitleCue[],
  currentTime: number,
  offsetSeconds: number = 0
): DualSubtitleCue | null {
  if (!cues || cues.length === 0) return null;
  const adjustedTime = Math.max(0, currentTime - offsetSeconds);
  const maxCueTime = cues[cues.length - 1]?.endTime || 0;
  const effectiveTime =
    maxCueTime > 0 && adjustedTime > maxCueTime
      ? adjustedTime % maxCueTime
      : adjustedTime;

  for (const cue of cues) {
    if (effectiveTime >= cue.startTime && effectiveTime <= cue.endTime) {
      return cue;
    }
  }
  return null;
}

/**
 * Formats seconds into MM:SS or HH:MM:SS with leading zeroes.
 */
export function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    const hh = String(hrs).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Computes clamped integer percentage [1, 100] for watch progress bars.
 */
export function calculateWatchProgressPercent(currentTime: number, duration: number): number {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0 || currentTime <= 0) {
    return 0;
  }
  const pct = Math.round((currentTime / duration) * 100);
  return Math.max(1, Math.min(100, pct));
}

/**
 * Updates or inserts a watch progress item in the user's local history, ordered most recent first.
 */
export function upsertContinueWatching(
  existing: WatchProgressEntry[],
  entry: WatchProgressEntry
): WatchProgressEntry[] {
  const filtered = existing.filter((item) => item.mediaId !== entry.mediaId);
  return [entry, ...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Scans external archive repositories matching a user search query.
 */
export function scanExternalSources(
  query: string,
  externalPool: ExternalArchiveItem[],
  existingIds: string[]
): ExternalArchiveItem[] {
  const normalized = query.trim().toLowerCase();
  const existingSet = new Set(existingIds);

  return externalPool.filter((item) => {
    if (existingSet.has(item.id)) return false;
    if (!normalized) return true;
    const haystack = `${item.title} ${item.originalTitle} ${item.sourceSite} ${item.genres.join(' ')} ${item.synopsis}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

function formatSrtTimestamp(seconds: number): string {
  const ms = Math.floor((seconds % 1) * 1000);
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Generates downloadable SRT subtitle content in Turkish, English, or Dual (TR + EN together).
 */
export function generateSrtContent(
  cues: DualSubtitleCue[],
  mode: 'tr' | 'en' | 'dual'
): string {
  return cues
    .map((cue, index) => {
      const start = formatSrtTimestamp(cue.startTime);
      const end = formatSrtTimestamp(cue.endTime);
      let text = '';
      if (mode === 'dual') {
        text = `${cue.tr}\n${cue.en}`;
      } else if (mode === 'tr') {
        text = cue.tr;
      } else {
        text = cue.en;
      }
      return `${index + 1}\n${start} --> ${end}\n${text}`;
    })
    .join('\n\n');
}

/**
 * Strips HTML tags from TVMaze summaries cleanly.
 */
export function stripHtmlTags(html?: string | null): string {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, '').trim();
}
