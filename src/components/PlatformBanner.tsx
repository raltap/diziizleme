import React from 'react';
import { Play, Languages, Download } from 'lucide-react';
import type { HubId, MediaItem } from '../utils/streamLogic';
import type { HubDefinition } from '../data/catalog';
import { MediaImage } from './MediaImage';

interface PlatformBannerProps {
  hub: HubDefinition;
  featured: MediaItem;
  onPlay: (media: MediaItem, subtitleMode: 'tr' | 'dual') => void;
  onDownload: (media: MediaItem) => void;
}

const HUB_VISUAL_THEMES: Record<
  HubId,
  {
    surfaceClass: string;
    eyebrow: string;
    eyebrowClass: string;
    buttonClass: string;
    accentLine: string;
  }
> = {
  netflix: {
    surfaceClass:
      'bg-white dark:bg-[#111114] border-zinc-200 dark:border-zinc-800/80',
    eyebrow: 'NETFLIX SERİLERİ · BUGÜN ÖNE ÇIKAN',
    eyebrowClass: 'text-[#E50914] dark:text-[#FF2A36]',
    buttonClass: 'bg-[#E50914] hover:bg-[#c80710] text-white',
    accentLine: 'from-[#E50914]/15 via-transparent to-transparent',
  },
  prime: {
    surfaceClass:
      'bg-white dark:bg-[#0D1520] border-zinc-200 dark:border-[#1E2E42]',
    eyebrow: 'PRIME İLE DAHİL · AMAZON ORIGINALS',
    eyebrowClass: 'text-[#0082B3] dark:text-[#00A8E1]',
    buttonClass: 'bg-[#00A8E1] hover:bg-[#0092c4] text-zinc-950 font-bold',
    accentLine: 'from-[#00A8E1]/15 via-transparent to-transparent',
  },
  disney: {
    surfaceClass:
      'bg-white dark:bg-[#090F22] border-zinc-200 dark:border-[#1A274A]',
    eyebrow: 'DISNEY+ IMAX ENHANCED · ÖNE ÇIKAN',
    eyebrowClass: 'text-[#0055C4] dark:text-[#4C9AFF]',
    buttonClass: 'bg-[#0063E5] hover:bg-[#0052be] text-white',
    accentLine: 'from-[#0063E5]/18 via-transparent to-transparent',
  },
  cinema: {
    surfaceClass:
      'bg-white dark:bg-[#12100C] border-zinc-200 dark:border-amber-900/40',
    eyebrow: 'IMDb TOP 100 & SİNEMA BAŞYAPITLARI',
    eyebrowClass: 'text-amber-600 dark:text-amber-400',
    buttonClass: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold',
    accentLine: 'from-amber-500/15 via-transparent to-transparent',
  },
  turkish: {
    surfaceClass:
      'bg-white dark:bg-[#0C1411] border-zinc-200 dark:border-emerald-900/40',
    eyebrow: 'YERLİ DİZİ & TÜRK SİNEMASI SEÇKİSİ',
    eyebrowClass: 'text-emerald-600 dark:text-emerald-400',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    accentLine: 'from-emerald-500/15 via-transparent to-transparent',
  },
};

export const PlatformBanner: React.FC<PlatformBannerProps> = ({
  hub,
  featured,
  onPlay,
  onDownload,
}) => {
  const theme = HUB_VISUAL_THEMES[hub.id] || HUB_VISUAL_THEMES.netflix;
  const seasonLabel =
    featured.type === 'series'
      ? `${featured.totalSeasons || 1} Sezon`
      : 'Tam Film';

  return (
    <section
      aria-label={`${hub.shortName} Öne Çıkan Banner`}
      className={`relative rounded-2xl border overflow-hidden transition-colors ${theme.surfaceClass}`}
    >
      <div
        className={`absolute inset-0 bg-gradient-to-r ${theme.accentLine} pointer-events-none`}
      />

      <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-5 items-center p-5 lg:p-6">
        {/* Left: Compact Editorial Info */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className={`font-bold tracking-wider uppercase ${theme.eyebrowClass}`}>
              {theme.eyebrow}
            </span>
            <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num text-zinc-600 dark:text-zinc-300">
              {featured.year}
            </span>
            <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num font-semibold text-amber-600 dark:text-amber-400">
              IMDb {featured.imdbScore}
            </span>
            <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="text-zinc-600 dark:text-zinc-400">{seasonLabel}</span>
            <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num text-emerald-600 dark:text-emerald-400 font-semibold">
              1080p Full HD
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight leading-snug">
            {featured.title}
          </h1>

          <p className="text-sm text-zinc-600 dark:text-zinc-300 line-clamp-2 max-w-2xl leading-relaxed">
            {featured.synopsis}
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onPlay(featured, 'tr')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${theme.buttonClass}`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>1080p İzle</span>
            </button>

            <button
              type="button"
              onClick={() => onPlay(featured, 'dual')}
              className="flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800/90 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Languages className="w-4 h-4 text-amber-500" />
              <span>Çift Altyazı (TR+EN)</span>
            </button>

            <button
              type="button"
              onClick={() => onDownload(featured)}
              className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={`${featured.title} İndir`}
            >
              <Download className="w-4 h-4" />
              <span>İndir</span>
            </button>

            <span className="hidden sm:inline-block text-xs text-zinc-500 dark:text-zinc-400 ml-1">
              {featured.genres.slice(0, 3).join(' · ')}
            </span>
          </div>
        </div>

        {/* Right: Sleek 16:9 Cinema Frame */}
        <div
          onClick={() => onPlay(featured, 'tr')}
          className="lg:col-span-4 relative h-44 sm:h-48 rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-900 cursor-pointer group"
        >
          <MediaImage
            src={featured.backdropUrl}
            alt={featured.title}
            className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end justify-between p-3.5">
            <span className="text-xs font-medium text-zinc-200 truncate">
              {featured.directorOrCreator}
            </span>
            <span className="text-[11px] font-mono-num text-emerald-400 font-semibold shrink-0 ml-2">
              EN/TR · 1080p
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
