import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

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

const VALID_PAYMENT_METHODS = ['TUNAI', 'QRIS', 'TRANSFER', 'PIUTANG'] as const;
const VALID_TX_STATUSES = ['COMPLETED', 'VOID', 'RETURNED'] as const;
const VALID_TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
type ValidTtsVoice = (typeof VALID_TTS_VOICES)[number];

let cachedGenAiClient: GoogleGenAI | null = null;
let cachedGenAiKey = '';

function getGeminiTtsClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  if (!cachedGenAiClient || cachedGenAiKey !== key) {
    cachedGenAiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedGenAiKey = key;
  }
  return cachedGenAiClient;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const RECEIPTS_FILE = path.resolve(DATA_DIR, 'receipts.json');
const STOREFRONT_FILE = path.resolve(DATA_DIR, 'storefront.json');
const ONLINE_ORDERS_FILE = path.resolve(DATA_DIR, 'online_orders.json');
const ROOM_SYNC_FILE = path.resolve(DATA_DIR, 'room_sync.json');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

if (
  !RECEIPTS_FILE.startsWith(DATA_DIR + path.sep) ||
  !STOREFRONT_FILE.startsWith(DATA_DIR + path.sep) ||
  !ONLINE_ORDERS_FILE.startsWith(DATA_DIR + path.sep) ||
  !ROOM_SYNC_FILE.startsWith(DATA_DIR + path.sep)
) {
  throw new Error('Invalid storage path configuration');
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

function safeFinite(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function loadReceiptsFromDisk(): Map<string, StoredPublicReceipt> {
  const map = new Map<string, StoredPublicReceipt>();
  try {
    if (!fs.existsSync(RECEIPTS_FILE)) return map;
    const raw = fs.readFileSync(RECEIPTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return map;
    for (const entry of parsed) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as StoredPublicReceipt).storeSlug === 'string' &&
        typeof (entry as StoredPublicReceipt).invoiceNumber === 'string'
      ) {
        const rec = entry as StoredPublicReceipt;
        map.set(makeReceiptKey(rec.storeSlug, rec.invoiceNumber), rec);
      }
    }
  } catch {
    // start with empty store if unreadable
  }
  return map;
}

const receiptStore = loadReceiptsFromDisk();
let writePending = false;

function persistReceiptsToDisk(): void {
  if (writePending) return;
  writePending = true;
  setImmediate(() => {
    writePending = false;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = path.resolve(DATA_DIR, 'receipts.json.tmp');
      if (!tmpFile.startsWith(DATA_DIR + path.sep)) return;
      const items = Array.from(receiptStore.values()).slice(-5000);
      fs.writeFileSync(tmpFile, JSON.stringify(items), 'utf8');
      fs.renameSync(tmpFile, RECEIPTS_FILE);
    } catch {
      // ignore non-fatal disk flush errors
    }
  });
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

const VALID_ONLINE_THEMES = [
  'EMERALD_EDITORIAL',
  'WARM_ARTISAN',
  'CHARCOAL_MINIMAL',
  'COBALT_MODERN',
] as const;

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

function sanitizeOnlineSlug(raw: unknown): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'toko-ayspos';
}

