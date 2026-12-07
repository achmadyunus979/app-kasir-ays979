import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

interface PublicReceiptItemTuple {
  0: string;
  1: string;
  2: number;
  3: number;
  4: number;
  5: number;
}

interface StoredPublicReceipt {
  storeSlug: string;
  invoiceNumber: string;
  updatedAt: number;
  sn: string;
  sa: string;
  sp: string;
  ft: string;
  inv: string;
  dt: number;
  out: string;
  ks: string;
  plg: string;
  sub: number;
  dsc: number;
  txp: number;
  txa: number;
  tot: number;
  pm: 'TUNAI' | 'QRIS' | 'TRANSFER' | 'PIUTANG';
  pd: number;
  ch: number;
  st: 'COMPLETED' | 'VOID' | 'RETURNED';
  vr?: string;
  ws?: string;
  wse?: boolean;
  it: PublicReceiptItemTuple[];
}

interface StoredPaymentAccount {
  id: string;
  type: 'BANK' | 'EWALLET';
  providerName: string;
  accountNumber: string;
  accountHolder: string;
  isActive: boolean;
}

interface StoredOperatingHoursDay {
  day: 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

interface StoredStorefront {
  storeSlug: string;
  onlineStoreEnabled: boolean;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  logoUrl?: string;
  qrisImageUrl?: string;
  paymentAccounts?: StoredPaymentAccount[];
  onlineStoreWhatsapp: string;
  onlineStoreTitle: string;
  onlineStoreDescription: string;
  onlineStoreBannerUrl?: string;
  onlineStoreTheme: (typeof VALID_ONLINE_THEMES)[number];
  onlineStoreShowStock: boolean;
  onlineStoreMapsUrl?: string;
  onlineStoreLatitude?: number;
  onlineStoreLongitude?: number;
  onlineStoreOperatingHours?: StoredOperatingHoursDay[];
  onlineStoreSavedAt?: number;
  products: Array<Record<string, unknown>>;
  updatedAt: number;
}

interface StoredOnlineOrder {
  id: string;
  orderNumber: string;
  storeSlug: string;
  customerName: string;
  customerWhatsapp: string;
  customerAddress: string;
  notes?: string;
  paymentMethod: 'TUNAI' | 'QRIS' | 'TRANSFER';
  paymentAccountLabel?: string;
  paymentProofUrl?: string;
  items: Array<{
    productId: string;
    productName: string;
    sku: string;
    unitName: string;
    unitMultiplier: number;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
  totalAmount: number;
  status: 'NEW' | 'PROCESSED' | 'CANCELLED';
  createdAt: number;
  processedAt?: number;
  posInvoiceNumber?: string;
}

const VALID_PAYMENT_METHODS = ['TUNAI', 'QRIS', 'TRANSFER', 'PIUTANG'] as const;
const VALID_TX_STATUSES = ['COMPLETED', 'VOID', 'RETURNED'] as const;
const VALID_TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
const VALID_ONLINE_THEMES = [
  'EMERALD_EDITORIAL',
  'WARM_ARTISAN',
  'CHARCOAL_MINIMAL',
  'COBALT_MODERN',
] as const;
const SERVER_WEEKDAYS: StoredOperatingHoursDay['day'][] = [
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
];
const SERVER_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

type ValidTtsVoice = (typeof VALID_TTS_VOICES)[number];

let cachedGenAiClient: GoogleGenAI | null = null;
let cachedGenAiKey = '';

function getGeminiTtsClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  if (!cachedGenAiClient || cachedGenAiKey !== key) {
    cachedGenAiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'ayspos-vercel' } },
    });
    cachedGenAiKey = key;
  }
  return cachedGenAiClient;
}

const DATA_DIR = path.resolve(os.tmpdir(), 'ayspos-data');
const RECEIPTS_FILE = path.resolve(DATA_DIR, 'receipts.json');
const STOREFRONT_FILE = path.resolve(DATA_DIR, 'storefront.json');
const ONLINE_ORDERS_FILE = path.resolve(DATA_DIR, 'online_orders.json');
const PWA_ICON_FILE = path.resolve(DATA_DIR, 'pwa_icon.json');

const KV_URL = (
  process.env.KV_REST_API_URL ||
  process.env.UPSTASH_REDIS_REST_URL ||
  process.env.STORAGE_REST_API_URL ||
  ''
).trim();
const KV_TOKEN = (
  process.env.KV_REST_API_TOKEN ||
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  process.env.STORAGE_REST_API_TOKEN ||
  ''
).trim();
const HAS_KV = Boolean(KV_URL && KV_TOKEN);

async function kvGetJson<T>(key: string): Promise<T | null> {
  if (!HAS_KV) return null;
  try {
    const res = await fetch(KV_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KV_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['GET', key]),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string | null };
    if (typeof json.result !== 'string' || !json.result) return null;
    return JSON.parse(json.result) as T;
  } catch {
    return null;
  }
}

