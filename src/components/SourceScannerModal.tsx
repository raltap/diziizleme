import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Plus,
  Play,
  X,
  Link2,
  Database,
  Check,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  scanExternalSources,
  type ExternalArchiveItem,
  type HubId,
  type MediaItem,
} from '../utils/streamLogic';
import {
  EXTERNAL_ARCHIVE_POOL,
  convertExternalToMediaItem,
  buildMultiServerVariants,
  DEFAULT_LOADING_SUBTITLES,
} from '../data/catalog';
import { MediaImage } from './MediaImage';

interface SourceScannerModalProps {
  initialQuery?: string;
  existingIds: string[];
  activeHub: HubId;
  onClose: () => void;
  onAddMedia: (newItem: MediaItem, autoPlay: boolean) => void;
}

export const SourceScannerModal: React.FC<SourceScannerModalProps> = ({
  initialQuery = '',
  existingIds,
  activeHub,
  onClose,
  onAddMedia,
}) => {
  const [activeTab, setActiveTab] = useState<'scanner' | 'extractor'>('scanner');
  const [query, setQuery] = useState<string>(initialQuery);
  const [selectedSourceFilter, setSelectedSourceFilter] = useState<string>('ALL');
  const [liveScrapedPool, setLiveScrapedPool] = useState<ExternalArchiveItem[]>(EXTERNAL_ARCHIVE_POOL);
  const [isScraping, setIsScraping] = useState<boolean>(false);

  // Custom stream extractor form state
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customHub, setCustomHub] = useState<HubId>(activeHub);
  const [customType, setCustomType] = useState<'series' | 'movie'>('movie');
  const [customStreamUrl, setCustomStreamUrl] = useState<string>('');
  const [customSeasonCount, setCustomSeasonCount] = useState<number>(1);
  const [formError, setFormError] = useState<string | null>(null);

  // Live server-side scraping via /api/scrape?q=... (Free TVMaze + Internet Archive RARCHIVE)
  useEffect(() => {
    let isCancelled = false;
    const trimmed = query.trim();
    if (!trimmed) {
      setLiveScrapedPool(EXTERNAL_ARCHIVE_POOL);
      setIsScraping(false);
      return;
    }

    setIsScraping(true);
    const timer = setTimeout(() => {
      fetch(`/api/scrape?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((data: { results?: ExternalArchiveItem[] }) => {
          if (isCancelled) return;
          if (Array.isArray(data.results)) {
            setLiveScrapedPool(data.results);
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setLiveScrapedPool(scanExternalSources(trimmed, EXTERNAL_ARCHIVE_POOL, existingIds));
          }
        })
        .finally(() => {
          if (!isCancelled) setIsScraping(false);
        });
    }, 280);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const scannedResults = useMemo(() => {
    const existingSet = new Set(existingIds);
    const base = liveScrapedPool.filter((item) => !existingSet.has(item.id));
    if (selectedSourceFilter === 'ALL') return base;
    return base.filter((item) => item.sourceSite === selectedSourceFilter);
  }, [liveScrapedPool, existingIds, selectedSourceFilter]);

  const handleInstantImport = (item: ExternalArchiveItem, autoPlay: boolean) => {
    const mediaItem = convertExternalToMediaItem(item);
    onAddMedia(mediaItem, autoPlay);
  };

  const handleCustomExtractorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = customTitle.trim();
    const trimmedUrl = customStreamUrl.trim();

    if (!trimmedTitle) {
      setFormError('Lütfen eklenecek dizi veya filmin adını girin.');
      return;
    }
    if (!trimmedUrl || (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://'))) {
      setFormError('Lütfen geçerli bir video akış bağlantısı (https://... .mp4 veya .m3u8) girin.');
      return;
    }

    setFormError(null);

    const newItem: MediaItem = {
      id: `custom-${Date.now()}`,
      hub: customHub,
      type: customType,
      title: trimmedTitle,
      originalTitle: `${trimmedTitle} (Direct Stream)`,
      year: 2026,
      rating: '16+',
      imdbScore: '8.9',
      genres: ['Doğrudan Akış', '1080p Master', customType === 'series' ? 'Dizi' : 'Sinema'],
      synopsis: 'Özel uzantı çözümleyici üzerinden doğrudan 1080p yüksek bit hızı ve çift altyazı (TR+EN) motoruyla bağlanan içerik.',
      backdropUrl: '/src/assets/images/hero_cinema_archive_1795037453550.jpg',
      directorOrCreator: 'OmniStream Doğrudan Çözümleyici',
      sourceProvider: 'DirectNode · 1080p Low-Latency',
      audioTracks: [
        { id: 'original', label: 'Orijinal Ses (Ana Dil)', languageCode: 'en-US' },
        { id: 'tr_dub', label: 'Türkçe Dublaj', languageCode: 'tr-TR' },
        { id: 'en_dub', label: 'İngilizce Dublaj', languageCode: 'en-US' },
      ],
      episodes: Array.from({ length: Math.max(1, customSeasonCount) }, (_, idx) => ({
        id: `custom-ep-${Date.now()}-${idx + 1}`,
        seasonNumber: 1,
        episodeNumber: idx + 1,
        title:
          customType === 'movie'
            ? 'Tam Film (1080p Doğrudan Akış)'
            : `${idx + 1}. Bölüm: Çözümlenen Akış`,
        durationSeconds: customType === 'movie' ? 7080 : 3120,
        synopsis: `${trimmedUrl} adresinden doğrudan çekilen yüksek kaliteli yayın.`,
        variants: buildMultiServerVariants(trimmedUrl),
        subtitles: DEFAULT_LOADING_SUBTITLES,
      })),
    };

    onAddMedia(newItem, true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Çoklu Kaynak Tarayıcı ve Uzantı Çözümleyici"
    >
      <div className="w-full max-w-4xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-zinc-900">
          <div>
            <h2 className="text-xl font-bold text-white">
              Canlı Kaynak Kazıyıcı & Anında Akış Çözümleyici
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              İstediğiniz dizi veya filmin adını yazın; ücretsiz canlı API, RARCHIVE ve Yerli Arşiv üzerinden afişini, tüm sezon/bölümlerini ve 1080p akışını otomatik kazıyıp anında izleyin.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg transition-colors"
            aria-label="Tarayıcıyı Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-6 pt-4 border-b border-zinc-900 flex items-center gap-2 pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'scanner'
                ? 'bg-rose-600 text-white'
                : 'bg-zinc-900 text-zinc-400 hover:text-white'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Canlı Dizi/Film Kazıyıcı & Arşiv ({scannedResults.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('extractor')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'extractor'
                ? 'bg-rose-600 text-white'
                : 'bg-zinc-900 text-zinc-400 hover:text-white'
            }`}
          >
            <Link2 className="w-4 h-4" />
            <span>Doğrudan Uzantı (.M3U8 / .MP4) Çözümleyici</span>
          </button>
        </div>

        {/* Tab 1: Multi-Source Repository Scanner */}
        {activeTab === 'scanner' && (
          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Herhangi bir dizi veya film yazın (Örn: Kurtlar Vadisi, Lost, Dexter, Matrix)..."
                  aria-label="Harici Kaynaklarda Ara"
                  className="w-full pl-10 pr-10 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                {isScraping && (
                  <Loader2 className="w-4 h-4 text-rose-500 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>

              <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-xl border border-zinc-800 overflow-x-auto">
                {['ALL', 'TVMaze Live API', 'RARCHIVE Global', 'Anadolu Yerli Arşiv'].map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSelectedSourceFilter(src)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      selectedSourceFilter === src
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {src === 'ALL' ? 'Tüm Kaynaklar' : src}
                  </button>
                ))}
              </div>
            </div>

            {scannedResults.length === 0 ? (
              <div className="p-8 text-center bg-zinc-900/40 border border-zinc-900 rounded-xl space-y-3">
                <p className="text-sm text-zinc-300">
                  {isScraping
                    ? 'Canlı kaynaklar ve RARCHIVE dizinleri taranıyor...'
                    : 'Aradığınız kriterde harici indeks sonucu bulunamadı veya tüm sonuçlar zaten kataloğunuza eklendi.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCustomTitle(query);
                    setActiveTab('extractor');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors"
                >
                  Doğrudan Video Uzantısı (.MP4 / .M3U8) İle Manuel Ekle
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {scannedResults.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between p-4 rounded-xl bg-zinc-900/60 border border-zinc-800/80 hover:border-zinc-700 transition-colors gap-4"
                  >
                    <div className="flex gap-3.5">
                      <div className="w-24 h-32 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                        <MediaImage
                          src={item.backdropUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                          <span className="text-amber-400 font-medium">{item.sourceSite}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-emerald-400">{item.detectedQuality}p</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">IMDb {item.imdbScore}</span>
                        </div>
                        <h3 className="text-sm font-bold text-white mt-1 truncate">
                          {item.title}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-1 line-clamp-3">
                          {item.synopsis}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
                      <div className="text-xs text-zinc-400 whitespace-nowrap truncate">
                        <span>Tüm Sezonlar</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="text-amber-300/90">TR+EN Çift Altyazı</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleInstantImport(item, false)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Kataloğa Ekle</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInstantImport(item, true)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Anında İzle</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Direct Stream Extension Extractor (.M3U8 / .MP4) */}
        {activeTab === 'extractor' && (
          <form onSubmit={handleCustomExtractorSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
            {formError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-xs flex items-center gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="custom-title" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Dizi veya Film Başlığı
                </label>
                <input
                  id="custom-title"
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Örn: Kurtlar Vadisi Pusu / Interstellar 1080p"
                  className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label htmlFor="custom-hub" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Eklenecek Platform Bölümü
                </label>
                <select
                  id="custom-hub"
                  value={customHub}
                  onChange={(e) => setCustomHub(e.target.value as HubId)}
                  className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="netflix">Netflix Bölümü</option>
                  <option value="prime">Prime Video Bölümü</option>
                  <option value="disney">Disney+ Bölümü</option>
                  <option value="cinema">Sinema & RARCHIVE Genel</option>
                  <option value="turkish">Türk Yapımları & Yerli Katalog</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="custom-type" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  İçerik Türü
                </label>
                <select
                  id="custom-type"
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value as 'series' | 'movie')}
                  className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="movie">Sinema Filmi (Tek Parça 1080p)</option>
                  <option value="series">Dizi (Çoklu Bölüm / Sezon)</option>
                </select>
              </div>

              <div>
                <label htmlFor="custom-episodes" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Oluşturulacak Bölüm Sayısı
                </label>
                <input
                  id="custom-episodes"
                  type="number"
                  min={1}
                  max={24}
                  value={customSeasonCount}
                  onChange={(e) => setCustomSeasonCount(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="custom-url" className="block text-xs font-semibold text-zinc-300">
                  Doğrudan Video Akış Uzantısı (.MP4 veya .M3U8 HLS)
                </label>
              </div>
              <input
                id="custom-url"
                type="text"
                value={customStreamUrl}
                onChange={(e) => setCustomStreamUrl(e.target.value)}
                placeholder="https://cdn.ornek.com/streams/master_1080p.m3u8 veya .mp4"
                className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 rounded-xl transition-colors"
              >
                İptal
              </button>
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>1080p Oynatıcıya Bağla ve Anında İzle</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
