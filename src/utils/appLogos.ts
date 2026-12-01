import logoEmerald from '../assets/images/ays979_logo_emerald_1795800193229.jpg';
import logoNavyGold from '../assets/images/ays979_logo_navygold_1795800193962.jpg';
import logoGlass from '../assets/images/ays979_logo_glass_1795800194593.jpg';
import logoVibrant from '../assets/images/ays979_logo_vibrant_1795800195039.jpg';

export interface AppLogoOption {
  id: string;
  name: string;
  styleLabel: string;
  description: string;
  imageSrc: string;
  badgeColor: string;
}

export const ACTIVE_APP_ICON_STORAGE_KEY = 'ayspos_active_app_icon_v1';

export const AYS979_APP_LOGOS: AppLogoOption[] = [
  {
    id: 'emerald-a9',
    name: 'Ays979 Emerald Fintech',
    styleLabel: 'Modern Teal A9',
    description: 'Monogram A9 putih bersih dengan gelombang tap kasir di gradasi teal zamrud.',
    imageSrc: logoEmerald,
    badgeColor: 'bg-teal-600 text-white',
  },
  {
    id: 'navy-gold-979',
    name: 'Ays979 Navy & Gold',
    styleLabel: 'Eksekutif Premium',
    description: 'Emblem heksagon emas metalik & mesin EDC dengan monogram 979 di latar navy gelap.',
    imageSrc: logoNavyGold,
    badgeColor: 'bg-slate-900 text-amber-400',
  },
  {
    id: 'liquid-glass-a9',
    name: 'Ays979 Liquid Glass',
    styleLabel: 'Gaya Apple Glass',
    description: 'Ikon terminal POS 3D efek kaca buram mengilap dengan lencana A9 cerah.',
    imageSrc: logoGlass,
    badgeColor: 'bg-cyan-600 text-white',
  },
  {
    id: 'slate-store-a',
    name: 'Ays979 Commerce Bolt',
    styleLabel: 'Ritel & Barcode',
    description: 'Siluet kanopi toko hijau & sorot barcode oranye membentuk huruf A modern.',
    imageSrc: logoVibrant,
    badgeColor: 'bg-emerald-600 text-white',
  },
];

export function renderLogoToPngDataUrl(
  imageSrc: string,
  size: number,
  roundedRatio = 0
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia'));
        return;
      }

      ctx.clearRect(0, 0, size, size);
      if (roundedRatio > 0) {
        const radius = Math.round(size * roundedRatio);
        ctx.beginPath();
        ctx.moveTo(radius, 0);
        ctx.lineTo(size - radius, 0);
        ctx.quadraticCurveTo(size, 0, size, radius);
        ctx.lineTo(size, size - radius);
        ctx.quadraticCurveTo(size, size, size - radius, size);
        ctx.lineTo(radius, size);
        ctx.quadraticCurveTo(0, size, 0, size - radius);
        ctx.lineTo(0, radius);
        ctx.quadraticCurveTo(0, 0, radius, 0);
        ctx.closePath();
        ctx.clip();
      }

      ctx.drawImage(img, 0, 0, size, size);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Gagal memuat gambar logo'));
    img.src = imageSrc;
  });
}

export function applyDomManifestUrl(version?: number): void {
  if (typeof document === 'undefined') return;
  let manifestEl = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifestEl) {
    manifestEl = document.createElement('link');
    manifestEl.rel = 'manifest';
    document.head.appendChild(manifestEl);
  }
  const v = version || Date.now();
  manifestEl.href = `/api/manifest.webmanifest?v=${v}`;
}

