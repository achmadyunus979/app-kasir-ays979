import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useAppLanguage } from '../utils/i18n';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'compact';
  appTitle?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  appTitle = 'AysPOS',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isEmbedded, install } =
    usePWAInstall();
  const { t } = useAppLanguage();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleAction = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    if (!currentUrl) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const buttonLabel = isInstallable
    ? t('Install Aplikasi', 'Install App')
    : isIOS
    ? t('Install di iPhone', 'Install on iPhone')
    : isAndroid
    ? t('Install di Android', 'Install on Android')
    : 'Install App';

  return (
    <>
      {variant === 'card' ? (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <button
            type="button"
            onClick={handleAction}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-teal-600/30 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {isInstallable
                ? t(`Install Aplikasi ${appTitle} Sekarang`, `Install ${appTitle} App Now`)
                : t(
                    'Install Aplikasi di Android, iPhone & Browser',
                    'Install App on Android, iPhone & Browser'
                  )}
            </span>
          </button>
          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 leading-relaxed">
            {t(
              'Pasang ke layar utama HP/Desktop agar terbuka tanpa tampilan browser, atau tetap akses lewat browser.',
              'Add to your phone/desktop home screen for standalone app launch, or continue using via browser.'
            )}
          </p>
        </div>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={handleAction}
          title={buttonLabel}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-current/20 text-xs font-semibold hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">{buttonLabel}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleAction}
          title={buttonLabel}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">{buttonLabel}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="lg-glass-modal w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="pwa-install-title"
                    className="text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    Install {appTitle} ke Perangkat
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bisa dipakai langsung dari ikon layar utama atau lewat browser
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isEmbedded && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-semibold">
                  Anda sedang melihat dari tampilan preview/frame.
                </p>
                <p className="leading-relaxed">
                  Agar tombol Install muncul penuh di Android &amp; iPhone, buka link aplikasi langsung di browser utama (Chrome untuk Android, Safari untuk iPhone).
                </p>
              </div>
            )}

            <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <div
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  isIOS
                    ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>iPhone / iPad (Wajib Safari)</span>
                </p>
                <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <li>
                    Buka link aplikasi ini menggunakan browser <strong>Safari</strong>.
                  </li>
                  <li>
                    Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah/atas Safari.
                  </li>
                  <li>
                    Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk <strong>Tambah</strong>.
                  </li>
                </ol>
              </div>

              <div
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  isAndroid
                    ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Android (Google Chrome / Edge)</span>
                </p>
                <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <li>
                    Buka link aplikasi di <strong>Chrome</strong> (bukan browser bawaan WhatsApp).
                  </li>
                  <li>
                    Ketuk menu titik tiga <strong>⋮</strong> di pojok kanan atas.
                  </li>
                  <li>
                    Pilih <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                  </li>
                </ol>
              </div>

              {!isIOS && !isAndroid && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    Laptop / PC (Chrome / Edge)
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Klik ikon <strong>Install</strong> di sebelah kanan bilah alamat browser, atau klik menu <strong>⋮ → Simpan dan bagikan → Install AysPOS</strong>.
                  </p>
                </div>
              )}
            </div>

            {currentUrl && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Link Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Link</span>
                    </>
                  )}
                </button>
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka di Browser</span>
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </>
  );
};