function loadStorefrontsFromDisk(): Map<string, StoredStorefront> {
  const map = new Map<string, StoredStorefront>();
  try {
    if (!fs.existsSync(STOREFRONT_FILE)) return map;
    const raw = fs.readFileSync(STOREFRONT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return map;
    for (const item of parsed) {
      if (item && typeof item === 'object' && typeof (item as StoredStorefront).storeSlug === 'string') {
        const sf = item as StoredStorefront;
        map.set(sanitizeOnlineSlug(sf.storeSlug), sf);
      }
    }
  } catch {
    // ignore unreadable disk cache
  }
  return map;
}

function loadOnlineOrdersFromDisk(): StoredOnlineOrder[] {
  try {
    if (!fs.existsSync(ONLINE_ORDERS_FILE)) return [];
    const raw = fs.readFileSync(ONLINE_ORDERS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredOnlineOrder[]) : [];
  } catch {
    return [];
  }
}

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

const storefrontStore = loadStorefrontsFromDisk();
let onlineOrdersStore: StoredOnlineOrder[] = loadOnlineOrdersFromDisk();
let storefrontWritePending = false;
let ordersWritePending = false;

function persistStorefrontsToDisk(): void {
  if (storefrontWritePending) return;
  storefrontWritePending = true;
  setImmediate(() => {
    storefrontWritePending = false;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = path.resolve(DATA_DIR, 'storefront.json.tmp');
      if (!tmpFile.startsWith(DATA_DIR + path.sep)) return;
      fs.writeFileSync(tmpFile, JSON.stringify(Array.from(storefrontStore.values()).slice(-20)), 'utf8');
      fs.renameSync(tmpFile, STOREFRONT_FILE);
    } catch {
      // ignore disk errors
    }
  });
}