async function kvSetJson(key: string, value: unknown): Promise<boolean> {
  if (!HAS_KV) return false;
  try {
    const res = await fetch(KV_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KV_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', key, JSON.stringify(value)]),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function readTmpJson<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeTmpJson(filePath: string, data: unknown): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  } catch {
    // non-fatal tmp write error
  }
}

function toStoreSlug(input: string): string {
  const cleaned = String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'Toko';
}

function toSafeInvoiceKey(input: string): string {
  return String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function makeReceiptKey(storeSlug: string, invoiceNumber: string): string {
  return `${toStoreSlug(storeSlug).toLowerCase()}::${toSafeInvoiceKey(invoiceNumber).toLowerCase()}`;
}

function sanitizeOnlineSlug(raw: unknown): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'toko-ayspos';
}

function safeFinite(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeServerOperatingHours(raw: unknown): StoredOperatingHoursDay[] {
  const byDay = new Map<StoredOperatingHoursDay['day'], StoredOperatingHoursDay>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<StoredOperatingHoursDay>;
      if (!obj.day || !SERVER_WEEKDAYS.includes(obj.day)) continue;
      const openTime =
        typeof obj.openTime === 'string' && SERVER_HHMM_RE.test(obj.openTime.trim())
          ? obj.openTime.trim()
          : '08:00';
      const closeTime =
        typeof obj.closeTime === 'string' && SERVER_HHMM_RE.test(obj.closeTime.trim())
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
  return SERVER_WEEKDAYS.map(
    (day) => byDay.get(day) || { day, isOpen: true, openTime: '08:00', closeTime: '21:00' }
  );
}

function createDefaultServerStorefront(slug: string): StoredStorefront {
  const safeSlug = sanitizeOnlineSlug(slug || 'toko-ayspos');
  const now = Date.now();
  return {
    storeSlug: safeSlug,
    onlineStoreEnabled: true,
    storeName: 'Toko AysPOS',
    storeAddress: 'Jl. Kemang Raya No. 18, Jakarta Selatan',
    storePhone: '021-7192834',
    onlineStoreWhatsapp: '6281234567890',
    onlineStoreTitle: 'Belanja Online di Toko AysPOS',
    onlineStoreDescription:
      'Pesan produk dari katalog resmi kami lalu ambil langsung di lokasi toko (tanpa pengantaran). Pesanan terhubung otomatis ke kasir dan WhatsApp toko.',
    onlineStoreTheme: 'EMERALD_EDITORIAL',
    onlineStoreShowStock: true,
    onlineStoreOperatingHours: sanitizeServerOperatingHours(undefined),
    products: [
      {
        id: 'prod-1',
        name: 'Kopi Susu Gula Aren 250ml',
        sku: 'SKU-KSA-250',
        barcode: '8991001100011',
        category: 'Minuman',
        brand: 'House Blend',
        costPrice: 0,
        sellPrice: 22000,
        baseUnit: 'botol',
        units: [
          { unitName: 'botol', multiplier: 1, sellPrice: 22000 },
          { unitName: 'pack (6)', multiplier: 6, sellPrice: 120000 },
        ],
        stock: 48,
        minStock: 10,
        photoUrl: '/images/products/kopi_susu_aren_1795413612301.jpg',
        outletId: 'out-1',
        isBom: false,
        bomItems: [],
        createdAt: now,
      },
      {
        id: 'prod-2',
        name: 'Croissant Butter Klasik',
        sku: 'SKU-CRS-001',
        barcode: '8991001100028',
        category: 'Pastry & Roti',
        brand: 'Bakehouse',
        costPrice: 0,
        sellPrice: 24000,
        baseUnit: 'pcs',
        units: [{ unitName: 'pcs', multiplier: 1, sellPrice: 24000 }],
        stock: 28,
        minStock: 8,
        photoUrl: '/images/products/butter_croissant_1795413612621.jpg',
        outletId: 'out-1',
        isBom: false,
        bomItems: [],
        createdAt: now,
      },
      {
        id: 'prod-3',
        name: 'Matcha Latte Uji Bottle',
        sku: 'SKU-MTC-250',
        barcode: '8991001100035',
        category: 'Minuman',
        brand: 'Kyoto Leaf',
        costPrice: 0,
        sellPrice: 28000,
        baseUnit: 'botol',
        units: [{ unitName: 'botol', multiplier: 1, sellPrice: 28000 }],
        stock: 22,
        minStock: 6,
        photoUrl: '/images/products/matcha_latte_1795413613701.jpg',
        outletId: 'out-1',
        isBom: false,
        bomItems: [],
        createdAt: now,
      },
      {
        id: 'prod-4',
        name: 'Biji Kopi Arabika Gayo 200gr',
        sku: 'SKU-BKA-200',
        barcode: '8991001100042',
        category: 'Biji Kopi',
        brand: 'Roastery',
        costPrice: 0,
        sellPrice: 89000,
        baseUnit: 'pouch',
        units: [{ unitName: 'pouch', multiplier: 1, sellPrice: 89000 }],
        stock: 16,
        minStock: 5,
        outletId: 'out-1',
        isBom: false,
        bomItems: [],
        createdAt: now,
      },
      {
        id: 'prod-5',
        name: 'Air Mineral Artisan 600ml',
        sku: 'SKU-AIR-600',
        barcode: '8991001100059',
        category: 'Minuman',
        brand: 'Pure Spring',
        costPrice: 0,
        sellPrice: 7000,
        baseUnit: 'botol',
        units: [
          { unitName: 'botol', multiplier: 1, sellPrice: 7000 },
          { unitName: 'dus (24)', multiplier: 24, sellPrice: 144000 },
        ],
        stock: 96,
        minStock: 20,
        outletId: 'out-1',
        isBom: false,
        bomItems: [],
        createdAt: now,
      },
    ],
    updatedAt: now,
  };
}

interface StoredPwaIconBundle {
  iconId: string;
  updatedAt: number;
  icon192: string;
  icon512: string;
  maskable512: string;
  apple180: string;
}

const receiptStore = new Map<string, StoredPublicReceipt>();
const storefrontStore = new Map<string, StoredStorefront>();
let onlineOrdersStore: StoredOnlineOrder[] = [];
let pwaIconStore: StoredPwaIconBundle | null = null;
let stateHydrated = false;

async function ensureHydrated(): Promise<void> {
  if (stateHydrated) return;
  stateHydrated = true;

  const receiptsData =
    (await kvGetJson<StoredPublicReceipt[]>('ayspos:receipts')) ??
    readTmpJson<StoredPublicReceipt[]>(RECEIPTS_FILE);
  if (Array.isArray(receiptsData)) {
    for (const entry of receiptsData) {
      if (entry && entry.storeSlug && entry.invoiceNumber) {
        receiptStore.set(makeReceiptKey(entry.storeSlug, entry.invoiceNumber), entry);
      }
    }
  }

  const sfData =
    (await kvGetJson<StoredStorefront[]>('ayspos:storefronts')) ??
    readTmpJson<StoredStorefront[]>(STOREFRONT_FILE);
  if (Array.isArray(sfData)) {
    for (const sf of sfData) {
      if (sf && sf.storeSlug) {
        storefrontStore.set(sanitizeOnlineSlug(sf.storeSlug), sf);
      }
    }
  }

  const ordersData =
    (await kvGetJson<StoredOnlineOrder[]>('ayspos:online_orders')) ??
    readTmpJson<StoredOnlineOrder[]>(ONLINE_ORDERS_FILE);
  if (Array.isArray(ordersData)) {
    onlineOrdersStore = ordersData;
  }

  const iconData =
    (await (async (): Promise<StoredPwaIconBundle | null> => {
      const meta = await kvGetJson<{ iconId?: string; updatedAt?: number }>('ayspos:pwa_icon:meta');
      if (meta && typeof meta.updatedAt === 'number') {
        const [icon192, icon512, maskable512, apple180] = await Promise.all([
          kvGetJson<string>('ayspos:pwa_icon:192'),
          kvGetJson<string>('ayspos:pwa_icon:512'),
          kvGetJson<string>('ayspos:pwa_icon:maskable'),
          kvGetJson<string>('ayspos:pwa_icon:apple'),
        ]);
        if (icon192 && icon512) {
          return {
            iconId: meta.iconId || 'custom',
            updatedAt: meta.updatedAt,
            icon192,
            icon512,
            maskable512: maskable512 || icon512,
            apple180: apple180 || icon192,
          };
        }
      }
      return kvGetJson<StoredPwaIconBundle>('ayspos:pwa_icon');
    })()) ?? readTmpJson<StoredPwaIconBundle>(PWA_ICON_FILE);
  if (iconData && iconData.icon192 && iconData.icon512) {
    pwaIconStore = iconData;
  }
}

async function persistReceipts(): Promise<void> {
  const items = Array.from(receiptStore.values()).slice(-5000);
  writeTmpJson(RECEIPTS_FILE, items);
  await kvSetJson('ayspos:receipts', items);
}

async function persistStorefronts(): Promise<void> {
  const items = Array.from(storefrontStore.values()).slice(-20);
  writeTmpJson(STOREFRONT_FILE, items);
  await kvSetJson('ayspos:storefronts', items);
}

async function persistOnlineOrders(): Promise<void> {
  const items = onlineOrdersStore.slice(0, 500);
  writeTmpJson(ONLINE_ORDERS_FILE, items);
  await kvSetJson('ayspos:online_orders', items);
}

async function persistPwaIcon(bundle: StoredPwaIconBundle): Promise<boolean> {
  pwaIconStore = bundle;
  writeTmpJson(PWA_ICON_FILE, bundle);
  const results = await Promise.all([
    kvSetJson('ayspos:pwa_icon:meta', { iconId: bundle.iconId, updatedAt: bundle.updatedAt }),
    kvSetJson('ayspos:pwa_icon:192', bundle.icon192),
    kvSetJson('ayspos:pwa_icon:512', bundle.icon512),
    kvSetJson('ayspos:pwa_icon:maskable', bundle.maskable512),
    kvSetJson('ayspos:pwa_icon:apple', bundle.apple180),
  ]);
  return results.every(Boolean);
}

function validateAndSanitizeReceiptBody(body: unknown): StoredPublicReceipt | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const sn = typeof raw.sn === 'string' ? raw.sn.trim().slice(0, 120) : '';
  const inv = typeof raw.inv === 'string' ? raw.inv.trim().slice(0, 64) : '';
  if (!sn || !inv) return null;

  const pm = raw.pm as StoredPublicReceipt['pm'];
  const st = raw.st as StoredPublicReceipt['st'];
  if (!VALID_PAYMENT_METHODS.includes(pm) || !VALID_TX_STATUSES.includes(st)) {
    return null;
  }

  if (!Array.isArray(raw.it) || raw.it.length > 500) return null;
  const items: PublicReceiptItemTuple[] = [];
  for (const row of raw.it) {
    if (!Array.isArray(row) || row.length < 6) return null;
    items.push([
      String(row[0] || '').slice(0, 140),
      String(row[1] || 'pcs').slice(0, 32),
      safeFinite(row[2], 1),
      safeFinite(row[3], 0),
      safeFinite(row[4], 0),
      safeFinite(row[5], 0),
    ]);
  }

  const storeSlug = toStoreSlug(
    typeof raw.storeSlug === 'string' && raw.storeSlug.trim() ? raw.storeSlug : sn
  );
  const invoiceNumber = toSafeInvoiceKey(inv);
  if (!invoiceNumber) return null;

  return {
    storeSlug,
    invoiceNumber,
    updatedAt: Date.now(),
    sn,
    sa: typeof raw.sa === 'string' ? raw.sa.slice(0, 240) : '',
    sp: typeof raw.sp === 'string' ? raw.sp.slice(0, 48) : '',
    ft: typeof raw.ft === 'string' ? raw.ft.slice(0, 240) : '',
    inv,
    dt: safeFinite(raw.dt, Date.now()),
    out: typeof raw.out === 'string' ? raw.out.slice(0, 100) : '',
    ks: typeof raw.ks === 'string' ? raw.ks.slice(0, 100) : '',
    plg: typeof raw.plg === 'string' ? raw.plg.slice(0, 100) : 'Pelanggan Umum',
    sub: safeFinite(raw.sub, 0),
    dsc: safeFinite(raw.dsc, 0),
    txp: safeFinite(raw.txp, 0),
    txa: safeFinite(raw.txa, 0),
    tot: safeFinite(raw.tot, 0),
    pm,
    pd: safeFinite(raw.pd, 0),
    ch: safeFinite(raw.ch, 0),
    st,
    ...(typeof raw.vr === 'string' && raw.vr.trim() ? { vr: raw.vr.trim().slice(0, 200) } : {}),
    ws:
      typeof raw.ws === 'string' && raw.ws.trim()
        ? sanitizeOnlineSlug(raw.ws)
        : sanitizeOnlineSlug(sn),
    wse: raw.wse !== false,
    it: items,
  };
}

const parseMapsCoordsServer = (
  rawInput: string
): { latitude: number; longitude: number } | null => {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  })();
  const valid = (lat: number, lng: number) =>
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);

  const bangMatch = decoded.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/i);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (valid(lat, lng)) return { latitude: lat, longitude: lng };
  }
  const atMatch = decoded.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (valid(lat, lng)) return { latitude: lat, longitude: lng };
  }
  const paramMatch = decoded.match(
    /(?:[?&](?:q|query|ll|destination|center|sll)=|^\s*)(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i
  );
  if (paramMatch) {
    const lat = Number(paramMatch[1]);
    const lng = Number(paramMatch[2]);
    if (valid(lat, lng)) return { latitude: lat, longitude: lng };
  }
  return null;
};

