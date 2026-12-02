import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, Download } from 'lucide-react';
import {
  warmMediaPrefetch,
  type MediaItem,
  type UserSourceConfig,
} from '../utils/streamLogic';
import { HUBS } from '../data/catalog';
import { MediaImage } from './MediaImage';

interface MediaRowProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  variant?: 'standard' | 'top10';
  accentHex?: string;
  sourceConfig?: UserSourceConfig;
  onPlay: (media: MediaItem, subtitleMode?: 'tr' | 'dual') => void;
  onDownload: (media: MediaItem) => void;
}

export const MediaRow: React.FC<MediaRowProps> = ({
  title,
  subtitle,
  items,
  variant = 'standard',
  accentHex = '#E50914',
  sourceConfig,
  onPlay,
  onDownload,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  if (!items || items.length === 0) return null;

  const handleCardHoverStart = (item: MediaItem) => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
    }
    hoverTimerRef.current = window.setTimeout(() => {
      warmMediaPrefetch(item, sourceConfig);
    }, 150);
  };

  const handleCardHoverEnd = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const delta = Math.max(360, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -delta : delta,
      behavior: 'smooth',
    });
  };

  return (
    <section aria-label={title} className="space-y-3">
      {/* Row Header */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-zinc-900 dark:text-white tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label={`${title} sola kaydır`}
            className="p-1.5 rounded-lg bg-zinc-200/80 hover:bg-zinc-300 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300/70 dark:border-zinc-800 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            aria-label={`${title} sağa kaydır`}
            className="p-1.5 rounded-lg bg-zinc-200/80 hover:bg-zinc-300 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300/70 dark:border-zinc-800 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Horizontal Scrollable Rail */}
      <div
        ref={scrollerRef}
        className="flex items-stretch gap-4 overflow-x-auto no-scrollbar pb-2 scroll-smooth"
      >
        {items.map((item, idx) => {
          const itemHub = HUBS.find((h) => h.id === item.hub);
          const isTop10 = variant === 'top10';
          const rankNumber = idx + 1;

          return (
            <article
              key={`${title}-${item.id}`}
              onMouseEnter={() => handleCardHoverStart(item)}
              onMouseLeave={handleCardHoverEnd}
              className={`group shrink-0 flex ${
                isTop10 ? 'w-[258px] sm:w-[272px] items-start' : 'w-[210px] sm:w-[228px] flex-col'
              }`}
            >
              {isTop10 && (
                <div
                  aria-hidden="true"
                  className="select-none font-display font-black leading-[0.82] tracking-tighter text-[82px] sm:text-[96px] -mr-2.5 pt-2 z-10 text-zinc-200 dark:text-zinc-900 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors drop-shadow-md"
                  style={{
                    WebkitTextStroke: `2.5px ${accentHex}`,
                  }}
                >
                  {rankNumber}
                </div>
              )}

              <div className="flex-1 min-w-0 bg-white dark:bg-[#111115] border border-zinc-200 dark:border-zinc-800/80 hover:border-zinc-400 dark:hover:border-zinc-600 rounded-xl overflow-hidden flex flex-col justify-between transition-colors shadow-xs">
                {/* Poster Thumbnail */}
                <div
                  onClick={() => onPlay(item, 'tr')}
                  className={`relative ${
                    isTop10 ? 'h-56' : 'h-60'
                  } bg-zinc-200 dark:bg-zinc-900 overflow-hidden cursor-pointer`}
                >
                  <MediaImage
                    src={item.backdropUrl}
                    alt={item.title}
                    className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-3">
                    <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-200">
                      <span className="text-amber-400 font-semibold">
                        IMDb {item.imdbScore}
                      </span>
                      <span className="text-emerald-400 font-semibold">
                        {item.hub === 'turkish' ? 'HD' : '1080p'}
                      </span>
                    </div>
                  </div>

                  {/* Hover Play Overlay */}
                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center text-white shadow-xl"
                      style={{ backgroundColor: accentHex }}
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>

                {/* Compact Card Meta */}
                <div className="p-3 space-y-2">
                  <div>
                    <h3
                      onClick={() => onPlay(item, 'tr')}
                      className="text-sm font-bold text-zinc-900 dark:text-white truncate cursor-pointer hover:underline"
                    >
                      {item.title}
                    </h3>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      <span>{item.year}</span>
                      <span className="mx-1" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        {item.type === 'series'
                          ? `${item.totalSeasons || 1} Sezon`
                          : 'Film'}
                      </span>
                      <span className="mx-1" aria-hidden="true">
                        ·
                      </span>
                      <span>{item.genres[0] || itemHub?.shortName}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPlay(item, 'tr')}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      style={{ backgroundColor: accentHex }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>İzle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlay(item, 'dual')}
                      className="py-1.5 px-2 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      TR+EN
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownload(item)}
                      aria-label={`${item.title} İndir`}
                      className="p-1.5 text-zinc-600 dark:text-zinc-300 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-lg transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
