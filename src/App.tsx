import React, { useState, useEffect, useMemo } from 'react';
import {
  Play,
  Download,
  Search,
  RotateCcw,
  Plus,
  Trash2,
  Film,
  Tv,
  Loader2,
  Sun,
  Moon,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import {
  HUBS,
  INITIAL_CATALOG,
  EXTERNAL_ARCHIVE_POOL,
  convertExternalToMediaItem,
} from './data/catalog';
import {
  formatPlaybackTime,
  calculateWatchProgressPercent,
  upsertContinueWatching,
  scanExternalSources,
  matchesSearchQuery,
  sanitizeDownloadFilename,
  getBilingualTitleVariants,
  scoreSearchResultExactness,
  warmMediaPrefetch,
  DEFAULT_USER_SOURCE_CONFIG,
  type HubId,
  type MediaItem,
  type WatchProgressEntry,
  type AudioTrackId,
  type SubtitleMode,
  type ExternalArchiveItem,
  type UserSourceConfig,
} from './utils/streamLogic';
import { MediaImage } from './components/MediaImage';
import { PlatformBanner } from './components/PlatformBanner';
import { MediaRow } from './components/MediaRow';
import { OmniVideoPlayerModal } from './components/OmniVideoPlayerModal';
import { SourceScannerModal } from './components/SourceScannerModal';
import { SourceSettingsModal } from './components/SourceSettingsModal';

const STORAGE_PROGRESS_KEY = 'cineverse_watch_progress_v5';
const STORAGE_THEME_KEY = 'cineverse_theme_v1';
const STORAGE_SOURCE_CONFIG_KEY = 'cineverse_source_config_v2';

type GlobalScope = 'hub' | 'all' | 'tr' | 'en';

const DEFAULT_INITIAL_PROGRESS: WatchProgressEntry[] = [
  {
    mediaId: 'nf-stranger-things',
    episodeId: 'nf-stranger-things-s1e1',
    seasonNumber: 1,
    episodeNumber: 1,
    currentTime: 645,
    duration: 3120,
    updatedAt: Date.now() - 3600 * 1000,
    audioTrack: 'en_dub',
    subtitleMode: 'tr',
  },
  {
    mediaId: 'tr-sahsiyet',
    episodeId: 'tr-sahsiyet-s1e1',
    seasonNumber: 1,
    episodeNumber: 1,
    currentTime: 920,
    duration: 3120,
    updatedAt: Date.now() - 7200 * 1000,
    audioTrack: 'tr_dub',
    subtitleMode: 'tr',
  },
];

const DISNEY_BRAND_TILES = [
  {
    id: 'brand-disney',
    label: 'Disney',
    sub: 'Klasikler & Orijinaller',
    gradient: 'from-[#0B1C48] via-[#13327A] to-[#081433]',
  },
  {
    id: 'brand-pixar',
    label: 'PIXAR',
    sub: 'Animasyon Başyapıtları',
    gradient: 'from-[#162742] via-[#1E4B78] to-[#0E1E36]',
  },
  {
    id: 'brand-marvel',
    label: 'MARVEL',
    sub: 'Süper Kahraman Evreni',
    gradient: 'from-[#4B0C14] via-[#8E1621] to-[#2B060B]',
  },
  {
    id: 'brand-star-wars',
    label: 'STAR WARS',
    sub: 'Galaktik Efsaneler',
    gradient: 'from-[#111827] via-[#1F2937] to-[#030712]',
  },
  {
    id: 'brand-anime',
    label: 'ANİME & ÇİZGİ',
    sub: 'Doraemon & Animasyon',
    gradient: 'from-[#1E1B4B] via-[#3730A3] to-[#110E2E]',
  },
];

const HUB_CATEGORIES: Record<HubId, Array<{ id: string; label: string }>> = {
  netflix: [
    { id: 'all', label: 'Öne Çıkanlar' },
    { id: 'top10', label: 'Top 10' },
    { id: 'Bilim Kurgu', label: 'Bilim Kurgu & Gerilim' },
    { id: 'Suç', label: 'Suç & Gizem' },
    { id: 'Aksiyon', label: 'Aksiyon & Macera' },
    { id: 'Animasyon', label: 'Anime & Animasyon' },
    { id: 'Komedi', label: 'Komedi & Drama' },
  ],
  prime: [
    { id: 'all', label: 'Öne Çıkanlar' },
    { id: 'top10', label: 'Prime Top 10' },
    { id: 'Bilim Kurgu', label: 'Bilim Kurgu & Post-Apokaliptik' },
    { id: 'Fantastik', label: 'Epik & Fantastik' },
    { id: 'Aksiyon', label: 'Aksiyon & Suç' },
    { id: 'Drama', label: 'Drama & Gerilim' },
  ],
  disney: [
    { id: 'all', label: 'Öne Çıkanlar' },
    { id: 'brand-marvel', label: 'Marvel' },
    { id: 'brand-star-wars', label: 'Star Wars' },
    { id: 'brand-pixar', label: 'Pixar & Aile' },
    { id: 'brand-anime', label: 'Anime & Çizgi' },
    { id: 'Drama', label: 'FX & Star Dizileri' },
  ],
  cinema: [
    { id: 'all', label: 'Öne Çıkanlar' },
    { id: 'imdb-top-10', label: 'IMDb Top 10' },
    { id: 'reddit-picks', label: 'Reddit Önerileri' },
    { id: 'imdb-top-100', label: 'IMDb Top 100' },
    { id: 'scifi-mindbend', label: 'Zihin Büken Bilim Kurgu' },
    { id: 'Suç', label: 'Suç & Gerilim' },
    { id: 'archive-classic', label: 'Doğrudan 1080p Klasikler' },
  ],
  turkish: [
    { id: 'all', label: 'Öne Çıkanlar' },
    { id: 'top10', label: 'Yerli Top 10' },
    { id: 'Tarih', label: 'Tarihi & Destansı' },
    { id: 'Polisiye', label: 'Polisiye & Suç' },
    { id: 'Komedi', label: 'Komedi & Kült' },
    { id: 'Drama', label: 'Dram & Dijital' },
  ],
};

function matchesDisneyBrand(item: MediaItem, brandId: string): boolean {
  if (item.collections?.includes(brandId)) return true;
  const hay = `${item.title} ${item.originalTitle} ${item.genres.join(' ')} ${item.sourceProvider}`.toLowerCase();
  if (brandId === 'brand-marvel') return hay.includes('marvel') || hay.includes('loki') || hay.includes('daredevil') || hay.includes('wanda') || hay.includes('moon knight') || hay.includes('punisher') || hay.includes('jessica') || hay.includes('hawkeye') || hay.includes('falcon') || hay.includes('avengers');
  if (brandId === 'brand-star-wars') return hay.includes('star wars') || hay.includes('mandalorian') || hay.includes('andor') || hay.includes('ahsoka') || hay.includes('obi-wan') || hay.includes('boba fett');
  if (brandId === 'brand-pixar') return hay.includes('pixar') || hay.includes('toy story') || hay.includes('wall') || hay.includes('coco');
  if (brandId === 'brand-anime') return hay.includes('doraemon') || hay.includes('anime') || hay.includes('simpsons') || hay.includes('animasyon');
  if (brandId === 'brand-disney') return item.hub === 'disney';
  return false;
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const [activeHubId, setActiveHubId] = useState<HubId>('netflix');
  const [globalScope, setGlobalScope] = useState<GlobalScope>('hub');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [catalog, setCatalog] = useState<MediaItem[]>(INITIAL_CATALOG);

  const [watchHistory, setWatchHistory] = useState<WatchProgressEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROGRESS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WatchProgressEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_INITIAL_PROGRESS;
  });

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [liveScrapedMatches, setLiveScrapedMatches] = useState<ExternalArchiveItem[]>([]);
  const [isSearchingExternal, setIsSearchingExternal] = useState<boolean>(false);

  const [activePlayerState, setActivePlayerState] = useState<{
    media: MediaItem;
    episodeId?: string;
    initialTime?: number;
    audioTrack?: AudioTrackId;
    subtitleMode?: SubtitleMode;
  } | null>(null);

  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false);
  const [isSourceSettingsOpen, setIsSourceSettingsOpen] = useState<boolean>(false);
  const [userSourceConfig, setUserSourceConfig] = useState<UserSourceConfig>(() => {
    try {
      const savedV2 = localStorage.getItem(STORAGE_SOURCE_CONFIG_KEY);
      if (savedV2) {
        const parsed = JSON.parse(savedV2) as Partial<UserSourceConfig>;
        return {
          ...DEFAULT_USER_SOURCE_CONFIG,
          ...parsed,
          stremioAddonUrls: Array.isArray(parsed.stremioAddonUrls)
            ? parsed.stremioAddonUrls
            : DEFAULT_USER_SOURCE_CONFIG.stremioAddonUrls,
        };
      }
      const savedV1 = localStorage.getItem('cineverse_source_config_v1');
      if (savedV1) {
        const parsed = JSON.parse(savedV1) as Partial<UserSourceConfig>;
        return {
          ...DEFAULT_USER_SOURCE_CONFIG,
          stremioAddonUrls: Array.isArray(parsed.stremioAddonUrls)
            ? parsed.stremioAddonUrls
            : DEFAULT_USER_SOURCE_CONFIG.stremioAddonUrls,
          debridProvider: parsed.debridProvider || DEFAULT_USER_SOURCE_CONFIG.debridProvider,
          debridApiKey: parsed.debridApiKey || '',
          allowExternalEmbedFallback: true,
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_USER_SOURCE_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SOURCE_CONFIG_KEY, JSON.stringify(userSourceConfig));
    } catch {
      // ignore
    }
  }, [userSourceConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(watchHistory));
    } catch {
      // ignore
    }
  }, [watchHistory]);

  // Hydrate full curated catalog from /api/catalog on mount
  useEffect(() => {
    let isCancelled = false;
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data: { items?: MediaItem[] }) => {
        if (isCancelled || !Array.isArray(data.items) || data.items.length === 0) return;
        setCatalog((prev) => {
          const serverIds = new Set(data.items!.map((i) => i.id));
          const customExtras = prev.filter((item) => !serverIds.has(item.id));
          return [...data.items!, ...customExtras];
        });
      })
      .catch(() => {});
    return () => {
      isCancelled = true;
    };
  }, []);

  // Live scraper query whenever user searches
  useEffect(() => {
    let isCancelled = false;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setLiveScrapedMatches([]);
      setIsSearchingExternal(false);
      return;
    }

    setLiveScrapedMatches([]);
    setIsSearchingExternal(true);
    const timer = setTimeout(() => {
      fetch(`/api/scrape?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((data: { results?: ExternalArchiveItem[] }) => {
          if (isCancelled) return;
          if (Array.isArray(data.results)) {
            const existingSet = new Set(catalog.map((c) => c.id));
            const existingImdbs = new Set(catalog.map((c) => c.imdbId).filter(Boolean));
            setLiveScrapedMatches(
              data.results.filter(
                (item) =>
                  !existingSet.has(item.id) &&
                  !(item.imdbId && existingImdbs.has(item.imdbId))
              )
            );
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setLiveScrapedMatches(
              scanExternalSources(trimmed, EXTERNAL_ARCHIVE_POOL, catalog.map((c) => c.id))
            );
          }
        })
        .finally(() => {
          if (!isCancelled) setIsSearchingExternal(false);
        });
    }, 280);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, catalog]);

  const activeHub = useMemo(
    () => HUBS.find((h) => h.id === activeHubId) || HUBS[0],
    [activeHubId]
  );

  const hubItems = useMemo(
    () => catalog.filter((m) => m.hub === activeHubId),
    [catalog, activeHubId]
  );

  const featuredMedia = useMemo(() => {
    return (
      hubItems.find((m) => m.id === activeHub.featuredMediaId) ||
      hubItems[0] ||
      catalog[0]
    );
  }, [hubItems, activeHub.featuredMediaId, catalog]);

  // Platform-specific curated horizontal category rows (Netflix, Prime, Disney+, Filmler, Türk Yapımları)
  const platformRows = useMemo(() => {
    const byScoreDesc = (list: MediaItem[]) =>
      [...list].sort((a, b) => Number(b.imdbScore || 0) - Number(a.imdbScore || 0));

    const matchGenre = (list: MediaItem[], keywords: string[]) =>
      list.filter((item) =>
        keywords.some((kw) =>
          item.genres.some((g) => g.toLowerCase().includes(kw.toLowerCase()))
        )
      );

    if (activeHubId === 'netflix') {
      return [
        {
          title: "Netflix'te Bugün Top 10",
          subtitle: 'En çok izlenen Netflix dizileri — 1080p Full HD',
          items: byScoreDesc(hubItems).slice(0, 10),
          variant: 'top10' as const,
        },
        {
          title: 'Bilim Kurgu, Distopya & Gerilim',
          subtitle: 'Zihin zorlayan gizemler ve karanlık gelecekler',
          items: matchGenre(hubItems, ['Bilim Kurgu', 'Gerilim', 'Gizem', 'Korku', 'Distopya']),
          variant: 'standard' as const,
        },
        {
          title: 'Suç, Soygun & Mafya Destanları',
          subtitle: 'Breaking Bad, Peaky Blinders, Narcos, La Casa de Papel ve dahası',
          items: matchGenre(hubItems, ['Suç', 'Mafya', 'Soygun']),
          variant: 'standard' as const,
        },
        {
          title: 'Anime, Fantastik & Komedi Seçkisi',
          subtitle: 'Arcane, Cyberpunk, The Witcher, Friends, The Office',
          items: matchGenre(hubItems, ['Animasyon', 'Fantastik', 'Komedi', 'Macera', 'Siberpunk']),
          variant: 'standard' as const,
        },
      ];
    }

    if (activeHubId === 'prime') {
      return [
        {
          title: "Prime Video'da Bugün Top 10",
          subtitle: 'Prime ile Dahil — en yüksek puanlı orijinal seriler',
          items: byScoreDesc(hubItems).slice(0, 10),
          variant: 'top10' as const,
        },
        {
          title: 'Epik, Fantastik & Bilim Kurgu Evrenleri',
          subtitle: 'Yüzüklerin Efendisi, Fallout, Game of Thrones, The Expanse, Severance',
          items: matchGenre(hubItems, ['Fantastik', 'Bilim Kurgu', 'Post-Apokaliptik', 'Uzay']),
          variant: 'standard' as const,
        },
        {
          title: 'Aksiyon, Casusluk & Suç Gerilimi',
          subtitle: 'The Boys, Reacher, Jack Ryan, Mr. Robot, True Detective',
          items: matchGenre(hubItems, ['Aksiyon', 'Suç', 'Gerilim', 'Casusluk']),
          variant: 'standard' as const,
        },
      ];
    }

    if (activeHubId === 'disney') {
      return [
        {
          title: "Disney+ Bugün Top 10",
          subtitle: 'Star Wars, Marvel, Pixar ve FX başyapıtları',
          items: byScoreDesc(hubItems).slice(0, 10),
          variant: 'top10' as const,
        },
        {
          title: 'Marvel & Star Wars Evreni',
          subtitle: 'The Mandalorian, Andor, Loki, Daredevil, Avengers: Endgame',
          items: hubItems.filter(
            (i) => matchesDisneyBrand(i, 'brand-marvel') || matchesDisneyBrand(i, 'brand-star-wars')
          ),
          variant: 'standard' as const,
        },
        {
          title: 'Pixar, Disney Klasikleri & Anime',
          subtitle: 'WALL·E, Toy Story, Coco, Aslan Kral, Doraemon, The Simpsons',
          items: hubItems.filter(
            (i) =>
              matchesDisneyBrand(i, 'brand-pixar') ||
              matchesDisneyBrand(i, 'brand-anime') ||
              i.id === 'ds-lion-king'
          ),
          variant: 'standard' as const,
        },
        {
          title: 'Ödüllü FX & Star Dizileri',
          subtitle: 'Shōgun, The Bear, Prison Break, Lost, The X-Files',
          items: hubItems.filter(
            (i) =>
              !matchesDisneyBrand(i, 'brand-marvel') &&
              !matchesDisneyBrand(i, 'brand-star-wars') &&
              !matchesDisneyBrand(i, 'brand-pixar')
          ),
          variant: 'standard' as const,
        },
      ];
    }

    if (activeHubId === 'cinema') {
      const imdbTop10 = hubItems.filter((i) => i.collections?.includes('imdb-top-10'));
      const redditPicks = hubItems.filter((i) => i.collections?.includes('reddit-picks'));
      const imdbTop100 = byScoreDesc(
        hubItems.filter((i) => i.collections?.includes('imdb-top-100'))
      );
      const sciFiMind = hubItems.filter(
        (i) =>
          i.collections?.includes('scifi-mindbend') ||
          i.genres.some((g) => g.toLowerCase().includes('bilim kurgu'))
      );
      const crimeThriller = matchGenre(hubItems, ['Suç', 'Gerilim', 'Gizem', 'Korku']);

      return [
        {
          title: 'IMDb Top 10 Tüm Zamanların Başyapıtları',
          subtitle: 'Esaretin Bedeli, Baba, Kara Şövalye, Yüzüklerin Efendisi, Başlangıç, Yıldızlararası',
          items: imdbTop10.slice(0, 10),
          variant: 'top10' as const,
        },
        {
          title: 'Reddit & Topluluk Önerileri (r/movies & r/MovieSuggestions)',
          subtitle: 'İzleyicilerin en çok tavsiye ettiği başyapıtlar ve kült filmler',
          items: redditPicks,
          variant: 'standard' as const,
        },
        {
          title: 'IMDb Top 100 Seçkisi',
          subtitle: 'Sinema tarihinin en yüksek puanlı 1080p filmleri',
          items: imdbTop100,
          variant: 'standard' as const,
        },
        {
          title: 'Zihin Büken Bilim Kurgu & Siberpunk',
          subtitle: 'Interstellar, Inception, Matrix, Blade Runner 2049, Arrival, Dune',
          items: sciFiMind,
          variant: 'standard' as const,
        },
        {
          title: 'Suç, Gerilim & Doğrudan 1080p Klasikler',
          subtitle: 'Se7en, Prisoners, Shutter Island, Goodfellas ve Archive.org klasikleri',
          items: crimeThriller,
          variant: 'standard' as const,
        },
      ];
    }

    // Turkish Hub
    return [
      {
        title: 'Yerli Top 10 — En Çok İzlenen Türk Yapımları',
        subtitle: 'Şahsiyet, Leyla ile Mecnun, Behzat Ç., Kurtlar Vadisi, Diriliş: Ertuğrul, Ezel',
        items: byScoreDesc(hubItems).slice(0, 10),
        variant: 'top10' as const,
      },
      {
        title: 'Tarihi & Destansı Yapımlar',
        subtitle: 'Diriliş: Ertuğrul, Muhteşem Yüzyıl, Kulüp',
        items: matchGenre(hubItems, ['Tarih', 'Macera', 'Fantastik']),
        variant: 'standard' as const,
      },
      {
        title: 'Polisiye, Suç & Karanlık Gerilim',
        subtitle: 'Şahsiyet, Behzat Ç., Kurtlar Vadisi, Ezel, İçerde, Çukur, Yargı, Masum',
        items: matchGenre(hubItems, ['Polisiye', 'Suç', 'Gerilim', 'Aksiyon']),
        variant: 'standard' as const,
      },
      {
        title: 'Komedi, Kült & Dijital Diziler',
        subtitle: 'Leyla ile Mecnun, Gibi, Bir Başkadır, Atiye, Sıcak Kafa, Aşk 101',
        items: matchGenre(hubItems, ['Komedi', 'Drama', 'Bilim Kurgu', 'Psikolojik']),
        variant: 'standard' as const,
      },
    ];
  }, [activeHubId, hubItems]);

  // Grid mode active whenever searching, filtering by All/TR/EN global scope, or picking a specific category/brand tile
  const isGridViewActive =
    searchQuery.trim().length > 0 || globalScope !== 'hub' || activeCategory !== 'all';

  const filteredGridItems = useMemo(() => {
    const q = searchQuery.trim();
    const basePool =
      q || globalScope !== 'hub'
        ? catalog.filter((item) => {
            if (globalScope === 'tr') {
              return item.hub === 'turkish' || item.languageOrigin === 'tr';
            }
            if (globalScope === 'en') {
              return item.hub !== 'turkish' && item.languageOrigin !== 'tr';
            }
            return true;
          })
        : hubItems;

    const localMatches = basePool.filter((item) => {
      if (q) {
        const hay = `${item.title} ${item.originalTitle} ${item.genres.join(' ')} ${item.synopsis} ${item.directorOrCreator}`;
        return matchesSearchQuery(hay, q);
      }

      if (activeCategory === 'all') return true;
      if (activeCategory === 'top10') return true;
      if (activeCategory.startsWith('brand-')) {
        return matchesDisneyBrand(item, activeCategory);
      }
      if (
        ['imdb-top-10', 'imdb-top-100', 'reddit-picks', 'scifi-mindbend', 'archive-classic'].includes(
          activeCategory
        )
      ) {
        return Boolean(item.collections?.includes(activeCategory));
      }

      return item.genres.some((g) =>
        g.toLowerCase().includes(activeCategory.toLowerCase())
      );
    });

    const sortedLocal =
      activeCategory === 'top10'
        ? [...localMatches]
            .sort((a, b) => Number(b.imdbScore || 0) - Number(a.imdbScore || 0))
            .slice(0, 10)
        : localMatches;

    if (!q) {
      return sortedLocal;
    }

    const existingIds = new Set(sortedLocal.map((m) => m.id));
    const convertedExternal = liveScrapedMatches
      .map((ext) => convertExternalToMediaItem(ext))
      .filter((item) => !existingIds.has(item.id));

    const queryVariants = getBilingualTitleVariants(q);
    const wantsSeries = /\b(dizi|dizisi|series|season|sezon)\b/i.test(q);
    return [...sortedLocal, ...convertedExternal].sort((a, b) => {
      const scoreA =
        scoreSearchResultExactness(a.title, a.originalTitle, queryVariants) +
        (a.type === 'movie' && !wantsSeries ? 15 : 0);
      const scoreB =
        scoreSearchResultExactness(b.title, b.originalTitle, queryVariants) +
        (b.type === 'movie' && !wantsSeries ? 15 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return Number(b.imdbScore || 0) - Number(a.imdbScore || 0);
    });
  }, [catalog, hubItems, searchQuery, globalScope, activeCategory, liveScrapedMatches]);

  const handleOpenPlayer = (
    media: MediaItem,
    subtitleMode: SubtitleMode = 'tr',
    episodeId?: string,
    initialTime: number = 0,
    audioTrack?: AudioTrackId
  ) => {
    setActivePlayerState({
      media,
      episodeId: episodeId || media.episodes[0]?.id,
      initialTime,
      audioTrack: audioTrack || (media.hub === 'turkish' ? 'tr_dub' : 'en_dub'),
      subtitleMode,
    });
  };

  const handleQuickDownload = (media: MediaItem) => {
    const ep = media.episodes[0];
    if (!ep) return;
    if (media.archiveId) {
      const safeFile = `${sanitizeDownloadFilename(`${media.title}_1080p`)}.mp4`;
      const streamPath = `/api/archive-stream/${encodeURIComponent(media.archiveId)}?season=1&episode=1`;
      const a = document.createElement('a');
      a.href = `/api/download?url=${encodeURIComponent(streamPath)}&filename=${encodeURIComponent(safeFile)}`;
      a.download = safeFile;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    handleOpenPlayer(media, 'tr');
  };

  const handleProgressUpdate = (entry: WatchProgressEntry) => {
    setWatchHistory((prev) => upsertContinueWatching(prev, entry));
  };

  const handleRemoveWatchProgress = (mediaId: string) => {
    setWatchHistory((prev) => prev.filter((item) => item.mediaId !== mediaId));
  };

  const handleAddMediaFromScanner = (newItem: MediaItem, autoPlay: boolean) => {
    setCatalog((prev) => {
      if (prev.some((i) => i.id === newItem.id)) return prev;
      return [newItem, ...prev];
    });
    setActiveHubId(newItem.hub);
    setGlobalScope('hub');
    setIsScannerOpen(false);
    if (autoPlay) {
      handleOpenPlayer(newItem, 'tr');
    }
  };

  const continueWatchingItems = useMemo(() => {
    return watchHistory
      .map((entry) => {
        const media = catalog.find((m) => m.id === entry.mediaId);
        if (!media) return null;
        const episode =
          media.episodes.find((e) => e.id === entry.episodeId) || media.episodes[0];
        return { entry, media, episode };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [watchHistory, catalog]);

  const categoriesForHub = HUB_CATEGORIES[activeHubId] || [];

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100 flex flex-col transition-colors duration-200">
      {/* SINGLE-ROW 3-ZONE TOP BAR (Platform Navigation + Global Scope Tümü/TR/EN + Beyaz/Siyah Theme Toggle) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-5 lg:px-10 py-3.5 bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-900">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setGlobalScope('hub');
            setActiveCategory('all');
            setSearchQuery('');
          }}
          className="text-lg font-bold tracking-tight text-zinc-950 dark:text-white font-display whitespace-nowrap shrink-0"
        >
          CineVerse
        </a>

        {/* Zone 2: 5 Platform Navigation Links (Netflix | Prime Video | Disney+ | Filmler | Türk Yapımları) */}
        <nav
          aria-label="Platform Bölümleri"
          className="flex items-center gap-4 lg:gap-7 text-xs sm:text-sm font-medium text-zinc-500 dark:text-zinc-400 overflow-x-auto no-scrollbar"
        >
          {HUBS.map((hub) => {
            const isCurrent = activeHubId === hub.id && globalScope === 'hub';
            return (
              <a
                key={hub.id}
                href={`#${hub.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  setActiveHubId(hub.id);
                  setGlobalScope('hub');
                  setActiveCategory('all');
                  setSearchQuery('');
                }}
                className={`transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  isCurrent
                    ? 'text-zinc-950 dark:text-white font-bold'
                    : 'border-transparent hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
                style={{
                  borderBottomColor: isCurrent ? hub.accentHex : 'transparent',
                }}
              >
                {hub.shortName}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Global Tümü / TR / EN Scope + Beyaz/Siyah Theme Toggle + Scanner */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Global Scope Switcher (Tümü / TR / EN) */}
          <div
            className="hidden sm:flex items-center gap-0.5 p-0.5 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg"
            role="group"
            aria-label="Dil ve Platform Kapsamı"
          >
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'tr', label: 'TR' },
                { id: 'en', label: 'EN' },
              ] as const
            ).map((sc) => {
              const active = globalScope === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  data-testid={`scope-${sc.id}`}
                  onClick={() => {
                    setGlobalScope(active ? 'hub' : sc.id);
                    setActiveCategory('all');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  {sc.label}
                </button>
              );
            })}
          </div>

          {/* Light / Dark (Beyaz / Siyah) Theme Toggle */}
          <button
            type="button"
            data-testid="theme-toggle-btn"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Beyaz Temaya Geç' : 'Siyah Temaya Geç'}
            title={theme === 'dark' ? 'Beyaz Tema' : 'Siyah Tema'}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden lg:inline">Beyaz</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-600" />
                <span className="hidden lg:inline">Siyah</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: activeHub.accentHex }}
          >
            Kaynak Ekle
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 lg:px-10 py-6 space-y-8">
        {/* COMPACT SEARCH & PLATFORM CATEGORY BAR */}
        <section
          aria-label="Kategori ve Hızlı Arama"
          className="flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          {/* Platform-Specific Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {globalScope !== 'hub' ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-zinc-900 dark:text-white">
                  {globalScope === 'all'
                    ? `Tüm Platformlar Birleşik Katalog (${filteredGridItems.length})`
                    : globalScope === 'tr'
                    ? `Türkçe Yapımlar (${filteredGridItems.length})`
                    : `Yabancı / İngilizce Yapımlar (${filteredGridItems.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => setGlobalScope('hub')}
                  className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline cursor-pointer"
                >
                  {activeHub.shortName} görünümüne dön
                </button>
              </div>
            ) : (
              categoriesForHub.map((cat) => {
                const isSelected = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                      isSelected
                        ? 'text-white border-transparent'
                        : 'bg-white dark:bg-zinc-900/90 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                    style={
                      isSelected ? { backgroundColor: activeHub.accentHex } : undefined
                    }
                  >
                    {cat.label}
                  </button>
                );
              })
            )}
          </div>

          {/* Global Fuzzy Live Search Input + Kaynak Ayarları Trigger */}
          <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
            <div className="relative flex-1 md:w-80">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Film, dizi, anime ara (örn: doreamon, ertugrul)..."
                aria-label="Tüm Platformlarda Ara"
                className="w-full pl-10 pr-9 py-2 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 rounded-xl text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 transition-colors"
              />
              {isSearchingExternal ? (
                <Loader2 className="w-3.5 h-3.5 text-rose-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
              ) : (
                searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Aramayı Temizle"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              data-testid="open-source-settings-btn"
              onClick={() => setIsSourceSettingsOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 rounded-xl text-xs font-semibold text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="Stremio, Debrid ve Proxy Kaynak Ayarları"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">Kaynak Ayarları</span>
              {(userSourceConfig.stremioAddonUrls.length > 0 ||
                (userSourceConfig.debridProvider !== 'none' &&
                  userSourceConfig.debridApiKey.trim().length > 0)) && (
                <span className="font-mono-num text-[11px] text-emerald-500">
                  +
                  {userSourceConfig.stremioAddonUrls.length +
                    (userSourceConfig.debridProvider !== 'none' &&
                    userSourceConfig.debridApiKey.trim()
                      ? 1
                      : 0)}
                </span>
              )}
            </button>
          </div>
        </section>

        {/* PLATFORM-SPECIFIC COMPACT OPENING BANNER (Shown when browsing a hub cleanly) */}
        {!isGridViewActive && featuredMedia && (
          <PlatformBanner
            hub={activeHub}
            featured={featuredMedia}
            onPlay={(m, mode) => handleOpenPlayer(m, mode)}
            onDownload={handleQuickDownload}
          />
        )}

        {/* DISNEY+ AUTHENTIC 5 BRAND/STUDIO TILES */}
        {activeHubId === 'disney' && globalScope === 'hub' && !searchQuery.trim() && (
          <section aria-label="Disney+ Markaları" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {DISNEY_BRAND_TILES.map((tile) => {
              const isSelected = activeCategory === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() =>
                    setActiveCategory((prev) => (prev === tile.id ? 'all' : tile.id))
                  }
                  className={`relative overflow-hidden rounded-xl p-4 text-center bg-gradient-to-br ${tile.gradient} border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-blue-400 ring-2 ring-blue-500/50 scale-[1.01]'
                      : 'border-white/10 hover:border-blue-400/70'
                  }`}
                >
                  <div className="font-display font-extrabold tracking-wider text-base sm:text-lg text-white">
                    {tile.label}
                  </div>
                  <div className="text-[11px] text-zinc-300/80 mt-0.5">{tile.sub}</div>
                </button>
              );
            })}
          </section>
        )}

        {/* CONTINUE WATCHING RAIL (Shown in normal hub browsing mode) */}
        {!isGridViewActive && continueWatchingItems.length > 0 && (
          <section aria-label="İzlemeye Devam Et" className="space-y-3">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              Kaldığın Yerden Devam Et
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {continueWatchingItems.slice(0, 3).map(({ entry, media, episode }) => {
                const progressPct = calculateWatchProgressPercent(
                  entry.currentTime,
                  entry.duration
                );
                const hubInfo = HUBS.find((h) => h.id === media.hub);
                return (
                  <div
                    key={media.id}
                    onMouseEnter={() => warmMediaPrefetch(media, userSourceConfig)}
                    className="group bg-white dark:bg-[#111115] border border-zinc-200 dark:border-zinc-800/80 rounded-xl overflow-hidden flex items-center gap-3 p-3 transition-colors"
                  >
                    <div
                      onClick={() =>
                        handleOpenPlayer(
                          media,
                          entry.subtitleMode,
                          entry.episodeId,
                          entry.currentTime,
                          entry.audioTrack
                        )
                      }
                      className="relative w-28 h-20 rounded-lg overflow-hidden shrink-0 bg-zinc-200 dark:bg-zinc-900 cursor-pointer"
                    >
                      <MediaImage
                        src={media.backdropUrl}
                        alt={media.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-0 inset-x-0 h-1 bg-zinc-700/80">
                        <div
                          className="h-full"
                          style={{
                            width: `${progressPct}%`,
                            backgroundColor: hubInfo?.accentHex || '#E50914',
                          }}
                        />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                        <span className={hubInfo?.accentTextClass}>{hubInfo?.shortName}</span>
                        <span className="mx-1">·</span>
                        <span>
                          S{entry.seasonNumber}:B{entry.episodeNumber} ·{' '}
                          {formatPlaybackTime(entry.currentTime)}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                        {media.title}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {episode?.title}
                      </p>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenPlayer(
                              media,
                              entry.subtitleMode,
                              entry.episodeId,
                              entry.currentTime,
                              entry.audioTrack
                            )
                          }
                          className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white rounded-md transition-colors cursor-pointer"
                          style={{ backgroundColor: hubInfo?.accentHex || '#E50914' }}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Devam Et</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveWatchProgress(media.id)}
                          aria-label={`${media.title} kaldır`}
                          className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* HORIZONTAL PLATFORM RAILS (Top 10 + Category Rails) OR FILTERED GRID */}
        {!isGridViewActive ? (
          <div className="space-y-9">
            {platformRows.map((row) => (
              <MediaRow
                key={`${activeHubId}-${row.title}`}
                title={row.title}
                subtitle={row.subtitle}
                items={row.items}
                variant={row.variant}
                accentHex={activeHub.accentHex}
                sourceConfig={userSourceConfig}
                onPlay={(m, mode) => handleOpenPlayer(m, mode || 'tr')}
                onDownload={handleQuickDownload}
              />
            ))}
          </div>
        ) : (
          <section aria-label="Filtrelenen Katalog ve Arama Sonuçları" className="space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-900 pb-3">
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                  {searchQuery.trim()
                    ? `"${searchQuery.trim()}" Arama Sonuçları (${filteredGridItems.length})`
                    : globalScope !== 'hub'
                    ? `Tüm Platformlar (${filteredGridItems.length})`
                    : `${activeHub.shortName} · ${
                        categoriesForHub.find((c) => c.id === activeCategory)?.label ||
                        DISNEY_BRAND_TILES.find((b) => b.id === activeCategory)?.label ||
                        'Katalog'
                      } (${filteredGridItems.length})`}
                </h2>
              </div>
              {activeCategory !== 'all' && !searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white underline cursor-pointer"
                >
                  Tüm Kategorilere Dön
                </button>
              )}
            </div>

            {filteredGridItems.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredGridItems.map((item) => {
                  const itemHub = HUBS.find((h) => h.id === item.hub);
                  const seasonCount =
                    item.totalSeasons ||
                    new Set(item.episodes.map((e) => e.seasonNumber)).size;
                  return (
                    <article
                      key={item.id}
                      onMouseEnter={() => warmMediaPrefetch(item, userSourceConfig)}
                      className="bg-white dark:bg-[#111115] border border-zinc-200 dark:border-zinc-800/80 hover:border-zinc-400 dark:hover:border-zinc-600 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors group"
                    >
                      <div>
                        <div
                          onClick={() => handleOpenPlayer(item, 'tr')}
                          className="relative h-64 bg-zinc-200 dark:bg-zinc-900 overflow-hidden cursor-pointer"
                        >
                          <MediaImage
                            src={item.backdropUrl}
                            alt={item.title}
                            className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent flex flex-col justify-end p-4">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-200">
                              <span
                                className="font-semibold"
                                style={{ color: itemHub?.accentHex || '#F59E0B' }}
                              >
                                {itemHub?.shortName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num text-emerald-400 font-semibold">
                                1080p
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num text-amber-400">
                                IMDb {item.imdbScore}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {item.type === 'series' ? `${seasonCount} Sezon` : 'Film'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-zinc-900 dark:text-white truncate">
                              {item.title}
                            </h3>
                            {item.type === 'series' ? (
                              <Tv className="w-4 h-4 text-zinc-400 shrink-0" />
                            ) : (
                              <Film className="w-4 h-4 text-zinc-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                            {item.synopsis}
                          </p>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            {item.year} · {item.genres.slice(0, 3).join(' · ')}
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenPlayer(item, 'tr')}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          style={{ backgroundColor: itemHub?.accentHex || activeHub.accentHex }}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>1080p İzle</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenPlayer(item, 'dual')}
                          className="px-2.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          TR+EN
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickDownload(item)}
                          aria-label={`${item.title} İndir`}
                          className="p-2 text-zinc-600 dark:text-zinc-300 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-xl transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-center space-y-3">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {isSearchingExternal
                    ? `"${searchQuery}" canlı internet dizinlerinde taranıyor...`
                    : `"${searchQuery}" için sonuç bulunamadı.`}
                </p>
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Gelişmiş Kaynak Tarayıcıyı Aç</span>
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      {/* CLEAN FOOTER */}
      <footer className="border-t border-zinc-200 dark:border-zinc-900 px-6 lg:px-10 py-5 mt-10 text-xs text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div>
          CineVerse OmniStream — Netflix, Prime Video, Disney+, Filmler ve Türk Yapımları
        </div>
        <div className="flex items-center gap-3">
          <span>1080p Tek Tip Oynatıcı</span>
          <span aria-hidden="true">·</span>
          <span>Otomatik TR/EN Çift Altyazı</span>
          <span aria-hidden="true">·</span>
          <span>Sesli Dublaj Sentez</span>
        </div>
      </footer>

      {/* UNIFIED 1080p VIDEO PLAYER MODAL */}
      {activePlayerState && (
        <OmniVideoPlayerModal
          media={activePlayerState.media}
          initialEpisodeId={activePlayerState.episodeId}
          initialTime={activePlayerState.initialTime}
          initialAudioTrack={activePlayerState.audioTrack}
          initialSubtitleMode={activePlayerState.subtitleMode}
          sourceConfig={userSourceConfig}
          onOpenSourceSettings={() => setIsSourceSettingsOpen(true)}
          onClose={() => setActivePlayerState(null)}
          onProgressUpdate={handleProgressUpdate}
        />
      )}

      {/* MULTI-SOURCE SCANNER & STREAM EXTRACTOR MODAL */}
      {isScannerOpen && (
        <SourceScannerModal
          initialQuery={searchQuery}
          existingIds={catalog.map((c) => c.id)}
          activeHub={activeHubId}
          onClose={() => setIsScannerOpen(false)}
          onAddMedia={handleAddMediaFromScanner}
        />
      )}

      {/* STREMIO / DEBRID / PROXY SOURCE SETTINGS MODAL */}
      {isSourceSettingsOpen && (
        <SourceSettingsModal
          config={userSourceConfig}
          onSave={(nextConfig) => {
            setUserSourceConfig(nextConfig);
            setIsSourceSettingsOpen(false);
          }}
          onClose={() => setIsSourceSettingsOpen(false)}
        />
      )}
    </div>
  );
}
