import type {
  OnlineOrder,
  OnlineOrderItem,
  OnlineStoreDayHours,
  OnlineStoreTheme,
  PaymentAccountInfo,
  Product,
  StoreSettings,
  WeekdayKey,
} from '../types/pos';
import { formatRupiah } from './formatters';
import { PAYMENT_LABELS } from './receiptExport';

export interface PublicStorefrontSnapshot {
  storeSlug: string;
  onlineStoreEnabled: boolean;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  logoUrl?: string;
  qrisImageUrl?: string;
  paymentAccounts?: PaymentAccountInfo[];
  onlineStoreWhatsapp: string;
  onlineStoreTitle: string;
  onlineStoreDescription: string;
  onlineStoreBannerUrl?: string;
  onlineStoreTheme: OnlineStoreTheme;
  onlineStoreShowStock: boolean;
  onlineStoreMapsUrl?: string;
  onlineStoreLatitude?: number;
  onlineStoreLongitude?: number;
  onlineStoreOperatingHours?: OnlineStoreDayHours[];
  onlineStoreSavedAt?: number;
  products: Product[];
  updatedAt: number;
}

export interface ParsedOnlineStoreRoute {
  slug: string;
}

export const ONLINE_STORE_THEME_OPTIONS: Array<{
  id: OnlineStoreTheme;
  label: string;
  description: string;
  swatch: string;
}> = [
  {
    id: 'EMERALD_EDITORIAL',
    label: 'Emerald Editorial',
    description: 'Latar putih bersih, aksen hijau zamrud modern & rapi',
    swatch: 'from-emerald-700 to-teal-600',
  },
  {
    id: 'WARM_ARTISAN',
    label: 'Warm Artisan',
    description: 'Nuansa kertas hangat, elegan untuk kuliner, kopi & butik',
    swatch: 'from-amber-700 to-stone-700',
  },
  {
    id: 'CHARCOAL_MINIMAL',
    label: 'Charcoal Minimal',
    description: 'Tampilan gelap premium berkarakter dengan kontras tajam',
    swatch: 'from-zinc-900 to-slate-700',
  },
  {
    id: 'COBALT_MODERN',
    label: 'Cobalt Modern',
    description: 'Gaya ritel dinamis biru kobalt yang cerah dan tegas',
    swatch: 'from-blue-700 to-indigo-600',
  },
];

export const WEEKDAY_ORDER: WeekdayKey[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const WEEKDAY_LABELS_ID: Record<WeekdayKey, string> = {
  MON: 'Senin',
  TUE: 'Selasa',
  WED: 'Rabu',
  THU: 'Kamis',
  FRI: 'Jumat',
  SAT: 'Sabtu',
  SUN: 'Minggu',
};

const JS_DAY_TO_WEEKDAY: WeekdayKey[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function createDefaultOperatingHours(): OnlineStoreDayHours[] {
  return WEEKDAY_ORDER.map((day) => ({
    day,
    isOpen: true,
    openTime: '08:00',
    closeTime: '21:00',
  }));
}

export function sanitizeOperatingHours(raw: unknown): OnlineStoreDayHours[] {
  const byDay = new Map<WeekdayKey, OnlineStoreDayHours>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<OnlineStoreDayHours>;
      if (!obj.day || !WEEKDAY_ORDER.includes(obj.day)) continue;
      const openTime =
        typeof obj.openTime === 'string' && TIME_HHMM_RE.test(obj.openTime.trim())
          ? obj.openTime.trim()
          : '08:00';
      const closeTime =
        typeof obj.closeTime === 'string' && TIME_HHMM_RE.test(obj.closeTime.trim())
          ? obj.closeTime.trim()
          : '21:00';
      byDay.set(obj.day, {
        day: obj.day,
        isOpen: obj.isOpen !== false,
        openTime,
        closeTime,
      });
    }
  }
  return WEEKDAY_ORDER.map(
    (day) =>
      byDay.get(day) || {
        day,
        isOpen: true,
        openTime: '08:00',
        closeTime: '21:00',
      }
  );
}