export function applyDomAppIconUrls(
  icon192DataUrl: string,
  apple180DataUrl: string,
  manifestVersion?: number
): void {
  if (typeof document === 'undefined') return;

  // Remove all existing icon / shortcut icon links (including favicon.ico & icon.svg)
  // so Chrome Desktop & Android always pick the updated icon.
  document
    .querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')
    .forEach((node) => node.remove());

  const iconEl = document.createElement('link');
  iconEl.rel = 'icon';
  iconEl.type = 'image/png';
  iconEl.href = icon192DataUrl;
  document.head.appendChild(iconEl);

  let appleEl = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!appleEl) {
    appleEl = document.createElement('link');
    appleEl.rel = 'apple-touch-icon';
    document.head.appendChild(appleEl);
  }
  appleEl.href = manifestVersion
    ? `/api/pwa-icon/apple-touch-icon.png?v=${manifestVersion}`
    : apple180DataUrl;

  if (manifestVersion) {
    applyDomManifestUrl(manifestVersion);
  }
}

export async function installAppLogoAsDeviceIcon(
  option: AppLogoOption
): Promise<{ ok: boolean; message: string }> {
  const [icon192, icon512, apple180] = await Promise.all([
    renderLogoToPngDataUrl(option.imageSrc, 192, 0.2),
    renderLogoToPngDataUrl(option.imageSrc, 512, 0.2),
    renderLogoToPngDataUrl(option.imageSrc, 180, 0),
  ]);
  const maskable512 = await renderLogoToPngDataUrl(option.imageSrc, 512, 0);

  let savedVersion: number | undefined;
  try {
    const resp = await fetch('/api/pwa-icon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        iconId: option.id,
        icon192,
        icon512,
        maskable512,
        apple180,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json().catch(() => ({}))) as { version?: number };
      savedVersion = typeof data.version === 'number' ? data.version : Date.now();
    }
  } catch {
    // fallback to browser-only tab icon
  }

  applyDomAppIconUrls(icon192, apple180, savedVersion);

  try {
    localStorage.setItem(
      ACTIVE_APP_ICON_STORAGE_KEY,
      JSON.stringify({ id: option.id, name: option.name, version: savedVersion })
    );
  } catch {
    // ignore quota errors
  }

  if (!savedVersion) {
    return {
      ok: true,
      message: `Ikon tab "${option.name}" diterapkan di browser.`,
    };
  }

  return {
    ok: true,
    message: `Logo "${option.name}" disimpan! Jika aplikasi sudah ter-install sebelumnya di HP/Laptop, hapus pintasan lama lalu Install/Tambahkan ke Layar Utama ulang agar ikon baru tampil.`,
  };
}

export function restoreSavedDeviceAppIcon(): void {
  if (typeof window === 'undefined') return;
  const applyByOptionId = (id?: string, version?: number) => {
    const matched = AYS979_APP_LOGOS.find((item) => item.id === id);
    if (!matched) return;
    void Promise.all([
      renderLogoToPngDataUrl(matched.imageSrc, 192, 0.2),
      renderLogoToPngDataUrl(matched.imageSrc, 180, 0),
    ]).then(([icon192, apple180]) => {
      applyDomAppIconUrls(icon192, apple180, version);
    });
  };

  let localParsed: { id?: string; version?: number } | null = null;
  try {
    const raw = localStorage.getItem(ACTIVE_APP_ICON_STORAGE_KEY);
    if (raw) {
      localParsed = JSON.parse(raw) as { id?: string; version?: number };
      applyByOptionId(localParsed.id, localParsed.version);
    }
  } catch {
    // ignore local restore errors
  }

  void fetch('/api/pwa-icon/meta', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((meta: { ok?: boolean; iconId?: string | null; version?: number | null } | null) => {
      if (!meta?.ok || !meta.iconId || !meta.version) return;
      if (localParsed?.id === meta.iconId && localParsed?.version === meta.version) return;
      const matched = AYS979_APP_LOGOS.find((item) => item.id === meta.iconId);
      if (!matched) return;
      try {
        localStorage.setItem(
          ACTIVE_APP_ICON_STORAGE_KEY,
          JSON.stringify({ id: matched.id, name: matched.name, version: meta.version })
        );
      } catch {
        // ignore quota errors
      }
      applyByOptionId(matched.id, meta.version);
    })
    .catch(() => {
      // offline/no-op
    });
}