const ALLOWED_MAPS_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.google.co.id',
  'www.google.co.id',
]);

const isAllowedMapsUrl = (rawUrl: string): URL | null => {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!ALLOWED_MAPS_HOSTS.has(u.hostname.toLowerCase())) return null;
    return u;
  } catch {
    return null;
  }
};

const app = express();
app.use(express.json({ limit: '4mb' }));

// Ensure /api prefix works regardless of Vercel rewrite path forwarding
app.use((req, _res, next) => {
  if (!req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
  }
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, runtime: 'vercel-serverless', kv: HAS_KV });
});

app.post('/api/tts', async (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    res.status(400).json({ ok: false, error: 'Teks suara wajib diisi' });
    return;
  }
  const text = rawText.slice(0, 450);
  const requestedVoice = typeof body.voiceName === 'string' ? body.voiceName : 'Kore';
  const voiceName: ValidTtsVoice = VALID_TTS_VOICES.includes(requestedVoice as ValidTtsVoice)
    ? (requestedVoice as ValidTtsVoice)
    : 'Kore';
  const style =
    typeof body.style === 'string' && body.style.trim()
      ? body.style.trim().slice(0, 120)
      : 'Indonesian retail cashier announcement, warm, polite, crisp and clear';

  const ai = getGeminiTtsClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error:
        'GEMINI_API_KEY belum dikonfigurasi di Environment Variables Vercel. Pilih mode Suara Browser (Offline) di Pengaturan jika ingin tanpa API key.',
    });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => Boolean(p.inlineData?.data));
    if (!audioPart?.inlineData?.data) {
      res.status(502).json({ ok: false, error: 'Model suara AI tidak mengembalikan audio' });
      return;
    }

    res.json({
      ok: true,
      mimeType: audioPart.inlineData.mimeType || 'audio/wav',
      audioBase64: audioPart.inlineData.data,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memanggil layanan suara AI';
    res.status(500).json({ ok: false, error: msg });
  }
});

app.post('/api/receipts', async (req: Request, res: Response) => {
  await ensureHydrated();
  const clean = validateAndSanitizeReceiptBody(req.body);
  if (!clean) {
    res.status(400).json({ ok: false, error: 'Payload nota tidak valid' });
    return;
  }
  const key = makeReceiptKey(clean.storeSlug, clean.invoiceNumber);
  receiptStore.set(key, clean);
  await persistReceipts();
  res.status(201).json({
    ok: true,
    storeSlug: clean.storeSlug,
    invoiceNumber: clean.invoiceNumber,
    shortPath: `/${clean.storeSlug}/${clean.invoiceNumber}`,
  });
});

app.get('/api/receipts/:storeSlug/:invoiceNumber', async (req: Request, res: Response) => {
  await ensureHydrated();
  const rawSlug = String(req.params.storeSlug || '');
  const rawInv = String(req.params.invoiceNumber || '');
  const exactKey = makeReceiptKey(rawSlug, rawInv);
  let found = receiptStore.get(exactKey);

  if (!found) {
    const safeInvLower = toSafeInvoiceKey(rawInv).toLowerCase();
    for (const candidate of receiptStore.values()) {
      if (candidate.invoiceNumber.toLowerCase() === safeInvLower) {
        found = candidate;
        break;
      }
    }
  }

  if (!found) {
    res.status(404).json({ ok: false, error: 'Nota tidak ditemukan' });
    return;
  }

  const receiptWs = found.ws ? sanitizeOnlineSlug(found.ws) : sanitizeOnlineSlug(found.sn);
  const matchingStorefront =
    storefrontStore.get(receiptWs) ||
    Array.from(storefrontStore.values()).find(
      (sf) => sf.storeName.trim().toLowerCase() === found.sn.trim().toLowerCase()
    ) ||
    (storefrontStore.size === 1 ? Array.from(storefrontStore.values())[0] : undefined);

  res.json({
    ok: true,
    receipt: {
      ...found,
      ws: matchingStorefront ? matchingStorefront.storeSlug : receiptWs,
      wse: matchingStorefront ? matchingStorefront.onlineStoreEnabled : found.wse !== false,
    },
  });
});

