import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_SUBTITLE_STYLE,
  type SubtitleStyleConfig,
} from '../utils/streamLogic';

interface SubtitleSettingsPopoverProps {
  styleConfig: SubtitleStyleConfig;
  offsetSeconds: number;
  onChangeStyle: (next: SubtitleStyleConfig) => void;
  onChangeOffset: (nextOffset: number) => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  { hex: '#FFFFFF', label: 'Beyaz' },
  { hex: '#FDE047', label: 'Sarı' },
  { hex: '#F59E0B', label: 'Kehribar' },
  { hex: '#38BDF8', label: 'Mavi' },
  { hex: '#4ADE80', label: 'Yeşil' },
] as const;

export const SubtitleSettingsPopover: React.FC<SubtitleSettingsPopoverProps> = ({
  styleConfig,
  offsetSeconds,
  onChangeStyle,
  onChangeOffset,
  onClose,
}) => {
  return (
    <div
      data-testid="subtitle-settings-popover"
      className="absolute bottom-14 right-0 w-80 bg-zinc-950/98 border border-zinc-700/90 rounded-2xl shadow-2xl p-4 space-y-3.5 z-50 text-left backdrop-blur-md"
      role="dialog"
      aria-label="Altyazı Görünüm Ayarları"
    >
      <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
        <span className="text-xs font-bold text-white">
          Altyazı Görünüm & Konum Ayarları
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onChangeStyle(DEFAULT_SUBTITLE_STYLE);
              onChangeOffset(0);
            }}
            title="Varsayılana Sıfırla"
            className="p-1 text-zinc-400 hover:text-white rounded-md hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Altyazı Ayarlarını Kapat"
            className="p-1 text-zinc-400 hover:text-white rounded-md hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Vertical Position */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-zinc-400">
          Dikey Konum (Alt / Orta / Üst)
        </span>
        <div className="grid grid-cols-3 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
          {(
            [
              { id: 'bottom', label: 'Alt' },
              { id: 'lower-mid', label: 'Orta-Alt' },
              { id: 'top', label: 'Üst' },
            ] as const
          ).map((pos) => (
            <button
              key={pos.id}
              type="button"
              onClick={() => onChangeStyle({ ...styleConfig, position: pos.id })}
              className={`py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                styleConfig.position === pos.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {pos.label}
            </button>
          ))}
        </div>
      </div>

      {/* Font Size */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-zinc-400">Yazı Boyutu</span>
        <div className="grid grid-cols-4 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
          {(
            [
              { id: 'sm', label: 'Küçük' },
              { id: 'md', label: 'Normal' },
              { id: 'lg', label: 'Büyük' },
              { id: 'xl', label: 'Dev' },
            ] as const
          ).map((sz) => (
            <button
              key={sz.id}
              type="button"
              onClick={() => onChangeStyle({ ...styleConfig, fontSize: sz.id })}
              className={`py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                styleConfig.fontSize === sz.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {sz.label}
            </button>
          ))}
        </div>
      </div>

      {/* Text Color */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-zinc-400">Yazı Rengi</span>
        <div className="flex items-center gap-2">
          {COLOR_SWATCHES.map((swatch) => {
            const active = styleConfig.color.toUpperCase() === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => onChangeStyle({ ...styleConfig, color: swatch.hex })}
                title={swatch.label}
                aria-label={`Altyazı rengi ${swatch.label}`}
                className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                  active ? 'border-amber-400 scale-110' : 'border-zinc-700 hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            );
          })}
        </div>
      </div>

      {/* Background Opacity */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-zinc-400">Arka Plan Kutusu</span>
        <div className="grid grid-cols-3 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
          {(
            [
              { id: 'none', label: 'Şeffaf' },
              { id: 'translucent', label: 'Yarı Koyu' },
              { id: 'solid', label: 'Tam Koyu' },
            ] as const
          ).map((bg) => (
            <button
              key={bg.id}
              type="button"
              onClick={() => onChangeStyle({ ...styleConfig, bgStyle: bg.id })}
              className={`py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                styleConfig.bgStyle === bg.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {bg.label}
            </button>
          ))}
        </div>
      </div>

      {/* Timing Sync Offset */}
      <div className="space-y-1.5 pt-1 border-t border-zinc-800">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-zinc-400">Zamanlama Senkronu</span>
          <span className="font-mono-num text-amber-400 font-semibold">
            {offsetSeconds > 0 ? `+${offsetSeconds}sn` : `${offsetSeconds}sn`}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {[-1, -0.5, 0.5, 1].map((delta) => (
            <button
              key={delta}
              type="button"
              onClick={() =>
                onChangeOffset(Number((offsetSeconds + delta).toFixed(1)))
              }
              className="py-1 text-xs font-mono-num text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-md transition-colors cursor-pointer"
            >
              {delta > 0 ? `+${delta}s` : `${delta}s`}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