function persistOnlineOrdersToDisk(): void {
  if (ordersWritePending) return;
  ordersWritePending = true;
  setImmediate(() => {
    ordersWritePending = false;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = path.resolve(DATA_DIR, 'online_orders.json.tmp');
      if (!tmpFile.startsWith(DATA_DIR + path.sep)) return;
      fs.writeFileSync(tmpFile, JSON.stringify(onlineOrdersStore.slice(0, 500)), 'utf8');
      fs.renameSync(tmpFile, ONLINE_ORDERS_FILE);
    } catch {
      // ignore disk errors
    }
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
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
          'GEMINI_API_KEY belum dikonfigurasi di Secrets server. Pilih mode Suara Browser (Offline) di Pengaturan jika ingin tanpa API key.',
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

  app.post('/api/receipts', (req: Request, res: Response) => {
    const clean = validateAndSanitizeReceiptBody(req.body);
    if (!clean) {
      res.status(400).json({ ok: false, error: 'Payload nota tidak valid' });
      return;
    }
    const key = makeReceiptKey(clean.storeSlug, clean.invoiceNumber);
    receiptStore.set(key, clean);
    persistReceiptsToDisk();
    res.status(201).json({
      ok: true,
      storeSlug: clean.storeSlug,
      invoiceNumber: clean.invoiceNumber,
      shortPath: `/${clean.storeSlug}/${clean.invoiceNumber}`,
    });
  });

  app.get('/api/receipts/:storeSlug/:invoiceNumber', (req: Request, res: Response) => {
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
        wse: matchingStorefront
          ? matchingStorefront.onlineStoreEnabled
          : found.wse !== false,
      },
    });
  });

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

  app.post('/api/storefront/sync', (req: Request, res: Response) => {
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
          .map((acc, idx) => ({
            id: typeof acc.id === 'string' && acc.id.trim() ? acc.id.slice(0, 48) : `pay-${idx}`,
            type: acc.type === 'EWALLET' ? ('EWALLET' as const) : ('BANK' as const),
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
    persistStorefrontsToDisk();

    res.json({ ok: true, storeSlug: targetSlug, lockedByHuman: isLockedByHuman });
  });

  const resolveStorefrontForSlug = (slug: string): StoredStorefront => {
    const exact = storefrontStore.get(slug);
    if (exact) return exact;
    if (storefrontStore.size > 0) {
      const latest = Array.from(storefrontStore.values()).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (latest) return latest;
    }
    const created = createDefaultServerStorefront(slug);
    storefrontStore.set(created.storeSlug, created);
    persistStorefrontsToDisk();
    return created;
  };

  app.get('/api/storefront/:slug', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    const slug = sanitizeOnlineSlug(req.params.slug);
    const found = resolveStorefrontForSlug(slug);
    res.json({ ok: true, storefront: found });
  });

  app.post('/api/storefront/:slug/orders', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    const slug = sanitizeOnlineSlug(req.params.slug);
    const storefront = resolveStorefrontForSlug(slug);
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
    persistOnlineOrdersToDisk();
    res.status(201).json({ ok: true, order });
  });

  app.get('/api/storefront/:slug/orders', (req: Request, res: Response) => {
    const slug = sanitizeOnlineSlug(req.params.slug);
    const resolved = resolveStorefrontForSlug(slug);
    const list = onlineOrdersStore
      .filter((o) => o.storeSlug === slug || o.storeSlug === resolved.storeSlug)
      .slice(0, 100);
    res.json({ ok: true, orders: list });
  });

  app.get('/api/storefront/:slug/orders/:orderId/proof', (req: Request, res: Response) => {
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

  app.patch('/api/storefront/:slug/orders/:orderId', (req: Request, res: Response) => {
    const slug = sanitizeOnlineSlug(req.params.slug);
    const resolved = resolveStorefrontForSlug(slug);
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

    persistOnlineOrdersToDisk();
    res.json({ ok: true, order: updated });
  });

  app.post('/api/pwa-icon', (req: Request, res: Response) => {
    const raw = (req.body || {}) as Record<string, unknown>;
    const decodePng = (val: unknown): Buffer | null => {
      if (typeof val !== 'string' || val.length > 2_000_000) return null;
      const m = val.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return null;
      return Buffer.from(m[1], 'base64');
    };

    const buf192 = decodePng(raw.icon192);
    const buf512 = decodePng(raw.icon512);
    const bufMaskable = decodePng(raw.maskable512);
    const bufApple = decodePng(raw.apple180);

    if (!buf192 || !buf512 || !bufMaskable || !bufApple) {
      res.status(400).json({ ok: false, error: 'Format PNG ikon tidak valid' });
      return;
    }

    const targets = [path.resolve(process.cwd(), 'public')];
    if (fs.existsSync(DIST_DIR)) {
      targets.push(DIST_DIR);
    }

    try {
      for (const baseDir of targets) {
        if (!fs.existsSync(baseDir)) continue;
        fs.writeFileSync(path.join(baseDir, 'pwa-192x192.png'), buf192);
        fs.writeFileSync(path.join(baseDir, 'pwa-512x512.png'), buf512);
        fs.writeFileSync(path.join(baseDir, 'pwa-maskable-512x512.png'), bufMaskable);
        fs.writeFileSync(path.join(baseDir, 'apple-touch-icon.png'), bufApple);
      }
      res.json({ ok: true, version: Date.now() });
    } catch {
      res.status(500).json({ ok: false, error: 'Gagal menyimpan ikon aplikasi' });
    }
  });

  app.get('/api/pwa-icon/meta', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ ok: true, iconId: null, version: null, kv: false });
  });

  app.get('/api/pwa-icon/:variant', (req: Request, res: Response) => {
    const variant = String(req.params.variant || '').trim();
    const allowed = new Set([
      'pwa-192x192.png',
      'pwa-512x512.png',
      'pwa-maskable-512x512.png',
      'apple-touch-icon.png',
    ]);
    if (!allowed.has(variant)) {
      res.status(404).send('Not found');
      return;
    }
    const pubFile = path.resolve(process.cwd(), 'public', variant);
    if (fs.existsSync(pubFile)) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(pubFile);
      return;
    }
    res.redirect(302, `/${variant}`);
  });

  const handleDynamicManifest = (_req: Request, res: Response) => {
    const v = Date.now();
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
          src: `/api/pwa-icon/pwa-192x192.png?v=${v}`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/pwa-icon/pwa-512x512.png?v=${v}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/pwa-icon/pwa-maskable-512x512.png?v=${v}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    });
  };

  app.get('/api/manifest.webmanifest', handleDynamicManifest);
  app.get('/manifest.webmanifest', handleDynamicManifest);

  // =========================================================================
  // MULTI-EMAIL GOOGLE WORKSPACE SYNC & ROOM PASSWORD AUTH (LOCAL SERVER)
  // =========================================================================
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
  interface StoredRoomDiskBundle {
    meta: StoredRoomMeta;
    state?: StoredRoomStateBlob | null;
  }

  const loadRoomStoreFromDisk = (): Map<string, StoredRoomDiskBundle> => {
    const map = new Map<string, StoredRoomDiskBundle>();
    try {
      if (!fs.existsSync(ROOM_SYNC_FILE)) return map;
      const raw = JSON.parse(fs.readFileSync(ROOM_SYNC_FILE, 'utf8')) as unknown;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [k, v] of Object.entries(raw as Record<string, StoredRoomDiskBundle>)) {
          if (v && v.meta && typeof v.meta.roomCode === 'string') {
            map.set(k, v);
          }
        }
      }
    } catch {
      // ignore corrupted disk cache
    }
    return map;
  };

  const roomDiskStore = loadRoomStoreFromDisk();
  const persistRoomStoreToDisk = () => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = path.resolve(DATA_DIR, 'room_sync.json.tmp');
      if (!tmp.startsWith(DATA_DIR + path.sep)) return;
      const obj: Record<string, StoredRoomDiskBundle> = {};
      roomDiskStore.forEach((v, k) => {
        obj[k] = v;
      });
      fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmp, ROOM_SYNC_FILE);
    } catch {
      // ignore disk flush errors
    }
  };

  const sanitizeRoomCodeLocal = (raw: unknown): string => {
    const cleaned = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return cleaned || 'toko-ayspos';
  };
  const normalizeEmailLocal = (raw: unknown): string =>
    String(raw || '').trim().toLowerCase().slice(0, 120);
  const isValidEmailLocal = (raw: unknown): boolean =>
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(normalizeEmailLocal(raw));
  const hashRoomPasswordLocal = (rawPassword: string): string => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(rawPassword, salt, 64).toString('hex');
    return `scrypt:${salt}:${derived}`;
  };
  const verifyRoomPasswordLocal = (rawPassword: string, storedHash: string): boolean => {
    try {
      const parts = storedHash.split(':');
      if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
      const derived = crypto.scryptSync(rawPassword, parts[1], 64);
      const expected = Buffer.from(parts[2], 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  };
  const getEmailAccessLocal = (
    meta: StoredRoomMeta,
    email: string
  ): { role: 'PEMILIK' | 'ADMIN'; userId?: string } | null => {
    const norm = normalizeEmailLocal(email);
    if (!norm) return null;
    if (norm === normalizeEmailLocal(meta.ownerEmail)) {
      return { role: 'PEMILIK' };
    }
    const entry = meta.allowedEmails.find((e) => normalizeEmailLocal(e.email) === norm);
    if (!entry) return null;
    // Role PEMILIK is strictly reserved for the primary ownerEmail (Developer); invited emails are always ADMIN.
    return {
      role: 'ADMIN',
      ...(entry.userId ? { userId: entry.userId } : {}),
    };
  };
  const isEmailAuthorizedLocal = (meta: StoredRoomMeta, email: string): boolean => {
    return getEmailAccessLocal(meta, email) !== null;
  };
  const signRoomTokenLocal = (meta: StoredRoomMeta, email: string): string => {
    const payload = Buffer.from(
      JSON.stringify({
        r: meta.roomCode,
        e: normalizeEmailLocal(email),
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
  };
  const verifyRoomTokenLocal = (
    meta: StoredRoomMeta,
    authHeader: string | undefined
  ): string | null => {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return null;
    const payloadB64 = token.slice(0, dotIdx);
    const sigB64 = token.slice(dotIdx + 1);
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
        typeof parsed.e !== 'string' ||
        !isEmailAuthorizedLocal(meta, parsed.e)
      ) {
        return null;
      }
      return normalizeEmailLocal(parsed.e);
    } catch {
      return null;
    }
  };
  const toSafeMetaLocal = (meta: StoredRoomMeta) => {
    const ownerNorm = normalizeEmailLocal(meta.ownerEmail);
    return {
      roomCode: meta.roomCode,
      ownerEmail: meta.ownerEmail,
      allowedEmails: meta.allowedEmails.map((entry) => ({
        email: entry.email,
        role:
          normalizeEmailLocal(entry.email) === ownerNorm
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
  };

  app.get('/api/room-sync/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const hasActive = Array.from(roomDiskStore.values()).some((entry) => entry.meta.enabled);
    res.json({ ok: true, kv: true, requireRoomLock: hasActive });
  });

  app.post('/api/room-sync/setup', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const raw = (req.body || {}) as Record<string, unknown>;
    const roomCode = sanitizeRoomCodeLocal(raw.roomCode);
    const ownerEmail = normalizeEmailLocal(raw.ownerEmail);
    const roomPassword = typeof raw.roomPassword === 'string' ? raw.roomPassword.trim() : '';
    const currentRoomPassword =
      typeof raw.currentRoomPassword === 'string' ? raw.currentRoomPassword.trim() : '';
    const enabled = raw.enabled !== false;

    if (!isValidEmailLocal(ownerEmail)) {
      res.status(400).json({ ok: false, error: 'Masukkan email Google Pemilik/Admin yang valid.' });
      return;
    }

    const existingBundle = roomDiskStore.get(roomCode);
    const existing = existingBundle?.meta;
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
      const verifiedEmail = verifyRoomTokenLocal(existing, req.headers.authorization);
      const verifiedAccess = verifiedEmail ? getEmailAccessLocal(existing, verifiedEmail) : null;
      const bearerIsOwner =
        verifiedEmail !== null &&
        verifiedEmail === normalizeEmailLocal(existing.ownerEmail) &&
        verifiedAccess?.role === 'PEMILIK';
      const passwordMatches =
        currentRoomPassword.length > 0 &&
        verifyRoomPasswordLocal(currentRoomPassword, existing.passwordHash);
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
      const em = normalizeEmailLocal(obj.email);
      if (!isValidEmailLocal(em) || em === ownerEmail) continue;
      const prevEntry = existing?.allowedEmails.find((e) => normalizeEmailLocal(e.email) === em);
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
          const oldNorm = normalizeEmailLocal(oldEntry.email);
          const nextEntry = nextAllowed.find((n) => n.email === oldNorm);
          if (!nextEntry) return true;
          const oldRole =
            oldNorm === normalizeEmailLocal(existing.ownerEmail) ? 'PEMILIK' : oldEntry.role;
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
      passwordHash: roomPassword ? hashRoomPasswordLocal(roomPassword) : existing!.passwordHash,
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

    const nextStateBlob: StoredRoomStateBlob | null = candidateState
      ? {
          revision: nextRevision,
          updatedAt: now,
          updatedByEmail: actorEmail,
          rootState: candidateState,
        }
      : existingBundle?.state || null;

    roomDiskStore.set(roomCode, { meta: nextMeta, state: nextStateBlob });
    persistRoomStoreToDisk();

    const token = signRoomTokenLocal(nextMeta, actorEmail);
    res.json({ ok: true, token, meta: toSafeMetaLocal(nextMeta), kvSaved: true });
  });

  app.post('/api/room-sync/:roomCode/unlock', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const roomCode = sanitizeRoomCodeLocal(req.params.roomCode);
    const raw = (req.body || {}) as Record<string, unknown>;
    const email = normalizeEmailLocal(raw.email);
    const roomPassword = typeof raw.roomPassword === 'string' ? raw.roomPassword.trim() : '';

    if (!isValidEmailLocal(email) || !roomPassword) {
      res.status(400).json({ ok: false, error: 'Email Google dan Sandi Room wajib diisi.' });
      return;
    }

    const bundle = roomDiskStore.get(roomCode);
    if (!bundle) {
      res.status(404).json({
        ok: false,
        notFound: true,
        error: `Room "${roomCode}" tidak ditemukan di server.`,
      });
      return;
    }
    const meta = bundle.meta;
    if (!meta.enabled) {
      res.status(403).json({
        ok: false,
        error: 'Sinkronisasi Room sedang dinonaktifkan oleh Pemilik/Admin.',
      });
      return;
    }
    const access = getEmailAccessLocal(meta, email);
    if (!access) {
      res.status(403).json({
        ok: false,
        error: `Email ${email} belum didaftarkan di room ini. Hubungi Pemilik / Admin.`,
      });
      return;
    }
    if (!verifyRoomPasswordLocal(roomPassword, meta.passwordHash)) {
      res.status(401).json({
        ok: false,
        error: 'Sandi khusus room salah. Minta sandi terbaru dari Pemilik / Admin.',
      });
      return;
    }

    const token = signRoomTokenLocal(meta, email);
    res.json({
      ok: true,
      token,
      assignedRole: access.role,
      ...(access.userId ? { assignedUserId: access.userId } : {}),
      meta: toSafeMetaLocal(meta),
      rootState: bundle.state?.rootState || null,
    });
  });

  app.get('/api/room-sync/:roomCode', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const roomCode = sanitizeRoomCodeLocal(req.params.roomCode);
    const bundle = roomDiskStore.get(roomCode);
    if (!bundle) {
      res.status(404).json({ ok: false, error: 'Room tidak ditemukan' });
      return;
    }
    const verifiedEmail = verifyRoomTokenLocal(bundle.meta, req.headers.authorization);
    if (!verifiedEmail || !bundle.meta.enabled) {
      res.status(401).json({ ok: false, error: 'Sesi room tidak valid atau akses telah dicabut' });
      return;
    }
    const sinceRaw = req.query.sinceRevision;
    const sinceRevision = typeof sinceRaw === 'string' ? Number(sinceRaw) : NaN;
    if (Number.isFinite(sinceRevision) && sinceRevision >= bundle.meta.revision) {
      res.json({ ok: true, changed: false, meta: toSafeMetaLocal(bundle.meta) });
      return;
    }
    res.json({
      ok: true,
      changed: true,
      meta: toSafeMetaLocal(bundle.meta),
      rootState: bundle.state?.rootState || null,
    });
  });

  app.post('/api/room-sync/:roomCode/push', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const roomCode = sanitizeRoomCodeLocal(req.params.roomCode);
    const bundle = roomDiskStore.get(roomCode);
    if (!bundle) {
      res.status(404).json({ ok: false, error: 'Room tidak ditemukan' });
      return;
    }
    const verifiedEmail = verifyRoomTokenLocal(bundle.meta, req.headers.authorization);
    if (!verifiedEmail || !bundle.meta.enabled) {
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
    if (baseRevision < bundle.meta.revision) {
      res.status(409).json({
        ok: false,
        conflict: true,
        meta: toSafeMetaLocal(bundle.meta),
        latestState: bundle.state?.rootState || null,
      });
      return;
    }
    const now = Date.now();
    const nextRevision = bundle.meta.revision + 1;
    const nextMeta: StoredRoomMeta = {
      ...bundle.meta,
      revision: nextRevision,
      updatedAt: now,
      updatedByEmail: verifiedEmail,
    };
    roomDiskStore.set(roomCode, {
      meta: nextMeta,
      state: {
        revision: nextRevision,
        updatedAt: now,
        updatedByEmail: verifiedEmail,
        rootState: rootState as Record<string, unknown>,
      },
    });
    persistRoomStoreToDisk();
    res.json({ ok: true, meta: toSafeMetaLocal(nextMeta) });
  });

  if (process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR)) {
    app.use(
      express.static(DIST_DIR, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.use((req: Request, res: Response, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AysPOS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