app.post('/api/storefront/resolve-maps-link', async (req: Request, res: Response) => {
  const raw = (req.body || {}) as Record<string, unknown>;
  const inputUrl = typeof raw.url === 'string' ? raw.url.trim().slice(0, 1000) : '';
  const parsedInitial = isAllowedMapsUrl(inputUrl);
  if (!parsedInitial) {
    res.status(400).json({
      ok: false,
      error: 'Gunakan link Google Maps yang valid (mis. maps.app.goo.gl atau google.com/maps).',
    });
    return;
  }

  const directCoords = parseMapsCoordsServer(parsedInitial.toString());
  if (directCoords) {
    res.json({
      ok: true,
      resolvedUrl: parsedInitial.toString(),
      latitude: directCoords.latitude,
      longitude: directCoords.longitude,
    });
    return;
  }

  try {
    let currentUrl = parsedInitial.toString();
    for (let hop = 0; hop < 4; hop += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'AysPOS-MapsResolver/1.0' },
      }).finally(() => clearTimeout(timeout));

      const loc = resp.headers.get('location');
      if (resp.status >= 300 && resp.status < 400 && loc) {
        const nextParsed = isAllowedMapsUrl(new URL(loc, currentUrl).toString());
        if (!nextParsed) break;
        currentUrl = nextParsed.toString();
        const coords = parseMapsCoordsServer(currentUrl);
        if (coords) {
          res.json({
            ok: true,
            resolvedUrl: currentUrl,
            latitude: coords.latitude,
            longitude: coords.longitude,
          });
          return;
        }
        continue;
      }
      break;
    }

    const finalCoords = parseMapsCoordsServer(currentUrl);
    res.json({
      ok: true,
      resolvedUrl: currentUrl,
      ...(finalCoords
        ? { latitude: finalCoords.latitude, longitude: finalCoords.longitude }
        : {}),
    });
  } catch {
    res.json({
      ok: true,
      resolvedUrl: parsedInitial.toString(),
    });
  }
});

app.post('/api/storefront/sync', async (req: Request, res: Response) => {
  await ensureHydrated();
  const raw = (req.body || {}) as Record<string, unknown>;
  const slug = sanitizeOnlineSlug(raw.storeSlug || raw.storeName);
  const prevSlug =
    typeof raw.previousSlug === 'string' && raw.previousSlug.trim()
      ? sanitizeOnlineSlug(raw.previousSlug)
      : '';
  const humanSave = raw.humanSave === true;

  const existing =
    storefrontStore.get(slug) ||
    (prevSlug ? storefrontStore.get(prevSlug) : undefined) ||
    (storefrontStore.size === 1 ? Array.from(storefrontStore.values())[0] : undefined);

  const isLockedByHuman = Boolean(existing && existing.onlineStoreSavedAt) && !humanSave;

  const themeRaw = String(raw.onlineStoreTheme || 'EMERALD_EDITORIAL');
  const onlineStoreTheme = VALID_ONLINE_THEMES.includes(
    themeRaw as (typeof VALID_ONLINE_THEMES)[number]
  )
    ? (themeRaw as (typeof VALID_ONLINE_THEMES)[number])
    : 'EMERALD_EDITORIAL';

  const products = Array.isArray(raw.products)
    ? raw.products.slice(0, 1000).map((p) => {
        const item = (p || {}) as Record<string, unknown>;
        return {
          ...item,
          costPrice: 0,
        };
      })
    : [];

  const paymentAccounts: StoredPaymentAccount[] = Array.isArray(raw.paymentAccounts)
    ? raw.paymentAccounts
        .slice(0, 30)
        .filter((acc): acc is Record<string, unknown> => Boolean(acc && typeof acc === 'object'))
        .map((acc, idx): StoredPaymentAccount => ({
          id: typeof acc.id === 'string' && acc.id.trim() ? acc.id.slice(0, 48) : `pay-${idx}`,
          type: acc.type === 'EWALLET' ? 'EWALLET' : 'BANK',
          providerName: String(acc.providerName || '').trim().slice(0, 60),
          accountNumber: String(acc.accountNumber || '').trim().slice(0, 60),
          accountHolder: String(acc.accountHolder || '').trim().slice(0, 100),
          isActive: acc.isActive !== false,
        }))
        .filter((acc) => acc.providerName && acc.accountNumber)
    : [];

  const incomingMapsUrl =
    typeof raw.onlineStoreMapsUrl === 'string' && /^https?:\/\//i.test(raw.onlineStoreMapsUrl.trim())
      ? raw.onlineStoreMapsUrl.trim().slice(0, 1000)
      : undefined;
  const incomingLat =
    typeof raw.onlineStoreLatitude === 'number' &&
    Number.isFinite(raw.onlineStoreLatitude) &&
    raw.onlineStoreLatitude >= -90 &&
    raw.onlineStoreLatitude <= 90
      ? raw.onlineStoreLatitude
      : undefined;
  const incomingLng =
    typeof raw.onlineStoreLongitude === 'number' &&
    Number.isFinite(raw.onlineStoreLongitude) &&
    raw.onlineStoreLongitude >= -180 &&
    raw.onlineStoreLongitude <= 180
      ? raw.onlineStoreLongitude
      : undefined;

  const incomingOperatingHours = sanitizeServerOperatingHours(raw.onlineStoreOperatingHours);
  const targetSlug = isLockedByHuman && existing ? existing.storeSlug : slug;

  const snapshot: StoredStorefront = {
    storeSlug: targetSlug,
    onlineStoreEnabled:
      isLockedByHuman && existing ? existing.onlineStoreEnabled : raw.onlineStoreEnabled !== false,
    storeName: typeof raw.storeName === 'string' ? raw.storeName.slice(0, 120) : 'Toko AysPOS',
    storeAddress: typeof raw.storeAddress === 'string' ? raw.storeAddress.slice(0, 240) : '',
    storePhone: typeof raw.storePhone === 'string' ? raw.storePhone.slice(0, 48) : '',
    ...(typeof raw.logoUrl === 'string' && raw.logoUrl.startsWith('data:image/')
      ? { logoUrl: raw.logoUrl.slice(0, 800_000) }
      : existing?.logoUrl
      ? { logoUrl: existing.logoUrl }
      : {}),
    ...(typeof raw.qrisImageUrl === 'string' && raw.qrisImageUrl.startsWith('data:image/')
      ? { qrisImageUrl: raw.qrisImageUrl.slice(0, 800_000) }
      : existing?.qrisImageUrl
      ? { qrisImageUrl: existing.qrisImageUrl }
      : {}),
    paymentAccounts,
    onlineStoreWhatsapp:
      isLockedByHuman && existing
        ? existing.onlineStoreWhatsapp
        : typeof raw.onlineStoreWhatsapp === 'string'
        ? raw.onlineStoreWhatsapp.slice(0, 32)
        : '',
    onlineStoreTitle:
      isLockedByHuman && existing
        ? existing.onlineStoreTitle
        : typeof raw.onlineStoreTitle === 'string'
        ? raw.onlineStoreTitle.slice(0, 160)
        : 'Belanja Online',
    onlineStoreDescription:
      isLockedByHuman && existing
        ? existing.onlineStoreDescription
        : typeof raw.onlineStoreDescription === 'string'
        ? raw.onlineStoreDescription.slice(0, 400)
        : '',
    ...(isLockedByHuman && existing
      ? existing.onlineStoreBannerUrl
        ? { onlineStoreBannerUrl: existing.onlineStoreBannerUrl }
        : {}
      : typeof raw.onlineStoreBannerUrl === 'string' &&
        raw.onlineStoreBannerUrl.startsWith('data:image/')
      ? { onlineStoreBannerUrl: raw.onlineStoreBannerUrl.slice(0, 1_500_000) }
      : {}),
    onlineStoreTheme: isLockedByHuman && existing ? existing.onlineStoreTheme : onlineStoreTheme,
    onlineStoreShowStock:
      isLockedByHuman && existing
        ? existing.onlineStoreShowStock
        : raw.onlineStoreShowStock !== false,
    ...(isLockedByHuman && existing
      ? {
          ...(existing.onlineStoreMapsUrl ? { onlineStoreMapsUrl: existing.onlineStoreMapsUrl } : {}),
          ...(typeof existing.onlineStoreLatitude === 'number'
            ? { onlineStoreLatitude: existing.onlineStoreLatitude }
            : {}),
          ...(typeof existing.onlineStoreLongitude === 'number'
            ? { onlineStoreLongitude: existing.onlineStoreLongitude }
            : {}),
          onlineStoreOperatingHours: sanitizeServerOperatingHours(
            existing.onlineStoreOperatingHours
          ),
          onlineStoreSavedAt: existing.onlineStoreSavedAt,
        }
      : {
          ...(incomingMapsUrl ? { onlineStoreMapsUrl: incomingMapsUrl } : {}),
          ...(typeof incomingLat === 'number' ? { onlineStoreLatitude: incomingLat } : {}),
          ...(typeof incomingLng === 'number' ? { onlineStoreLongitude: incomingLng } : {}),
          onlineStoreOperatingHours: incomingOperatingHours,
          ...(humanSave
            ? { onlineStoreSavedAt: Date.now() }
            : typeof raw.onlineStoreSavedAt === 'number' && Number.isFinite(raw.onlineStoreSavedAt)
            ? { onlineStoreSavedAt: raw.onlineStoreSavedAt }
            : existing?.onlineStoreSavedAt
            ? { onlineStoreSavedAt: existing.onlineStoreSavedAt }
            : {}),
        }),
    products,
    updatedAt: Date.now(),
  };

  if (!isLockedByHuman && prevSlug && prevSlug !== targetSlug) {
    storefrontStore.delete(prevSlug);
  }
  storefrontStore.set(targetSlug, snapshot);
  await persistStorefronts();

  res.json({ ok: true, storeSlug: targetSlug, lockedByHuman: isLockedByHuman });
});

