import React, { useState } from 'react';
import { X, Plus, Trash2, Check, KeyRound, Plug, ShieldCheck } from 'lucide-react';
import {
  normalizeStremioAddonBaseUrl,
  type DebridProviderId,
  type UserSourceConfig,
} from '../utils/streamLogic';

interface SourceSettingsModalProps {
  config: UserSourceConfig;
  onSave: (nextConfig: UserSourceConfig) => void;
  onClose: () => void;
}

export const SourceSettingsModal: React.FC<SourceSettingsModalProps> = ({
  config,
  onSave,
  onClose,
}) => {
  const [stremioUrls, setStremioUrls] = useState<string[]>(config.stremioAddonUrls);
  const [addonInput, setAddonInput] = useState<string>('');
  const [addonError, setAddonError] = useState<string | null>(null);
  const [debridProvider, setDebridProvider] = useState<DebridProviderId>(config.debridProvider);
  const [debridApiKey, setDebridApiKey] = useState<string>(config.debridApiKey);
  const [allowExternalEmbedFallback, setAllowExternalEmbedFallback] = useState<boolean>(
    config.allowExternalEmbedFallback
  );

  const handleAddAddon = () => {
    const normalized = normalizeStremioAddonBaseUrl(addonInput);
    if (!normalized) {
      setAddonError('Geçerli bir Stremio eklenti linki girin (https://.../manifest.json veya stremio://...).');
      return;
    }
    setAddonError(null);
    if (!stremioUrls.includes(normalized)) {
      setStremioUrls((prev) => [...prev, normalized]);
    }
    setAddonInput('');
  };

  const handleRemoveAddon = (url: string) => {
    setStremioUrls((prev) => prev.filter((u) => u !== url));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    let finalUrls = [...stremioUrls];
    if (addonInput.trim()) {
      const normalized = normalizeStremioAddonBaseUrl(addonInput);
      if (!normalized) {
        setAddonError('Lütfen geçerli bir eklenti adresi girin veya kutuyu temizleyin.');
        return;
      }
      if (!finalUrls.includes(normalized)) {
        finalUrls.push(normalized);
      }
    }

    onSave({
      stremioAddonUrls: finalUrls,
      debridProvider,
      debridApiKey: debridApiKey.trim(),
      allowExternalEmbedFallback,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Stremio, Debrid ve Proxy Kaynak Ayarları"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#111115] border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              Stremio, Debrid ve Proxy Kaynak Ayarları
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Açık çoklu kaynaklara ek olarak 4K HDR ve Türkçe Dublaj BluRay akışlar için Stremio eklenti adresi veya Debrid anahtarı bağlayın.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Ayarları Kapat"
            className="p-2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white bg-zinc-100 dark:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-6">
          {/* Stremio Addons Section */}
          <div className="space-y-2.5">
            <label
              htmlFor="stremio-addon-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              <Plug className="w-3.5 h-3.5 text-rose-500" />
              <span>Stremio Eklenti Manifest Linki (Torrentio / MediaFusion / Comet)</span>
            </label>
            <div className="flex gap-2">
              <input
                id="stremio-addon-input"
                type="text"
                value={addonInput}
                onChange={(e) => setAddonInput(e.target.value)}
                placeholder="https://torrentio.strem.fun/.../manifest.json"
                className="flex-1 px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl text-xs font-mono-num text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={handleAddAddon}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ekle</span>
              </button>
            </div>
            {addonError && (
              <p className="text-xs text-rose-500 font-medium">{addonError}</p>
            )}

            {stremioUrls.length > 0 && (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800/80 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                {stremioUrls.map((url) => (
                  <li
                    key={url}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 bg-zinc-50 dark:bg-zinc-950/70 text-xs"
                  >
                    <span className="font-mono-num text-zinc-700 dark:text-zinc-300 truncate">
                      {url}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAddon(url)}
                      aria-label={`${url} kaldır`}
                      className="p-1 text-zinc-400 hover:text-rose-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Debrid Provider Section */}
          <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              <span>Debrid API Anahtarı (İsteğe Bağlı — Doğrudan 4K/TR Dublaj Çözücü)</span>
            </div>

            <div className="flex flex-wrap gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl">
              {(
                [
                  { id: 'none', label: 'Kullanma' },
                  { id: 'realdebrid', label: 'Real-Debrid' },
                  { id: 'torbox', label: 'TorBox' },
                  { id: 'alldebrid', label: 'AllDebrid' },
                ] as const
              ).map((prov) => (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => setDebridProvider(prov.id)}
                  className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    debridProvider === prov.id
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {prov.label}
                </button>
              ))}
            </div>

            {debridProvider !== 'none' && (
              <input
                type="password"
                value={debridApiKey}
                onChange={(e) => setDebridApiKey(e.target.value)}
                placeholder={`${debridProvider === 'realdebrid' ? 'Real-Debrid' : debridProvider === 'torbox' ? 'TorBox' : 'AllDebrid'} API Token`}
                aria-label="Debrid API Anahtarı"
                className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl text-xs font-mono-num text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
              />
            )}
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Anahtarınız yalnızca tarayıcınızda saklanır; açık kaynaklardan akış çözümlenirken doğrudan proxy köprüsüne iletilir.
            </p>
          </div>

          {/* Proxy Safety Preference */}
          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={!allowExternalEmbedFallback}
                onChange={(e) => setAllowExternalEmbedFallback(!e.target.checked)}
                className="mt-0.5 rounded border-zinc-400 accent-rose-600"
              />
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Global 1080p sunucularını gizle (yalnızca dahili proxy akışlarını göster)</span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Varsayılan olarak kapalıdır: VidRock, VidSrc, 2Embed ve VidSpark gibi doğrulanmış 1080p global sunucular tüm yabancı dizilerde yan yana aktif gelir.
                </p>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer"
            >
              İptal
            </button>
            <button
              type="submit"
              data-testid="save-source-settings-btn"
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Kaydet</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
