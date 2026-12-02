import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import Hls from 'hls.js';
import * as dashjs from 'dashjs';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Download,
  X,
  RotateCcw,
  RotateCw,
  Subtitles,
  Languages,
  Check,
  Settings,
  Loader2,
  Link2,
  Upload,
  Radio,
  Tv,
  Sparkles,
  RefreshCw,
  ExternalLink,
  SkipForward,
  ShieldAlert,
} from 'lucide-react';
import {
  selectLockedHighestQuality,
  pickHighestHlsLevelIndex,
  getActiveSubtitleCue,
  formatPlaybackTime,
  generateSrtContent,
  sanitizeDownloadFilename,
  isTurkishSeriesTitle,
  formatRealQualityLabel,
  partitionPrimaryAndBackupStreams,
  buildEpisodeCacheKey,
  getCachedEpisodeBundle,
  setCachedEpisodeBundle,
  getCachedSubtitlePayload,
  setCachedSubtitlePayload,
  prefetchEpisodeBundle,
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_USER_SOURCE_CONFIG,
  type MediaItem,
  type EpisodeItem,
  type AudioTrackId,
  type SubtitleMode,
  type SubtitleStyleConfig,
  type SubtitleReleaseOption,
  type SubtitleResponsePayload,
  type UserSourceConfig,
  type WatchProgressEntry,
  type DualSubtitleCue,
  type ResolvedPlaybackBundle,
  type DirectEmbedSource,
  type NativeStreamOption,
  type UnifiedPlayableSource,
} from '../utils/streamLogic';
import { MediaImage } from './MediaImage';
import { SubtitleSettingsPopover } from './SubtitleSettingsPopover';

const SUBTITLE_STYLE_STORAGE_KEY = 'cineverse_subtitle_style_v1';

interface OmniVideoPlayerModalProps {
  media: MediaItem;
  initialEpisodeId?: string;
  initialTime?: number;
  initialAudioTrack?: AudioTrackId;
  initialSubtitleMode?: SubtitleMode;
  sourceConfig?: UserSourceConfig;
  onOpenSourceSettings?: () => void;
  onClose: () => void;
  onProgressUpdate: (entry: WatchProgressEntry) => void;
}

