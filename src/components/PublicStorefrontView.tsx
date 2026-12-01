import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  LocateFixed,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Package,
  Plus,
  QrCode,
  Search,
  Share2,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import defaultHeroBanner from '../assets/images/storefront_hero_banner_1795701718278.jpg';
import type { OnlineOrder, OnlineOrderItem, OnlineStoreTheme, Product, ProductUnitOption } from '../types/pos';
import { formatNumber, formatRupiah } from '../utils/formatters';
import { PWAInstallButton } from './PWAInstallButton';
import {
  WEEKDAY_LABELS_ID,
  buildPaymentProofUrl,
  buildStoreMapsDirectionsUrl,
  buildStoreMapsPinUrl,
  buildWhatsAppOrderLink,
  buildWhatsAppOrderMessage,
  calculateRouteSummary,
  evaluateOnlineStoreOpenStatus,
  parseMapsCoordinatesFromUrl,
  submitOnlineOrderToServer,
  type PublicStorefrontSnapshot,
} from '../utils/onlineStore';

interface PublicStorefrontViewProps {
  storefront: PublicStorefrontSnapshot | null;
  loading?: boolean;
  isPreviewMode?: boolean;
  onExitToPos?: () => void;
  onOrderSubmittedLocal?: (order: OnlineOrder) => void;
}

interface StorefrontCartEntry {
  product: Product;
  unit: ProductUnitOption;
  quantity: number;
}

const THEME_STYLES: Record<
  OnlineStoreTheme,
  {
    pageBg: string;
    headerBg: string;
    surfaceBg: string;
    surfaceBorder: string;
    textPrimary: string;
    textMuted: string;
    accentBg: string;
    accentHover: string;
    accentText: string;
    activeTabBg: string;
    heroOverlay: string;
  }
> = {
  EMERALD_EDITORIAL: {
    pageBg: 'bg-stone-50 text-stone-900',
    headerBg: 'bg-white/90 border-stone-200',
    surfaceBg: 'bg-white',
    surfaceBorder: 'border-stone-200',
    textPrimary: 'text-stone-900',
    textMuted: 'text-stone-500',
    accentBg: 'bg-emerald-800',
    accentHover: 'hover:bg-emerald-900',
    accentText: 'text-emerald-800',
    activeTabBg: 'bg-emerald-800 text-white',
    heroOverlay: 'from-stone-900/20 via-transparent to-transparent',
  },
  WARM_ARTISAN: {
    pageBg: 'bg-[#FAF6F0] text-stone-900',
    headerBg: 'bg-[#FAF6F0]/95 border-stone-200',
    surfaceBg: 'bg-white',
    surfaceBorder: 'border-stone-200/90',
    textPrimary: 'text-stone-900',
    textMuted: 'text-stone-600',
    accentBg: 'bg-amber-800',
    accentHover: 'hover:bg-amber-900',
    accentText: 'text-amber-800',
    activeTabBg: 'bg-amber-800 text-white',
    heroOverlay: 'from-amber-950/20 via-transparent to-transparent',
  },
  CHARCOAL_MINIMAL: {
    pageBg: 'bg-zinc-950 text-zinc-100',
    headerBg: 'bg-zinc-950/90 border-zinc-800',
    surfaceBg: 'bg-zinc-900',
    surfaceBorder: 'border-zinc-800',
    textPrimary: 'text-zinc-100',
    textMuted: 'text-zinc-400',
    accentBg: 'bg-teal-600',
    accentHover: 'hover:bg-teal-500',
    accentText: 'text-teal-400',
    activeTabBg: 'bg-zinc-100 text-zinc-950',
    heroOverlay: 'from-zinc-950/60 via-transparent to-transparent',
  },
  COBALT_MODERN: {
    pageBg: 'bg-slate-50 text-slate-900',
    headerBg: 'bg-white/95 border-slate-200',
    surfaceBg: 'bg-white',
    surfaceBorder: 'border-slate-200',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    accentBg: 'bg-blue-700',
    accentHover: 'hover:bg-blue-800',
    accentText: 'text-blue-700',
    activeTabBg: 'bg-blue-700 text-white',
    heroOverlay: 'from-slate-900/20 via-transparent to-transparent',
  },
};