function parseHhMmToMinutes(hhmm: string): number {
  const m = hhmm.match(TIME_HHMM_RE);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export interface OnlineStoreOpenStatus {
  isOpenNow: boolean;
  todayKey: WeekdayKey;
  todayLabel: string;
  todaySchedule: OnlineStoreDayHours;
  schedule: OnlineStoreDayHours[];
  statusLabel: string;
  detailLabel: string;
  nextOpenLabel?: string;
}

export function evaluateOnlineStoreOpenStatus(
  rawHours?: OnlineStoreDayHours[],
  now: Date = new Date()
): OnlineStoreOpenStatus {
  const schedule = sanitizeOperatingHours(rawHours);
  const jsDay = now.getDay();
  const todayKey = JS_DAY_TO_WEEKDAY[jsDay] || 'MON';
  const yesterdayKey = JS_DAY_TO_WEEKDAY[(jsDay + 6) % 7] || 'SUN';

  const todaySchedule = schedule.find((d) => d.day === todayKey) || schedule[0];
  const yesterdaySchedule = schedule.find((d) => d.day === yesterdayKey) || schedule[0];
  const todayLabel = WEEKDAY_LABELS_ID[todayKey];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  let isOpenNow = false;
  if (todaySchedule.isOpen) {
    const openMin = parseHhMmToMinutes(todaySchedule.openTime);
    const closeMin = parseHhMmToMinutes(todaySchedule.closeTime);
    if (openMin === closeMin) {
      isOpenNow = true; // 24 hours
    } else if (closeMin > openMin) {
      isOpenNow = nowMinutes >= openMin && nowMinutes < closeMin;
    } else {
      // Overnight shift starting today (e.g., 18:00 - 02:00)
      isOpenNow = nowMinutes >= openMin;
    }
  }

  // Also check yesterday's overnight shift spilling past midnight
  if (!isOpenNow && yesterdaySchedule.isOpen) {
    const yOpen = parseHhMmToMinutes(yesterdaySchedule.openTime);
    const yClose = parseHhMmToMinutes(yesterdaySchedule.closeTime);
    if (yClose < yOpen && nowMinutes < yClose) {
      isOpenNow = true;
    }
  }

  const todayHoursText = !todaySchedule.isOpen
    ? 'Libur / Tutup'
    : todaySchedule.openTime === todaySchedule.closeTime
    ? 'Buka 24 Jam'
    : `${todaySchedule.openTime} – ${todaySchedule.closeTime}`;

  let nextOpenLabel: string | undefined;
  if (!isOpenNow) {
    if (
      todaySchedule.isOpen &&
      parseHhMmToMinutes(todaySchedule.openTime) > nowMinutes
    ) {
      nextOpenLabel = `Buka hari ini pukul ${todaySchedule.openTime}`;
    } else {
      const todayIdx = WEEKDAY_ORDER.indexOf(todayKey);
      for (let offset = 1; offset <= 7; offset++) {
        const candidateKey = WEEKDAY_ORDER[(todayIdx + offset) % 7];
        const candidate = schedule.find((d) => d.day === candidateKey);
        if (candidate && candidate.isOpen) {
          const dayName = offset === 1 ? 'besok' : WEEKDAY_LABELS_ID[candidateKey];
          nextOpenLabel = `Buka kembali ${dayName} pukul ${candidate.openTime}`;
          break;
        }
      }
    }
  }

  const statusLabel = isOpenNow
    ? 'Buka Sekarang'
    : todaySchedule.isOpen
    ? 'Sedang Tutup'
    : 'Tutup Hari Ini';

  const detailLabel = `${todayLabel} · ${todayHoursText}`;

  return {
    isOpenNow,
    todayKey,
    todayLabel,
    todaySchedule,
    schedule,
    statusLabel,
    detailLabel,
    nextOpenLabel,
  };
}

export function sanitizeStoreSlug(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'toko-ayspos';
}

export function normalizeWhatsappNumber(raw: string): string {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return digits;
}

export function buildOnlineStoreUrl(slug: string, origin?: string): string {
  const safeSlug = sanitizeStoreSlug(slug);
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ayspos.app');
  return `${baseOrigin.replace(/\/+$/, '')}/toko/${safeSlug}`;
}

export function buildPaymentProofUrl(slug: string, orderId: string, origin?: string): string {
  const safeSlug = sanitizeStoreSlug(slug);
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ayspos.app');
  return `${baseOrigin.replace(/\/+$/, '')}/api/storefront/${encodeURIComponent(safeSlug)}/orders/${encodeURIComponent(orderId)}/proof`;
}

export function parseOnlineStoreRouteFromLocation(
  pathname: string,
  search: string,
  hash: string
): ParsedOnlineStoreRoute | null {
  try {
    const cleanPath = (pathname || '').replace(/\/+$/, '');
    if (cleanPath.startsWith('/api/')) return null;

    const params = new URLSearchParams(search || '');
    const querySlug = params.get('toko') || params.get('store');
    if (querySlug && querySlug.trim()) {
      return { slug: sanitizeStoreSlug(querySlug) };
    }

    const pathMatch = cleanPath.match(/^\/toko\/([^/?#]+)$/i);
    if (pathMatch && pathMatch[1]) {
      return { slug: sanitizeStoreSlug(decodeURIComponent(pathMatch[1])) };
    }

    const hashClean = (hash || '').replace(/^#\/?/, '');
    const hashMatch = hashClean.match(/^toko\/([^/?#]+)$/i);
    if (hashMatch && hashMatch[1]) {
      return { slug: sanitizeStoreSlug(decodeURIComponent(hashMatch[1])) };
    }

    return null;
  } catch {
    return null;
  }
}

export function buildStorefrontSnapshotFromState(
  settings: StoreSettings,
  products: Product[]
): PublicStorefrontSnapshot {
  const slug = sanitizeStoreSlug(settings.onlineStoreSlug || settings.storeName);
  return {
    storeSlug: slug,
    onlineStoreEnabled: settings.onlineStoreEnabled !== false,
    storeName: settings.storeName,
    storeAddress: settings.storeAddress,
    storePhone: settings.storePhone,
    logoUrl: settings.logoUrl,
    qrisImageUrl: settings.qrisImageUrl,
    paymentAccounts: Array.isArray(settings.paymentAccounts)
      ? settings.paymentAccounts.filter((acc) => acc.isActive)
      : [],
    onlineStoreWhatsapp: normalizeWhatsappNumber(
      settings.onlineStoreWhatsapp || settings.storePhone
    ),
    onlineStoreTitle: settings.onlineStoreTitle?.trim() || `Belanja Online di ${settings.storeName}`,
    onlineStoreDescription:
      settings.onlineStoreDescription?.trim() ||
      'Pilih produk dari katalog kami, kirim pesanan ke WhatsApp kasir, lalu ambil langsung di lokasi toko (tanpa pengantaran).',
    onlineStoreBannerUrl: settings.onlineStoreBannerUrl,
    onlineStoreTheme: settings.onlineStoreTheme || 'EMERALD_EDITORIAL',
    onlineStoreShowStock: settings.onlineStoreShowStock !== false,
    onlineStoreMapsUrl: settings.onlineStoreMapsUrl?.trim() || undefined,
    onlineStoreLatitude:
      typeof settings.onlineStoreLatitude === 'number' &&
      Number.isFinite(settings.onlineStoreLatitude)
        ? settings.onlineStoreLatitude
        : undefined,
    onlineStoreLongitude:
      typeof settings.onlineStoreLongitude === 'number' &&
      Number.isFinite(settings.onlineStoreLongitude)
        ? settings.onlineStoreLongitude
        : undefined,
    onlineStoreSavedAt:
      typeof settings.onlineStoreSavedAt === 'number' &&
      Number.isFinite(settings.onlineStoreSavedAt)
        ? settings.onlineStoreSavedAt
        : undefined,
    onlineStoreOperatingHours: sanitizeOperatingHours(settings.onlineStoreOperatingHours),
    products: products.map((p) => ({
      ...p,
      // Never expose internal costPrice in public catalog
      costPrice: 0,
    })),
    updatedAt: Date.now(),
  };
}

export interface ParsedCoordinates {
  latitude: number;
  longitude: number;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function parseMapsCoordinatesFromUrl(rawInput: string): ParsedCoordinates | null {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  const decoded = (() => {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  })();

  // Pattern 1: !3dLAT!4dLNG (Google Maps place data parameter)
  const bangMatch = decoded.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/i);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  // Pattern 2: @LAT,LNG
  const atMatch = decoded.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  // Pattern 3: q=LAT,LNG | query=LAT,LNG | ll=LAT,LNG | destination=LAT,LNG
  const paramMatch = decoded.match(
    /(?:[?&](?:q|query|ll|destination|center|sll)=|^\s*)(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i
  );
  if (paramMatch) {
    const lat = Number(paramMatch[1]);
    const lng = Number(paramMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  return null;
}

export function sanitizeMapsHttpUrl(rawUrl?: string): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function buildStoreMapsPinUrl(params: {
  storeMapsUrl?: string;
  storeLatitude?: number;
  storeLongitude?: number;
  storeAddress?: string;
  storeName?: string;
}): string {
  const safeCustomUrl = sanitizeMapsHttpUrl(params.storeMapsUrl);
  if (safeCustomUrl) return safeCustomUrl;
  if (
    typeof params.storeLatitude === 'number' &&
    typeof params.storeLongitude === 'number' &&
    isValidLatLng(params.storeLatitude, params.storeLongitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${params.storeLatitude},${params.storeLongitude}`;
  }
  const q = [params.storeName, params.storeAddress].filter(Boolean).join(' ').trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q || 'Toko')}`;
}

export function buildStoreMapsDirectionsUrl(params: {
  storeMapsUrl?: string;
  storeLatitude?: number;
  storeLongitude?: number;
  storeAddress?: string;
  storeName?: string;
  customerLatitude?: number;
  customerLongitude?: number;
}): string {
  const hasCustomer =
    typeof params.customerLatitude === 'number' &&
    typeof params.customerLongitude === 'number' &&
    isValidLatLng(params.customerLatitude, params.customerLongitude);

  const parsedFromUrl = params.storeMapsUrl
    ? parseMapsCoordinatesFromUrl(params.storeMapsUrl)
    : null;
  const destLat =
    typeof params.storeLatitude === 'number' && Number.isFinite(params.storeLatitude)
      ? params.storeLatitude
      : parsedFromUrl?.latitude;
  const destLng =
    typeof params.storeLongitude === 'number' && Number.isFinite(params.storeLongitude)
      ? params.storeLongitude
      : parsedFromUrl?.longitude;

  const destination =
    typeof destLat === 'number' && typeof destLng === 'number' && isValidLatLng(destLat, destLng)
      ? `${destLat},${destLng}`
      : [params.storeName, params.storeAddress].filter(Boolean).join(', ').trim();

  if (destination) {
    const query = new URLSearchParams({
      api: '1',
      destination,
      travelmode: 'driving',
    });
    if (hasCustomer) {
      query.set('origin', `${params.customerLatitude},${params.customerLongitude}`);
    }
    return `https://www.google.com/maps/dir/?${query.toString()}`;
  }

  return buildStoreMapsPinUrl(params);
}

export interface RouteDirectionSummary {
  straightMeters: number;
  estimatedRoadMeters: number;
  distanceLabel: string;
  etaMinutes: number;
  bearingDeg: number;
  cardinalDirection: string;
}

const CARDINAL_LABELS_ID = [
  'Utara',
  'Timur Laut',
  'Timur',
  'Tenggara',
  'Selatan',
  'Barat Daya',
  'Barat',
  'Barat Laut',
];

export function calculateRouteSummary(
  custLat: number,
  custLng: number,
  storeLat: number,
  storeLng: number
): RouteDirectionSummary {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const R = 6371000;
  const dLat = toRad(storeLat - custLat);
  const dLon = toRad(storeLng - custLng);
  const lat1 = toRad(custLat);
  const lat2 = toRad(storeLat);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightMeters = Math.max(0, Math.round(R * c));
  // Heuristic urban road winding factor (~1.28x straight line)
  const estimatedRoadMeters = Math.round(straightMeters * 1.28);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const bearingDeg = Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
  const cardinalIdx = Math.round(bearingDeg / 45) % 8;
  const cardinalDirection = CARDINAL_LABELS_ID[cardinalIdx] || 'Utara';

  const distanceLabel =
    estimatedRoadMeters >= 1000
      ? `${(estimatedRoadMeters / 1000).toFixed(1).replace('.', ',')} km`
      : `${estimatedRoadMeters} m`;
  // Average urban speed ~24 km/h = 400 m/min
  const etaMinutes = Math.max(1, Math.round(estimatedRoadMeters / 400));

  return {
    straightMeters,
    estimatedRoadMeters,
    distanceLabel,
    etaMinutes,
    bearingDeg,
    cardinalDirection,
  };
}

export async function resolveMapsLinkViaServer(rawUrl: string): Promise<{
  ok: boolean;
  resolvedUrl?: string;
  latitude?: number;
  longitude?: number;
  error?: string;
}> {
  if (typeof fetch === 'undefined') {
    return { ok: false, error: 'Fetch tidak tersedia' };
  }
  try {
    const resp = await fetch('/api/storefront/resolve-maps-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: rawUrl }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      resolvedUrl?: string;
      latitude?: number;
      longitude?: number;
      error?: string;
    };
    if (!resp.ok || !json.ok) {
      return { ok: false, error: json.error || 'Gagal membaca link Maps' };
    }
    return {
      ok: true,
      resolvedUrl: json.resolvedUrl,
      latitude: json.latitude,
      longitude: json.longitude,
    };
  } catch {
    return { ok: false, error: 'Tidak dapat menghubungi server untuk memeriksa link Maps' };
  }
}

export function buildWhatsAppOrderMessage(payload: {
  storeName: string;
  orderNumber: string;
  customerName: string;
  customerWhatsapp: string;
  customerAddress: string;
  paymentMethod: 'TUNAI' | 'QRIS' | 'TRANSFER';
  paymentAccountLabel?: string;
  paymentProofLink?: string;
  items: OnlineOrderItem[];
  totalAmount: number;
  notes?: string;
}): string {
  const lines: string[] = [
    `Halo *${payload.storeName}*, saya ingin memesan dari Web Toko Online:`,
    `No. Pesanan: *${payload.orderNumber}*`,
    '',
    '*Daftar Pesanan:*',
  ];

  payload.items.forEach((it, idx) => {
    lines.push(
      `${idx + 1}. ${it.productName} (${it.quantity} ${it.unitName} x ${formatRupiah(it.unitPrice)}) = *${formatRupiah(it.subtotal)}*`
    );
  });

  lines.push('');
  lines.push(`*Total Belanja: ${formatRupiah(payload.totalAmount)}*`);
  lines.push(`Metode Bayar: ${PAYMENT_LABELS[payload.paymentMethod] || payload.paymentMethod}`);
  if (payload.paymentAccountLabel && payload.paymentAccountLabel.trim()) {
    lines.push(`Tujuan Transfer: ${payload.paymentAccountLabel.trim()}`);
  }
  if (payload.paymentProofLink && payload.paymentProofLink.trim()) {
    lines.push(`Bukti Pembayaran: ${payload.paymentProofLink.trim()}`);
  } else if (payload.paymentMethod !== 'TUNAI') {
    lines.push('Bukti Pembayaran: Terlampir di POS / chat ini');
  }
  lines.push('Pengambilan: *Hanya Ambil di Toko / Lokasi (Tanpa Pengantaran)*');
  lines.push('');
  lines.push('*Data Pemesan:*');
  lines.push(`Nama: ${payload.customerName}`);
  lines.push(`WhatsApp: ${payload.customerWhatsapp}`);
  lines.push(`Lokasi Ambil: ${payload.customerAddress || `Ambil di Toko ${payload.storeName}`}`);
  if (payload.notes && payload.notes.trim()) {
    lines.push(`Waktu Ambil / Catatan: ${payload.notes.trim()}`);
  }
  lines.push('');
  lines.push('Mohon konfirmasi kapan pesanan siap diambil di toko. Terima kasih!');

  return lines.join('\n');
}

export function buildWhatsAppOrderLink(whatsappNumber: string, message: string): string {
  const digits = normalizeWhatsappNumber(whatsappNumber);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export async function syncStorefrontToServer(
  snapshot: PublicStorefrontSnapshot,
  previousSlug?: string,
  options?: { humanSave?: boolean }
): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  try {
    const resp = await fetch('/api/storefront/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...snapshot,
        humanSave: Boolean(options?.humanSave),
        ...(previousSlug ? { previousSlug: sanitizeStoreSlug(previousSlug) } : {}),
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function fetchStorefrontFromServer(
  slug: string
): Promise<PublicStorefrontSnapshot | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const resp = await fetch(`/api/storefront/${encodeURIComponent(sanitizeStoreSlug(slug))}`);
    if (!resp.ok) return null;
    const json = (await resp.json()) as { ok?: boolean; storefront?: PublicStorefrontSnapshot };
    if (!json.ok || !json.storefront) return null;
    return json.storefront;
  } catch {
    return null;
  }
}

export async function submitOnlineOrderToServer(
  slug: string,
  payload: {
    customerName: string;
    customerWhatsapp: string;
    customerAddress: string;
    notes?: string;
    paymentMethod: 'TUNAI' | 'QRIS' | 'TRANSFER';
    paymentAccountLabel?: string;
    paymentProofUrl?: string;
    items: OnlineOrderItem[];
  }
): Promise<{ ok: boolean; order?: OnlineOrder; error?: string }> {
  if (typeof fetch === 'undefined') {
    return { ok: false, error: 'Fetch tidak tersedia' };
  }
  try {
    const resp = await fetch(`/api/storefront/${encodeURIComponent(sanitizeStoreSlug(slug))}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      order?: OnlineOrder;
      error?: string;
    };
    if (!resp.ok || !json.ok || !json.order) {
      return { ok: false, error: json.error || 'Gagal mengirim pesanan ke POS' };
    }
    return { ok: true, order: json.order };
  } catch {
    return { ok: false, error: 'Tidak dapat terhubung ke server POS' };
  }
}

export async function fetchOnlineOrdersFromServer(slug: string): Promise<OnlineOrder[] | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const resp = await fetch(`/api/storefront/${encodeURIComponent(sanitizeStoreSlug(slug))}/orders`);
    if (!resp.ok) return null;
    const json = (await resp.json()) as { ok?: boolean; orders?: OnlineOrder[] };
    return json.ok && Array.isArray(json.orders) ? json.orders : [];
  } catch {
    return null;
  }
}

export async function updateOnlineOrderStatusOnServer(
  slug: string,
  orderId: string,
  status: 'PROCESSED' | 'CANCELLED',
  posInvoiceNumber?: string
): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  try {
    const resp = await fetch(
      `/api/storefront/${encodeURIComponent(sanitizeStoreSlug(slug))}/orders/${encodeURIComponent(orderId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, posInvoiceNumber }),
      }
    );
    return resp.ok;
  } catch {
    return false;
  }
}