async function resolveStorefrontForSlug(slug: string): Promise<StoredStorefront> {
  await ensureHydrated();
  const exact = storefrontStore.get(slug);
  if (exact) return exact;
  if (storefrontStore.size > 0) {
    const latest = Array.from(storefrontStore.values()).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (latest) return latest;
  }
  const created = createDefaultServerStorefront(slug);
  storefrontStore.set(created.storeSlug, created);
  await persistStorefronts();
  return created;
}

app.get('/api/storefront/:slug', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  const slug = sanitizeOnlineSlug(req.params.slug);
  const found = await resolveStorefrontForSlug(slug);
  res.json({ ok: true, storefront: found });
});

app.post('/api/storefront/:slug/orders', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  const slug = sanitizeOnlineSlug(req.params.slug);
  const storefront = await resolveStorefrontForSlug(slug);
  if (!storefront.onlineStoreEnabled) {
    res.status(403).json({ ok: false, error: 'Toko online sedang dinonaktifkan oleh pemilik' });
    return;
  }

  const raw = (req.body || {}) as Record<string, unknown>;
  const customerName = typeof raw.customerName === 'string' ? raw.customerName.trim().slice(0, 100) : '';
  const customerWhatsapp =
    typeof raw.customerWhatsapp === 'string' ? raw.customerWhatsapp.trim().slice(0, 40) : '';
  const storeLocFallback = storefront?.storeAddress
    ? `Ambil di Toko (${storefront.storeAddress})`
    : 'Ambil di Lokasi Toko';
  const customerAddress =
    typeof raw.customerAddress === 'string' && raw.customerAddress.trim()
      ? raw.customerAddress.trim().slice(0, 300)
      : storeLocFallback;
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 240) : '';
  const payMethodRaw = String(raw.paymentMethod || 'TUNAI');
  const paymentMethod: StoredOnlineOrder['paymentMethod'] =
    payMethodRaw === 'QRIS' || payMethodRaw === 'TRANSFER' ? payMethodRaw : 'TUNAI';
  const paymentAccountLabel =
    typeof raw.paymentAccountLabel === 'string' ? raw.paymentAccountLabel.trim().slice(0, 140) : '';
  const paymentProofUrl =
    typeof raw.paymentProofUrl === 'string' && raw.paymentProofUrl.startsWith('data:image/')
      ? raw.paymentProofUrl.slice(0, 1_800_000)
      : '';

  if (paymentMethod !== 'TUNAI' && !paymentProofUrl) {
    res.status(400).json({
      ok: false,
      error: 'Bukti pembayaran wajib diupload untuk metode QRIS atau Bank / E-Wallet',
    });
    return;
  }

  if (!customerName || !customerWhatsapp) {
    res.status(400).json({ ok: false, error: 'Nama dan nomor WhatsApp pemesan wajib diisi' });
    return;
  }

  if (!Array.isArray(raw.items) || raw.items.length === 0 || raw.items.length > 200) {
    res.status(400).json({ ok: false, error: 'Daftar produk pesanan kosong atau tidak valid' });
    return;
  }

  const items: StoredOnlineOrder['items'] = [];
  for (const row of raw.items) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const qty = Math.max(1, Math.round(safeFinite(r.quantity, 1)));
    const unitPrice = Math.max(0, Math.round(safeFinite(r.unitPrice, 0)));
    const unitMultiplier = Math.max(1, safeFinite(r.unitMultiplier, 1));
    items.push({
      productId: String(r.productId || '').slice(0, 64),
      productName: String(r.productName || 'Produk').slice(0, 140),
      sku: String(r.sku || '').slice(0, 64),
      unitName: String(r.unitName || 'pcs').slice(0, 32),
      unitMultiplier,
      quantity: qty,
      unitPrice,
      subtotal: qty * unitPrice,
    });
  }

  if (items.length === 0) {
    res.status(400).json({ ok: false, error: 'Pesanan minimal memiliki 1 produk valid' });
    return;
  }

  const totalAmount = items.reduce((s, it) => s + it.subtotal, 0);
  const now = Date.now();
  const d = new Date(now);
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const seq = String((onlineOrdersStore.length % 9000) + 1000);
  const order: StoredOnlineOrder = {
    id: `web-${now}-${Math.floor(Math.random() * 1000)}`,
    orderNumber: `WEB-${ymd}-${seq}`,
    storeSlug: storefront.storeSlug || slug,
    customerName,
    customerWhatsapp,
    customerAddress,
    ...(notes ? { notes } : {}),
    paymentMethod,
    ...(paymentAccountLabel ? { paymentAccountLabel } : {}),
    ...(paymentProofUrl ? { paymentProofUrl } : {}),
    items,
    totalAmount,
    status: 'NEW',
    createdAt: now,
  };

  onlineOrdersStore = [order, ...onlineOrdersStore].slice(0, 500);
  await persistOnlineOrders();
  res.status(201).json({ ok: true, order });
});

app.get('/api/storefront/:slug/orders', async (req: Request, res: Response) => {
  const slug = sanitizeOnlineSlug(req.params.slug);
  const resolved = await resolveStorefrontForSlug(slug);
  const list = onlineOrdersStore
    .filter((o) => o.storeSlug === slug || o.storeSlug === resolved.storeSlug)
    .slice(0, 100);
  res.json({ ok: true, orders: list });
});

app.get('/api/storefront/:slug/orders/:orderId/proof', async (req: Request, res: Response) => {
  await ensureHydrated();
  const orderId = String(req.params.orderId || '');
  const found = onlineOrdersStore.find((o) => o.id === orderId);
  if (!found || !found.paymentProofUrl) {
    res.status(404).send('Bukti pembayaran tidak ditemukan');
    return;
  }
  const match = found.paymentProofUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    res.status(400).send('Format bukti pembayaran tidak valid');
    return;
  }
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(buffer);
});