export const PublicStorefrontView: React.FC<PublicStorefrontViewProps> = ({
  storefront,
  loading = false,
  isPreviewMode = false,
  onExitToPos,
  onOrderSubmittedLocal,
}) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [selectedUnits, setSelectedUnits] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<StorefrontCartEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Buyer Checkout Form (Store Pickup Only)
  const [customerName, setCustomerName] = useState('');
  const [customerWhatsapp, setCustomerWhatsapp] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'TUNAI' | 'QRIS' | 'TRANSFER'>('TUNAI');
  const [selectedPaymentAccountId, setSelectedPaymentAccountId] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [copiedAccountNumber, setCopiedAccountNumber] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<{
    order: OnlineOrder;
    waLink: string;
    waText: string;
    proofLink?: string;
  } | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [customerLocation, setCustomerLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy?: number;
  } | null>(null);
  const [locatingCustomer, setLocatingCustomer] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const openStatus = useMemo(
    () => evaluateOnlineStoreOpenStatus(storefront?.onlineStoreOperatingHours, new Date(nowTick)),
    [storefront?.onlineStoreOperatingHours, nowTick]
  );

  const theme = THEME_STYLES[storefront?.onlineStoreTheme || 'EMERALD_EDITORIAL'];
  const isDarkTheme = storefront?.onlineStoreTheme === 'CHARCOAL_MINIMAL';

  const resolvedStoreCoords = useMemo(() => {
    if (!storefront) return null;
    if (
      typeof storefront.onlineStoreLatitude === 'number' &&
      typeof storefront.onlineStoreLongitude === 'number' &&
      Number.isFinite(storefront.onlineStoreLatitude) &&
      Number.isFinite(storefront.onlineStoreLongitude)
    ) {
      return {
        latitude: storefront.onlineStoreLatitude,
        longitude: storefront.onlineStoreLongitude,
      };
    }
    if (storefront.onlineStoreMapsUrl) {
      return parseMapsCoordinatesFromUrl(storefront.onlineStoreMapsUrl);
    }
    return null;
  }, [
    storefront?.onlineStoreLatitude,
    storefront?.onlineStoreLongitude,
    storefront?.onlineStoreMapsUrl,
  ]);

  const routeSummary = useMemo(() => {
    if (!customerLocation || !resolvedStoreCoords) return null;
    return calculateRouteSummary(
      customerLocation.latitude,
      customerLocation.longitude,
      resolvedStoreCoords.latitude,
      resolvedStoreCoords.longitude
    );
  }, [customerLocation, resolvedStoreCoords]);

  const pinMapsHref = useMemo(
    () =>
      storefront
        ? buildStoreMapsPinUrl({
            storeMapsUrl: storefront.onlineStoreMapsUrl,
            storeLatitude: resolvedStoreCoords?.latitude,
            storeLongitude: resolvedStoreCoords?.longitude,
            storeAddress: storefront.storeAddress,
            storeName: storefront.storeName,
          })
        : 'https://www.google.com/maps',
    [storefront, resolvedStoreCoords]
  );

  const directionsMapsHref = useMemo(
    () =>
      storefront
        ? buildStoreMapsDirectionsUrl({
            storeMapsUrl: storefront.onlineStoreMapsUrl,
            storeLatitude: resolvedStoreCoords?.latitude,
            storeLongitude: resolvedStoreCoords?.longitude,
            storeAddress: storefront.storeAddress,
            storeName: storefront.storeName,
            customerLatitude: customerLocation?.latitude,
            customerLongitude: customerLocation?.longitude,
          })
        : 'https://www.google.com/maps',
    [storefront, resolvedStoreCoords, customerLocation]
  );

  const handleLocateCustomer = () => {
    setLocationError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('Perangkat atau browser Anda tidak mendukung akses GPS.');
      return;
    }
    setLocatingCustomer(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomerLocation({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setLocatingCustomer(false);
      },
      (err) => {
        setLocatingCustomer(false);
        setLocationError(
          err.code === 1
            ? 'Izin lokasi ditolak. Aktifkan GPS browser atau buka rute langsung di aplikasi Maps.'
            : `Lokasi tidak dapat dibaca (${err.message || 'coba lagi'}).`
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  };

  const activePaymentAccounts = useMemo(
    () => (storefront?.paymentAccounts || []).filter((acc) => acc.isActive),
    [storefront?.paymentAccounts]
  );

  const resolvedSelectedAccount = useMemo(() => {
    if (activePaymentAccounts.length === 0) return undefined;
    return (
      activePaymentAccounts.find((acc) => acc.id === selectedPaymentAccountId) ||
      activePaymentAccounts[0]
    );
  }, [activePaymentAccounts, selectedPaymentAccountId]);

  const categories = useMemo(() => {
    const list = storefront?.products || [];
    return ['Semua', ...Array.from(new Set(list.map((p) => p.category || 'Umum')))];
  }, [storefront?.products]);

  const filteredProducts = useMemo(() => {
    const list = storefront?.products || [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      const catOk = activeCategory === 'Semua' || (p.category || 'Umum') === activeCategory;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [storefront?.products, activeCategory, search]);

  const totalCartItems = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.unit.sellPrice * entry.quantity, 0),
    [cart]
  );

  const getProductActiveUnit = (p: Product): ProductUnitOption => {
    const chosenName = selectedUnits[p.id];
    if (chosenName) {
      const found = p.units.find((u) => u.unitName === chosenName);
      if (found) return found;
    }
    return p.units[0] || { unitName: p.baseUnit, multiplier: 1, sellPrice: p.sellPrice };
  };

  const addToCart = (product: Product) => {
    if (product.stock <= 0) return;
    const unit = getProductActiveUnit(product);
    setSubmittedOrder(null);
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.product.id === product.id && c.unit.unitName === unit.unitName
      );
      if (idx >= 0) {
        return prev.map((entry, i) =>
          i === idx ? { ...entry, quantity: entry.quantity + 1 } : entry
        );
      }
      return [...prev, { product, unit, quantity: 1 }];
    });
  };

  const updateCartQty = (productId: string, unitName: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId || c.unit.unitName !== unitName) return c;
          const nextQty = c.quantity + delta;
          return nextQty <= 0 ? null : { ...c, quantity: nextQty };
        })
        .filter((x): x is StorefrontCartEntry => Boolean(x))
    );
  };

  const compressProofImage = async (file: File): Promise<string> => {
    const readAsDataUrl = () =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(file);
      });

    const rawDataUrl = await readAsDataUrl();
    if (!rawDataUrl || typeof Image === 'undefined' || typeof document === 'undefined') {
      return rawDataUrl;
    }

    return new Promise<string>((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        try {
          const maxDim = 1000;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          resolve(compressed || rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    if (!file.type.startsWith('image/')) {
      setFormError('File bukti pembayaran harus berupa gambar (JPG, PNG, atau screenshot).');
      return;
    }
    setUploadingProof(true);
    try {
      const compressed = await compressProofImage(file);
      setPaymentProofUrl(compressed);
    } catch {
      setFormError('Gagal memuat foto bukti pembayaran. Silakan pilih ulang.');
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleCopyAccountNumber = async (accNum: string) => {
    try {
      await navigator.clipboard.writeText(accNum);
      setCopiedAccountNumber(accNum);
      setTimeout(() => setCopiedAccountNumber(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storefront) return;
    setFormError(null);
    setShareFeedback(null);

    if (!openStatus.isOpenNow) {
      setFormError(
        `Toko online sedang tutup saat ini (${openStatus.detailLabel}). ${
          openStatus.nextOpenLabel || 'Silakan pesan kembali saat jam buka toko.'
        }`
      );
      return;
    }

    if (cart.length === 0) {
      setFormError('Keranjang pesanan masih kosong.');
      return;
    }
    if (!customerName.trim() || !customerWhatsapp.trim()) {
      setFormError('Mohon lengkapi nama dan nomor WhatsApp Anda.');
      return;
    }
    if (paymentMethod !== 'TUNAI' && !paymentProofUrl) {
      setFormError('Wajib upload foto bukti pembayaran untuk metode QRIS atau Bank / E-Wallet.');
      return;
    }

    const paymentAccountLabel =
      paymentMethod === 'TRANSFER' && resolvedSelectedAccount
        ? `${resolvedSelectedAccount.providerName} - ${resolvedSelectedAccount.accountNumber} (${resolvedSelectedAccount.accountHolder})`
        : undefined;

    const pickupAddress = storefront.storeAddress?.trim()
      ? `Ambil di Toko (${storefront.storeAddress.trim()})`
      : `Ambil di Lokasi ${storefront.storeName}`;

    const orderItems: OnlineOrderItem[] = cart.map((c) => ({
      productId: c.product.id,
      productName: c.product.name,
      sku: c.product.sku,
      unitName: c.unit.unitName,
      unitMultiplier: c.unit.multiplier,
      quantity: c.quantity,
      unitPrice: c.unit.sellPrice,
      subtotal: c.unit.sellPrice * c.quantity,
    }));

    const proofForServer = paymentMethod !== 'TUNAI' ? paymentProofUrl : undefined;

    setSubmitting(true);
    const serverRes = await submitOnlineOrderToServer(storefront.storeSlug, {
      customerName: customerName.trim(),
      customerWhatsapp: customerWhatsapp.trim(),
      customerAddress: pickupAddress,
      notes: notes.trim() || undefined,
      paymentMethod,
      paymentAccountLabel,
      paymentProofUrl: proofForServer,
      items: orderItems,
    });
    setSubmitting(false);

    if (!serverRes.ok && serverRes.error && paymentMethod !== 'TUNAI' && serverRes.error.toLowerCase().includes('bukti')) {
      setFormError(serverRes.error);
      return;
    }

    const now = Date.now();
    const fallbackOrder: OnlineOrder = {
      id: `web-${now}`,
      orderNumber: `WEB-${new Date(now).toISOString().slice(0, 10).replace(/-/g, '')}-${String(
        now % 10000
      ).padStart(4, '0')}`,
      storeSlug: storefront.storeSlug,
      customerName: customerName.trim(),
      customerWhatsapp: customerWhatsapp.trim(),
      customerAddress: pickupAddress,
      notes: notes.trim() || undefined,
      paymentMethod,
      paymentAccountLabel,
      paymentProofUrl: proofForServer,
      items: orderItems,
      totalAmount: orderItems.reduce((s, it) => s + it.subtotal, 0),
      status: 'NEW',
      createdAt: now,
    };

    const finalOrder = serverRes.ok && serverRes.order ? serverRes.order : fallbackOrder;
    onOrderSubmittedLocal?.(finalOrder);

    const proofLink =
      proofForServer && serverRes.ok && serverRes.order
        ? buildPaymentProofUrl(storefront.storeSlug, finalOrder.id)
        : undefined;

    const waText = buildWhatsAppOrderMessage({
      storeName: storefront.storeName,
      orderNumber: finalOrder.orderNumber,
      customerName: finalOrder.customerName,
      customerWhatsapp: finalOrder.customerWhatsapp,
      customerAddress: finalOrder.customerAddress,
      paymentMethod: finalOrder.paymentMethod,
      paymentAccountLabel: finalOrder.paymentAccountLabel,
      paymentProofLink: proofLink,
      items: finalOrder.items,
      totalAmount: finalOrder.totalAmount,
      notes: finalOrder.notes,
    });

    const waTarget = storefront.onlineStoreWhatsapp || storefront.storePhone;
    const waLink = buildWhatsAppOrderLink(waTarget, waText);

    setSubmittedOrder({ order: finalOrder, waLink, waText, proofLink });
    setCart([]);
    setPaymentProofUrl('');
    setSelectedPaymentAccountId('');
  };

  const handleCopyWaText = async () => {
    if (!submittedOrder) return;
    try {
      await navigator.clipboard.writeText(submittedOrder.waText);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareProofToWhatsapp = async () => {
    if (!submittedOrder) return;
    setShareFeedback(null);
    const proofDataUrl = submittedOrder.order.paymentProofUrl;
    if (proofDataUrl && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const res = await fetch(proofDataUrl);
        const blob = await res.blob();
        const ext = blob.type.includes('png') ? 'png' : 'jpg';
        const file = new File([blob], `bukti-bayar-${submittedOrder.order.orderNumber}.${ext}`, {
          type: blob.type || 'image/jpeg',
        });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Bukti Bayar ${submittedOrder.order.orderNumber}`,
            text: submittedOrder.waText,
            files: [file],
          });
          setShareFeedback('Foto bukti & detail pesanan berhasil dibagikan.');
          return;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(submittedOrder.waText);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2000);
    } catch {
      // ignore
    }
    setShareFeedback(
      'Perangkat tidak mendukung lampiran file otomatis—teks & link bukti pembayaran disalin. Klik tombol WhatsApp di atas untuk mengirim.'
    );
  };

  if (loading && !storefront) {
    return (
      <div className="min-h-screen bg-stone-50 text-stone-900 flex items-center justify-center p-6">
        <div className="max-w-md w-full text-center space-y-3">
          <Store className="w-8 h-8 mx-auto text-emerald-700 animate-pulse" />
          <p className="text-base font-semibold">Memuat katalog toko online...</p>
        </div>
      </div>
    );
  }

  if (!storefront) {
    return (
      <div className="min-h-screen bg-stone-50 text-stone-900 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-stone-200 p-8 text-center space-y-4">
          <Store className="w-10 h-10 mx-auto text-stone-400" />
          <h1 className="text-xl font-bold">Link Toko Online Tidak Ditemukan</h1>
          <p className="text-sm text-stone-600 leading-relaxed">
            Pastikan alamat link toko online sesuai dengan link yang dibagikan oleh pemilik toko.
          </p>
          {isPreviewMode && onExitToPos && (
            <button
              type="button"
              onClick={onExitToPos}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Aplikasi POS</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!storefront.onlineStoreEnabled) {
    return (
      <div className={`min-h-screen ${theme.pageBg} flex items-center justify-center p-6`}>
        <div
          className={`max-w-lg w-full rounded-2xl ${theme.surfaceBg} border ${theme.surfaceBorder} p-8 text-center space-y-4`}
        >
          {storefront.logoUrl ? (
            <img
              src={storefront.logoUrl}
              alt={storefront.storeName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl object-cover mx-auto border border-stone-200"
            />
          ) : (
            <Store className={`w-10 h-10 mx-auto ${theme.accentText}`} />
          )}
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">{storefront.storeName}</h1>
            <p className={`text-sm font-semibold ${theme.accentText}`}>
              Toko Online Sedang Dinonaktifkan
            </p>
            <p className={`text-sm leading-relaxed ${theme.textMuted}`}>
              Pemilik toko sedang menutup sementara pemesanan melalui web toko online. Silakan hubungi toko secara langsung atau kunjungi gerai kami.
            </p>
          </div>
          <div className={`text-xs ${theme.textMuted} pt-2 border-t ${theme.surfaceBorder}`}>
            <span>{storefront.storeAddress}</span>
            {storefront.storePhone ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>{storefront.storePhone}</span>
              </>
            ) : null}
          </div>
          {isPreviewMode && onExitToPos && (
            <button
              type="button"
              onClick={onExitToPos}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg ${theme.accentBg} text-white text-sm font-semibold cursor-pointer`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Pengaturan POS</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const heroImageSrc = !heroImgFailed ? storefront.onlineStoreBannerUrl || defaultHeroBanner : '';

  return (
    <div className={`min-h-screen ${theme.pageBg} flex flex-col`}>
      {/* TOP NAVIGATION (3-ZONE COMPACT BAR) */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${theme.headerBg}`}>
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-13 flex items-center justify-between gap-4">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#katalog"
            className="text-sm sm:text-base font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            {storefront.logoUrl && (
              <img
                src={storefront.logoUrl}
                alt={storefront.storeName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-md object-cover shrink-0"
              />
            )}
            <span className="truncate max-w-[160px] sm:max-w-xs">{storefront.storeName}</span>
          </a>

          {/* Zone 2: Clean Text Nav Links */}
          <nav className={`hidden md:flex items-center gap-5 text-xs font-medium ${theme.textMuted}`}>
            <a href="#beranda" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Info Toko
            </a>
            <a href="#katalog" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Menu Produk
            </a>
            <a href="#jam-operasional" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Jam Buka
            </a>
            <a href="#lokasi-toko" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Lokasi &amp; Maps
            </a>
            <a href="#cara-pesan" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Cara Pesan
            </a>
            {isPreviewMode && onExitToPos && (
              <button
                type="button"
                onClick={onExitToPos}
                className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
              >
                Tutup Preview POS
              </button>
            )}
          </nav>

          {/* Zone 3: Primary Bag CTA */}
          <div className="flex items-center gap-2 shrink-0">
            {isPreviewMode && onExitToPos && (
              <button
                type="button"
                onClick={onExitToPos}
                className={`md:hidden px-2.5 py-1.5 rounded-lg border ${theme.surfaceBorder} text-[11px] font-semibold cursor-pointer whitespace-nowrap`}
              >
                Tutup Preview
              </button>
            )}
            <PWAInstallButton variant="compact" appTitle={storefront.storeName} />
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 ${theme.accentBg} ${theme.accentHover}`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Keranjang ({totalCartItems})</span>
            </button>
          </div>
        </div>
      </header>

      {/* COMPACT STORE HEADER STRIP */}
      <section id="beranda" className="max-w-7xl mx-auto w-full px-3 sm:px-5 pt-3 pb-3">
        <div
          className={`rounded-xl border ${theme.surfaceBorder} ${theme.surfaceBg} p-3 sm:p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center`}
        >
          <div className="md:col-span-8 space-y-1.5 min-w-0">
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium ${theme.textMuted}`}>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                  openStatus.isOpenNow
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                }`}
              >
                <Clock className="w-3 h-3" />
                <span>{openStatus.statusLabel}</span>
              </span>
              <span className="font-semibold text-current">{openStatus.detailLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Hanya Ambil di Toko (Tanpa Pengantaran)</span>
              <span aria-hidden="true">·</span>
              <span>{storefront.products.length} Menu</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug">
              {storefront.onlineStoreTitle}
            </h1>
            <p className={`text-xs sm:text-sm leading-relaxed line-clamp-2 ${theme.textMuted}`}>
              {storefront.onlineStoreDescription}
            </p>
            <div className={`flex flex-wrap items-center gap-2 text-[11px] pt-0.5 ${theme.textMuted}`}>
              <MapPin className={`w-3.5 h-3.5 shrink-0 ${theme.accentText}`} />
              <span className="font-semibold text-current">
                Lokasi Ambil: {storefront.storeAddress || storefront.storeName}
              </span>
              {storefront.onlineStoreWhatsapp ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">WA +{storefront.onlineStoreWhatsapp}</span>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <a
                href="#jam-operasional"
                className={`font-semibold underline underline-offset-2 ${theme.accentText}`}
              >
                Jadwal Buka
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="#lokasi-toko"
                className={`font-semibold underline underline-offset-2 ${theme.accentText}`}
              >
                Cek Rute &amp; Maps
              </a>
            </div>
          </div>

          <div className="md:col-span-4">
            <div className={`h-24 sm:h-28 rounded-lg overflow-hidden border ${theme.surfaceBorder} relative`}>
              {heroImageSrc ? (
                <img
                  src={heroImageSrc}
                  alt={storefront.onlineStoreTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`w-full h-full flex flex-col items-center justify-center p-3 text-center ${
                    isDarkTheme ? 'bg-zinc-900' : 'bg-stone-100'
                  }`}
                >
                  <Store className={`w-6 h-6 mb-1 ${theme.accentText}`} />
                  <p className="text-xs font-bold truncate max-w-full">{storefront.storeName}</p>
                </div>
              )}
              <div
                className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${theme.heroOverlay}`}
              />
            </div>
          </div>
        </div>

        {!openStatus.isOpenNow && (
          <div className="mt-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Toko Online sedang tutup saat ini</strong> ({openStatus.detailLabel}).{' '}
                {openStatus.nextOpenLabel
                  ? `${openStatus.nextOpenLabel}. `
                  : ''}
                Anda tetap dapat melihat katalog produk &amp; jadwal lengkap toko.
              </span>
            </div>
            <a
              href="#jam-operasional"
              className="font-bold underline underline-offset-2 whitespace-nowrap"
            >
              Lihat Jam Buka Setiap Hari
            </a>
          </div>
        )}
      </section>

      {/* COMPACT MENU CATALOG SECTION */}
      <main id="katalog" className="max-w-7xl mx-auto w-full px-3 sm:px-5 pb-20 space-y-4 flex-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCategory === cat
                    ? theme.activeTabBg
                    : `${theme.surfaceBg} border ${theme.surfaceBorder} ${theme.textMuted}`
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64 shrink-0">
            <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${theme.textMuted}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari menu atau produk..."
              className={`w-full pl-8 pr-3 py-1.5 rounded-lg border ${theme.surfaceBorder} ${theme.surfaceBg} text-xs`}
            />
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div
            className={`rounded-xl ${theme.surfaceBg} border ${theme.surfaceBorder} p-8 text-center space-y-1.5`}
          >
            <Package className={`w-8 h-8 mx-auto ${theme.textMuted}`} />
            <p className="text-sm font-semibold">Produk tidak ditemukan</p>
            <p className={`text-xs ${theme.textMuted}`}>
              Coba ubah kata kunci pencarian atau pilih kategori lainnya.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3">
            {filteredProducts.map((p) => {
              const activeUnit = getProductActiveUnit(p);
              const outOfStock = p.stock <= 0;
              const cartEntry = cart.find(
                (c) => c.product.id === p.id && c.unit.unitName === activeUnit.unitName
              );
              return (
                <article
                  key={p.id}
                  className={`rounded-xl ${theme.surfaceBg} border ${theme.surfaceBorder} overflow-hidden flex flex-col`}
                >
                  <div className="h-24 sm:h-28 w-full overflow-hidden bg-stone-100/80 dark:bg-zinc-800/60 relative shrink-0">
                    {p.photoUrl ? (
                      <img
                        src={p.photoUrl}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                        <span className={`text-lg font-extrabold tracking-tight ${theme.accentText}`}>
                          {p.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span className={`text-[10px] truncate max-w-full ${theme.textMuted}`}>
                          {p.brand || p.category}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className={`text-[10px] truncate ${theme.textMuted}`}>
                        {p.category}
                        {p.brand ? ` · ${p.brand}` : ''}
                      </p>
                      <h2 className="text-xs font-semibold leading-snug line-clamp-2 min-h-[2rem]">
                        {p.name}
                      </h2>
                      <p className={`text-xs sm:text-sm font-bold font-mono tabular-nums ${theme.accentText}`}>
                        {formatRupiah(activeUnit.sellPrice)}
                        <span className={`text-[10px] font-normal ${theme.textMuted}`}>
                          /{activeUnit.unitName}
                        </span>
                      </p>
                      {storefront.onlineStoreShowStock && (
                        <p className={`text-[10px] font-mono tabular-nums ${theme.textMuted}`}>
                          {outOfStock
                            ? 'Stok habis'
                            : `Stok: ${formatNumber(p.stock)} ${p.baseUnit}`}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1.5 border-t border-black/5 dark:border-white/5">
                      {p.units.length > 1 && (
                        <select
                          value={activeUnit.unitName}
                          onChange={(e) =>
                            setSelectedUnits((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          aria-label={`Pilih satuan ${p.name}`}
                          className={`w-full px-2 py-1 rounded-md border ${theme.surfaceBorder} ${theme.surfaceBg} text-[11px] font-medium`}
                        >
                          {p.units.map((u) => (
                            <option key={u.unitName} value={u.unitName}>
                              {u.unitName} · {formatRupiah(u.sellPrice)}
                            </option>
                          ))}
                        </select>
                      )}
                      {cartEntry ? (
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(p.id, activeUnit.unitName, -1)}
                            aria-label={`Kurangi ${p.name}`}
                            className={`w-7 h-7 rounded-md border ${theme.surfaceBorder} flex items-center justify-center cursor-pointer`}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-mono font-bold tabular-nums">
                            {cartEntry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => addToCart(p)}
                            aria-label={`Tambah ${p.name}`}
                            className={`w-7 h-7 rounded-md text-white flex items-center justify-center cursor-pointer ${theme.accentBg} ${theme.accentHover}`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(p)}
                          className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-1 ${theme.accentBg} ${theme.accentHover}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{outOfStock ? 'Habis' : 'Tambah'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* LOKASI TOKO & ARAH RUTE MAPS (CUSTOMER KE TOKO) */}
        <section
          id="lokasi-toko"
          className={`rounded-xl ${theme.surfaceBg} border ${theme.surfaceBorder} p-4 space-y-3`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <MapPin className={`w-4 h-4 ${theme.accentText}`} />
                <span>Lokasi Toko &amp; Arah Rute (Customer ke Toko)</span>
              </h2>
              <p className={`text-xs ${theme.textMuted}`}>
                {storefront.storeAddress || storefront.storeName}
                {resolvedStoreCoords
                  ? ` · Koordinat ${resolvedStoreCoords.latitude.toFixed(5)}, ${resolvedStoreCoords.longitude.toFixed(5)}`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLocateCustomer}
                disabled={locatingCustomer}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${theme.surfaceBorder} text-xs font-semibold cursor-pointer disabled:opacity-60 hover:bg-black/5 dark:hover:bg-white/5`}
              >
                <LocateFixed className={`w-3.5 h-3.5 ${theme.accentText}`} />
                <span>
                  {locatingCustomer
                    ? 'Membaca GPS...'
                    : customerLocation
                    ? 'Perbarui Titik Saya'
                    : 'Cek Jarak & Arah Dari Lokasi Saya'}
                </span>
              </button>

              <a
                href={directionsMapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors ${theme.accentBg} ${theme.accentHover}`}
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Buka Rute di Aplikasi Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>

              <a
                href={pinMapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${theme.surfaceBorder} text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Titik Toko</span>
              </a>
            </div>
          </div>

          {locationError && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
              {locationError}
            </p>
          )}

          {customerLocation && routeSummary ? (
            <div
              className={`rounded-xl border ${theme.surfaceBorder} p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center`}
            >
              <div className="md:col-span-5 flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-xl border ${theme.surfaceBorder} flex items-center justify-center shrink-0`}
                >
                  <Compass
                    className={`w-6 h-6 ${theme.accentText} transition-transform duration-300`}
                    style={{ transform: `rotate(${routeSummary.bearingDeg}deg)` }}
                  />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-bold">
                    Arah: Menuju {routeSummary.cardinalDirection} ({routeSummary.bearingDeg}°)
                  </p>
                  <p className={`text-xs font-mono font-semibold ${theme.accentText}`}>
                    Estimasi Jarak ~{routeSummary.distanceLabel} · ±{routeSummary.etaMinutes} menit
                  </p>
                  <p className={`text-[11px] ${theme.textMuted}`}>
                    Titik Anda: {customerLocation.latitude.toFixed(5)},{' '}
                    {customerLocation.longitude.toFixed(5)}
                    {customerLocation.accuracy ? ` (±${customerLocation.accuracy} m)` : ''}
                  </p>
                </div>
              </div>

              <div className="md:col-span-7 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="truncate max-w-[42%]">Titik Anda</span>
                  <span className={`font-mono ${theme.accentText}`}>
                    ~{routeSummary.distanceLabel}
                  </span>
                  <span className="truncate max-w-[42%] text-right">{storefront.storeName}</span>
                </div>
                <div className="relative h-6 flex items-center">
                  <span className="w-3 h-3 rounded-full bg-sky-600 ring-4 ring-sky-500/20 shrink-0" />
                  <div className="flex-1 h-0.5 mx-1.5 border-t-2 border-dashed border-current opacity-40" />
                  <Navigation
                    className={`w-4 h-4 shrink-0 ${theme.accentText}`}
                    style={{ transform: 'rotate(90deg)' }}
                  />
                  <div className="flex-1 h-0.5 mx-1.5 border-t-2 border-dashed border-current opacity-40" />
                  <MapPin className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                </div>
                <p className={`text-[11px] ${theme.textMuted}`}>
                  Klik <strong>Buka Rute di Aplikasi Maps</strong> untuk navigasi belokan demi belokan otomatis dari titik Anda ke {storefront.storeName}.
                </p>
              </div>
            </div>
          ) : customerLocation && !resolvedStoreCoords ? (
            <p className={`text-xs ${theme.textMuted}`}>
              Titik GPS Anda terdeteksi ({customerLocation.latitude.toFixed(5)},{' '}
              {customerLocation.longitude.toFixed(5)}). Klik{' '}
              <strong>Buka Rute di Aplikasi Maps</strong> untuk langsung diarahkan ke alamat toko:{' '}
              <strong>{storefront.storeAddress || storefront.storeName}</strong>.
            </p>
          ) : (
            <p className={`text-xs ${theme.textMuted}`}>
              Tekan <strong>Cek Jarak &amp; Arah Dari Lokasi Saya</strong> untuk melihat jarak &amp; arah kompas di halaman ini, atau tekan <strong>Buka Rute di Aplikasi Maps</strong> untuk navigasi langsung ke lokasi toko.
            </p>
          )}
        </section>

        {/* JADWAL JAM BUKA & TUTUP SETIAP HARI */}
        <section
          id="jam-operasional"
          className={`rounded-xl ${theme.surfaceBg} border ${theme.surfaceBorder} p-4 space-y-3`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Clock className={`w-4 h-4 ${theme.accentText}`} />
                <span>Waktu Buka &amp; Tutup Toko Online Setiap Hari</span>
              </h2>
              <p className={`text-xs ${theme.textMuted}`}>
                {openStatus.detailLabel}
                {!openStatus.isOpenNow && openStatus.nextOpenLabel
                  ? ` · ${openStatus.nextOpenLabel}`
                  : ''}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold ${
                openStatus.isOpenNow
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
              }`}
            >
              {openStatus.statusLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {openStatus.schedule.map((row) => {
              const isToday = row.day === openStatus.todayKey;
              const hoursLabel = !row.isOpen
                ? 'Tutup / Libur'
                : row.openTime === row.closeTime
                ? 'Buka 24 Jam'
                : `${row.openTime} – ${row.closeTime}`;
              return (
                <div
                  key={row.day}
                  className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                    isToday
                      ? `border-current ${theme.accentText} bg-black/[0.03] dark:bg-white/[0.04]`
                      : `${theme.surfaceBorder}`
                  }`}
                >
                  <span className="font-bold flex items-center gap-1.5">
                    <span>{WEEKDAY_LABELS_ID[row.day]}</span>
                    {isToday && (
                      <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 text-[10px]">
                        Hari Ini
                      </span>
                    )}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      row.isOpen ? theme.textPrimary : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {hoursLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* COMPACT HOW IT WORKS */}
        <section
          id="cara-pesan"
          className={`rounded-xl ${theme.surfaceBg} border ${theme.surfaceBorder} p-4 space-y-2.5`}
        >
          <h2 className="text-sm font-bold">Cara Pesan &amp; Pengambilan di Lokasi Toko</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold">01. Pilih Menu di Katalog</p>
              <p className={theme.textMuted}>
                Tambahkan barang dan jumlah yang ingin dipesan sesuai stok toko.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-semibold">02. Kirim ke POS &amp; WhatsApp</p>
              <p className={theme.textMuted}>
                Isi nama &amp; WhatsApp Anda agar pesanan masuk otomatis ke kasir dan WhatsApp toko.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-semibold">03. Ambil Langsung di Toko</p>
              <p className={theme.textMuted}>
                Tanpa pengantaran — pesanan diambil langsung di {storefront.storeAddress || storefront.storeName}.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* COMPACT FLOATING CHECKOUT BAR */}
      {totalCartItems > 0 && !drawerOpen && (
        <div className="fixed bottom-3 inset-x-0 z-30 px-3 sm:px-5 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className={`w-full px-4 py-2.5 rounded-xl shadow-lg text-white flex items-center justify-between gap-3 cursor-pointer ${theme.accentBg} ${theme.accentHover}`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>{totalCartItems} item dipilih</span>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold font-mono tabular-nums">
                <span>{formatRupiah(cartSubtotal)}</span>
                <span className="px-2 py-0.5 rounded-md bg-white/20 font-sans">Pesan Sekarang</span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* QUIET FOOTER */}
      <footer className={`border-t ${theme.surfaceBorder} py-4 px-3 sm:px-5 text-xs ${theme.textMuted}`}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <p className="font-semibold">
            {storefront.storeName} · Hanya Ambil di Toko
          </p>
          <span>
            {storefront.storeAddress}
            {storefront.onlineStoreWhatsapp ? ` · WhatsApp +${storefront.onlineStoreWhatsapp}` : ''}
          </span>
        </div>
      </footer>

      {/* SLIDE-OVER CART & WHATSAPP ORDER DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div
            className={`w-full max-w-md h-full ${theme.surfaceBg} ${theme.textPrimary} border-l ${theme.surfaceBorder} flex flex-col shadow-2xl`}
          >
            <div className={`px-5 py-4 border-b ${theme.surfaceBorder} flex items-center justify-between`}>
              <div className="flex items-center gap-2">
                <ShoppingBag className={`w-5 h-5 ${theme.accentText}`} />
                <h2 className="text-base font-bold">Keranjang Pesanan ({totalCartItems})</h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup keranjang"
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {submittedOrder ? (
                <div className="space-y-4 py-2">
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2 text-emerald-900 dark:text-emerald-200">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>Pesanan Masuk ke Antrean Kasir POS!</span>
                    </div>
                    <p className="text-xs leading-relaxed">
                      Nomor pesanan <span className="font-mono font-bold">{submittedOrder.order.orderNumber}</span> atas nama{' '}
                      <strong>{submittedOrder.order.customerName}</strong> ({formatRupiah(submittedOrder.order.totalAmount)}) sudah tersimpan di POS untuk <strong>diambil langsung di lokasi toko</strong> ({storefront.storeAddress || storefront.storeName}).
                    </p>
                    {submittedOrder.order.paymentAccountLabel && (
                      <p className="text-xs font-semibold">
                        Tujuan Transfer: {submittedOrder.order.paymentAccountLabel}
                      </p>
                    )}
                  </div>

                  {submittedOrder.order.paymentProofUrl && (
                    <div className={`rounded-xl border ${theme.surfaceBorder} p-3 space-y-2`}>
                      <p className="text-xs font-bold flex items-center gap-1.5">
                        <ImageIcon className={`w-4 h-4 ${theme.accentText}`} />
                        <span>Bukti Pembayaran Terlampir</span>
                      </p>
                      <img
                        src={submittedOrder.order.paymentProofUrl}
                        alt="Bukti Pembayaran"
                        className="w-full max-h-48 object-contain rounded-lg bg-white border border-stone-200"
                      />
                    </div>
                  )}

                  <div className={`rounded-xl border ${theme.surfaceBorder} p-4 space-y-2.5 text-xs`}>
                    <p className="font-bold text-sm">
                      {submittedOrder.order.paymentProofUrl
                        ? 'Wajib Share Bukti Pembayaran & Pesanan ke WhatsApp'
                        : 'Langkah Terakhir: Kirim ke WhatsApp Toko'}
                    </p>
                    <p className={theme.textMuted}>
                      {submittedOrder.order.paymentProofUrl
                        ? `Bagikan foto bukti transfer dan rincian pesanan ini ke WhatsApp kasir (+${storefront.onlineStoreWhatsapp || storefront.storePhone}) agar pembayaran Anda segera diverifikasi.`
                        : `Klik tombol di bawah ini untuk membuka WhatsApp dengan format pesanan otomatis ke nomor +${storefront.onlineStoreWhatsapp || storefront.storePhone}.`}
                    </p>
                    <a
                      href={submittedOrder.waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full mt-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {submittedOrder.order.paymentProofUrl
                          ? 'Kirim Pesanan & Link Bukti ke WhatsApp'
                          : 'Kirim Pesanan ke WhatsApp'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {submittedOrder.order.paymentProofUrl && (
                      <button
                        type="button"
                        onClick={handleShareProofToWhatsapp}
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg ${theme.accentBg} ${theme.accentHover} text-white text-xs font-semibold cursor-pointer`}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share Foto Bukti + Pesanan (HP / App)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyWaText}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border ${theme.surfaceBorder} text-xs font-semibold cursor-pointer`}
                    >
                      {copiedWa ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedWa ? 'Format Pesanan Disalin' : 'Salin Teks Pesanan'}</span>
                    </button>
                    {shareFeedback && (
                      <p className={`text-[11px] font-medium ${theme.accentText}`}>{shareFeedback}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedOrder(null);
                      setShareFeedback(null);
                      setDrawerOpen(false);
                    }}
                    className={`w-full py-2.5 rounded-lg border ${theme.surfaceBorder} text-xs font-semibold cursor-pointer`}
                  >
                    Belanja Produk Lainnya
                  </button>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <ShoppingBag className={`w-10 h-10 mx-auto ${theme.textMuted}`} />
                  <p className="text-sm font-semibold">Keranjang masih kosong</p>
                  <p className={`text-xs ${theme.textMuted}`}>
                    Pilih produk dari katalog untuk membuat pesanan ke kasir &amp; WhatsApp.
                  </p>
                </div>
              ) : (
                <>
                  <div className={`divide-y ${isDarkTheme ? 'divide-zinc-800' : 'divide-stone-200'}`}>
                    {cart.map((entry) => (
                      <div
                        key={`${entry.product.id}-${entry.unit.unitName}`}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{entry.product.name}</p>
                          <p className={`text-xs font-mono tabular-nums ${theme.textMuted}`}>
                            {formatRupiah(entry.unit.sellPrice)} / {entry.unit.unitName}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQty(entry.product.id, entry.unit.unitName, -1)}
                            aria-label="Kurangi jumlah"
                            className={`w-7 h-7 rounded-md border ${theme.surfaceBorder} flex items-center justify-center cursor-pointer`}
                          >
                            {entry.quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-red-500" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="w-7 text-center text-xs font-mono font-bold tabular-nums">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(entry.product.id, entry.unit.unitName, 1)}
                            aria-label="Tambah jumlah"
                            className={`w-7 h-7 rounded-md border ${theme.surfaceBorder} flex items-center justify-center cursor-pointer`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className={`pt-3 border-t ${theme.surfaceBorder} flex items-center justify-between text-sm font-bold`}>
                    <span>Total Pesanan</span>
                    <span className={`font-mono text-base tabular-nums ${theme.accentText}`}>
                      {formatRupiah(cartSubtotal)}
                    </span>
                  </div>

                  <form id="online-order-form" onSubmit={handleSubmitOrder} className="space-y-3 pt-2">
                    <div className={`rounded-xl border ${theme.surfaceBorder} p-3 space-y-1 text-xs`}>
                      <div className="flex items-center gap-1.5 font-bold">
                        <MapPin className={`w-3.5 h-3.5 shrink-0 ${theme.accentText}`} />
                        <span>Hanya Ambil di Lokasi Toko (Tanpa Pengantaran)</span>
                      </div>
                      <p className={theme.textMuted}>
                        Lokasi ambil: {storefront.storeAddress || storefront.storeName}
                      </p>
                    </div>

                    <p className="text-xs font-bold uppercase tracking-wide opacity-75">
                      Data Pemesan
                    </p>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nama Lengkap Anda *"
                      className={`w-full px-3 py-2 rounded-lg border ${theme.surfaceBorder} ${theme.surfaceBg} text-sm`}
                    />
                    <input
                      type="tel"
                      required
                      value={customerWhatsapp}
                      onChange={(e) => setCustomerWhatsapp(e.target.value)}
                      placeholder="Nomor WhatsApp (cth: 0812...) *"
                      className={`w-full px-3 py-2 rounded-lg border ${theme.surfaceBorder} ${theme.surfaceBg} text-sm font-mono`}
                    />

                    <div>
                      <label className="block text-xs font-semibold mb-1.5">Metode Pembayaran</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          { id: 'TUNAI', label: 'Cash / Tunai' },
                          { id: 'QRIS', label: 'QRIS' },
                          { id: 'TRANSFER', label: 'Bank / E-Wallet' },
                        ] as const).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setPaymentMethod(m.id);
                              setFormError(null);
                              if (m.id === 'TRANSFER' && activePaymentAccounts.length > 0 && !selectedPaymentAccountId) {
                                setSelectedPaymentAccountId(activePaymentAccounts[0].id);
                              }
                            }}
                            className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                              paymentMethod === m.id
                                ? theme.activeTabBg + ' border-transparent'
                                : `${theme.surfaceBorder} ${theme.textMuted}`
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {paymentMethod === 'TUNAI' && (
                      <div className={`rounded-xl border ${theme.surfaceBorder} p-3 text-xs ${theme.textMuted}`}>
                        Pembayaran <strong>Cash / Tunai</strong> dilakukan langsung di kasir saat pengambilan pesanan di toko.
                      </div>
                    )}

                    {paymentMethod === 'QRIS' && (
                      <div className={`rounded-xl border ${theme.surfaceBorder} p-3 text-center space-y-2`}>
                        {storefront.qrisImageUrl ? (
                          <img
                            src={storefront.qrisImageUrl}
                            alt="QRIS Toko"
                            referrerPolicy="no-referrer"
                            className="w-44 h-44 object-contain mx-auto bg-white p-2 rounded-xl border border-stone-200"
                          />
                        ) : (
                          <QrCode className={`w-12 h-12 mx-auto ${theme.textMuted}`} />
                        )}
                        <p className="text-xs font-bold font-mono tabular-nums">
                          Nominal Bayar: {formatRupiah(cartSubtotal)}
                        </p>
                        <p className={`text-[11px] ${theme.textMuted}`}>
                          {storefront.qrisImageUrl
                            ? 'Scan kode QRIS di atas lalu upload foto bukti pembayarannya di bawah.'
                            : 'QRIS toko belum diunggah. Silakan hubungi WhatsApp toko atau pilih metode lain.'}
                        </p>
                      </div>
                    )}

                    {paymentMethod === 'TRANSFER' && (
                      <div className={`rounded-xl border ${theme.surfaceBorder} p-3 space-y-2.5`}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold">Pilih Rekening Bank / E-Wallet</span>
                          <span className="font-mono font-bold tabular-nums">{formatRupiah(cartSubtotal)}</span>
                        </div>
                        {activePaymentAccounts.length === 0 ? (
                          <p className={`text-[11px] leading-relaxed ${theme.textMuted}`}>
                            Rekening Bank / E-Wallet toko belum diatur. Silakan konfirmasi nomor tujuan ke WhatsApp toko lalu upload bukti pembayaran di bawah.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {activePaymentAccounts.map((acc) => {
                              const isSelected = resolvedSelectedAccount?.id === acc.id;
                              return (
                                <div
                                  key={acc.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => setSelectedPaymentAccountId(acc.id)}
                                  onKeyDown={(ev) => {
                                    if (ev.key === 'Enter' || ev.key === ' ') {
                                      ev.preventDefault();
                                      setSelectedPaymentAccountId(acc.id);
                                    }
                                  }}
                                  className={`rounded-lg border p-2.5 text-xs transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                                      : `${theme.surfaceBorder}`
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 font-bold">
                                      {acc.type === 'EWALLET' ? (
                                        <Wallet className={`w-3.5 h-3.5 ${theme.accentText}`} />
                                      ) : (
                                        <Building2 className={`w-3.5 h-3.5 ${theme.accentText}`} />
                                      )}
                                      <span>{acc.providerName}</span>
                                      <span className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[10px] font-semibold">
                                        {acc.type === 'EWALLET' ? 'E-Wallet' : 'Bank'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        void handleCopyAccountNumber(acc.accountNumber);
                                      }}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${theme.surfaceBorder} text-[10px] font-semibold cursor-pointer`}
                                    >
                                      {copiedAccountNumber === acc.accountNumber ? (
                                        <>
                                          <Check className="w-3 h-3 text-emerald-600" />
                                          <span>Disalin</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3 h-3" />
                                          <span>Salin</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                  <p className="font-mono font-bold text-sm mt-1 tracking-wide">
                                    {acc.accountNumber}
                                  </p>
                                  <p className={`text-[11px] ${theme.textMuted}`}>a.n. {acc.accountHolder}</p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {paymentMethod !== 'TUNAI' && (
                      <div className={`rounded-xl border ${theme.surfaceBorder} p-3 space-y-2.5`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold flex items-center gap-1.5">
                            <Camera className={`w-3.5 h-3.5 ${theme.accentText}`} />
                            <span>Upload Bukti Pembayaran (Wajib) *</span>
                          </span>
                          {paymentProofUrl && (
                            <button
                              type="button"
                              onClick={() => setPaymentProofUrl('')}
                              className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                            >
                              Hapus Foto
                            </button>
                          )}
                        </div>

                        {paymentProofUrl ? (
                          <div className="space-y-2">
                            <img
                              src={paymentProofUrl}
                              alt="Preview Bukti Pembayaran"
                              className="w-full max-h-44 object-contain rounded-lg bg-white border border-stone-200"
                            />
                            <label
                              className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border ${theme.surfaceBorder} text-xs font-semibold cursor-pointer`}
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{uploadingProof ? 'Memproses Foto...' : 'Ganti Foto Bukti Pembayaran'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleProofFileChange}
                                className="hidden"
                              />
                            </label>
                          </div>
                        ) : (
                          <label
                            className={`flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-lg border border-dashed ${theme.surfaceBorder} text-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5`}
                          >
                            <Upload className={`w-5 h-5 ${theme.accentText}`} />
                            <span className="text-xs font-semibold">
                              {uploadingProof ? 'Memproses Foto...' : 'Pilih Foto / Screenshot Bukti Transfer'}
                            </span>
                            <span className={`text-[11px] ${theme.textMuted}`}>
                              Wajib diisi &amp; akan dibagikan ke kasir + WhatsApp toko
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleProofFileChange}
                              className="hidden"
                            />
                          </label>
                        )}
                      </div>
                    )}

                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Perkiraan jam ambil di toko / catatan (opsional)"
                      className={`w-full px-3 py-2 rounded-lg border ${theme.surfaceBorder} ${theme.surfaceBg} text-sm`}
                    />

                    {formError && (
                      <p className="text-xs text-red-600 dark:text-red-400 font-medium">{formError}</p>
                    )}
                  </form>
                </>
              )}
            </div>

            {!submittedOrder && cart.length > 0 && (
              <div className={`p-5 border-t ${theme.surfaceBorder} space-y-2`}>
                {!openStatus.isOpenNow && (
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                    Toko sedang tutup ({openStatus.detailLabel}).{' '}
                    {openStatus.nextOpenLabel || 'Silakan kirim pesanan saat toko buka.'}
                  </p>
                )}
                <button
                  type="submit"
                  form="online-order-form"
                  disabled={submitting || !openStatus.isOpenNow}
                  className="w-full py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>
                    {!openStatus.isOpenNow
                      ? 'Toko Sedang Tutup'
                      : submitting
                      ? 'Mengirim ke POS...'
                      : 'Pesan ke Web POS & WhatsApp'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