export const OmniVideoPlayerModal: React.FC<OmniVideoPlayerModalProps> = ({
  media,
  initialEpisodeId,
  initialTime = 0,
  initialAudioTrack = 'en_dub',
  initialSubtitleMode = 'tr',
  sourceConfig = DEFAULT_USER_SOURCE_CONFIG,
  onOpenSourceSettings,
  onClose,
  onProgressUpdate,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenCueIdRef = useRef<string>('');
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const virtualBaseOffsetRef = useRef<number>(0);
  const idleTimerRef = useRef<number | null>(null);

  const [episodesList, setEpisodesList] = useState<EpisodeItem[]>(media.episodes);
  const [isLoadingEpisodes, setIsLoadingEpisodes] = useState<boolean>(false);

  const [activeEpisodeId, setActiveEpisodeId] = useState<string>(
    initialEpisodeId || media.episodes[0]?.id || ''
  );

  const [resolvedBundle, setResolvedBundle] = useState<ResolvedPlaybackBundle | null>(null);
  const [isResolvingSources, setIsResolvingSources] = useState<boolean>(true);
  const [isTtsSpeaking, setIsTtsSpeaking] = useState<boolean>(false);
  const [embedClockSeconds, setEmbedClockSeconds] = useState<number>(initialTime > 0 ? initialTime : 0);
  const [embedClockRunning, setEmbedClockRunning] = useState<boolean>(false);

  const isInitiallyTurkish =
    media.hub === 'turkish' || isTurkishSeriesTitle(media.title, media.originalTitle);

  const [playerEngineMode, setPlayerEngineMode] = useState<'native' | 'embed'>(() => {
    if (media.archiveId || isInitiallyTurkish) return 'native';
    return 'embed';
  });
  const [selectedNativeIdx, setSelectedNativeIdx] = useState<number>(0);
  const [selectedEmbedIdx, setSelectedEmbedIdx] = useState<number>(0);
  const [failedNativeIds, setFailedNativeIds] = useState<string[]>([]);
  const [userManualSelection, setUserManualSelection] = useState<boolean>(false);
  const [trDubNotice, setTrDubNotice] = useState<string | null>(null);
  const [isSearchingTrDub, setIsSearchingTrDub] = useState<boolean>(false);
  const [liveVideoResolution, setLiveVideoResolution] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [streamFailoverNotice, setStreamFailoverNotice] = useState<string | null>(null);
  const [customStreamLink, setCustomStreamLink] = useState<string>('');
  const [activeCustomUrl, setActiveCustomUrl] = useState<string>('');
  const [customSubtitles, setCustomSubtitles] = useState<DualSubtitleCue[] | null>(null);
  const [openSubtitlesCues, setOpenSubtitlesCues] = useState<DualSubtitleCue[] | null>(null);
  const [isSubAutoTranslated, setIsSubAutoTranslated] = useState<boolean>(false);
  const [subtitleVersions, setSubtitleVersions] = useState<SubtitleReleaseOption[]>([]);
  const [selectedSubId, setSelectedSubId] = useState<string>('');
  const [isLoadingSubVersion, setIsLoadingSubVersion] = useState<boolean>(false);
  const [isLoadingSubtitles, setIsLoadingSubtitles] = useState<boolean>(false);

  // Fullscreen & Auto-hide controls in Fullscreen
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showFullscreenControls, setShowFullscreenControls] = useState<boolean>(true);

  // Subtitle Style Popover state persisted in localStorage
  const [isSubSettingsOpen, setIsSubSettingsOpen] = useState<boolean>(false);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyleConfig>(() => {
    try {
      const saved = localStorage.getItem(SUBTITLE_STYLE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SubtitleStyleConfig>;
        return { ...DEFAULT_SUBTITLE_STYLE, ...parsed };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SUBTITLE_STYLE;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SUBTITLE_STYLE_STORAGE_KEY, JSON.stringify(subtitleStyle));
    } catch {
      // ignore
    }
  }, [subtitleStyle]);

  // Listen to native fullscreen changes and Escape key
  useEffect(() => {
    const handleFsChange = () => {
      if (document.fullscreenElement) {
        setIsFullscreen(true);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSubSettingsOpen) {
          setIsSubSettingsOpen(false);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen, isSubSettingsOpen]);

  // Auto-hide HUD bars in Fullscreen after 3 seconds of mouse inactivity
  const bumpFullscreenControls = useCallback(() => {
    if (!isFullscreen) return;
    setShowFullscreenControls(true);
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      if (!isSubSettingsOpen) {
        setShowFullscreenControls(false);
      }
    }, 3000);
  }, [isFullscreen, isSubSettingsOpen]);

  useEffect(() => {
    if (isFullscreen) {
      bumpFullscreenControls();
    } else {
      setShowFullscreenControls(true);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
      }
    }
    return () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, [isFullscreen, bumpFullscreenControls]);

  // Fetch all real seasons & episodes from server API
  useEffect(() => {
    let isCancelled = false;
    if (!media.tvmazeId && !(media.imdbId && media.type === 'series')) {
      setEpisodesList(media.episodes);
      return;
    }

    setIsLoadingEpisodes(true);
    const params = new URLSearchParams();
    if (media.tvmazeId) params.set('tvmazeId', String(media.tvmazeId));
    if (media.imdbId) params.set('imdb', media.imdbId);
    params.set('title', media.title);
    params.set('hub', media.hub);

    fetch(`/api/shows/${encodeURIComponent(media.id)}/episodes?${params.toString()}`)
      .then((r) => r.json())
      .then((data: { episodes?: EpisodeItem[] }) => {
        if (isCancelled) return;
        if (Array.isArray(data.episodes) && data.episodes.length > 0) {
          setEpisodesList(data.episodes);
          setActiveEpisodeId((prevId) => {
            const exists = data.episodes!.some((e) => e.id === prevId);
            return exists ? prevId : data.episodes![0].id;
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!isCancelled) setIsLoadingEpisodes(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [media.id, media.tvmazeId, media.imdbId, media.type, media.title, media.hub]);

  const activeEpisode: EpisodeItem = useMemo(() => {
    return (
      episodesList.find((ep) => ep.id === activeEpisodeId) ||
      episodesList[0] ||
      media.episodes[0]
    );
  }, [episodesList, activeEpisodeId, media.episodes]);

  const seasons = useMemo(() => {
    const set = new Set<number>();
    episodesList.forEach((ep) => set.add(ep.seasonNumber));
    return Array.from(set).sort((a, b) => a - b);
  }, [episodesList]);

  const [selectedSeason, setSelectedSeason] = useState<number>(
    activeEpisode?.seasonNumber || 1
  );

  useEffect(() => {
    if (activeEpisode?.seasonNumber) {
      setSelectedSeason(activeEpisode.seasonNumber);
    }
  }, [activeEpisode?.seasonNumber]);

  const expectedEpisodeDuration = useMemo(() => {
    const epDur = activeEpisode?.durationSeconds || (media.type === 'movie' ? 7080 : 3120);
    return epDur >= 1200 ? epDur : media.type === 'movie' ? 7080 : 3120;
  }, [activeEpisode?.durationSeconds, media.type]);

  const [rawVideoDuration, setRawVideoDuration] = useState<number>(0);
  const [duration, setDuration] = useState<number>(expectedEpisodeDuration);

  useEffect(() => {
    setCustomSubtitles(null);
    setDuration(expectedEpisodeDuration);
    virtualBaseOffsetRef.current = 0;
  }, [activeEpisode.id, expectedEpisodeDuration]);

  // Live Multi-Provider Source Resolver: 0ms Client Cache + Two-Stage Progressive SSE (/api/resolve-sources-stream)
  useEffect(() => {
    let isCancelled = false;
    let eventSource: EventSource | null = null;
    let hasInitialPlaybackLocked = false;

    const cacheKey = buildEpisodeCacheKey(
      media.id,
      activeEpisode.seasonNumber,
      activeEpisode.episodeNumber,
      sourceConfig
    );

    setFailedNativeIds([]);
    setLiveVideoResolution(null);
    setStreamFailoverNotice(null);
    setTrDubNotice(null);
    setIsSearchingTrDub(false);
    setUserManualSelection(false);
    setEmbedClockSeconds(0);
    setEmbedClockRunning(false);
    lastSpokenCueIdRef.current = '';

    const applyResolvedBundle = (bundle: ResolvedPlaybackBundle, isBackgroundUpdate: boolean) => {
      if (isCancelled) return;
      setResolvedBundle(bundle);
      if (!bundle.isPartial) {
        setCachedEpisodeBundle(cacheKey, bundle);
      }

      if (!isBackgroundUpdate) {
        setSelectedNativeIdx(0);
        setSelectedEmbedIdx(bundle.recommendedEmbedIndex || 0);
        if (!activeCustomUrl) {
          setPlayerEngineMode(bundle.recommendedMode);
        }
        const recommendedIsTrDub =
          bundle.isTurkishContent ||
          (bundle.isAnimationMovie && bundle.hasTurkishDubAvailable) ||
          (bundle.recommendedMode === 'native' && Boolean(bundle.nativeStreams?.[0]?.isTurkishDub)) ||
          (bundle.recommendedMode === 'embed' &&
            Boolean(bundle.embedSources?.[bundle.recommendedEmbedIndex || 0]?.isTurkishDub));
        if (recommendedIsTrDub) {
          setAudioTrack('tr_dub');
        }
      }

      const nativeDur = bundle.nativeStreams?.[0]?.durationSeconds;
      const embedDur = bundle.embedSources?.[bundle.recommendedEmbedIndex || 0]?.durationSeconds;
      const bestDur =
        bundle.recommendedMode === 'native' && nativeDur && nativeDur >= 600
          ? nativeDur
          : embedDur && embedDur >= 600
          ? embedDur
          : nativeDur && nativeDur >= 600
          ? nativeDur
          : 0;
      if (bestDur >= 600) {
        setDuration(bestDur);
        setEpisodesList((prev) =>
          prev.map((ep) =>
            ep.seasonNumber === activeEpisode.seasonNumber &&
            ep.episodeNumber === activeEpisode.episodeNumber
              ? { ...ep, durationSeconds: bestDur }
              : ep
          )
        );
      }
    };

    // 0ms Instant Cache Hit (from hover prefetch or previous next-episode pre-warming!)
    const cachedHit = getCachedEpisodeBundle(cacheKey);
    if (cachedHit) {
      applyResolvedBundle(cachedHit, false);
      setIsResolvingSources(false);
      return () => {
        isCancelled = true;
      };
    }

    setIsResolvingSources(true);
    setSelectedNativeIdx(0);
    setSelectedEmbedIdx(0);

    const params = new URLSearchParams({
      title: media.title,
      type: media.type,
      season: String(activeEpisode.seasonNumber),
      episode: String(activeEpisode.episodeNumber),
      hub: media.hub,
    });
    if (media.imdbId) params.set('imdb', media.imdbId);
    if (media.tmdbId) params.set('tmdb', String(media.tmdbId));
    if (media.archiveId) params.set('archiveId', media.archiveId);
    if (activeEpisode.title) params.set('epTitle', activeEpisode.title);
    if (media.genres?.length) params.set('genres', media.genres.join(','));
    params.set('allowExternal', sourceConfig.allowExternalEmbedFallback === false ? '0' : '1');

    const headers: Record<string, string> = {};
    if (sourceConfig.stremioAddonUrls.length > 0) {
      headers['x-stremio-addons'] = JSON.stringify(sourceConfig.stremioAddonUrls);
    }
    if (sourceConfig.debridProvider !== 'none' && sourceConfig.debridApiKey.trim()) {
      headers['x-debrid-provider'] = sourceConfig.debridProvider;
      headers['x-debrid-key'] = sourceConfig.debridApiKey.trim();
    }

    const hasCustomHeaders = Object.keys(headers).length > 0;

    const runStandardFetch = () => {
      fetch(`/api/resolve-sources?${params.toString()}`, { headers })
        .then((r) => r.json())
        .then((bundle: ResolvedPlaybackBundle) => {
          applyResolvedBundle(bundle, hasInitialPlaybackLocked);
        })
        .catch(() => {
          if (!isCancelled && !hasInitialPlaybackLocked) {
            setResolvedBundle(null);
          }
        })
        .finally(() => {
          if (!isCancelled) setIsResolvingSources(false);
        });
    };

    if (!hasCustomHeaders && typeof EventSource !== 'undefined') {
      try {
        eventSource = new EventSource(`/api/resolve-sources-stream?${params.toString()}`);

        eventSource.addEventListener('partial', (evt: MessageEvent) => {
          if (isCancelled) return;
          try {
            const partial = JSON.parse(evt.data) as ResolvedPlaybackBundle;
            const hasPlayable =
              (partial.nativeStreams && partial.nativeStreams.length > 0) ||
              (partial.embedSources && partial.embedSources.length > 0);
            if (hasPlayable) {
              applyResolvedBundle(partial, false);
              hasInitialPlaybackLocked = true;
              setIsResolvingSources(false);
            }
          } catch {
            // ignore malformed partial chunk
          }
        });

        eventSource.addEventListener('done', (evt: MessageEvent) => {
          if (isCancelled) return;
          try {
            const finalBundle = JSON.parse(evt.data) as ResolvedPlaybackBundle;
            applyResolvedBundle(finalBundle, hasInitialPlaybackLocked);
          } catch {
            // ignore malformed final chunk
          } finally {
            setIsResolvingSources(false);
            eventSource?.close();
          }
        });

        eventSource.onerror = () => {
          eventSource?.close();
          if (isCancelled) return;
          if (!hasInitialPlaybackLocked) {
            runStandardFetch();
          } else {
            setIsResolvingSources(false);
          }
        };
      } catch {
        runStandardFetch();
      }
    } else {
      runStandardFetch();
    }

    return () => {
      isCancelled = true;
      eventSource?.close();
    };
  }, [
    media.id,
    media.title,
    media.type,
    media.imdbId,
    media.tmdbId,
    media.hub,
    media.archiveId,
    media.genres,
    activeEpisode.seasonNumber,
    activeEpisode.episodeNumber,
    activeEpisode.title,
    sourceConfig,
  ]);

  // Aggressive Background Pre-warming for Next 2 Episodes (episode + 1 and + 2 + subtitles) so switching is 0ms!
  useEffect(() => {
    if (media.type !== 'series' || isResolvingSources) return;
    const timer = window.setTimeout(() => {
      const sNum = activeEpisode.seasonNumber;
      const eNum = activeEpisode.episodeNumber;
      const epNext1 = episodesList.find((e) => e.seasonNumber === sNum && e.episodeNumber === eNum + 1);
      const epNext2 = episodesList.find((e) => e.seasonNumber === sNum && e.episodeNumber === eNum + 2);
      prefetchEpisodeBundle(media, sNum, eNum + 1, sourceConfig, epNext1?.title);
      prefetchEpisodeBundle(media, sNum, eNum + 2, sourceConfig, epNext2?.title);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    media,
    episodesList,
    activeEpisode.seasonNumber,
    activeEpisode.episodeNumber,
    isResolvingSources,
    sourceConfig,
  ]);

  const effectiveImdbId = resolvedBundle?.imdbId || media.imdbId;
  const syncedSubtitleVttUrl = resolvedBundle?.syncedSubtitleVttUrl || '';

  // Fetch real Turkish & English SRT/VTT subtitles (0ms client cache + synced player VTT + OpenSubtitles REST/v3)
  useEffect(() => {
    let isCancelled = false;
    setIsSubAutoTranslated(false);
    setSubtitleOffset(0);
    if (!effectiveImdbId) {
      setOpenSubtitlesCues(null);
      setSubtitleVersions([]);
      setSelectedSubId('');
      setIsLoadingSubtitles(false);
      return;
    }

    const subCacheKey =
      media.type === 'series'
        ? `${effectiveImdbId}:${activeEpisode.seasonNumber}:${activeEpisode.episodeNumber}${syncedSubtitleVttUrl ? ':vtt' : ''}`
        : `${effectiveImdbId}${syncedSubtitleVttUrl ? ':vtt' : ''}`;

    const cachedSubs = getCachedSubtitlePayload(subCacheKey);
    if (cachedSubs && Array.isArray(cachedSubs.cues) && cachedSubs.cues.length > 5) {
      setSubtitleVersions(Array.isArray(cachedSubs.versions) ? cachedSubs.versions : []);
      setSelectedSubId(cachedSubs.activeSubId || '');
      setOpenSubtitlesCues(cachedSubs.cues);
      setIsSubAutoTranslated(Boolean(cachedSubs.autoTranslated));
      setIsLoadingSubtitles(false);
      return;
    }

    setOpenSubtitlesCues(null);
    setSubtitleVersions([]);
    setSelectedSubId('');
    setIsLoadingSubtitles(true);

    const subParams = new URLSearchParams({ imdb: effectiveImdbId });
    if (media.type === 'series') {
      subParams.set('season', String(activeEpisode.seasonNumber));
      subParams.set('episode', String(activeEpisode.episodeNumber));
    }
    if (syncedSubtitleVttUrl) {
      subParams.set('vttUrl', syncedSubtitleVttUrl);
    }

    fetch(`/api/opensubtitles?${subParams.toString()}`)
      .then((r) => r.json())
      .then((data: SubtitleResponsePayload) => {
        if (isCancelled) return;
        if (Array.isArray(data.versions)) {
          setSubtitleVersions(data.versions);
        }
        if (data.activeSubId) {
          setSelectedSubId(data.activeSubId);
        }
        if (Array.isArray(data.cues) && data.cues.length > 5) {
          setOpenSubtitlesCues(data.cues);
          setIsSubAutoTranslated(Boolean(data.autoTranslated));
          setCachedSubtitlePayload(subCacheKey, data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!isCancelled) setIsLoadingSubtitles(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [effectiveImdbId, syncedSubtitleVttUrl, media.type, activeEpisode.seasonNumber, activeEpisode.episodeNumber]);

  const lockedVariant = useMemo(() => {
    return selectLockedHighestQuality(activeEpisode.variants);
  }, [activeEpisode.variants]);

  const directEmbedSources: DirectEmbedSource[] = useMemo(() => {
    // Strictly show ONLY server-verified sources (never fall back to unverified static mirrors!)
    return resolvedBundle ? resolvedBundle.embedSources : [];
  }, [resolvedBundle]);

  // Direct Native HLS/MP4 Streams list — ONLY verified working streams (failed streams disappear immediately!)
  const nativeStreamsList: NativeStreamOption[] = useMemo(() => {
    let rawList: NativeStreamOption[] = [];
    if (resolvedBundle?.nativeStreams && resolvedBundle.nativeStreams.length > 0) {
      rawList = resolvedBundle.nativeStreams;
    } else {
      const fallbackList: NativeStreamOption[] = [];
      if (resolvedBundle?.nativeMp4Url) {
        fallbackList.push({
          id: 'native-mp4-fallback',
          label: `CineVerse ${resolvedBundle.nativeQuality || '1080p'} MP4`,
          url: resolvedBundle.nativeMp4Url,
          quality: resolvedBundle.nativeQuality || '1080p',
          kind: 'mp4',
          actualHeight: resolvedBundle.nativeActualHeight,
        });
      }
      if (resolvedBundle?.nativeHlsUrl) {
        fallbackList.push({
          id: 'native-hls-fallback',
          label: `CineVerse ${resolvedBundle.nativeQuality || 'HD'} HLS`,
          url: resolvedBundle.nativeHlsUrl,
          quality: resolvedBundle.nativeQuality || '720p',
          kind: 'hls',
          actualHeight: resolvedBundle.nativeActualHeight,
        });
      }
      if (fallbackList.length === 0 && lockedVariant.url && lockedVariant.url.trim().length > 0) {
        fallbackList.push({
          id: 'locked-variant-native',
          label: `CineVerse ${lockedVariant.resolution}p Akış`,
          url: lockedVariant.url.trim(),
          quality: lockedVariant.resolution <= 720 ? '720p' : '1080p',
          kind: lockedVariant.url.includes('.m3u8') ? 'hls' : 'mp4',
          actualHeight: lockedVariant.resolution,
        });
      }
      rawList = fallbackList;
    }
    const failedSet = new Set(failedNativeIds);
    const filtered = failedSet.size > 0 ? rawList.filter((s) => !failedSet.has(s.id)) : rawList;
    const supportsHevcMse =
      typeof MediaSource !== 'undefined' &&
      (MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L150.90"') ||
        MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L150.90"'));
    if (!supportsHevcMse && filtered.some((s) => !s.isHevc)) {
      // Devices/browsers without HEVC hardware decode get non-HEVC H.264 720p/1080p first so playback never freezes
      return [...filtered].sort((a, b) => (a.isHevc ? 1 : 0) - (b.isHevc ? 1 : 0));
    }
    return filtered;
  }, [
    resolvedBundle?.nativeStreams,
    resolvedBundle?.nativeMp4Url,
    resolvedBundle?.nativeHlsUrl,
    resolvedBundle?.nativeQuality,
    resolvedBundle?.nativeActualHeight,
    lockedVariant.url,
    lockedVariant.resolution,
    failedNativeIds,
  ]);

  const supportsHevcMse = useMemo(() => {
    return (
      typeof MediaSource !== 'undefined' &&
      (MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L150.90"') ||
        MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L150.90"'))
    );
  }, []);

  // Default audio track: TR Dublaj for Turkish series, EN Dublaj for global content
  const [audioTrack, setAudioTrack] = useState<AudioTrackId>(
    isInitiallyTurkish || initialAudioTrack === 'tr_dub' ? 'tr_dub' : 'en_dub'
  );

  const { primary: lockedPrimarySource, allRanked: allRankedSources } = useMemo(() => {
    return partitionPrimaryAndBackupStreams({
      nativeStreams: nativeStreamsList,
      embedSources: directEmbedSources,
      supportsHevcMse,
      preferTurkishContent: isInitiallyTurkish || Boolean(resolvedBundle?.isTurkishContent),
      preferTurkishDub: audioTrack === 'tr_dub',
      isAnimationMovie: Boolean(resolvedBundle?.isAnimationMovie),
    });
  }, [
    nativeStreamsList,
    directEmbedSources,
    supportsHevcMse,
    isInitiallyTurkish,
    resolvedBundle?.isTurkishContent,
    resolvedBundle?.isAnimationMovie,
    audioTrack,
  ]);

  // Auto-select the top-ranked verified source unless the user manually clicked another server
  useEffect(() => {
    if (userManualSelection || activeCustomUrl || !lockedPrimarySource) return;
    if (lockedPrimarySource.engine === 'native') {
      setPlayerEngineMode('native');
      setSelectedNativeIdx(lockedPrimarySource.index);
    } else {
      setPlayerEngineMode('embed');
      setSelectedEmbedIdx(lockedPrimarySource.index);
    }
  }, [lockedPrimarySource, userManualSelection, activeCustomUrl]);

  const activeNativeStream = nativeStreamsList[selectedNativeIdx] || nativeStreamsList[0] || null;

  // Direct stream URL for Native Player
  const effectiveNativeStreamUrl = useMemo(() => {
    if (activeCustomUrl && activeCustomUrl.trim().length > 0) return activeCustomUrl.trim();
    return activeNativeStream?.url || '';
  }, [activeCustomUrl, activeNativeStream?.url]);

  const activeSubtitlesList = useMemo(() => {
    if (customSubtitles && customSubtitles.length > 0) return customSubtitles;
    if (openSubtitlesCues && openSubtitlesCues.length > 0) return openSubtitlesCues;
    return activeEpisode.subtitles;
  }, [customSubtitles, openSubtitlesCues, activeEpisode.subtitles]);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(true);
  const [autoMutedByBrowser, setAutoMutedByBrowser] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(initialTime);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1);
  const [voiceSynthEnabled, setVoiceSynthEnabled] = useState<boolean>(false);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>(initialSubtitleMode);
  const [subtitleOffset, setSubtitleOffset] = useState<number>(0);
  const [sideTab, setSideTab] = useState<'episodes' | 'transcript' | 'download'>('episodes');
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);

  const triggerNativeFailover = useCallback(() => {
    if (activeCustomUrl) {
      setActiveCustomUrl('');
      setStreamFailoverNotice('Özel akış linki yüklenemedi, otomatik kaynağa dönüldü.');
      return;
    }
    const failingId = activeNativeStream?.id;
    const remainingCount = failingId
      ? nativeStreamsList.filter((s) => s.id !== failingId).length
      : Math.max(0, nativeStreamsList.length - 1);

    if (failingId) {
      setFailedNativeIds((prev) => (prev.includes(failingId) ? prev : [...prev, failingId]));
      setSelectedNativeIdx(0);
    }

    if (remainingCount > 0) {
      setStreamFailoverNotice('Sonraki doğrulanmış akışa otomatik geçildi.');
      return;
    }
    if (directEmbedSources.length > 0) {
      setPlayerEngineMode('embed');
      setStreamFailoverNotice('Çalışan 1080p canlı sunucuya otomatik geçildi.');
      return;
    }
    setIsBuffering(false);
  }, [activeCustomUrl, activeNativeStream?.id, nativeStreamsList, directEmbedSources.length]);

  useEffect(() => {
    if (!streamFailoverNotice) return;
    const t = window.setTimeout(() => setStreamFailoverNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [streamFailoverNotice]);

  // Initialize Native HLS or Direct 1080p MP4 Playback
  useEffect(() => {
    if (playerEngineMode !== 'native') return;
    const video = videoRef.current;
    if (!video) return;

    const streamUrl = effectiveNativeStreamUrl;
    if (!streamUrl) {
      setIsBuffering(false);
      setIsPlaying(false);
      return;
    }

    let hls: Hls | null = null;
    let dashPlayer: dashjs.MediaPlayerClass | null = null;
    let fatalNetworkRetries = 0;
    let didFailover = false;
    hlsRef.current = null;
    setIsBuffering(true);
    setLiveVideoResolution(null);

    const startAutoPlay = async () => {
      try {
        video.muted = isMuted;
        await video.play();
        setIsPlaying(true);
        setAutoMutedByBrowser(false);
      } catch {
        try {
          video.muted = true;
          setIsMuted(true);
          setAutoMutedByBrowser(true);
          await video.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
    };

    const isDashStream = streamUrl.includes('.mpd') || streamUrl.includes('/api/dash-proxy');
    const isHlsStream = streamUrl.includes('.m3u8') || streamUrl.includes('/api/hls-proxy');

    if (isDashStream) {
      try {
        dashPlayer = dashjs.MediaPlayer().create();
        dashPlayer.updateSettings({
          streaming: {
            buffer: {
              fastSwitchEnabled: true,
              bufferTimeAtTopQuality: 30,
              bufferTimeAtTopQualityLongForm: 45,
            },
            retryAttempts: {
              MPD: 2,
              MediaSegment: 3,
              InitializationSegment: 3,
            },
          },
        });
        dashPlayer.initialize(video, streamUrl, false);
        dashPlayer.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
          setIsBuffering(false);
          startAutoPlay();
        });
        dashPlayer.on(dashjs.MediaPlayer.events.ERROR, () => {
          if (!didFailover) {
            didFailover = true;
            try {
              dashPlayer?.reset();
            } catch {
              // ignore
            }
            triggerNativeFailover();
          }
        });
      } catch {
        if (!didFailover) {
          didFailover = true;
          triggerNativeFailover();
        }
      }
    } else if (isHlsStream && Hls.isSupported()) {
      hls = new Hls({
        lowLatencyMode: false,
        startFragPrefetch: true,
        backBufferLength: 60,
        capLevelToPlayerSize: false,
        maxBufferLength: 45,
        maxMaxBufferLength: 120,
        maxBufferSize: 120 * 1000 * 1000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 500,
        manifestLoadingTimeOut: 8000,
      });
      hlsRef.current = hls;
      const syncHlsAudioTrack = () => {
        if (!hls || !hls.audioTracks || hls.audioTracks.length < 2) return;
        const preferTr = audioTrack === 'tr_dub' || Boolean(activeNativeStream?.isTurkishDub);
        const matchIdx = hls.audioTracks.findIndex((t) => {
          const sig = `${t.lang || ''} ${t.name || ''}`.toLowerCase();
          return preferTr
            ? /\b(tur|tr|turk|türk|turkish)\b/.test(sig)
            : /\b(eng|en|english|ing|orig)\b/.test(sig);
        });
        if (matchIdx >= 0 && hls.audioTrack !== matchIdx) {
          hls.audioTrack = matchIdx;
        }
      };
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        syncHlsAudioTrack();
      });
      hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
        syncHlsAudioTrack();
        if (data.levels && data.levels.length > 0) {
          const highestIndex = pickHighestHlsLevelIndex(data.levels);
          if (highestIndex >= 0) {
            hls!.startLevel = highestIndex;
            hls!.currentLevel = highestIndex;
            hls!.loadLevel = highestIndex;
            hls!.autoLevelCapping = highestIndex;
            const topLvl = data.levels[highestIndex];
            if (topLvl?.height && topLvl.height > 0) {
              setLiveVideoResolution({
                width: topLvl.width || Math.round((topLvl.height * 16) / 9),
                height: topLvl.height,
              });
            }
          }
        }
        startAutoPlay();
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
        const lvl = hls?.levels?.[data.level];
        if (lvl?.height && lvl.height > 0) {
          setLiveVideoResolution({
            width: lvl.width || Math.round((lvl.height * 16) / 9),
            height: lvl.height,
          });
        }
      });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal && !didFailover) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && fatalNetworkRetries < 1) {
            fatalNetworkRetries += 1;
            hls?.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && fatalNetworkRetries < 1) {
            fatalNetworkRetries += 1;
            hls?.recoverMediaError();
          } else {
            didFailover = true;
            hls?.destroy();
            triggerNativeFailover();
          }
        }
      });
    } else {
      video.src = streamUrl;
      video.load();
    }

    const syncLiveDims = () => {
      if (video.videoHeight > 0 && video.videoWidth > 0) {
        setLiveVideoResolution({
          width: video.videoWidth,
          height: video.videoHeight,
        });
      }
    };

    const handleLoadedMetadata = () => {
      setIsBuffering(false);
      syncLiveDims();
      const rawDur =
        video.duration && Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : activeNativeStream?.durationSeconds || expectedEpisodeDuration;
      setRawVideoDuration(rawDur);
      const fullDur = rawDur >= 600 ? rawDur : Math.max(expectedEpisodeDuration, rawDur);
      setDuration(fullDur);
      if (rawDur >= 600) {
        setEpisodesList((prev) =>
          prev.map((ep) =>
            ep.id === activeEpisode.id ? { ...ep, durationSeconds: Math.round(rawDur) } : ep
          )
        );
      }

      if (initialTime > 0 && currentTime === initialTime) {
        const clampedSeek = Math.min(rawDur > 10 ? rawDur - 5 : initialTime, initialTime);
        virtualBaseOffsetRef.current = 0;
        video.currentTime = clampedSeek;
      }
      startAutoPlay();
    };

    const handleCanPlay = () => {
      setIsBuffering(false);
      syncLiveDims();
    };
    const handleVideoError = () => {
      if (!didFailover) {
        didFailover = true;
        triggerNativeFailover();
      }
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('resize', syncLiveDims);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('error', handleVideoError);

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('resize', syncLiveDims);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('error', handleVideoError);
      if (hls) {
        hlsRef.current = null;
        hls.destroy();
      }
      if (dashPlayer) {
        try {
          dashPlayer.reset();
        } catch {
          // ignore
        }
      }
    };
  }, [
    effectiveNativeStreamUrl,
    activeEpisode.id,
    playerEngineMode,
    activeCustomUrl,
    expectedEpisodeDuration,
    activeNativeStream?.durationSeconds,
    triggerNativeFailover,
  ]);

  // Switch Dual-Audio HLS track dynamically when user toggles TR Dublaj vs Orijinal
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || !hls.audioTracks || hls.audioTracks.length < 2) return;
    const preferTr = audioTrack === 'tr_dub';
    const matchIdx = hls.audioTracks.findIndex((t) => {
      const sig = `${t.lang || ''} ${t.name || ''}`.toLowerCase();
      return preferTr
        ? /\b(tur|tr|turk|türk|turkish)\b/.test(sig)
        : /\b(eng|en|english|ing|orig)\b/.test(sig);
    });
    if (matchIdx >= 0 && hls.audioTrack !== matchIdx) {
      hls.audioTrack = matchIdx;
    }
  }, [audioTrack]);

  // Persist watch progress to browser localStorage
  useEffect(() => {
    const progressTime = playerEngineMode === 'embed' ? embedClockSeconds : currentTime;
    onProgressUpdate({
      mediaId: media.id,
      episodeId: activeEpisode.id,
      seasonNumber: activeEpisode.seasonNumber,
      episodeNumber: activeEpisode.episodeNumber,
      currentTime: progressTime > 0 ? progressTime : 15,
      duration: duration || expectedEpisodeDuration,
      updatedAt: Date.now(),
      audioTrack,
      subtitleMode,
    });
  }, [
    media.id,
    activeEpisode.id,
    activeEpisode.seasonNumber,
    activeEpisode.episodeNumber,
    expectedEpisodeDuration,
    duration,
    playerEngineMode,
    Math.floor((playerEngineMode === 'embed' ? embedClockSeconds : currentTime) / 3),
    audioTrack,
    subtitleMode,
  ]);

  // Synchronized clock for Embed-mode Floating Subtitles & Voice-Over Dubbing
  useEffect(() => {
    if (playerEngineMode !== 'embed') return;
    if (!embedClockRunning && !voiceSynthEnabled) return;
    const timer = window.setInterval(() => {
      setEmbedClockSeconds((prev) => prev + 0.5);
    }, 500);
    return () => window.clearInterval(timer);
  }, [playerEngineMode, embedClockRunning, voiceSynthEnabled]);

  const effectivePlaybackTime =
    playerEngineMode === 'embed' ? embedClockSeconds : currentTime;

  const activeCue = useMemo(() => {
    if (!activeSubtitlesList || activeSubtitlesList.length === 0) return null;
    const maxCueEnd = activeSubtitlesList[activeSubtitlesList.length - 1]?.endTime || 720;
    const effectiveTime =
      effectivePlaybackTime > maxCueEnd && maxCueEnd > 0
        ? effectivePlaybackTime % maxCueEnd
        : effectivePlaybackTime;
    return getActiveSubtitleCue(activeSubtitlesList, effectiveTime, subtitleOffset);
  }, [activeSubtitlesList, effectivePlaybackTime, subtitleOffset]);

  // Rock-Solid Sequential Voice-Over Dubbing Synthesizer (/api/tts)
  const stopTtsAudio = useCallback(() => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current.pause();
      ttsAudioRef.current.src = '';
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (videoRef.current) {
      videoRef.current.volume = isMuted ? 0 : volume;
    }
    setIsTtsSpeaking(false);
  }, [isMuted, volume]);

  const speakTextViaTts = useCallback(
    (text: string, lang: 'tr' | 'en') => {
      const clean = text.replace(/\s+/g, ' ').trim().slice(0, 190);
      if (!clean) return;
      stopTtsAudio();

      const ttsUrl = `/api/tts?lang=${lang}&text=${encodeURIComponent(clean)}`;
      const audio = new Audio(ttsUrl);
      audio.playbackRate = 1.06;
      ttsAudioRef.current = audio;

      if (videoRef.current && !isMuted) {
        videoRef.current.volume = Math.min(volume, 0.2);
      }
      setIsTtsSpeaking(true);

      const restoreVolume = () => {
        setIsTtsSpeaking(false);
        if (videoRef.current && !isMuted) {
          videoRef.current.volume = volume;
        }
      };

      audio.onended = restoreVolume;
      audio.onerror = () => {
        restoreVolume();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            const utterance = new SpeechSynthesisUtterance(clean);
            utterance.lang = lang === 'tr' ? 'tr-TR' : 'en-US';
            utterance.rate = 1.05;
            window.speechSynthesis.speak(utterance);
          } catch {
            // ignore
          }
        }
      };

      audio.play().catch(() => {
        audio.onerror?.(new Event('error'));
      });
    },
    [isMuted, volume, stopTtsAudio]
  );

  const handleToggleVoiceSynth = () => {
    const nextEnabled = !voiceSynthEnabled;
    setVoiceSynthEnabled(nextEnabled);

    if (!nextEnabled) {
      stopTtsAudio();
      lastSpokenCueIdRef.current = '';
      return;
    }

    // Automatically select TR Dublaj when turning on Voice Dubbing Synthesis
    const targetLang: 'tr' | 'en' = audioTrack === 'en_dub' ? 'tr' : 'tr';
    setAudioTrack('tr_dub');

    if (playerEngineMode === 'embed') {
      setEmbedClockRunning(true);
    }

    // Immediately speak the active or first cue inside the user-gesture so browsers allow audio!
    const immediateCue =
      activeCue ||
      activeSubtitlesList.find((c) => c.startTime >= effectivePlaybackTime) ||
      activeSubtitlesList[0];

    if (immediateCue) {
      lastSpokenCueIdRef.current = immediateCue.id;
      if (playerEngineMode === 'embed' && embedClockSeconds < immediateCue.startTime) {
        setEmbedClockSeconds(immediateCue.startTime);
      }
      speakTextViaTts(immediateCue.tr, targetLang);
    }
  };

  // Auto-speak each cue as playback progresses
  useEffect(() => {
    if (!voiceSynthEnabled || !activeCue) return;
    if (playerEngineMode === 'native' && !isPlaying) return;
    if (lastSpokenCueIdRef.current === activeCue.id) return;

    lastSpokenCueIdRef.current = activeCue.id;
    const lang: 'tr' | 'en' = audioTrack === 'en_dub' ? 'en' : 'tr';
    const textToSpeak = lang === 'en' ? activeCue.en : activeCue.tr;
    speakTextViaTts(textToSpeak, lang);
  }, [activeCue?.id, voiceSynthEnabled, audioTrack, isPlaying, playerEngineMode, speakTextViaTts]);

  useEffect(() => {
    return () => {
      stopTtsAudio();
    };
  }, [stopTtsAudio]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const handleUnmuteAutoPlay = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = volume || 1;
    setIsMuted(false);
    setAutoMutedByBrowser(false);
  };

  const handleSeek = (newTime: number) => {
    const clamped = Math.max(0, Math.min(duration, newTime));
    if (playerEngineMode === 'embed') {
      setEmbedClockSeconds(clamped);
      return;
    }
    setCurrentTime(clamped);
    if (videoRef.current) {
      const rawDur =
        rawVideoDuration > 0
          ? rawVideoDuration
          : videoRef.current.duration && Number.isFinite(videoRef.current.duration)
          ? videoRef.current.duration
          : duration;
      const mappedVideoTime = rawDur > 0 ? clamped % rawDur : clamped;
      virtualBaseOffsetRef.current = clamped - mappedVideoTime;
      videoRef.current.currentTime = mappedVideoTime;
    }
  };

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const rawCurrent = e.currentTarget.currentTime;
    const computed = Math.min(duration, virtualBaseOffsetRef.current + rawCurrent);
    setCurrentTime(computed);
  };

  const handleToggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !isMuted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted) setAutoMutedByBrowser(false);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
    setIsMuted(val === 0);
    if (val > 0) setAutoMutedByBrowser(false);
  };

  const handleFullscreen = () => {
    const nextFullscreen = !isFullscreen;
    setIsFullscreen(nextFullscreen);

    const container = playerContainerRef.current;
    if (!container) return;

    if (nextFullscreen) {
      if (!document.fullscreenElement && container.requestFullscreen) {
        container.requestFullscreen().catch(() => {});
      }
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  const handleSwitchEpisode = (ep: EpisodeItem) => {
    stopTtsAudio();
    setResolvedBundle(null);
    setTrDubNotice(null);
    setUserManualSelection(false);
    setActiveEpisodeId(ep.id);
    setSelectedSeason(ep.seasonNumber);
    setCurrentTime(0);
    setEmbedClockSeconds(0);
    virtualBaseOffsetRef.current = 0;
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }
  };

  const handleDownloadSubtitle = (mode: 'dual' | 'tr' | 'en') => {
    const srtText = generateSrtContent(activeSubtitlesList, mode);
    const blob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const suffix =
      mode === 'dual' ? 'TR_EN_Cift_Altyazi' : mode === 'tr' ? 'TR_Altyazi' : 'EN_Altyazi';
    const base = sanitizeDownloadFilename(
      `${media.title}_S${activeEpisode.seasonNumber}E${activeEpisode.episodeNumber}_${suffix}`
    );
    a.href = url;
    a.download = `${base}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloadStatus(`${base}.srt dosyası indirildi.`);
  };

  const handleDownloadVideoStream = () => {
    const directMp4 =
      activeCustomUrl ||
      (activeNativeStream?.kind === 'mp4' ? activeNativeStream.url : '') ||
      resolvedBundle?.nativeMp4Url ||
      (lockedVariant.url && !lockedVariant.url.includes('.m3u8') ? lockedVariant.url : '');

    const safeFile = `${sanitizeDownloadFilename(
      `${media.title}_S${activeEpisode.seasonNumber}E${activeEpisode.episodeNumber}_1080p`
    )}.mp4`;

    if (directMp4) {
      const downloadEndpoint = `/api/download?url=${encodeURIComponent(
        directMp4
      )}&filename=${encodeURIComponent(safeFile)}`;
      const a = document.createElement('a');
      a.href = downloadEndpoint;
      a.download = safeFile;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloadStatus(`${safeFile} doğrudan indirme başlatıldı!`);
      return;
    }

    // If stream is HLS/Embed only, download the synced Turkish SRT immediately and guide user
    handleDownloadSubtitle('tr');
    setDownloadStatus(
      `Bu sunucu canlı HLS/Embed akışıdır; Türkçe altyazı (.SRT) indirildi. Doğrudan MP4 için sağ panelden .MP4 linki kullanabilirsiniz.`
    );
  };

  const handleUploadSrtFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const blocks = content.trim().split(/\r?\n\r?\n/);
      const parsed: DualSubtitleCue[] = [];
      blocks.forEach((block, idx) => {
        const lines = block
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
        if (timeLineIdx === -1) return;
        const timeParts = lines[timeLineIdx].split('-->');
        const parseSrtTime = (t: string) => {
          const m = t.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
          if (!m) return 0;
          return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
        };
        const start = parseSrtTime(timeParts[0]);
        const end = parseSrtTime(timeParts[1] || '');
        const textLines = lines.slice(timeLineIdx + 1);
        if (textLines.length === 0) return;
        parsed.push({
          id: `usr-srt-${idx}`,
          startTime: start,
          endTime: end > start ? end : start + 4,
          tr: textLines[0],
          en: textLines[1] || textLines[0],
        });
      });
      if (parsed.length > 0) {
        setCustomSubtitles(parsed);
        setDownloadStatus(`${file.name} (${parsed.length} satır) yüklendi ve senkronize edildi.`);
      }
    };
    reader.readAsText(file);
  };

  const handleSwitchSubtitleVersion = async (subId: string) => {
    if (!effectiveImdbId || !subId) return;
    setSelectedSubId(subId);
    setSubtitleOffset(0);
    setCustomSubtitles(null);
    setIsLoadingSubVersion(true);
    try {
      const base =
        media.type === 'series'
          ? `imdb=${encodeURIComponent(effectiveImdbId)}&season=${activeEpisode.seasonNumber}&episode=${activeEpisode.episodeNumber}`
          : `imdb=${encodeURIComponent(effectiveImdbId)}`;
      const r = await fetch(`/api/opensubtitles?${base}&subId=${encodeURIComponent(subId)}`);
      if (r.ok) {
        const data = (await r.json()) as SubtitleResponsePayload;
        if (Array.isArray(data.cues) && data.cues.length > 5) {
          setOpenSubtitlesCues(data.cues);
          setIsSubAutoTranslated(Boolean(data.autoTranslated));
        }
      }
    } catch {
      // ignore switch failure
    } finally {
      setIsLoadingSubVersion(false);
    }
  };

  const seasonEpisodes = useMemo(() => {
    return episodesList.filter((ep) => ep.seasonNumber === selectedSeason);
  }, [episodesList, selectedSeason]);

  const nextEpisode = useMemo(() => {
    if (media.type !== 'series' || episodesList.length <= 1) return null;
    const idx = episodesList.findIndex((ep) => ep.id === activeEpisode.id);
    if (idx >= 0 && idx + 1 < episodesList.length) {
      return episodesList[idx + 1];
    }
    return null;
  }, [media.type, episodesList, activeEpisode.id]);

  const activeEmbedSource = directEmbedSources[selectedEmbedIdx] || directEmbedSources[0];
  const measuredHeight = liveVideoResolution?.height || activeNativeStream?.actualHeight;
  const measuredWidth = liveVideoResolution?.width || activeNativeStream?.actualWidth;

  const activeSourceDisplayLabel = useMemo(() => {
    if (activeCustomUrl) return 'Özel Akış Linki';
    if (playerEngineMode === 'native' && activeNativeStream) {
      return activeNativeStream.label;
    }
    if (playerEngineMode === 'embed' && activeEmbedSource) {
      return activeEmbedSource.label;
    }
    return lockedPrimarySource?.label || '';
  }, [activeCustomUrl, playerEngineMode, activeNativeStream, activeEmbedSource, lockedPrimarySource]);

  const handleSelectUnifiedSource = useCallback((src: UnifiedPlayableSource) => {
    setUserManualSelection(true);
    setStreamFailoverNotice(null);
    if (src.engine === 'native') {
      setPlayerEngineMode('native');
      setSelectedNativeIdx(src.index);
    } else {
      setPlayerEngineMode('embed');
      setSelectedEmbedIdx(src.index);
    }
    if (src.isTurkishDub) {
      setAudioTrack('tr_dub');
      setTrDubNotice(null);
    }
    if (src.durationSeconds && src.durationSeconds >= 600) {
      setDuration(src.durationSeconds);
    }
  }, []);

  const handleSelectAudioTrack = useCallback(
    async (trackId: AudioTrackId) => {
      setAudioTrack(trackId);
      setTrDubNotice(null);

      if (trackId === 'en_dub') {
        const hls = hlsRef.current;
        if (hls && hls.audioTracks && hls.audioTracks.length >= 2) {
          const enIdx = hls.audioTracks.findIndex((t) =>
            /\b(eng|en|english|ing|orig)\b/.test(`${t.lang || ''} ${t.name || ''}`.toLowerCase())
          );
          if (enIdx >= 0) {
            hls.audioTrack = enIdx;
            return;
          }
        }
        const origSource = allRankedSources.find((s) => !s.isTurkishDub);
        if (origSource) {
          handleSelectUnifiedSource(origSource);
        }
        return;
      }

      // User selected TR Dublaj:
      // 1) If active HLS player already carries a Turkish audio track, switch immediately
      const hls = hlsRef.current;
      if (hls && hls.audioTracks && hls.audioTracks.length >= 2) {
        const trIdx = hls.audioTracks.findIndex((t) =>
          /\b(tur|tr|turk|türk|turkish)\b/.test(`${t.lang || ''} ${t.name || ''}`.toLowerCase())
        );
        if (trIdx >= 0) {
          hls.audioTrack = trIdx;
          return;
        }
      }

      // 2) If a verified Turkish-dubbed source is already loaded in allRankedSources, switch right now!
      const existingTrSource = allRankedSources.find((s) => s.isTurkishDub);
      if (existingTrSource) {
        handleSelectUnifiedSource(existingTrSource);
        return;
      }

      // 3) Actively search open Turkish archives (Rutube, Dailymotion, Mail.ru, YouTube, SinemaCC) with preferDub=1
      setIsSearchingTrDub(true);
      try {
        const dubParams = new URLSearchParams({
          title: media.title,
          type: media.type,
          season: String(activeEpisode.seasonNumber),
          episode: String(activeEpisode.episodeNumber),
          hub: media.hub,
          preferDub: '1',
          allowExternal: sourceConfig.allowExternalEmbedFallback === false ? '0' : '1',
        });
        if (media.imdbId) dubParams.set('imdb', media.imdbId);
        if (media.tmdbId) dubParams.set('tmdb', String(media.tmdbId));
        if (media.archiveId) dubParams.set('archiveId', media.archiveId);
        if (activeEpisode.title) dubParams.set('epTitle', activeEpisode.title);
        if (media.genres?.length) dubParams.set('genres', media.genres.join(','));

        const headers: Record<string, string> = {};
        if (sourceConfig.stremioAddonUrls.length > 0) {
          headers['x-stremio-addons'] = JSON.stringify(sourceConfig.stremioAddonUrls);
        }
        if (sourceConfig.debridProvider !== 'none' && sourceConfig.debridApiKey.trim()) {
          headers['x-debrid-provider'] = sourceConfig.debridProvider;
          headers['x-debrid-key'] = sourceConfig.debridApiKey.trim();
        }

        const r = await fetch(`/api/resolve-sources?${dubParams.toString()}`, { headers });
        if (r.ok) {
          const dubBundle = (await r.json()) as ResolvedPlaybackBundle;
          const foundTrNative = (dubBundle.nativeStreams || []).filter((s) => s.isTurkishDub);
          const foundTrEmbed = (dubBundle.embedSources || []).filter((e) => e.isTurkishDub);

          if (foundTrNative.length > 0 || foundTrEmbed.length > 0) {
            setResolvedBundle((prev) => {
              const prevNative = prev?.nativeStreams || [];
              const prevEmbeds = prev?.embedSources || [];
              const mergedNative = [
                ...foundTrNative,
                ...prevNative.filter((p) => !foundTrNative.some((n) => n.url === p.url)),
              ];
              const mergedEmbeds = [
                ...foundTrEmbed,
                ...prevEmbeds.filter((p) => !foundTrEmbed.some((e) => e.url === p.url)),
              ];
              return {
                ...(prev || dubBundle),
                nativeStreams: mergedNative,
                embedSources: mergedEmbeds,
                hasTurkishDubAvailable: true,
              };
            });
            setUserManualSelection(true);
            if (foundTrNative.length > 0) {
              setPlayerEngineMode('native');
              setSelectedNativeIdx(0);
            } else {
              setPlayerEngineMode('embed');
              setSelectedEmbedIdx(0);
            }
            return;
          }
        }
      } catch {
        // fallback cleanly to TR Altyazı below
      } finally {
        setIsSearchingTrDub(false);
      }

      // 4) No open TR Dublaj found: clearly warn user and auto-activate TR Altyazı on 1080p original audio!
      setAudioTrack('en_dub');
      setSubtitleMode('tr');
      if (playerEngineMode === 'embed' && activeSubtitlesList.length > 0) {
        setEmbedClockRunning(true);
      }
      setTrDubNotice(
        'Bu bölüm için açık kaynaklarda Türkçe dublaj bulunamadı — 1080p Orijinal Ses + TR Altyazı otomatik seçildi.'
      );
    },
    [
      allRankedSources,
      handleSelectUnifiedSource,
      media.title,
      media.type,
      media.hub,
      media.imdbId,
      media.tmdbId,
      media.archiveId,
      media.genres,
      activeEpisode.seasonNumber,
      activeEpisode.episodeNumber,
      activeEpisode.title,
      sourceConfig,
      playerEngineMode,
      activeSubtitlesList.length,
    ]
  );

  const activeQualityBadge = useMemo(() => {
    if (playerEngineMode === 'embed') {
      if (activeEmbedSource?.quality === '4K') return '4K Ultra HD';
      if (activeEmbedSource?.quality === '1440p') return '1440p QHD';
      if (activeEmbedSource?.quality === '720p') return '720p HD';
      return '1080p Full HD';
    }
    const formatted = formatRealQualityLabel(measuredHeight, measuredWidth);
    if (measuredHeight && measuredHeight > 0 && measuredWidth && measuredWidth > 0) {
      return `${formatted.label} · ${measuredWidth}×${measuredHeight}`;
    }
    if (activeNativeStream?.actualResolutionLabel) {
      return activeNativeStream.actualResolutionLabel;
    }
    return formatted.label;
  }, [
    playerEngineMode,
    activeEmbedSource?.quality,
    measuredHeight,
    measuredWidth,
    activeNativeStream?.actualResolutionLabel,
  ]);

  // Compute dynamic subtitle overlay classes & inline styles from user's SubtitleStyleConfig
  const subtitlePositionClass =
    subtitleStyle.position === 'top'
      ? 'top-14'
      : subtitleStyle.position === 'lower-mid'
      ? 'bottom-24'
      : playerEngineMode === 'embed'
      ? 'bottom-14'
      : 'bottom-6';

  const subtitleFontSizeClass =
    subtitleStyle.fontSize === 'sm'
      ? 'text-sm md:text-base'
      : subtitleStyle.fontSize === 'lg'
      ? 'text-lg md:text-2xl'
      : subtitleStyle.fontSize === 'xl'
      ? 'text-xl md:text-3xl'
      : 'text-base md:text-xl';

  const subtitleBoxBgClass =
    subtitleStyle.bgStyle === 'none'
      ? 'bg-transparent border-transparent shadow-none'
      : subtitleStyle.bgStyle === 'solid'
      ? 'bg-black/95 border-zinc-700/80 shadow-2xl'
      : 'bg-black/75 backdrop-blur-xs border-zinc-800/70 shadow-2xl';

  // Show floating subtitle overlay in Native mode ALWAYS when subtitleMode !== 'off',
  // AND in Embed (VidZee) mode whenever user turned on subtitle clock OR voice dubbing OR selected TR/TR+EN with OpenSubtitles!
  const shouldRenderEmbedSubtitleOverlay =
    playerEngineMode === 'embed' &&
    subtitleMode !== 'off' &&
    Boolean(activeCue) &&
    (embedClockRunning || voiceSynthEnabled || embedClockSeconds > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/95 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`${media.title} Video Oynatıcı`}
    >
      {/* Unified Single-Frame Main Stage */}
      <div
        ref={playerContainerRef}
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        onMouseMove={bumpFullscreenControls}
        className={
          isFullscreen
            ? 'fixed inset-0 z-[9999] w-screen h-screen flex flex-col justify-between bg-black overflow-hidden'
            : 'flex-1 min-w-0 overflow-hidden flex flex-col justify-between bg-black relative min-h-[540px]'
        }
      >
        {/* Top Unified Chrome Bar (Auto-hides cleanly in Fullscreen) */}
        <div
          className={`${
            isFullscreen
              ? `absolute top-0 inset-x-0 z-30 transition-opacity duration-300 ${
                  showFullscreenControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`
              : 'relative z-20'
          } px-5 py-3 bg-gradient-to-b from-black/95 via-black/80 to-transparent space-y-2`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span
                  data-testid="real-quality-badge"
                  className={`font-semibold font-mono-num ${
                    playerEngineMode === 'native' && measuredHeight && measuredHeight < 720
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {isResolvingSources ? 'En Yüksek Kalite Doğrulanıyor...' : activeQualityBadge}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  S{activeEpisode.seasonNumber} · B{activeEpisode.episodeNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-zinc-300">
                  {formatPlaybackTime(duration)}
                </span>
                {isLoadingSubtitles && !openSubtitlesCues && subtitleMode !== 'off' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300 flex items-center gap-1" data-testid="subtitles-loading-status">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Türkçe altyazı yükleniyor...</span>
                    </span>
                  </>
                )}
                {isSubAutoTranslated && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-400">TR Altyazı Oto-Çeviri Aktif</span>
                  </>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white truncate mt-0.5">
                {media.title} — {activeEpisode.title}
              </h2>
            </div>

            {/* Unified Right Actions */}
            <div className="flex items-center gap-2 shrink-0">
              {nextEpisode && (
                <button
                  type="button"
                  onClick={() => handleSwitchEpisode(nextEpisode)}
                  data-testid="next-episode-btn"
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  aria-label={`Sonraki Bölüm: ${nextEpisode.title}`}
                >
                  <span>Sonraki Bölüm</span>
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={handleFullscreen}
                data-testid="top-fullscreen-btn"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-zinc-800/90 hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran Yap'}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Küçült</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Tam Ekran</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isFullscreen) setIsFullscreen(false);
                  setSideTab('download');
                  handleDownloadVideoStream();
                }}
                data-testid="player-download-btn"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-zinc-800/90 hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-label="İndir"
              >
                <Download className="w-3.5 h-3.5 text-rose-400" />
                <span>İndir</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-zinc-300 hover:text-white bg-zinc-900/90 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                aria-label="Oynatıcıyı Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Single-Row Side-by-Side Working Sources Bar (Instant 1-Click Server Switching) */}
          <div className="space-y-1.5">
            <div
              data-testid="working-sources-bar"
              className="flex items-center gap-1.5 text-xs overflow-x-auto no-scrollbar pb-0.5"
            >
              {allRankedSources.length > 0 ? (
                <>
                  {allRankedSources.map((src, idx) => {
                    const isSelected =
                      !activeCustomUrl &&
                      ((src.engine === 'native' &&
                        playerEngineMode === 'native' &&
                        selectedNativeIdx === src.index) ||
                        (src.engine === 'embed' &&
                          playerEngineMode === 'embed' &&
                          selectedEmbedIdx === src.index));
                    return (
                      <button
                        key={`${src.engine}-${src.id}-${idx}`}
                        type="button"
                        data-testid={`source-btn-${idx}`}
                        data-source-id={src.id}
                        onClick={() => handleSelectUnifiedSource(src)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? src.isTurkishDub
                              ? 'bg-emerald-600 border-emerald-400 text-white font-semibold'
                              : 'bg-rose-600 border-rose-500 text-white font-semibold'
                            : src.isTurkishDub
                            ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200 hover:bg-emerald-900/70 hover:text-white'
                            : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                        }`}
                      >
                        {src.isTurkishDub ? (
                          <Sparkles className="w-3 h-3 text-emerald-300 shrink-0" />
                        ) : (
                          <Tv className="w-3 h-3 text-zinc-400 shrink-0" />
                        )}
                        <span>{src.label}</span>
                      </button>
                    );
                  })}
                  {isResolvingSources && (
                    <span className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-zinc-400 whitespace-nowrap shrink-0">
                      <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
                      <span>Diğer sunucular taranıyor...</span>
                    </span>
                  )}
                </>
              ) : isResolvingSources ? (
                <div className="flex items-center gap-2 text-zinc-300 whitespace-nowrap shrink-0">
                  <Loader2 className="w-3.5 h-3.5 text-rose-400 animate-spin" />
                  <span>Çalışan 1080p sunucular taranıyor...</span>
                </div>
              ) : (
                <span className="text-zinc-400 whitespace-nowrap shrink-0">
                  {resolvedBundle?.blockedEmbedFallback
                    ? 'Yayıncı gömmeyi kısıtladı — YouTube bağlantısı hazır'
                    : activeSourceDisplayLabel || 'Doğrudan doğrulanmış akış bulunamadı'}
                </span>
              )}

              {onOpenSourceSettings && (
                <button
                  type="button"
                  onClick={onOpenSourceSettings}
                  data-testid="player-source-settings-btn"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                >
                  <Settings className="w-3 h-3 text-amber-400" />
                  <span>Stremio / Debrid</span>
                </button>
              )}
            </div>

            {trDubNotice && (
              <div
                data-testid="tr-dub-notice"
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-amber-950/75 border border-amber-600/50 text-amber-200 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Subtitles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">{trDubNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTrDubNotice(null)}
                  aria-label="Uyarıyı Kapat"
                  className="p-0.5 text-amber-300 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Central Video Canvas (100% Edge-to-Edge in Fullscreen!) */}
        <div
          onDoubleClick={handleFullscreen}
          className={`relative flex-1 flex items-center justify-center bg-black overflow-hidden ${
            isFullscreen ? 'w-screen h-screen' : ''
          }`}
        >
          {playerEngineMode === 'embed' ? (
            isResolvingSources && !activeEmbedSource ? (
              <div className="w-full h-full min-h-[420px] flex flex-col items-center justify-center bg-black gap-3">
                <Loader2 className="w-10 h-10 text-amber-400 animate-spin" />
                <p className="text-sm font-semibold text-zinc-200">
                  {media.title} için doğrulanmış kaynaklar taranıyor...
                </p>
              </div>
            ) : activeEmbedSource ? (
              <div className="w-full h-full min-h-[420px] flex flex-col relative">
                <iframe
                  key={activeEmbedSource.url}
                  src={activeEmbedSource.url}
                  title={`${media.title} 1080p Player`}
                  data-testid="live-embed-iframe"
                  referrerPolicy="no-referrer"
                  className="w-full flex-1 border-0 bg-black"
                  allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                />

                {/* Floating Customizable TR / TR+EN / EN Subtitle Overlay on top of VidZee! */}
                {shouldRenderEmbedSubtitleOverlay && activeCue && (
                  <div
                    className={`absolute ${subtitlePositionClass} inset-x-6 flex flex-col items-center pointer-events-none z-20 transition-all`}
                    data-testid="embed-subtitle-overlay"
                  >
                    <div
                      className={`max-w-3xl px-5 py-2.5 rounded-xl text-center border ${subtitleBoxBgClass}`}
                    >
                      {voiceSynthEnabled && (
                        <div className="text-[11px] text-emerald-400 font-medium mb-1 flex items-center justify-center gap-1.5">
                          <Radio className="w-3 h-3" />
                          <span>
                            Sesli Dublaj ({audioTrack === 'en_dub' ? 'EN' : 'TR'}) ·{' '}
                            {formatPlaybackTime(embedClockSeconds)}
                          </span>
                        </div>
                      )}
                      {(subtitleMode === 'dual' || subtitleMode === 'tr') && (
                        <p
                          className={`${subtitleFontSizeClass} font-semibold leading-snug`}
                          style={{
                            color: subtitleStyle.color,
                            textShadow: '0 2px 6px rgba(0,0,0,0.95)',
                          }}
                        >
                          {activeCue.tr}
                        </p>
                      )}
                      {subtitleMode === 'dual' && (
                        <p
                          className="text-xs md:text-base font-medium text-amber-300 mt-1 leading-snug"
                          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.95)' }}
                        >
                          {activeCue.en}
                        </p>
                      )}
                      {subtitleMode === 'en' && (
                        <p
                          className={`${subtitleFontSizeClass} font-semibold leading-snug`}
                          style={{
                            color: subtitleStyle.color,
                            textShadow: '0 2px 6px rgba(0,0,0,0.95)',
                          }}
                        >
                          {activeCue.en}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : resolvedBundle?.blockedEmbedFallback ? (
              <div
                data-testid="blocked-embed-recovery-card"
                className="w-full h-full min-h-[420px] flex flex-col items-center justify-center bg-zinc-950 p-8 text-center"
              >
                <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 space-y-4">
                  <div className="mx-auto w-11 h-11 rounded-xl bg-rose-600/15 border border-rose-500/30 flex items-center justify-center">
                    <ShieldAlert className="w-5 h-5 text-rose-400" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-white">
                      {resolvedBundle.blockedEmbedFallback.title}
                    </h3>
                    {resolvedBundle.blockedEmbedFallback.durationSeconds && (
                      <p className="text-xs font-mono-num text-emerald-400">
                        Tam Bölüm · {formatPlaybackTime(resolvedBundle.blockedEmbedFallback.durationSeconds)}
                      </p>
                    )}
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {resolvedBundle.blockedEmbedFallback.reason}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <a
                      href={resolvedBundle.blockedEmbedFallback.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="youtube-direct-watch-link"
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors"
                    >
                      <span>YouTube&apos;da Doğrudan İzle</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {onOpenSourceSettings && (
                      <button
                        type="button"
                        onClick={onOpenSourceSettings}
                        className="px-4 py-2.5 text-xs font-semibold text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-xl transition-colors cursor-pointer"
                      >
                        Stremio / Debrid
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-full h-full min-h-[420px] flex flex-col items-center justify-center bg-zinc-950 p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-white">
                  Bu bölüm için proxy ile doğrulanmış açık akış bulunamadı.
                </p>
                <p className="text-xs text-zinc-400 max-w-md">
                  4K / TR Dublaj Stremio eklentisi veya Debrid anahtarı bağlayabilir, ya da sağ panelden doğrudan .m3u8 / .mp4 akış linkinizi yapıştırabilirsiniz.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {onOpenSourceSettings && (
                    <button
                      type="button"
                      onClick={onOpenSourceSettings}
                      className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors cursor-pointer"
                    >
                      Stremio / Debrid Ayarlarını Aç
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSideTab('download')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors cursor-pointer"
                  >
                    Link & İndir Panelini Aç
                  </button>
                </div>
              </div>
            )
          ) : !effectiveNativeStreamUrl ? (
            <div className="w-full h-full min-h-[420px] flex flex-col items-center justify-center bg-zinc-950 p-8 text-center space-y-4">
              {isResolvingSources ? (
                <>
                  <Loader2 className="w-10 h-10 text-rose-500 animate-spin" />
                  <p className="text-sm font-semibold text-zinc-200">
                    Doğrudan HD akış ve Türkçe altyazı hazırlanıyor...
                  </p>
                </>
              ) : directEmbedSources.length > 0 ? (
                <>
                  <p className="text-base font-bold text-white">
                    {media.title} için {directEmbedSources[0].label} Hazır
                  </p>
                  <button
                    type="button"
                    onClick={() => setPlayerEngineMode('embed')}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{directEmbedSources[0].label} Oynatıcıyı Aç</span>
                  </button>
                </>
              ) : resolvedBundle?.blockedEmbedFallback ? (
                <div
                  data-testid="blocked-embed-recovery-card"
                  className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 space-y-4"
                >
                  <div className="mx-auto w-11 h-11 rounded-xl bg-rose-600/15 border border-rose-500/30 flex items-center justify-center">
                    <ShieldAlert className="w-5 h-5 text-rose-400" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-white">
                      {resolvedBundle.blockedEmbedFallback.title}
                    </h3>
                    {resolvedBundle.blockedEmbedFallback.durationSeconds && (
                      <p className="text-xs font-mono-num text-emerald-400">
                        Tam Bölüm · {formatPlaybackTime(resolvedBundle.blockedEmbedFallback.durationSeconds)}
                      </p>
                    )}
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {resolvedBundle.blockedEmbedFallback.reason}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <a
                      href={resolvedBundle.blockedEmbedFallback.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="youtube-direct-watch-link"
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors"
                    >
                      <span>YouTube&apos;da Doğrudan İzle</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {onOpenSourceSettings && (
                      <button
                        type="button"
                        onClick={onOpenSourceSettings}
                        className="px-4 py-2.5 text-xs font-semibold text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-xl transition-colors cursor-pointer"
                      >
                        Stremio / Debrid
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-base font-bold text-white">
                    Bu bölüm için doğrulanmış dahili akış bulunamadı.
                  </p>
                  <p className="text-xs text-zinc-400 max-w-md">
                    Stremio eklentisi / Debrid anahtarı ekleyebilir veya sağ panelden doğrudan .m3u8 / .mp4 akış linki yapıştırabilirsiniz.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {onOpenSourceSettings && (
                      <button
                        type="button"
                        onClick={onOpenSourceSettings}
                        className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors cursor-pointer"
                      >
                        Stremio / Debrid Ayarlarını Aç
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSideTab('download')}
                      className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors cursor-pointer"
                    >
                      Link & İndir Panelini Aç
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                data-testid="native-hls-video"
                className={`w-full h-full ${
                  isFullscreen ? 'max-h-none' : 'max-h-[68vh]'
                } object-contain cursor-pointer`}
                playsInline
                autoPlay
                onClick={togglePlay}
                onTimeUpdate={handleVideoTimeUpdate}
                onPlay={() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                }}
                onPlaying={() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                }}
                onWaiting={() => setIsBuffering(true)}
                onPause={() => {
                  setIsPlaying(false);
                  stopTtsAudio();
                }}
              />

              {isBuffering && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 pointer-events-none z-10">
                  <Loader2 className="w-10 h-10 text-rose-500 animate-spin mb-2" />
                  <span className="text-xs font-medium text-zinc-200">
                    1080p video ve OpenSubtitles altyazı senkronize ediliyor...
                  </span>
                </div>
              )}

              {autoMutedByBrowser && (
                <button
                  type="button"
                  onClick={handleUnmuteAutoPlay}
                  className="absolute top-16 left-6 z-30 flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-xl shadow-xl transition-colors cursor-pointer"
                >
                  <VolumeX className="w-4 h-4" />
                  <span>Sesi Açmak İçin Tıklayın</span>
                </button>
              )}

              {streamFailoverNotice && (
                <div className="absolute top-16 right-6 z-30 flex items-center gap-2 px-3.5 py-2 bg-zinc-900/95 border border-zinc-700 text-zinc-200 text-xs font-medium rounded-xl shadow-xl">
                  <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{streamFailoverNotice}</span>
                </div>
              )}

              {/* Customizable Native Subtitle Overlay */}
              {subtitleMode !== 'off' && activeCue && (
                <div
                  className={`absolute ${subtitlePositionClass} inset-x-6 flex flex-col items-center pointer-events-none z-20 transition-all`}
                  data-testid="subtitle-overlay"
                >
                  <div
                    className={`max-w-3xl px-6 py-3 rounded-xl text-center border ${subtitleBoxBgClass}`}
                  >
                    {(subtitleMode === 'dual' || subtitleMode === 'tr') && (
                      <p
                        className={`${subtitleFontSizeClass} font-semibold leading-snug tracking-wide`}
                        style={{
                          color: subtitleStyle.color,
                          textShadow: '0 2px 6px rgba(0,0,0,0.95)',
                        }}
                      >
                        {activeCue.tr}
                      </p>
                    )}
                    {subtitleMode === 'dual' && (
                      <p
                        className="text-sm md:text-base font-medium text-amber-300 mt-1.5 leading-snug"
                        style={{ textShadow: '0 2px 6px rgba(0,0,0,0.95)' }}
                      >
                        {activeCue.en}
                      </p>
                    )}
                    {subtitleMode === 'en' && (
                      <p
                        className={`${subtitleFontSizeClass} font-semibold leading-snug`}
                        style={{
                          color: subtitleStyle.color,
                          textShadow: '0 2px 6px rgba(0,0,0,0.95)',
                        }}
                      >
                        {activeCue.en}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Unified Bottom Control Bar (Auto-hides cleanly in Fullscreen!) */}
        <div
          className={`${
            isFullscreen
              ? `absolute bottom-0 inset-x-0 z-30 transition-opacity duration-300 ${
                  showFullscreenControls || isSubSettingsOpen
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                }`
              : 'relative z-20'
          } px-5 py-3 bg-zinc-950/95 border-t border-zinc-900 space-y-2.5 backdrop-blur-sm`}
        >
          {/* Native Timeline Scrubber */}
          {playerEngineMode === 'native' && effectiveNativeStreamUrl && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono-num text-zinc-300 w-14 text-right">
                {formatPlaybackTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                step={1}
                value={currentTime}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Video Zaman Çizelgesi"
                className="flex-1 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-rose-600"
              />
              <span
                data-testid="player-total-duration"
                className="text-xs font-mono-num text-zinc-400 w-14"
              >
                {formatPlaybackTime(duration)}
              </span>
            </div>
          )}

          {/* Unified Audio, Floating Subtitle Sync & Subtitle Customization Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Native Transport OR Embed Floating Subtitle Sync Clock */}
            {playerEngineMode === 'native' && effectiveNativeStreamUrl ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  aria-label={isPlaying ? 'Duraklat' : 'Oynat'}
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Duraklat' : 'Oynat'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSeek(currentTime - 10)}
                  className="p-1.5 text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                  aria-label="10 Saniye Geri"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleSeek(currentTime + 10)}
                  className="p-1.5 text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                  aria-label="10 Saniye İleri"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-1.5 ml-1">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="p-1.5 text-zinc-300 hover:text-white bg-zinc-900 rounded-lg cursor-pointer"
                    aria-label={isMuted ? 'Sesi Aç' : 'Sesi Kapat'}
                  >
                    {isMuted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="Ses Seviyesi"
                    className="w-16 h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-zinc-200 hidden sm:block"
                  />
                </div>
              </div>
            ) : (
              /* VidZee / Embed Mode Floating Subtitle Sync Mini-Controls */
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (subtitleMode === 'off') setSubtitleMode('tr');
                    setEmbedClockRunning((r) => !r);
                  }}
                  data-testid="embed-sub-sync-btn"
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    embedClockRunning
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200'
                  }`}
                >
                  {embedClockRunning ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {embedClockRunning
                      ? `Üst Altyazı Aktif (${formatPlaybackTime(embedClockSeconds)})`
                      : `Üst TR Altyazıyı Başlat (${activeSubtitlesList.length} satır)`}
                  </span>
                </button>
                {embedClockSeconds > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmbedClockSeconds(0);
                      setEmbedClockRunning(false);
                    }}
                    title="Altyazı Saatini Sıfırla"
                    className="p-1.5 text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Right: EN Dublaj (Default) | TR Dublaj | Sesli Dublaj Sentez + Subtitle Modes + Settings Gear (⚙) + Fullscreen */}
            <div className="flex flex-wrap items-center gap-2 relative">
              <div className="flex items-center gap-0.5 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
                <Languages className="w-3.5 h-3.5 text-zinc-400 ml-1.5 mr-1 shrink-0" />
                {(
                  [
                    { id: 'en_dub', label: 'EN Dublaj' },
                    { id: 'tr_dub', label: isSearchingTrDub ? 'TR Aranıyor...' : 'TR Dublaj' },
                  ] as const
                ).map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    data-testid={`audio-track-${track.id}`}
                    disabled={isSearchingTrDub && track.id === 'tr_dub'}
                    onClick={() => handleSelectAudioTrack(track.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      audioTrack === track.id
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {track.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleToggleVoiceSynth}
                  data-testid="voice-synth-toggle"
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                    voiceSynthEnabled
                      ? 'bg-emerald-500 text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Canlı Türkçe Sesli Dublaj Sentezleyiciyi Aç/Kapat"
                >
                  {voiceSynthEnabled && <Radio className="w-3 h-3" />}
                  <span>
                    {voiceSynthEnabled
                      ? isTtsSpeaking
                        ? 'Dublaj Konuşuyor'
                        : 'Sesli Dublaj Açık'
                      : 'Sesli Dublaj Sentez'}
                  </span>
                </button>
              </div>

              {/* Subtitle Mode Switcher + Settings Gear (⚙) Right Next to Kapalı! */}
              <div className="flex items-center gap-0.5 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
                <Subtitles className="w-3.5 h-3.5 text-amber-400 ml-1.5 mr-1 shrink-0" />
                {(
                  [
                    { id: 'tr', label: 'TR Altyazı' },
                    { id: 'dual', label: 'TR+EN' },
                    { id: 'en', label: 'EN' },
                    { id: 'off', label: 'Kapalı' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSubtitleMode(mode.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      subtitleMode === mode.id
                        ? 'bg-amber-500 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}

                {/* Subtitle Settings Gear Button Right Next to Kapalı */}
                <button
                  type="button"
                  onClick={() => setIsSubSettingsOpen((o) => !o)}
                  data-testid="subtitle-settings-btn"
                  aria-label="Altyazı Görünüm Ayarları"
                  title="Altyazı Konum, Boyut, Renk ve Senkron Ayarları"
                  className={`p-1.5 ml-0.5 rounded-md transition-colors cursor-pointer ${
                    isSubSettingsOpen
                      ? 'bg-zinc-700 text-amber-400'
                      : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Subtitle Appearance Settings Popover */}
              {isSubSettingsOpen && (
                <SubtitleSettingsPopover
                  styleConfig={subtitleStyle}
                  offsetSeconds={subtitleOffset}
                  onChangeStyle={setSubtitleStyle}
                  onChangeOffset={setSubtitleOffset}
                  onClose={() => setIsSubSettingsOpen(false)}
                />
              )}

              <button
                type="button"
                onClick={handleFullscreen}
                className="p-2 text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                aria-label="Tam Ekran"
                data-testid="fullscreen-toggle-btn"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4 text-amber-400" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Interactive Sidebar: Completely Hidden in Fullscreen */}
      {!isFullscreen && (
        <aside
          data-testid="player-sidebar"
          className="w-full lg:w-[372px] shrink-0 bg-zinc-950 border-t lg:border-t-0 lg:border-l border-zinc-800/80 flex flex-col h-auto lg:h-full"
        >
          <div className="p-4 border-b border-zinc-900">
            <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg">
              <button
                type="button"
                onClick={() => setSideTab('episodes')}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sideTab === 'episodes'
                    ? 'bg-zinc-800 text-white shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Bölümler ({episodesList.length})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('transcript')}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sideTab === 'transcript'
                    ? 'bg-zinc-800 text-white shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Altyazı ({activeSubtitlesList.length})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('download')}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sideTab === 'download'
                    ? 'bg-zinc-800 text-white shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Link & İndir
              </button>
            </div>
          </div>

          {/* Tab 1: Seasons & Episodes */}
          {sideTab === 'episodes' && (
            <div className="flex-1 flex flex-col overflow-y-auto p-4 space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  {seasons.length} Sezon · {episodesList.length} Bölüm
                </span>
                {isLoadingEpisodes && (
                  <span className="text-amber-400 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Yükleniyor...</span>
                  </span>
                )}
              </div>

              {seasons.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-zinc-900">
                  {seasons.map((seasonNum) => (
                    <button
                      key={seasonNum}
                      type="button"
                      onClick={() => {
                        setSelectedSeason(seasonNum);
                        if (media.type === 'series') {
                          prefetchEpisodeBundle(media, seasonNum, 1, sourceConfig);
                        }
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedSeason === seasonNum
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {seasonNum}. Sezon
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-2.5">
                {seasonEpisodes.map((ep) => {
                  const isSelected = ep.id === activeEpisode.id;
                  const epDisplayDuration =
                    ep.durationSeconds >= 1200 ? ep.durationSeconds : 3120;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => handleSwitchEpisode(ep)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex gap-3 cursor-pointer ${
                        isSelected
                          ? 'bg-zinc-900 border-rose-500/70'
                          : 'bg-zinc-900/40 border-zinc-900 hover:bg-zinc-900'
                      }`}
                    >
                      {ep.thumbnailUrl && (
                        <div className="w-24 h-16 rounded-lg overflow-hidden shrink-0 bg-zinc-950 relative">
                          <MediaImage
                            src={ep.thumbnailUrl}
                            alt={ep.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {ep.title}
                          </span>
                          {(() => {
                            const sidebarQuality =
                              isSelected && playerEngineMode === 'native' && (measuredHeight || measuredWidth)
                                ? formatRealQualityLabel(measuredHeight, measuredWidth)
                                : null;
                            const isLowRes =
                              sidebarQuality && (sidebarQuality.quality === '380p' || sidebarQuality.quality === '480p');
                            const badgeText = isSelected
                              ? sidebarQuality
                                ? sidebarQuality.quality === '380p' && measuredHeight
                                  ? `${measuredHeight}p`
                                  : sidebarQuality.quality
                                : playerEngineMode === 'embed'
                                ? activeEmbedSource?.quality || '1080p'
                                : 'HD'
                              : isInitiallyTurkish
                              ? 'HD'
                              : '1080p';
                            return (
                              <span
                                className={`text-[11px] font-mono-num shrink-0 ${
                                  isLowRes ? 'text-amber-400' : 'text-emerald-400'
                                }`}
                              >
                                {badgeText}
                              </span>
                            );
                          })()}
                        </div>
                        <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                          {ep.synopsis}
                        </p>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500 mt-1.5 font-mono-num">
                          <span>{formatPlaybackTime(epDisplayDuration)}</span>
                          {ep.airDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{ep.airDate}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 2: Synchronized Bilingual Subtitles Transcript + Multi-Release SRT Picker */}
          {sideTab === 'transcript' && (
            <div className="flex-1 flex flex-col overflow-y-auto p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400 pb-2 border-b border-zinc-900">
                <span>
                  {isSubAutoTranslated
                    ? 'Otomatik EN→TR Çevrilen Altyazı'
                    : 'Senkronize OpenSubtitles TR + EN'}
                </span>
                <span className="font-mono-num text-amber-400">
                  {activeSubtitlesList.length} Satır
                </span>
              </div>

              {subtitleVersions.length > 0 && (
                <div className="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Alternatif Altyazı Sürümü (Senkron)</span>
                    {isLoadingSubVersion && (
                      <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
                    )}
                  </div>
                  <select
                    aria-label="Alternatif Altyazı Sürümü"
                    data-testid="subtitle-version-select"
                    value={selectedSubId}
                    onChange={(e) => handleSwitchSubtitleVersion(e.target.value)}
                    disabled={isLoadingSubVersion}
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-100 focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    {subtitleVersions.map((ver) => (
                      <option key={ver.id} value={ver.id}>
                        {ver.releaseName}
                        {ver.downloadsCount ? ` (${ver.downloadsCount})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-900/50 border border-zinc-800/80 text-xs">
                <span className="text-zinc-400 shrink-0">Hızlı Kayma Ayarı:</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSubtitleOffset((o) => Number((o - 0.5).toFixed(1)))}
                    className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-mono-num cursor-pointer"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubtitleOffset(0)}
                    className="px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-amber-400 font-mono-num cursor-pointer"
                    title="Senkronu sıfırla"
                  >
                    {subtitleOffset > 0 ? `+${subtitleOffset}s` : `${subtitleOffset}s`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubtitleOffset((o) => Number((o + 0.5).toFixed(1)))}
                    className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-mono-num cursor-pointer"
                  >
                    +0.5s
                  </button>
                </div>
              </div>

              <div>
                <input
                  ref={srtInputRef}
                  type="file"
                  accept=".srt,.vtt"
                  onChange={handleUploadSrtFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => srtInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  <span>Harici .SRT / .VTT Yükle</span>
                </button>
              </div>

              {activeSubtitlesList.slice(0, 250).map((cue) => {
                const isCurrent = activeCue?.id === cue.id;
                return (
                  <button
                    key={cue.id}
                    type="button"
                    onClick={() => handleSeek(cue.startTime + 0.1)}
                    className={`w-full text-left p-3 rounded-xl transition-colors border cursor-pointer ${
                      isCurrent
                        ? 'bg-zinc-900 border-amber-500/60'
                        : 'bg-zinc-900/40 border-zinc-900 hover:bg-zinc-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-zinc-500 font-mono-num mb-1">
                      <span>
                        {formatPlaybackTime(cue.startTime)} — {formatPlaybackTime(cue.endTime)}
                      </span>
                      {isCurrent && <span className="text-amber-400 font-sans">Aktif</span>}
                    </div>
                    <p className="text-sm font-medium text-zinc-100 leading-snug">{cue.tr}</p>
                    <p className="text-xs text-amber-300/90 mt-1 leading-snug">{cue.en}</p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Tab 3: Direct Link Injection & Real Attachment Downloads */}
          {sideTab === 'download' && (
            <div className="flex-1 flex flex-col overflow-y-auto p-4 space-y-4">
              <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-2.5">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Doğrudan .MP4 / .M3U8 Linki Oynat</span>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={customStreamLink}
                    onChange={(e) => setCustomStreamLink(e.target.value)}
                    placeholder="https://.../video.mp4 veya .m3u8"
                    className="flex-1 px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customStreamLink.trim()) {
                        setPlayerEngineMode('native');
                        setActiveCustomUrl(customStreamLink.trim());
                      }
                    }}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                  >
                    Oynat
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-zinc-300">
                  Doğrudan Dosya & Altyazı İndir
                </h3>

                <button
                  type="button"
                  onClick={handleDownloadVideoStream}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-4 h-4" />
                    <span>
                      {resolvedBundle?.nativeMp4Url
                        ? '1080p MP4 Doğrudan İndir'
                        : 'Bölümü / Altyazıyı İndir'}
                    </span>
                  </span>
                  <span className="font-mono-num">{activeQualityBadge}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadSubtitle('tr')}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  <span>Türkçe Altyazı İndir (.SRT)</span>
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadSubtitle('dual')}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  <span>Çift Altyazı İndir (TR + EN .SRT)</span>
                  <Download className="w-3.5 h-3.5 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadSubtitle('en')}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  <span>İngilizce Altyazı İndir (.SRT)</span>
                  <Download className="w-3.5 h-3.5 text-zinc-400" />
                </button>
              </div>

              {downloadStatus && (
                <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{downloadStatus}</span>
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