app.patch('/api/storefront/:slug/orders/:orderId', async (req: Request, res: Response) => {
  const slug = sanitizeOnlineSlug(req.params.slug);
  const resolved = await resolveStorefrontForSlug(slug);
  const orderId = String(req.params.orderId || '');
  const raw = (req.body || {}) as Record<string, unknown>;
  const status = raw.status === 'CANCELLED' ? 'CANCELLED' : 'PROCESSED';
  const posInvoiceNumber =
    typeof raw.posInvoiceNumber === 'string' ? raw.posInvoiceNumber.slice(0, 64) : undefined;

  let updated: StoredOnlineOrder | null = null;
  onlineOrdersStore = onlineOrdersStore.map((o) => {
    if (o.id !== orderId || (o.storeSlug !== slug && o.storeSlug !== resolved.storeSlug)) {
      return o;
    }
    updated = {
      ...o,
      status,
      processedAt: Date.now(),
      ...(posInvoiceNumber ? { posInvoiceNumber } : {}),
    };
    return updated;
  });

  if (!updated) {
    res.status(404).json({ ok: false, error: 'Pesanan online tidak ditemukan' });
    return;
  }

  await persistOnlineOrders();
  res.json({ ok: true, order: updated });
});

app.post('/api/pwa-icon', async (req: Request, res: Response) => {
  await ensureHydrated();
  const raw = (req.body || {}) as Record<string, unknown>;
  const isValidPngDataUrl = (val: unknown): val is string =>
    typeof val === 'string' &&
    val.length <= 2_000_000 &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(val);

  if (
    !isValidPngDataUrl(raw.icon192) ||
    !isValidPngDataUrl(raw.icon512) ||
    !isValidPngDataUrl(raw.maskable512) ||
    !isValidPngDataUrl(raw.apple180)
  ) {
    res.status(400).json({ ok: false, error: 'Format PNG ikon tidak valid' });
    return;
  }

  const version = Date.now();
  const iconId = typeof raw.iconId === 'string' ? raw.iconId.slice(0, 64) : 'custom';
  const kvSaved = await persistPwaIcon({
    iconId,
    updatedAt: version,
    icon192: raw.icon192,
    icon512: raw.icon512,
    maskable512: raw.maskable512,
    apple180: raw.apple180,
  });

  res.json({ ok: true, serverless: true, version, kvSaved });
});

app.get('/api/pwa-icon/meta', async (_req: Request, res: Response) => {
  await ensureHydrated();
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({
    ok: true,
    iconId: pwaIconStore?.iconId || null,
    version: pwaIconStore?.updatedAt || null,
    kv: HAS_KV,
  });
});

app.get('/api/pwa-icon/:variant', async (req: Request, res: Response) => {
  await ensureHydrated();
  const variant = String(req.params.variant || '').trim();
  const allowedStatic: Record<string, keyof StoredPwaIconBundle> = {
    'pwa-192x192.png': 'icon192',
    'pwa-512x512.png': 'icon512',
    'pwa-maskable-512x512.png': 'maskable512',
    'apple-touch-icon.png': 'apple180',
  };
  const field = allowedStatic[variant];
  if (!field) {
    res.status(404).send('Not found');
    return;
  }
  const dataUrl = pwaIconStore ? pwaIconStore[field] : null;
  if (typeof dataUrl !== 'string') {
    res.redirect(302, `/${variant}`);
    return;
  }
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.redirect(302, `/${variant}`);
    return;
  }
  const buf = Buffer.from(match[1], 'base64');
  res.setHeader('Content-Type', 'image/png');
  res.setHeader(
    'Cache-Control',
    req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache, no-store, must-revalidate'
  );
  res.send(buf);
});

app.get('/api/manifest.webmanifest', async (_req: Request, res: Response) => {
  await ensureHydrated();
  const v = pwaIconStore?.updatedAt;
  const icon192Url = v ? `/api/pwa-icon/pwa-192x192.png?v=${v}` : '/pwa-192x192.png';
  const icon512Url = v ? `/api/pwa-icon/pwa-512x512.png?v=${v}` : '/pwa-512x512.png';
  const maskable512Url = v
    ? `/api/pwa-icon/pwa-maskable-512x512.png?v=${v}`
    : '/pwa-maskable-512x512.png';

  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({
    id: '/',
    name: 'AysPOS — Aplikasi Kasir POS & Toko Online',
    short_name: 'AysPOS',
    description:
      'Aplikasi Kasir POS lengkap dengan manajemen stok, cetak struk thermal, absensi, dan toko online.',
    theme_color: '#0f766e',
    background_color: '#f8fafc',
    display: 'standalone',
    orientation: 'any',
    start_url: '/',
    scope: '/',
    lang: 'id',
    icons: [
      {
        src: icon192Url,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: icon512Url,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: maskable512Url,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  });
});

// =============================================================================
// MULTI-EMAIL GOOGLE WORKSPACE SYNC & ROOM PASSWORD AUTH (UPSTASH KV + TMP)
// =============================================================================

interface StoredRoomAllowedEmail {
  email: string;
  role: 'PEMILIK' | 'ADMIN';
  userId?: string;
  label?: string;
  addedAt: number;
}

interface StoredRoomMeta {
  roomCode: string;
  ownerEmail: string;
  allowedEmails: StoredRoomAllowedEmail[];
  passwordHash: string;
  tokenSecret: string;
  authVersion: number;
  enabled: boolean;
  revision: number;
  updatedAt: number;
  updatedByEmail: string;
}

interface StoredRoomStateBlob {
  revision: number;
  updatedAt: number;
  updatedByEmail: string;
  rootState: Record<string, unknown>;
}

const ROOM_INDEX_KV_KEY = 'ayspos:room_index';
const ROOM_INDEX_TMP_FILE = path.resolve(DATA_DIR, 'room_index.json');
const roomMetaMemory = new Map<string, StoredRoomMeta>();
const roomStateMemory = new Map<string, StoredRoomStateBlob>();

function sanitizeRoomCodeServer(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'toko-ayspos';
}

function normalizeEmailServer(raw: unknown): string {
  return String(raw || '').trim().toLowerCase().slice(0, 120);
}

function isValidEmailServer(raw: unknown): boolean {
  const email = normalizeEmailServer(raw);
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
}

function hashRoomPasswordServer(rawPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(rawPassword, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyRoomPasswordServer(rawPassword: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = parts[1];
    const expectedHex = parts[2];
    const derived = crypto.scryptSync(rawPassword, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signRoomTokenServer(meta: StoredRoomMeta, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      r: meta.roomCode,
      e: normalizeEmailServer(email),
      v: meta.authVersion,
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', meta.tokenSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function getEmailAccessForRoom(
  meta: StoredRoomMeta,
  email: string
): { role: 'PEMILIK' | 'ADMIN'; userId?: string } | null {
  const norm = normalizeEmailServer(email);
  if (!norm) return null;
  if (norm === normalizeEmailServer(meta.ownerEmail)) {
    return { role: 'PEMILIK' };
  }
  const entry = meta.allowedEmails.find((e) => normalizeEmailServer(e.email) === norm);
  if (!entry) return null;
  // Role PEMILIK is strictly reserved for the primary ownerEmail (Developer); invited emails are always ADMIN.
  return {
    role: 'ADMIN',
    ...(entry.userId ? { userId: entry.userId } : {}),
  };
}

function isEmailAuthorizedForRoom(meta: StoredRoomMeta, email: string): boolean {
  return getEmailAccessForRoom(meta, email) !== null;
}

function verifyRoomBearerTokenServer(
  meta: StoredRoomMeta,
  authHeader: string | undefined
): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', meta.tokenSecret)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      r?: string;
      e?: string;
      v?: number;
      exp?: number;
    };
    if (
      parsed.r !== meta.roomCode ||
      parsed.v !== meta.authVersion ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now() ||
      typeof parsed.e !== 'string'
    ) {
      return null;
    }
    if (!isEmailAuthorizedForRoom(meta, parsed.e)) {
      return null;
    }
    return normalizeEmailServer(parsed.e);
  } catch {
    return null;
  }
}

function toSafePublicRoomMeta(meta: StoredRoomMeta) {
  const ownerNorm = normalizeEmailServer(meta.ownerEmail);
  return {
    roomCode: meta.roomCode,
    ownerEmail: meta.ownerEmail,
    allowedEmails: meta.allowedEmails.map((entry) => ({
      email: entry.email,
      role:
        normalizeEmailServer(entry.email) === ownerNorm
          ? ('PEMILIK' as const)
          : ('ADMIN' as const),
      ...(entry.userId ? { userId: entry.userId } : {}),
      ...(entry.label ? { label: entry.label } : {}),
      addedAt: entry.addedAt,
    })),
    enabled: meta.enabled,
    revision: meta.revision,
    updatedAt: meta.updatedAt,
    updatedByEmail: meta.updatedByEmail,
  };
}

function getRoomTmpMetaFile(roomCode: string): string {
  const target = path.resolve(DATA_DIR, `room_meta_${roomCode}.json`);
  if (!target.startsWith(DATA_DIR + path.sep)) throw new Error('Invalid room path');
  return target;
}

function getRoomTmpStateFile(roomCode: string): string {
  const target = path.resolve(DATA_DIR, `room_state_${roomCode}.json`);
  if (!target.startsWith(DATA_DIR + path.sep)) throw new Error('Invalid room state path');
  return target;
}

async function loadRoomIndexServer(): Promise<string[]> {
  if (HAS_KV) {
    const fromKv = await kvGetJson<string[]>(ROOM_INDEX_KV_KEY);
    if (Array.isArray(fromKv)) return fromKv;
  }
  const fromTmp = readTmpJson<string[]>(ROOM_INDEX_TMP_FILE);
  if (Array.isArray(fromTmp)) return fromTmp;
  return Array.from(roomMetaMemory.values())
    .filter((m) => m.enabled)
    .map((m) => m.roomCode);
}

async function saveRoomIndexServer(codes: string[]): Promise<void> {
  const unique = Array.from(new Set(codes.map((c) => sanitizeRoomCodeServer(c))));
  writeTmpJson(ROOM_INDEX_TMP_FILE, unique);
  await kvSetJson(ROOM_INDEX_KV_KEY, unique);
}

async function loadRoomMetaServer(roomCode: string): Promise<StoredRoomMeta | null> {
  const code = sanitizeRoomCodeServer(roomCode);
  if (HAS_KV) {
    const fromKv = await kvGetJson<StoredRoomMeta>(`ayspos:room:${code}:meta`);
    if (fromKv && fromKv.roomCode === code) {
      roomMetaMemory.set(code, fromKv);
      return fromKv;
    }
  }
  const mem = roomMetaMemory.get(code);
  if (mem) return mem;
  const fromTmp = readTmpJson<StoredRoomMeta>(getRoomTmpMetaFile(code));
  if (fromTmp && fromTmp.roomCode === code) {
    roomMetaMemory.set(code, fromTmp);
    return fromTmp;
  }
  return null;
}

async function saveRoomMetaServer(meta: StoredRoomMeta): Promise<boolean> {
  roomMetaMemory.set(meta.roomCode, meta);
  writeTmpJson(getRoomTmpMetaFile(meta.roomCode), meta);
  const kvSaved = await kvSetJson(`ayspos:room:${meta.roomCode}:meta`, meta);
  const currentIndex = await loadRoomIndexServer();
  const nextIndex = meta.enabled
    ? Array.from(new Set([...currentIndex, meta.roomCode]))
    : currentIndex.filter((c) => c !== meta.roomCode);
  await saveRoomIndexServer(nextIndex);
  return kvSaved;
}

async function loadRoomStateServer(roomCode: string): Promise<StoredRoomStateBlob | null> {
  const code = sanitizeRoomCodeServer(roomCode);
  if (HAS_KV) {
    const fromKv = await kvGetJson<StoredRoomStateBlob>(`ayspos:room:${code}:state`);
    if (fromKv && fromKv.rootState) {
      roomStateMemory.set(code, fromKv);
      return fromKv;
    }
  }
  const mem = roomStateMemory.get(code);
  if (mem) return mem;
  const fromTmp = readTmpJson<StoredRoomStateBlob>(getRoomTmpStateFile(code));
  if (fromTmp && fromTmp.rootState) {
    roomStateMemory.set(code, fromTmp);
    return fromTmp;
  }
  return null;
}

async function saveRoomStateServer(roomCode: string, blob: StoredRoomStateBlob): Promise<boolean> {
  const code = sanitizeRoomCodeServer(roomCode);
  roomStateMemory.set(code, blob);
  writeTmpJson(getRoomTmpStateFile(code), blob);
  return kvSetJson(`ayspos:room:${code}:state`, blob);
}

app.get('/api/room-sync/status', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const activeRooms = await loadRoomIndexServer();
  res.json({
    ok: true,
    kv: HAS_KV,
    requireRoomLock: activeRooms.length > 0,
  });
});

app.post('/api/room-sync/setup', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const raw = (req.body || {}) as Record<string, unknown>;
  const roomCode = sanitizeRoomCodeServer(raw.roomCode);
  const ownerEmail = normalizeEmailServer(raw.ownerEmail);
  const roomPassword = typeof raw.roomPassword === 'string' ? raw.roomPassword.trim() : '';
  const currentRoomPassword =
    typeof raw.currentRoomPassword === 'string' ? raw.currentRoomPassword.trim() : '';
  const enabled = raw.enabled !== false;

  if (!isValidEmailServer(ownerEmail)) {
    res.status(400).json({ ok: false, error: 'Masukkan email Google Pemilik/Admin yang valid.' });
    return;
  }

  const existing = await loadRoomMetaServer(roomCode);
  const now = Date.now();

  let actorEmail = ownerEmail;
  if (!existing) {
    if (roomPassword.length < 6) {
      res.status(400).json({
        ok: false,
        error: 'Sandi khusus room minimal 6 karakter saat membuat room baru.',
      });
      return;
    }
  } else {
    const verifiedEmail = verifyRoomBearerTokenServer(existing, req.headers.authorization);
    const verifiedAccess = verifiedEmail ? getEmailAccessForRoom(existing, verifiedEmail) : null;
    const bearerIsOwner =
      verifiedEmail !== null &&
      verifiedEmail === normalizeEmailServer(existing.ownerEmail) &&
      verifiedAccess?.role === 'PEMILIK';
    const passwordMatches =
      currentRoomPassword.length > 0 &&
      verifyRoomPasswordServer(currentRoomPassword, existing.passwordHash);
    if (!bearerIsOwner && !passwordMatches) {
      res.status(403).json({
        ok: false,
        error:
          'Room ini sudah terdaftar. Hanya Email Pemilik Utama (Developer) atau pemegang sandi room saat ini yang boleh mengubahnya.',
      });
      return;
    }
    if (verifiedEmail) {
      actorEmail = verifiedEmail;
    }
  }

  if (roomPassword && roomPassword.length < 6) {
    res.status(400).json({ ok: false, error: 'Sandi khusus room baru minimal 6 karakter.' });
    return;
  }

  const rawAllowed = Array.isArray(raw.allowedEmails) ? raw.allowedEmails : [];
  const dedupedMap = new Map<string, StoredRoomAllowedEmail>();
  dedupedMap.set(ownerEmail, {
    email: ownerEmail,
    role: 'PEMILIK',
    label: 'Pemilik Utama (Developer)',
    addedAt: now,
  });
  for (const item of rawAllowed.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const em = normalizeEmailServer(obj.email);
    if (!isValidEmailServer(em) || em === ownerEmail) continue;
    const prevEntry = existing?.allowedEmails.find((e) => normalizeEmailServer(e.email) === em);
    // Role PEMILIK is reserved exclusively for ownerEmail (Developer); additional emails are strictly ADMIN.
    const assignedRole: 'ADMIN' = 'ADMIN';
    const userId =
      typeof obj.userId === 'string' && obj.userId.trim()
        ? obj.userId.trim().slice(0, 64)
        : undefined;
    dedupedMap.set(em, {
      email: em,
      role: assignedRole,
      ...(userId ? { userId } : {}),
      ...(typeof obj.label === 'string' && obj.label.trim()
        ? { label: obj.label.trim().slice(0, 40) }
        : prevEntry?.label
        ? { label: prevEntry.label }
        : {}),
      addedAt: prevEntry?.addedAt || now,
    });
  }
  const nextAllowed = Array.from(dedupedMap.values());

  const accessChangedAnyEmail = existing
    ? existing.allowedEmails.some((oldEntry) => {
        const oldNorm = normalizeEmailServer(oldEntry.email);
        const nextEntry = nextAllowed.find((n) => n.email === oldNorm);
        if (!nextEntry) return true;
        const oldRole =
          oldNorm === normalizeEmailServer(existing.ownerEmail) ? 'PEMILIK' : oldEntry.role;
        return nextEntry.role !== oldRole || (nextEntry.userId || '') !== (oldEntry.userId || '');
      })
    : false;
  const shouldRotateAuthVersion = Boolean(roomPassword) || accessChangedAnyEmail || !enabled;

  const candidateState =
    raw.rootState &&
    typeof raw.rootState === 'object' &&
    !Array.isArray(raw.rootState) &&
    (raw.rootState as Record<string, unknown>).storesById
      ? (raw.rootState as Record<string, unknown>)
      : null;

  if (candidateState && JSON.stringify(candidateState).length > 920_000) {
    res.status(413).json({
      ok: false,
      error: 'Ukuran data workspace terlalu besar untuk disinkronkan (>900 KB).',
    });
    return;
  }

  const nextRevision = existing
    ? candidateState
      ? existing.revision + 1
      : existing.revision
    : 1;

  const nextMeta: StoredRoomMeta = {
    roomCode,
    ownerEmail,
    allowedEmails: nextAllowed,
    passwordHash: roomPassword
      ? hashRoomPasswordServer(roomPassword)
      : existing!.passwordHash,
    tokenSecret: existing?.tokenSecret || crypto.randomBytes(32).toString('hex'),
    authVersion: existing
      ? shouldRotateAuthVersion
        ? existing.authVersion + 1
        : existing.authVersion
      : 1,
    enabled,
    revision: nextRevision,
    updatedAt: now,
    updatedByEmail: actorEmail,
  };

  if (candidateState) {
    await saveRoomStateServer(roomCode, {
      revision: nextRevision,
      updatedAt: now,
      updatedByEmail: actorEmail,
      rootState: candidateState,
    });
  }

  const kvSaved = await saveRoomMetaServer(nextMeta);
  const token = signRoomTokenServer(nextMeta, actorEmail);

  res.json({
    ok: true,
    token,
    meta: toSafePublicRoomMeta(nextMeta),
    kvSaved,
  });
});

app.post('/api/room-sync/:roomCode/unlock', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const roomCode = sanitizeRoomCodeServer(req.params.roomCode);
  const raw = (req.body || {}) as Record<string, unknown>;
  const email = normalizeEmailServer(raw.email);
  const roomPassword = typeof raw.roomPassword === 'string' ? raw.roomPassword.trim() : '';

  if (!isValidEmailServer(email) || !roomPassword) {
    res.status(400).json({ ok: false, error: 'Email Google dan Sandi Room wajib diisi.' });
    return;
  }

  const meta = await loadRoomMetaServer(roomCode);
  if (!meta) {
    res.status(404).json({
      ok: false,
      notFound: true,
      error: `Room "${roomCode}" tidak ditemukan di server.`,
    });
    return;
  }

  if (!meta.enabled) {
    res.status(403).json({
      ok: false,
      error: 'Sinkronisasi Room sedang dinonaktifkan oleh Pemilik/Admin.',
    });
    return;
  }

  const access = getEmailAccessForRoom(meta, email);
  if (!access) {
    res.status(403).json({
      ok: false,
      error: `Email ${email} belum didaftarkan di room ini. Hubungi Pemilik / Admin.`,
    });
    return;
  }

  if (!verifyRoomPasswordServer(roomPassword, meta.passwordHash)) {
    res.status(401).json({
      ok: false,
      error: 'Sandi khusus room salah. Minta sandi terbaru dari Pemilik / Admin.',
    });
    return;
  }

  const token = signRoomTokenServer(meta, email);
  const stateBlob = await loadRoomStateServer(roomCode);
  res.json({
    ok: true,
    token,
    assignedRole: access.role,
    ...(access.userId ? { assignedUserId: access.userId } : {}),
    meta: toSafePublicRoomMeta(meta),
    rootState: stateBlob?.rootState || null,
  });
});

app.get('/api/room-sync/:roomCode', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const roomCode = sanitizeRoomCodeServer(req.params.roomCode);
  const meta = await loadRoomMetaServer(roomCode);
  if (!meta) {
    res.status(404).json({ ok: false, error: 'Room tidak ditemukan' });
    return;
  }

  const verifiedEmail = verifyRoomBearerTokenServer(meta, req.headers.authorization);
  if (!verifiedEmail || !meta.enabled) {
    res.status(401).json({ ok: false, error: 'Sesi room tidak valid atau akses telah dicabut' });
    return;
  }

  const sinceRaw = req.query.sinceRevision;
  const sinceRevision = typeof sinceRaw === 'string' ? Number(sinceRaw) : NaN;
  if (Number.isFinite(sinceRevision) && sinceRevision >= meta.revision) {
    res.json({
      ok: true,
      changed: false,
      meta: toSafePublicRoomMeta(meta),
    });
    return;
  }

  const stateBlob = await loadRoomStateServer(roomCode);
  res.json({
    ok: true,
    changed: true,
    meta: toSafePublicRoomMeta(meta),
    rootState: stateBlob?.rootState || null,
  });
});

app.post('/api/room-sync/:roomCode/push', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const roomCode = sanitizeRoomCodeServer(req.params.roomCode);
  const meta = await loadRoomMetaServer(roomCode);
  if (!meta) {
    res.status(404).json({ ok: false, error: 'Room tidak ditemukan' });
    return;
  }

  const verifiedEmail = verifyRoomBearerTokenServer(meta, req.headers.authorization);
  if (!verifiedEmail || !meta.enabled) {
    res.status(401).json({ ok: false, error: 'Sesi room tidak valid atau akses telah dicabut' });
    return;
  }

  const raw = (req.body || {}) as Record<string, unknown>;
  const rootState = raw.rootState;
  if (
    !rootState ||
    typeof rootState !== 'object' ||
    Array.isArray(rootState) ||
    !(rootState as Record<string, unknown>).storesById
  ) {
    res.status(400).json({ ok: false, error: 'Format data workspace tidak valid' });
    return;
  }

  if (JSON.stringify(rootState).length > 920_000) {
    res.status(413).json({
      ok: false,
      error: 'Ukuran data workspace terlalu besar (>900 KB).',
    });
    return;
  }

  const baseRevision = typeof raw.baseRevision === 'number' ? raw.baseRevision : 0;
  if (baseRevision < meta.revision) {
    const latestBlob = await loadRoomStateServer(roomCode);
    res.status(409).json({
      ok: false,
      conflict: true,
      meta: toSafePublicRoomMeta(meta),
      latestState: latestBlob?.rootState || null,
    });
    return;
  }

  const now = Date.now();
  const nextRevision = meta.revision + 1;
  const nextMeta: StoredRoomMeta = {
    ...meta,
    revision: nextRevision,
    updatedAt: now,
    updatedByEmail: verifiedEmail,
  };

  await saveRoomStateServer(roomCode, {
    revision: nextRevision,
    updatedAt: now,
    updatedByEmail: verifiedEmail,
    rootState: rootState as Record<string, unknown>,
  });
  await saveRoomMetaServer(nextMeta);

  res.json({
    ok: true,
    meta: toSafePublicRoomMeta(nextMeta),
  });
});

export default app;
