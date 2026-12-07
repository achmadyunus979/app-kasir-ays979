import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bluetooth,
  Building2,
  Check,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Laptop,
  Link2,
  LocateFixed,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Percent,
  Plus,
  Printer,
  QrCode,
  Radar,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Sun,
  Trash2,
  Upload,
  Usb,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { PosDatabaseState } from '../data/seedData';
import type {
  AiVoiceName,
  AppMenuId,
  AttendanceConfig,
  ConfigurableRole,
  KaryawanMenuAccess,
  OnlineStoreDayHours,
  Outlet,
  PaperWidth,
  PaymentAccountInfo,
  SavedPrinter,
  StoreSettings,
  StoreSummary,
  User,
  WeekdayKey,
} from '../types/pos';
import { formatDateTime } from '../utils/formatters';
import {
  ALL_TOGGLEABLE_MENUS,
  canUserAccessMenu,
  CONFIGURABLE_ROLES,
  createAllMenusAccess,
  createDefaultKaryawanAccess,
  getEffectiveRoleMenuAccess,
  getEffectiveUserMenuAccess,
  hasCustomUserMenuOverride,
  isMenuGloballyEnabled,
} from '../utils/menuPermissions';
import {
  getAuthorizedBluetoothPrinters,
  isRunningInIframe,
  printThermalBluetoothWeb,
  printThermalBrowserDialog,
  printThermalSerialWeb,
  scanAndPairBluetoothPrinter,
  scanAndPairSerialPrinter,
  upsertSavedPrinter,
  type ThermalPrintResult,
} from '../utils/receiptExport';
import {
  ONLINE_STORE_THEME_OPTIONS,
  WEEKDAY_LABELS_ID,
  buildOnlineStoreUrl,
  buildStoreMapsPinUrl,
  createDefaultOperatingHours,
  parseMapsCoordinatesFromUrl,
  resolveMapsLinkViaServer,
  sanitizeOperatingHours,
  sanitizeStoreSlug,
} from '../utils/onlineStore';
import {
  announcePosVoice,
  buildDebtDueAnnouncementText,
  buildLowStockAnnouncementText,
  buildOnlineOrderAnnouncementText,
  evaluateDebtDueAlert,
} from '../utils/voiceAnnouncer';
import {
  ACTIVE_APP_ICON_STORAGE_KEY,
  AYS979_APP_LOGOS,
  installAppLogoAsDeviceIcon,
  renderLogoToPngDataUrl,
  type AppLogoOption,
} from '../utils/appLogos';
import { ResetAppModal } from './ResetAppModal';
import { useAppLanguage } from '../utils/i18n';
import {
  isValidSyncEmail,
  normalizeSyncEmail,
  sanitizeRoomCode,
  type RoomAllowedEmailEntry,
  type RoomLinkLocalInfo,
  type RoomSyncMeta,
} from '../utils/roomSync';

interface SettingsViewProps {
  currentUser: User;
  isDeveloper: boolean;
  stores: StoreSummary[];
  activeStoreId: string;
  allUsers: User[];
  allDatabaseState: PosDatabaseState;
  settings: StoreSettings;
  attendanceConfig: AttendanceConfig;
  outlets: Outlet[];
  onSwitchStore: (storeId: string) => void;
  onCreateStore: (payload: {
    storeName: string;
    storeAddress?: string;
    storePhone?: string;
    adminUsername?: string;
    adminFullName?: string;
    adminPassword?: string;
  }) => { ok: boolean; storeId?: string; error?: string };
  onDeleteStore: (storeId: string) => { ok: boolean; error?: string };
  onUpdateSettings: (patch: Partial<StoreSettings>) => void;
  onToggleAttendanceEnabled: (enabled: boolean) => void;
  onSetMenuEnabled: (menuId: AppMenuId, enabled: boolean) => void;
  onSetAllMenusEnabled: (enabled: boolean) => void;
  onSetRoleMenuAccess: (role: ConfigurableRole, access: KaryawanMenuAccess) => void;
  onResetRoleMenuAccess: (role: ConfigurableRole) => void;
  onSetUserMenuAccess: (userId: string, access: KaryawanMenuAccess | null) => void;
  onSetKaryawanMenuAccess: (userId: string, access: KaryawanMenuAccess) => void;
  onSaveOutlet: (outlet: Outlet) => void;
  onDeleteOutlet: (id: string) => void;
  onChangePassword: (oldPass: string, newPass: string) => { ok: boolean; message: string };
  onSwitchAccount: (targetUserId: string) => { ok: boolean; error?: string };
  onOpenDeveloperConsole: () => void;
  onResetDemoData: () => void;
  onResetToZero: (options: { resetPemilikCredentials: boolean }) => {
    ok: boolean;
    error?: string;
  };
  onPreviewOnlineStore?: () => void;
  onLogout: () => void;
  onNotify: (msg: string) => void;
  roomSync?: {
    roomLink: RoomLinkLocalInfo | null;
    roomMeta: RoomSyncMeta | null;
    isRoomUnlocked: boolean;
    serverRoomLockRequired: boolean;
    kvAvailable: boolean;
    lastSyncAt: number | null;
    syncing: boolean;
    error: string | null;
  };
  onConfigureRoomSync?: (payload: {
    roomCode: string;
    ownerEmail: string;
    roomPassword?: string;
    currentRoomPassword?: string;
    allowedEmails: Array<{
      email: string;
      role?: User['role'];
      userId?: string;
      label?: string;
    }>;
    enabled: boolean;
  }) => Promise<{ ok: boolean; error?: string; meta?: RoomSyncMeta; kvSaved?: boolean }>;
  onSyncRoomNow?: () => Promise<boolean>;
  onDetachLocalRoom?: () => void;
  openRoomSyncSignal?: number;
}

type SettingsSectionId =
  | 'ACCESS_CONTROL'
  | 'ROOM_SYNC'
  | 'THEME'
  | 'AI_VOICE'
  | 'TAX_LOYALTY'
  | 'STORE_PROFILE'
  | 'APP_LOGOS'
  | 'ONLINE_STORE'
  | 'PRINTER'
  | 'PAYMENT_ECOMMERCE'
  | 'OUTLETS'
  | 'PASSWORD'
  | 'DEVELOPER';

const ALL_SETTINGS_SECTION_IDS: SettingsSectionId[] = [
  'ACCESS_CONTROL',
  'ROOM_SYNC',
  'THEME',
  'AI_VOICE',
  'TAX_LOYALTY',
  'STORE_PROFILE',
  'APP_LOGOS',
  'ONLINE_STORE',
  'PRINTER',
  'PAYMENT_ECOMMERCE',
  'OUTLETS',
  'PASSWORD',
  'DEVELOPER',
];

interface SettingsAccordionCardProps {
  isOpen: boolean;
  onToggle: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: React.ReactNode;
  borderClass?: string;
  children: React.ReactNode;
}

const SettingsAccordionCard: React.FC<SettingsAccordionCardProps> = ({
  isOpen,
  onToggle,
  icon,
  title,
  subtitle,
  badge,
  borderClass = 'border-slate-200 dark:border-slate-800',
  children,
}) => (
  <div
    className={`rounded-xl bg-white dark:bg-slate-900 border ${borderClass} overflow-hidden transition-shadow ${
      isOpen ? 'shadow-sm' : ''
    }`}
  >
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
            {title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {badge && (
          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 max-w-[190px] truncate">
            {badge}
          </span>
        )}
        <ChevronDown
          className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-teal-600 dark:text-teal-400' : ''
          }`}
        />
      </div>
    </button>

    {isOpen && (
      <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-200 dark:border-slate-800">
        {children}
      </div>
    )}
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  isDeveloper,
  stores: _stores,
  activeStoreId: _activeStoreId,
  allUsers,
  allDatabaseState,
  settings,
  attendanceConfig,
  outlets,
  onSwitchStore: _onSwitchStore,
  onCreateStore: _onCreateStore,
  onDeleteStore: _onDeleteStore,
  onUpdateSettings,
  onToggleAttendanceEnabled: _onToggleAttendanceEnabled,
  onSetMenuEnabled,
  onSetAllMenusEnabled,
  onSetRoleMenuAccess,
  onResetRoleMenuAccess,
  onSetUserMenuAccess,
  onSetKaryawanMenuAccess: _onSetKaryawanMenuAccess,
  onSaveOutlet,
  onDeleteOutlet,
  onChangePassword,
  onSwitchAccount,
  onOpenDeveloperConsole,
  onResetDemoData,
  onResetToZero,
  onPreviewOnlineStore,
  onLogout,
  onNotify,
  roomSync,
  onConfigureRoomSync,
  onSyncRoomNow,
  onDetachLocalRoom,
  openRoomSyncSignal,
}) => {
  const { t } = useAppLanguage();
  const canEditStore = isDeveloper || currentUser.role === 'ADMIN' || currentUser.role === 'PEMILIK';
  const canManageOutlets = currentUser.role === 'PEMILIK';
  const canManageOnlineStore = currentUser.role === 'PEMILIK';
  const canManageOnlineStoreHours =
    currentUser.role === 'PEMILIK' || currentUser.role === 'ADMIN';
  const canAccessDeveloperMenu = canUserAccessMenu(
    currentUser,
    'DEVELOPER',
    settings,
    attendanceConfig
  );
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const [showZeroResetModal, setShowZeroResetModal] = useState(false);
  const [openSections, setOpenSections] = useState<Partial<Record<SettingsSectionId, boolean>>>({});
  const toggleSection = (id: SettingsSectionId) => {
    setOpenSections((prev) => {
      const openCount = ALL_SETTINGS_SECTION_IDS.filter((key) => Boolean(prev[key])).length;
      if (prev[id] && openCount === 1) {
        return {};
      }
      return { [id]: true };
    });
  };
  const anySectionOpen = ALL_SETTINGS_SECTION_IDS.some((id) => Boolean(openSections[id]));

  useEffect(() => {
    if (openRoomSyncSignal && openRoomSyncSignal > 0) {
      setOpenSections({ ROOM_SYNC: true });
    }
  }, [openRoomSyncSignal]);
  const [accessControlTab, setAccessControlTab] = useState<'ROLES' | 'USERS' | 'MENUS'>('ROLES');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | ConfigurableRole>('ALL');

  const [storeName, setStoreName] = useState(settings.storeName);
  const [storeAddress, setStoreAddress] = useState(settings.storeAddress);
  const [storePhone, setStorePhone] = useState(settings.storePhone);
  const [taxPercent, setTaxPercent] = useState(String(settings.taxPercent));
  const [pointsPerAmount, setPointsPerAmount] = useState(String(settings.pointsPerAmount));
  const [printerName, setPrinterName] = useState(settings.printerName);
  const [printerAddress, setPrinterAddress] = useState(settings.printerAddress);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter);
  const [printerTestStatus, setPrinterTestStatus] = useState<ThermalPrintResult | null>(null);
  const [scanningBt, setScanningBt] = useState(false);

  // Online Storefront state (Pemilik customizes link & appearance)
  const [onlineSlug, setOnlineSlug] = useState(
    settings.onlineStoreSlug || sanitizeStoreSlug(settings.storeName)
  );
  const [onlineWhatsapp, setOnlineWhatsapp] = useState(
    settings.onlineStoreWhatsapp || settings.storePhone
  );
  const [onlineTitle, setOnlineTitle] = useState(
    settings.onlineStoreTitle || `Belanja Online di ${settings.storeName}`
  );
  const [onlineDescription, setOnlineDescription] = useState(
    settings.onlineStoreDescription ||
      'Pesan produk favorit langsung dari katalog toko kami. Pesanan otomatis terhubung ke kasir dan WhatsApp toko.'
  );
  const [onlineMapsUrl, setOnlineMapsUrl] = useState(settings.onlineStoreMapsUrl || '');
  const [onlineLatitude, setOnlineLatitude] = useState<number | undefined>(
    settings.onlineStoreLatitude
  );
  const [onlineLongitude, setOnlineLongitude] = useState<number | undefined>(
    settings.onlineStoreLongitude
  );
  const [onlineOperatingHours, setOnlineOperatingHours] = useState<OnlineStoreDayHours[]>(() =>
    sanitizeOperatingHours(settings.onlineStoreOperatingHours)
  );
  const [resolvingMapsLink, setResolvingMapsLink] = useState(false);
  const [capturingStoreGps, setCapturingStoreGps] = useState(false);
  const [copiedOnlineLink, setCopiedOnlineLink] = useState(false);

  const inIframe = useMemo(() => isRunningInIframe(), []);
  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';
  const savedPrinters = settings.savedPrinters || [];

  useEffect(() => {
    setStoreName(settings.storeName);
    setStoreAddress(settings.storeAddress);
    setStorePhone(settings.storePhone);
    setTaxPercent(String(settings.taxPercent));
    setPointsPerAmount(String(settings.pointsPerAmount));
    setPrinterName(settings.printerName);
    setPrinterAddress(settings.printerAddress);
    setReceiptFooter(settings.receiptFooter);
  }, [
    settings.storeName,
    settings.storeAddress,
    settings.storePhone,
    settings.taxPercent,
    settings.pointsPerAmount,
    settings.printerName,
    settings.printerAddress,
    settings.receiptFooter,
  ]);

  // Only sync Online Store form fields when the saved Web Toko Online fields or active store change
  useEffect(() => {
    setOnlineSlug(settings.onlineStoreSlug || sanitizeStoreSlug(settings.storeName));
    setOnlineWhatsapp(
      typeof settings.onlineStoreWhatsapp === 'string'
        ? settings.onlineStoreWhatsapp
        : settings.storePhone
    );
    setOnlineTitle(
      typeof settings.onlineStoreTitle === 'string'
        ? settings.onlineStoreTitle
        : `Belanja Online di ${settings.storeName}`
    );
    setOnlineDescription(
      typeof settings.onlineStoreDescription === 'string'
        ? settings.onlineStoreDescription
        : 'Pesan produk favorit langsung dari katalog toko kami. Pesanan otomatis terhubung ke kasir dan WhatsApp toko.'
    );
    setOnlineMapsUrl(settings.onlineStoreMapsUrl || '');
    setOnlineLatitude(settings.onlineStoreLatitude);
    setOnlineLongitude(settings.onlineStoreLongitude);
    setOnlineOperatingHours(sanitizeOperatingHours(settings.onlineStoreOperatingHours));
  }, [
    _activeStoreId,
    settings.onlineStoreSlug,
    settings.onlineStoreWhatsapp,
    settings.onlineStoreTitle,
    settings.onlineStoreDescription,
    settings.onlineStoreMapsUrl,
    settings.onlineStoreLatitude,
    settings.onlineStoreLongitude,
    settings.onlineStoreOperatingHours,
    settings.onlineStoreSavedAt,
  ]);

  useEffect(() => {
    let active = true;
    getAuthorizedBluetoothPrinters().then((authorized) => {
      if (!active || authorized.length === 0) return;
      let merged = [...(settings.savedPrinters || [])];
      let changed = false;
      authorized.forEach((dev) => {
        if (!merged.some((p) => p.id === dev.id)) {
          merged = upsertSavedPrinter(merged, {
            id: dev.id,
            name: dev.name,
            address: dev.id,
            connectionType: 'BLE',
            paperWidth: settings.paperWidth,
            lastConnectedAt: Date.now(),
          });
          changed = true;
        }
      });
      if (changed) {
        onUpdateSettings({ savedPrinters: merged });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // New / Edit Outlet (Pemilik only)
  const [newOutletName, setNewOutletName] = useState('');
  const [newOutletAddress, setNewOutletAddress] = useState('');
  const [newOutletPhone, setNewOutletPhone] = useState('');
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);

  // Voice test feedback
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceTestStatus, setVoiceTestStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Change password
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [passStatus, setPassStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Bank & E-Wallet Payment Accounts
  const [payAccType, setPayAccType] = useState<'BANK' | 'EWALLET'>('BANK');
  const [payProvider, setPayProvider] = useState('');
  const [payNumber, setPayNumber] = useState('');
  const [payHolder, setPayHolder] = useState('');

  // Multi-Email Google Room Sync
  const existingRoomCode = roomSync?.roomMeta?.roomCode || roomSync?.roomLink?.roomCode || '';
  const [syncRoomCode, setSyncRoomCode] = useState<string>(existingRoomCode);
  const [syncOwnerEmail, setSyncOwnerEmail] = useState<string>(
    roomSync?.roomMeta?.ownerEmail ||
      roomSync?.roomLink?.ownerEmail ||
      roomSync?.roomLink?.email ||
      ''
  );
  const [syncEnabled, setSyncEnabled] = useState<boolean>(
    roomSync?.roomMeta?.enabled ?? roomSync?.roomLink?.enabled ?? true
  );
  const [syncAllowedEmails, setSyncAllowedEmails] = useState<RoomAllowedEmailEntry[]>(
    roomSync?.roomMeta?.allowedEmails || []
  );
  const [syncNewEmail, setSyncNewEmail] = useState('');
  const [syncNewEmailUserId, setSyncNewEmailUserId] = useState('');
  const [syncNewEmailLabel, setSyncNewEmailLabel] = useState('');
  const [syncNewRoomPass, setSyncNewRoomPass] = useState('');
  const [syncCurrentRoomPass, setSyncCurrentRoomPass] = useState('');
  const [showSyncNewRoomPass, setShowSyncNewRoomPass] = useState(false);
  const [showSyncCurrentRoomPass, setShowSyncCurrentRoomPass] = useState(false);
  const [syncSaveFeedback, setSyncSaveFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [copiedRoomInvite, setCopiedRoomInvite] = useState(false);

  useEffect(() => {
    if (roomSync?.roomMeta) {
      const ownerNorm = normalizeSyncEmail(roomSync.roomMeta.ownerEmail);
      setSyncRoomCode(roomSync.roomMeta.roomCode);
      setSyncOwnerEmail(roomSync.roomMeta.ownerEmail);
      setSyncEnabled(roomSync.roomMeta.enabled);
      setSyncAllowedEmails(
        roomSync.roomMeta.allowedEmails.map((entry) => ({
          ...entry,
          role: normalizeSyncEmail(entry.email) === ownerNorm ? 'PEMILIK' : 'ADMIN',
        }))
      );
    } else if (roomSync?.roomLink) {
      setSyncRoomCode(roomSync.roomLink.roomCode);
      if (roomSync.roomLink.ownerEmail || roomSync.roomLink.email) {
        setSyncOwnerEmail(roomSync.roomLink.ownerEmail || roomSync.roomLink.email);
      }
      setSyncEnabled(roomSync.roomLink.enabled);
    }
  }, [
    roomSync?.roomMeta?.roomCode,
    roomSync?.roomMeta?.ownerEmail,
    roomSync?.roomMeta?.enabled,
    roomSync?.roomMeta?.revision,
    roomSync?.roomLink?.roomCode,
  ]);

  const handleAddAllowedGoogleEmail = () => {
    const email = normalizeSyncEmail(syncNewEmail);
    const owner = normalizeSyncEmail(syncOwnerEmail);
    if (!isValidSyncEmail(email)) {
      setSyncSaveFeedback({
        ok: false,
        text: 'Format email Google tidak valid (contoh: kasir@gmail.com).',
      });
      return;
    }
    if (email === owner) {
      setSyncSaveFeedback({
        ok: false,
        text: 'Email Pemilik Utama (Developer) sudah otomatis terdaftar sebagai Pemilik.',
      });
      return;
    }
    setSyncAllowedEmails((prev) => {
      const nextEntry: RoomAllowedEmailEntry = {
        email,
        role: 'ADMIN',
        ...(syncNewEmailUserId ? { userId: syncNewEmailUserId } : {}),
        ...(syncNewEmailLabel.trim() ? { label: syncNewEmailLabel.trim().slice(0, 40) } : {}),
        addedAt: Date.now(),
      };
      const existingIdx = prev.findIndex((e) => normalizeSyncEmail(e.email) === email);
      if (existingIdx >= 0) {
        return prev.map((e, idx) => (idx === existingIdx ? nextEntry : e));
      }
      return [...prev, nextEntry];
    });
    setSyncNewEmail('');
    setSyncNewEmailUserId('');
    setSyncNewEmailLabel('');
    setSyncSaveFeedback(null);
  };

  const handleSaveRoomSyncConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConfigureRoomSync) return;
    setSyncSaveFeedback(null);
    const cleanedRoomCode = syncRoomCode
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    if (cleanedRoomCode.length < 3) {
      setSyncSaveFeedback({
        ok: false,
        text: 'Tulis Kode Room / Toko minimal 3 karakter (huruf, angka, atau tanda hubung).',
      });
      return;
    }
    const owner = normalizeSyncEmail(syncOwnerEmail);
    if (!isValidSyncEmail(owner)) {
      setSyncSaveFeedback({
        ok: false,
        text: 'Masukkan email Google Pemilik Utama (Developer) yang valid.',
      });
      return;
    }
    const res = await onConfigureRoomSync({
      roomCode: cleanedRoomCode,
      ownerEmail: owner,
      ...(syncNewRoomPass.trim() ? { roomPassword: syncNewRoomPass.trim() } : {}),
      ...(syncCurrentRoomPass.trim() ? { currentRoomPassword: syncCurrentRoomPass.trim() } : {}),
      allowedEmails: syncAllowedEmails
        .filter((entry) => normalizeSyncEmail(entry.email) !== owner)
        .map((entry) => ({
          email: entry.email,
          role: 'ADMIN' as const,
          ...(entry.userId ? { userId: entry.userId } : {}),
          label: entry.label,
        })),
      enabled: syncEnabled,
    });
    if (!res.ok) {
      setSyncSaveFeedback({
        ok: false,
        text: res.error || 'Gagal menyimpan pengaturan sinkronisasi room.',
      });
      return;
    }
    setSyncNewRoomPass('');
    setSyncCurrentRoomPass('');
    setSyncSaveFeedback({
      ok: true,
      text: res.meta?.enabled
        ? `Room "${res.meta.roomCode}" aktif (${res.meta.allowedEmails.length} email terdaftar). Email tambahan masuk sebagai Admin & sinkron real-time.`
        : `Kunci & sinkronisasi Room "${res.meta?.roomCode}" dinonaktifkan.`,
    });
  };

  const handleCopyRoomInviteInfo = async () => {
    const code = sanitizeRoomCode(syncRoomCode);
    const owner = normalizeSyncEmail(syncOwnerEmail);
    const invitedList = syncAllowedEmails.filter((e) => normalizeSyncEmail(e.email) !== owner);
    const emailsText =
      invitedList.length > 0
        ? invitedList
            .map((e) => `- ${e.email} [Admin]${e.label ? ` (${e.label})` : ''}`)
            .join('\n')
        : `- ${owner} [Pemilik Utama - Developer]`;
    const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const snippet = [
      `Akses Room Kasir AysPOS (${settings.storeName})`,
      appOrigin ? `Link Aplikasi: ${appOrigin}` : '',
      `Kode Room: ${code}`,
      `Email Google Terdaftar (Role Admin):`,
      emailsText,
      `Sandi Khusus Room: (minta langsung ke Pemilik / Admin)`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedRoomInvite(true);
      onNotify('Info akses room berhasil disalin');
      setTimeout(() => setCopiedRoomInvite(false), 2000);
    } catch {
      onNotify('Gagal menyalin ke clipboard');
    }
  };

  // Ays979PosPro App Icon Gallery
  const [activeAppIconId, setActiveAppIconId] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(ACTIVE_APP_ICON_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as { id?: string }) : null;
      return parsed?.id || AYS979_APP_LOGOS[0].id;
    } catch {
      return AYS979_APP_LOGOS[0].id;
    }
  });
  const [applyingIconId, setApplyingIconId] = useState<string | null>(null);
  const [appIconMessage, setAppIconMessage] = useState<string | null>(null);

  const selectedLogoPreview =
    AYS979_APP_LOGOS.find((item) => item.id === activeAppIconId) || AYS979_APP_LOGOS[0];

  const handleDownloadAppLogo = async (opt: AppLogoOption) => {
    try {
      const pngUrl = await renderLogoToPngDataUrl(opt.imageSrc, 512, 0.2);
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `Ays979PosPro-${opt.id}-512x512.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      onNotify(`Logo "${opt.name}" berhasil diunduh (PNG 512x512)`);
    } catch {
      onNotify('Gagal mengunduh gambar logo');
    }
  };

  const handleUseAsStoreLogo = async (opt: AppLogoOption) => {
    if (!canEditStore) return;
    try {
      const pngUrl = await renderLogoToPngDataUrl(opt.imageSrc, 256, 0.16);
      onUpdateSettings({ logoUrl: pngUrl });
      setActiveAppIconId(opt.id);
      setAppIconMessage(`"${opt.name}" diterapkan sebagai Logo Toko & struk.`);
      onNotify(`Logo toko diubah ke ${opt.name}`);
    } catch {
      onNotify('Gagal memproses logo toko');
    }
  };

  const handleInstallAsDeviceIcon = async (opt: AppLogoOption) => {
    setApplyingIconId(opt.id);
    setAppIconMessage(null);
    try {
      const res = await installAppLogoAsDeviceIcon(opt);
      setActiveAppIconId(opt.id);
      setAppIconMessage(res.message);
      onNotify(res.message);
    } catch {
      setAppIconMessage('Gagal memasang ikon aplikasi.');
    } finally {
      setApplyingIconId(null);
    }
  };

  const handleAddPaymentAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditStore) return;
    const providerName = payProvider.trim();
    const accountNumber = payNumber.trim();
    const accountHolder = payHolder.trim();
    if (!providerName || !accountNumber) {
      onNotify('Nama Bank/E-Wallet dan nomor rekening/HP wajib diisi');
      return;
    }
    const nextAccount: PaymentAccountInfo = {
      id: `pay-${Date.now()}`,
      type: payAccType,
      providerName,
      accountNumber,
      accountHolder: accountHolder || settings.storeName,
      isActive: true,
    };
    const current = Array.isArray(settings.paymentAccounts) ? settings.paymentAccounts : [];
    onUpdateSettings({ paymentAccounts: [...current, nextAccount] });
    setPayProvider('');
    setPayNumber('');
    setPayHolder('');
    onNotify(`${payAccType === 'BANK' ? 'Bank' : 'E-Wallet'} ${providerName} ditambahkan`);
  };

  const handleTogglePaymentAccount = (id: string) => {
    if (!canEditStore) return;
    const current = Array.isArray(settings.paymentAccounts) ? settings.paymentAccounts : [];
    onUpdateSettings({
      paymentAccounts: current.map((acc) =>
        acc.id === id ? { ...acc, isActive: !acc.isActive } : acc
      ),
    });
  };

  const handleDeletePaymentAccount = (id: string) => {
    if (!canEditStore) return;
    const current = Array.isArray(settings.paymentAccounts) ? settings.paymentAccounts : [];
    onUpdateSettings({
      paymentAccounts: current.filter((acc) => acc.id !== id),
    });
    onNotify('Akun pembayaran dihapus');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSettings({ logoUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleQrisUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawDataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 384;
          const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
          const w = Math.max(64, Math.round((img.width || maxDim) * scale));
          const h = Math.max(64, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            onUpdateSettings({ qrisImageUrl: rawDataUrl, printQris: true });
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const optimized = canvas.toDataURL('image/png');
          onUpdateSettings({ qrisImageUrl: optimized, printQris: true });
        } catch {
          onUpdateSettings({ qrisImageUrl: rawDataUrl, printQris: true });
        }
      };
      img.onerror = () => {
        onUpdateSettings({ qrisImageUrl: rawDataUrl, printQris: true });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleTestAiVoice = async () => {
    setTestingVoice(true);
    setVoiceTestStatus(null);
    const res = await announcePosVoice(
      `Transaksi berhasil oleh kasir ${currentUser.fullName}, pembeli Budi Santoso untuk 3 item. Total seratus dua puluh lima ribu rupiah. Pembayaran seratus lima puluh ribu rupiah via Tunai, kembalian dua puluh lima ribu rupiah. Terima kasih.`,
      { ...settings, aiVoiceEnabled: true }
    );
    setTestingVoice(false);
    if (res.ok) {
      setVoiceTestStatus({ ok: true, text: 'Suara AI berhasil diputar.' });
    } else {
      setVoiceTestStatus({
        ok: false,
        text: res.error || 'Gagal memutar suara AI.',
      });
    }
  };

  const handleTestOnlineOrderVoice = async () => {
    setTestingVoice(true);
    setVoiceTestStatus(null);
    const sampleAnnouncement = buildOnlineOrderAnnouncementText({
      id: 'sample-online-order',
      orderNumber: 'WEB-TEST-001',
      storeSlug: sanitizeStoreSlug(settings.onlineStoreSlug || settings.storeName),
      customerName: 'Siti Aminah',
      customerWhatsapp: '081234567890',
      customerAddress: settings.storeAddress || 'Ambil di Lokasi Toko',
      paymentMethod: 'QRIS',
      items: [],
      totalAmount: 85000,
      status: 'NEW',
      createdAt: Date.now(),
    });
    const res = await announcePosVoice(
      sampleAnnouncement,
      { ...settings, aiVoiceEnabled: true },
      undefined,
      { fallbackToBrowser: true }
    );
    setTestingVoice(false);
    if (res.ok) {
      setVoiceTestStatus({
        ok: true,
        text: 'Suara notifikasi pesanan online berhasil diputar.',
      });
    } else {
      setVoiceTestStatus({
        ok: false,
        text: res.error || 'Gagal memutar suara notifikasi pesanan online.',
      });
    }
  };

  const handleTestLowStockVoice = async () => {
    setTestingVoice(true);
    setVoiceTestStatus(null);
    const realLow = allDatabaseState.products.filter((p) => p.stock <= p.minStock);
    const targetList =
      realLow.length > 0
        ? realLow
        : [
            {
              id: 'sample-low',
              name: 'Sirup Hazelnut Bottle 750ml',
              sku: 'SKU-SYR-750',
              barcode: '8991001100066',
              category: 'Bahan Minuman',
              brand: 'Monin Craft',
              costPrice: 95000,
              sellPrice: 135000,
              baseUnit: 'botol',
              units: [{ unitName: 'botol', multiplier: 1, sellPrice: 135000 }],
              stock: 3,
              minStock: 6,
              outletId: 'out-1',
              isBom: false,
              bomItems: [],
              lastSoldAt: Date.now(),
              createdAt: Date.now(),
            },
          ];
    const res = await announcePosVoice(
      buildLowStockAnnouncementText(targetList),
      { ...settings, aiVoiceEnabled: true },
      undefined,
      { fallbackToBrowser: true }
    );
    setTestingVoice(false);
    setVoiceTestStatus(
      res.ok
        ? { ok: true, text: 'Suara peringatan stok menipis berhasil diputar.' }
        : { ok: false, text: res.error || 'Gagal memutar suara stok menipis.' }
    );
  };

  const handleTestDebtDueVoice = async () => {
    setTestingVoice(true);
    setVoiceTestStatus(null);
    const realDue = allDatabaseState.transactions
      .map((tx) => evaluateDebtDueAlert(tx))
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const targetAlerts =
      realDue.length > 0
        ? realDue
        : [
            {
              tx: {
                id: 'sample-debt',
                invoiceNumber: 'INV-SAMPLE-003',
                shiftId: 'shf-2',
                outletId: 'out-1',
                outletName: 'Outlet Utama',
                cashierId: 'usr-1',
                cashierName: currentUser.fullName,
                customerName: 'Budi Santoso',
                customerWhatsapp: '081288990011',
                subtotal: 175000,
                discountAmount: 0,
                taxPercent: 0,
                taxAmount: 0,
                totalAmount: 175000,
                totalCost: 112000,
                paymentMethod: 'PIUTANG' as const,
                paidAmount: 50000,
                changeAmount: 0,
                status: 'COMPLETED' as const,
                debtPaidAmount: 50000,
                dueDate: Date.now() + 86400_000 * 2,
                items: [],
                createdAt: Date.now(),
              },
              remaining: 125000,
              daysUntilDue: 2,
              urgencyLabel: 'Jatuh Tempo H-2',
            },
          ];
    const res = await announcePosVoice(
      buildDebtDueAnnouncementText(targetAlerts),
      { ...settings, aiVoiceEnabled: true },
      undefined,
      { fallbackToBrowser: true }
    );
    setTestingVoice(false);
    setVoiceTestStatus(
      res.ok
        ? { ok: true, text: 'Suara pengingat hutang jatuh tempo H-2 berhasil diputar.' }
        : { ok: false, text: res.error || 'Gagal memutar suara hutang jatuh tempo.' }
    );
  };

  const handleOnlineBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSettings({ onlineStoreBannerUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDetectCoordsFromMapsUrl = async () => {
    const raw = onlineMapsUrl.trim();
    if (!raw) {
      onNotify('Tempel link Google Maps toko terlebih dahulu');
      return;
    }
    const direct = parseMapsCoordinatesFromUrl(raw);
    if (direct) {
      setOnlineLatitude(direct.latitude);
      setOnlineLongitude(direct.longitude);
      onNotify(
        `Koordinat toko terdeteksi: ${direct.latitude.toFixed(6)}, ${direct.longitude.toFixed(6)}`
      );
      return;
    }
    setResolvingMapsLink(true);
    try {
      const res = await resolveMapsLinkViaServer(raw);
      if (!res.ok) {
        onNotify(res.error || 'Gagal membaca koordinat dari link Maps');
        return;
      }
      if (typeof res.latitude === 'number' && typeof res.longitude === 'number') {
        setOnlineLatitude(res.latitude);
        setOnlineLongitude(res.longitude);
        onNotify(
          `Koordinat berhasil diambil dari link Maps: ${res.latitude.toFixed(6)}, ${res.longitude.toFixed(6)}`
        );
      } else {
        onNotify(
          'Link Maps valid, namun koordinat tidak tercantum. Anda dapat memakai tombol "Ambil GPS Toko" di lokasi toko.'
        );
      }
    } finally {
      setResolvingMapsLink(false);
    }
  };

  const handleCaptureStoreGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Browser atau perangkat tidak mendukung GPS');
      return;
    }
    setCapturingStoreGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setOnlineLatitude(lat);
        setOnlineLongitude(lng);
        if (!onlineMapsUrl.trim()) {
          setOnlineMapsUrl(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
        }
        setCapturingStoreGps(false);
        onNotify(`Titik GPS toko berhasil diambil: ${lat}, ${lng}`);
      },
      (err) => {
        setCapturingStoreGps(false);
        onNotify(`Gagal mengambil GPS toko (${err.message || 'izin lokasi ditolak'})`);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleUpdateDayHours = (day: WeekdayKey, patch: Partial<OnlineStoreDayHours>) => {
    setOnlineOperatingHours((prev) =>
      prev.map((row) => (row.day === day ? { ...row, ...patch } : row))
    );
  };

  const handleApplyMondayHoursToAll = () => {
    const monday = onlineOperatingHours.find((d) => d.day === 'MON') || onlineOperatingHours[0];
    if (!monday) return;
    setOnlineOperatingHours((prev) =>
      prev.map((row) => ({
        ...row,
        isOpen: monday.isOpen,
        openTime: monday.openTime,
        closeTime: monday.closeTime,
      }))
    );
    onNotify('Jam buka & tutup Senin diterapkan ke semua hari (klik Simpan untuk menyimpan)');
  };

  const handleResetDefaultOperatingHours = () => {
    setOnlineOperatingHours(createDefaultOperatingHours());
    onNotify('Jam operasional direset ke default 08:00 – 21:00 (klik Simpan untuk menyimpan)');
  };

  const handleSaveOnlineStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageOnlineStore && !canManageOnlineStoreHours) return;

    if (!canManageOnlineStore && canManageOnlineStoreHours) {
      onUpdateSettings({
        onlineStoreOperatingHours: sanitizeOperatingHours(onlineOperatingHours),
        onlineStoreSavedAt: Date.now(),
      });
      onNotify('Jadwal buka & tutup Web Toko Online berhasil disimpan permanen');
      return;
    }

    const cleanSlug = sanitizeStoreSlug(onlineSlug || settings.storeName);
    setOnlineSlug(cleanSlug);

    const trimmedMapsUrl = onlineMapsUrl.trim();
    let finalLat = onlineLatitude;
    let finalLng = onlineLongitude;

    if (trimmedMapsUrl && (typeof finalLat !== 'number' || typeof finalLng !== 'number')) {
      const direct = parseMapsCoordinatesFromUrl(trimmedMapsUrl);
      if (direct) {
        finalLat = direct.latitude;
        finalLng = direct.longitude;
      } else {
        const resolved = await resolveMapsLinkViaServer(trimmedMapsUrl);
        if (
          resolved.ok &&
          typeof resolved.latitude === 'number' &&
          typeof resolved.longitude === 'number'
        ) {
          finalLat = resolved.latitude;
          finalLng = resolved.longitude;
        }
      }
      if (typeof finalLat === 'number' && typeof finalLng === 'number') {
        setOnlineLatitude(finalLat);
        setOnlineLongitude(finalLng);
      }
    }

    onUpdateSettings({
      onlineStoreSlug: cleanSlug,
      onlineStoreWhatsapp: onlineWhatsapp.trim(),
      onlineStoreTitle: onlineTitle.trim() || `Belanja Online di ${settings.storeName}`,
      onlineStoreDescription: onlineDescription.trim(),
      onlineStoreMapsUrl: trimmedMapsUrl || undefined,
      onlineStoreLatitude: typeof finalLat === 'number' ? finalLat : undefined,
      onlineStoreLongitude: typeof finalLng === 'number' ? finalLng : undefined,
      onlineStoreOperatingHours: sanitizeOperatingHours(onlineOperatingHours),
      onlineStoreSavedAt: Date.now(),
    });
    onNotify(
      'Pengaturan Toko Online, Jam Operasional & Maps berhasil disimpan permanen dan tidak akan berubah otomatis'
    );
  };

  const activeOnlineStoreUrl = buildOnlineStoreUrl(
    onlineSlug || settings.onlineStoreSlug || settings.storeName
  );

  const handleCopyOnlineStoreUrl = async () => {
    try {
      await navigator.clipboard.writeText(activeOnlineStoreUrl);
      setCopiedOnlineLink(true);
      onNotify('Link Toko Online disalin ke clipboard');
      setTimeout(() => setCopiedOnlineLink(false), 2000);
    } catch {
      onNotify('Gagal menyalin link otomatis');
    }
  };

  const handleSaveStoreProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      storeName: storeName.trim() || settings.storeName,
      storeAddress: storeAddress.trim(),
      storePhone: storePhone.trim(),
    });
  };

  const handleSaveTaxAndLoyalty = (e: React.FormEvent) => {
    e.preventDefault();
    const taxNum = Math.max(0, Math.min(100, Number(taxPercent) || 0));
    const ptsNum = Math.max(1000, Number(pointsPerAmount) || 10000);
    onUpdateSettings({
      taxPercent: taxNum,
      pointsPerAmount: ptsNum,
    });
  };

  const applySavedPrinter = (printer: SavedPrinter) => {
    const nextList = upsertSavedPrinter(settings.savedPrinters, printer);
    setPrinterName(printer.name);
    setPrinterAddress(printer.address);
    onUpdateSettings({
      printerName: printer.name,
      printerAddress: printer.address,
      activePrinterId: printer.id,
      savedPrinters: nextList,
    });
  };

  const handleDeleteSavedPrinter = (id: string) => {
    const nextList = savedPrinters.filter((p) => p.id !== id);
    const nextActive = settings.activePrinterId === id ? nextList[0]?.id : settings.activePrinterId;
    onUpdateSettings({
      savedPrinters: nextList,
      activePrinterId: nextActive,
    });
  };

  const handleSavePrinter = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = printerName.trim() || 'Thermal Printer';
    const cleanAddress = printerAddress.trim();
    const manualPrinter: SavedPrinter = {
      id: cleanAddress ? `manual-${cleanAddress}` : `manual-${cleanName.toLowerCase().replace(/\s+/g, '-')}`,
      name: cleanName,
      address: cleanAddress || 'Manual',
      connectionType: 'MANUAL',
      paperWidth: settings.paperWidth,
      lastConnectedAt: Date.now(),
    };
    onUpdateSettings({
      printerName: cleanName,
      printerAddress: cleanAddress,
      receiptFooter: receiptFooter.trim(),
      activePrinterId: manualPrinter.id,
      savedPrinters: upsertSavedPrinter(settings.savedPrinters, manualPrinter),
    });
    setPrinterTestStatus({
      ok: true,
      message: `Printer "${cleanName}" disimpan ke daftar perangkat.`,
    });
  };

  const buildSampleLines = () => [
    settings.storeName.toUpperCase(),
    settings.storeAddress,
    '--------------------------------',
    'TES CETAK PRINTER THERMAL',
    `Lebar: ${settings.paperWidth === 'MM_58' ? '58mm' : '80mm'}`,
    `Printer: ${printerName || 'Thermal Printer'}`,
    `Waktu: ${formatDateTime(Date.now())}`,
    '--------------------------------',
    settings.receiptFooter,
  ];

  const handleScanNearbyBluetooth = async () => {
    setScanningBt(true);
    const res = await scanAndPairBluetoothPrinter(settings.paperWidth);
    setScanningBt(false);
    setPrinterTestStatus(res);
    if (res.printer) {
      applySavedPrinter(res.printer);
    }
    if (res.ok) onNotify(res.message);
  };

  const handleScanNearbySerial = async () => {
    setScanningBt(true);
    const res = await scanAndPairSerialPrinter(settings.paperWidth);
    setScanningBt(false);
    setPrinterTestStatus(res);
    if (res.printer) {
      applySavedPrinter(res.printer);
    }
    if (res.ok) onNotify(res.message);
  };

  const handleTestBluetoothPrint = async (preferredId?: string) => {
    const res = await printThermalBluetoothWeb(
      buildSampleLines(),
      preferredId || settings.activePrinterId,
      settings.paperWidth,
      settings
    );
    setPrinterTestStatus(res);
    if (res.printer) {
      applySavedPrinter(res.printer);
    }
    if (res.ok) onNotify(res.message);
  };

  const handleTestSerialPrint = async () => {
    const res = await printThermalSerialWeb(buildSampleLines(), 9600, settings);
    setPrinterTestStatus(res);
    if (res.ok) onNotify(res.message);
  };

  const handleTestDriverPrint = () => {
    const res = printThermalBrowserDialog(buildSampleLines(), settings);
    setPrinterTestStatus(res);
    if (res.ok) onNotify(res.message);
  };

  const handleAddOutlet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOutletName.trim()) return;
    onSaveOutlet({
      id: '',
      name: newOutletName.trim(),
      address: newOutletAddress.trim() || '-',
      phone: newOutletPhone.trim() || '-',
      isMain: false,
    });
    setNewOutletName('');
    setNewOutletAddress('');
    setNewOutletPhone('');
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass !== confirmPass) {
      setPassStatus({ ok: false, text: 'Konfirmasi password baru tidak cocok' });
      return;
    }
    const res = onChangePassword(oldPass, newPass);
    setPassStatus({ ok: res.ok, text: res.message });
    if (res.ok) {
      setOldPass('');
      setNewPass('');
      setConfirmPass('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('Pengaturan Sistem & Perangkat', 'System & Device Settings')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t(
              'Klik salah satu menu pengaturan di bawah untuk membuka atau menutup pengaturannya.',
              'Click any setting category below to expand or collapse its options.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (anySectionOpen) {
                setOpenSections({});
              } else {
                const next: Partial<Record<SettingsSectionId, boolean>> = {};
                ALL_SETTINGS_SECTION_IDS.forEach((id) => {
                  next[id] = true;
                });
                setOpenSections(next);
              }
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            {anySectionOpen ? t('Ringkas Semua', 'Collapse All') : t('Buka Semua', 'Expand All')}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>
              {t('Keluar Akun', 'Sign Out')} ({currentUser.username})
            </span>
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* 1. KONTROL MENU & HAK AKSES SEMUA ROLE (KHUSUS AKUN PEMILIK) */}
        {currentUser.role === 'PEMILIK' && (
          <SettingsAccordionCard
            isOpen={Boolean(openSections.ACCESS_CONTROL)}
            onToggle={() => toggleSection('ACCESS_CONTROL')}
            icon={<SlidersHorizontal className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
            title={t(
              'Kontrol Menu & Hak Akses Semua Role (Khusus Pemilik)',
              'Menu Control & Role Access Rights (Owner Only)'
            )}
            subtitle={t(
              'Atur hak akses menu untuk role Admin, kustomisasi per akun, dan aktif/nonaktif menu global',
              'Configure menu permissions for Admin roles, per-account overrides, and global menu toggles'
            )}
            badge={t('Khusus Pemilik', 'Owner Only')}
            borderClass="border-teal-200 dark:border-teal-900"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onSetAllMenusEnabled(true)}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Aktifkan Semua Menu
                </button>
                <button
                  type="button"
                  onClick={() => onSetAllMenusEnabled(false)}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
                >
                  Nonaktifkan Semua Menu
                </button>
              </div>

            {/* SUB-TABS KONTROL AKSES */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAccessControlTab('ROLES')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  accessControlTab === 'ROLES'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                Hak Akses Per Role
              </button>
              <button
                type="button"
                onClick={() => setAccessControlTab('USERS')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  accessControlTab === 'USERS'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                Hak Akses Per Akun ({allUsers.filter((u) => u.role !== 'PEMILIK').length})
              </button>
              <button
                type="button"
                onClick={() => setAccessControlTab('MENUS')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  accessControlTab === 'MENUS'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                Aktif / Nonaktif Menu Global
              </button>
            </div>

            {/* TAB 1: HAK AKSES PER ROLE */}
            {accessControlTab === 'ROLES' && (
              <div className="space-y-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Perubahan pada role langsung berlaku untuk seluruh akun dengan role tersebut (kecuali akun yang memiliki pengaturan khusus di tab Per Akun). Akun Pemilik selalu memiliki akses penuh.
                </p>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {CONFIGURABLE_ROLES.map((roleInfo) => {
                    const effRole = getEffectiveRoleMenuAccess(roleInfo.id, settings);
                    const hasSavedRoleConfig = Boolean(settings.roleMenuAccess?.[roleInfo.id]);
                    const toggleRoleMenu = (menuId: AppMenuId, checked: boolean) => {
                      onSetRoleMenuAccess(roleInfo.id, {
                        ...effRole,
                        [menuId]: checked,
                      });
                    };

                    return (
                      <div
                        key={roleInfo.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                Role: {roleInfo.label}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  hasSavedRoleConfig
                                    ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {hasSavedRoleConfig ? 'Kustom Role' : 'Standar'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {roleInfo.description}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onSetRoleMenuAccess(roleInfo.id, createAllMenusAccess(true))
                              }
                              className="px-2 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Semua Menu
                            </button>
                            <button
                              type="button"
                              onClick={() => onResetRoleMenuAccess(roleInfo.id)}
                              className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Reset Default Role
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {ALL_TOGGLEABLE_MENUS.map((m) => {
                            const globallyOn = isMenuGloballyEnabled(
                              m.id,
                              settings,
                              attendanceConfig
                            );
                            return (
                              <label
                                key={m.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-[11px] font-semibold cursor-pointer"
                              >
                                <span className="truncate">
                                  {m.shortLabel}
                                  {!globallyOn && (
                                    <span className="block text-[9px] text-rose-500 font-normal">
                                      (Menu Global Off)
                                    </span>
                                  )}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(effRole[m.id])}
                                  onChange={(e) => toggleRoleMenu(m.id, e.target.checked)}
                                  className="w-3.5 h-3.5 accent-teal-700 shrink-0"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: HAK AKSES PER AKUN (SEMUA ROLE NON-PEMILIK) */}
            {accessControlTab === 'USERS' && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kustomisasi izin menu per akun Admin, atau pilih &ldquo;Ikut Default Role&rdquo; agar mengikuti aturan role-nya.
                  </p>
                  {CONFIGURABLE_ROLES.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setUserRoleFilter('ALL')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          userRoleFilter === 'ALL'
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Semua Role
                      </button>
                      {CONFIGURABLE_ROLES.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setUserRoleFilter(r.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            userRoleFilter === r.id
                              ? 'bg-teal-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {allUsers.filter(
                  (u) =>
                    u.role !== 'PEMILIK' &&
                    (userRoleFilter === 'ALL' || u.role === userRoleFilter)
                ).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500 space-y-2">
                    <p>
                      Belum ada akun untuk filter role ini. Tambahkan akun baru di Master Data atau Developer Console.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenDeveloperConsole}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Buka Developer Console
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 pt-1">
                    {allUsers
                      .filter(
                        (u) =>
                          u.role !== 'PEMILIK' &&
                          (userRoleFilter === 'ALL' || u.role === userRoleFilter)
                      )
                      .map((staff) => {
                        const eff = getEffectiveUserMenuAccess(staff, settings);
                        const isCustom = hasCustomUserMenuOverride(staff.id, settings);
                        const roleInfo = CONFIGURABLE_ROLES.find((r) => r.id === staff.role);
                        const updateMenuFlag = (menuId: AppMenuId, checked: boolean) => {
                          onSetUserMenuAccess(staff.id, {
                            ...eff,
                            [menuId]: checked,
                          });
                        };

                        return (
                          <div
                            key={staff.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                    {staff.fullName}{' '}
                                    <span className="font-mono font-normal text-slate-500">
                                      @{staff.username}
                                    </span>
                                  </p>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                    {roleInfo?.label || staff.role}
                                  </span>
                                  {staff.storeId && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800">
                                      {_stores.find((st) => st.id === staff.storeId)?.storeName || settings.storeName}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      isCustom
                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                    }`}
                                  >
                                    {isCustom ? 'Kustom Akun' : 'Ikut Role'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  Status: {staff.isActive ? 'Aktif' : 'Nonaktif'}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isCustom && (
                                  <button
                                    type="button"
                                    onClick={() => onSetUserMenuAccess(staff.id, null)}
                                    className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    Ikut Default Role
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetUserMenuAccess(staff.id, createDefaultKaryawanAccess())
                                  }
                                  className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Hanya Absensi
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetUserMenuAccess(staff.id, createAllMenusAccess(true))
                                  }
                                  className="px-2 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Aktifkan Semua
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {ALL_TOGGLEABLE_MENUS.map((m) => {
                                const globallyOn = isMenuGloballyEnabled(
                                  m.id,
                                  settings,
                                  attendanceConfig
                                );
                                return (
                                  <label
                                    key={m.id}
                                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-[11px] font-semibold cursor-pointer"
                                  >
                                    <span className="truncate">
                                      {m.shortLabel}
                                      {!globallyOn && (
                                        <span className="block text-[9px] text-rose-500 font-normal">
                                          (Menu Global Off)
                                        </span>
                                      )}
                                    </span>
                                    <input
                                      type="checkbox"
                                      checked={Boolean(eff[m.id])}
                                      onChange={(e) => updateMenuFlag(m.id, e.target.checked)}
                                      className="w-3.5 h-3.5 accent-teal-700 shrink-0"
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: AKTIF / NONAKTIF MENU GLOBAL */}
            {accessControlTab === 'MENUS' && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Menu yang dinonaktifkan secara global disembunyikan &amp; diblokir untuk seluruh akun Admin. Akun Pemilik tetap memiliki akses penuh.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                  {ALL_TOGGLEABLE_MENUS.map((menu) => {
                    const enabled = isMenuGloballyEnabled(menu.id, settings, attendanceConfig);
                    return (
                      <label
                        key={menu.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {menu.label}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                enabled
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              }`}
                            >
                              {enabled ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {menu.description}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) => onSetMenuEnabled(menu.id, e.target.checked)}
                          className="w-4 h-4 accent-teal-700 shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            </div>
          </SettingsAccordionCard>
        )}

        {/* 1B. SINKRONISASI ANTAR EMAIL GOOGLE & SANDI ROOM */}
        {canEditStore && (
          <SettingsAccordionCard
            isOpen={Boolean(openSections.ROOM_SYNC)}
            onToggle={() => toggleSection('ROOM_SYNC')}
            icon={<Mail className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
            title={t(
              'Sinkronisasi Antar Email Google (Multi-Perangkat)',
              'Google Email Multi-Device Sync'
            )}
            subtitle={t(
              'Akses Pemilik & Admin: tambahkan email Google perangkat lain agar sinkron real-time & wajib sandi room saat login',
              'Owner & Admin access: authorize other Google emails to sync store data in real-time behind a store room password'
            )}
            badge={
              roomSync?.isRoomUnlocked && roomSync.roomMeta?.enabled
                ? `${roomSync.roomMeta.roomCode} · ${roomSync.roomMeta.allowedEmails.length} Email`
                : t('Pemilik & Admin · Belum Aktif', 'Owner & Admin · Not Active')
            }
            borderClass="border-teal-200 dark:border-teal-900"
          >
            <form onSubmit={handleSaveRoomSyncConfig} className="space-y-4">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {roomSync?.isRoomUnlocked && roomSync.roomMeta?.enabled
                      ? `Room Aktif: ${roomSync.roomMeta.roomCode}`
                      : 'Aktifkan Room Sinkronisasi Cloud'}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {roomSync?.lastSyncAt
                      ? `Terakhir sinkron: ${formatDateTime(roomSync.lastSyncAt)}`
                      : 'Data produk, stok, transaksi, PO, pelanggan & absensi disinkronkan otomatis antar HP yang terhubung.'}
                  </p>
                  {!roomSync?.kvAvailable && (
                    <p className="text-amber-600 dark:text-amber-400 font-medium">
                      Catatan: Upstash Redis di Vercel belum aktif; sinkronisasi memakai memori sementara server.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {roomSync?.isRoomUnlocked && onSyncRoomNow && (
                    <button
                      type="button"
                      disabled={roomSync.syncing}
                      onClick={async () => {
                        const ok = await onSyncRoomNow();
                        onNotify(ok ? 'Data berhasil disinkronkan sekarang' : 'Gagal menyinkronkan data');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${roomSync.syncing ? 'animate-spin' : ''}`} />
                      <span>{roomSync.syncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyRoomInviteInfo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedRoomInvite ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedRoomInvite ? 'Tersalin' : 'Salin Info Staf'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kode Room / Toko
                  </label>
                  <input
                    type="text"
                    value={syncRoomCode}
                    onChange={(e) => setSyncRoomCode(e.target.value)}
                    placeholder="Tulis kode room toko sendiri (mis. toko-berkah)"
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Dipakai HP Admin/Kasir lain bersama email Google mereka untuk masuk room ini.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email Google Pemilik Utama (Khusus Developer)
                  </label>
                  <input
                    type="email"
                    value={syncOwnerEmail}
                    onChange={(e) => setSyncOwnerEmail(e.target.value)}
                    placeholder="achmadyunus979@gmail.com"
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Role Pemilik khusus untuk Developer Utama dan tidak dapat ditambahkan ke email lain. Hanya Pemilik Utama (atau pemegang sandi room) yang dapat mengatur akses email.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {roomSync?.roomMeta
                      ? 'Sandi Khusus Room Baru (Opsional jika ingin ganti)'
                      : 'Sandi Khusus Masuk Room / Toko (Min. 6 Karakter)'}
                  </label>
                  <div className="relative">
                    <input
                      type={showSyncNewRoomPass ? 'text' : 'password'}
                      value={syncNewRoomPass}
                      onChange={(e) => setSyncNewRoomPass(e.target.value)}
                      placeholder={
                        roomSync?.roomMeta
                          ? 'Kosongkan jika tetap pakai sandi lama'
                          : 'Buat sandi khusus room toko...'
                      }
                      minLength={roomSync?.roomMeta ? undefined : 6}
                      required={!roomSync?.roomMeta}
                      className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSyncNewRoomPass((v) => !v)}
                      aria-label={showSyncNewRoomPass ? 'Sembunyikan sandi room' : 'Lihat sandi room'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                    >
                      {showSyncNewRoomPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {(!roomSync?.isRoomUnlocked ||
                  (roomSync?.roomMeta &&
                    normalizeSyncEmail(roomSync.roomLink?.email) !==
                      normalizeSyncEmail(roomSync.roomMeta.ownerEmail))) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Verifikasi Sandi Room Saat Ini (Jika room sudah terdaftar)
                    </label>
                    <div className="relative">
                      <input
                        type={showSyncCurrentRoomPass ? 'text' : 'password'}
                        value={syncCurrentRoomPass}
                        onChange={(e) => setSyncCurrentRoomPass(e.target.value)}
                        placeholder="Masukkan sandi room saat ini..."
                        className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSyncCurrentRoomPass((v) => !v)}
                        aria-label={
                          showSyncCurrentRoomPass
                            ? 'Sembunyikan sandi room saat ini'
                            : 'Lihat sandi room saat ini'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                      >
                        {showSyncCurrentRoomPass ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Daftar Email Google Terdaftar (Khusus Role Admin) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-950/60">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Daftar Email Google Lain yang Diizinkan (Role Admin)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Email yang ditambahkan otomatis masuk ke role Admin dan menyinkronkan data toko. Role Pemilik khusus milik Developer sehingga tidak dapat ditambahkan ke email lain.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="email"
                    value={syncNewEmail}
                    onChange={(e) => setSyncNewEmail(e.target.value)}
                    placeholder="Email Google lain (mis. kasir.toko@gmail.com)"
                    className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div
                    className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/70 text-xs font-semibold text-teal-800 dark:text-teal-300 flex items-center"
                    title="Role Pemilik khusus milik Developer dan tidak dapat diberikan ke email lain"
                  >
                    Role: Admin
                  </div>
                  <select
                    aria-label="Pilih Akun Admin Spesifik (Opsional)"
                    value={syncNewEmailUserId}
                    onChange={(e) => setSyncNewEmailUserId(e.target.value)}
                    className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Akun Admin Otomatis</option>
                    {allUsers
                      .filter((u) => u.isActive && u.role === 'ADMIN')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} (@{u.username})
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={syncNewEmailLabel}
                    onChange={(e) => setSyncNewEmailLabel(e.target.value)}
                    placeholder="Label (mis. HP Kasir 1)"
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddAllowedGoogleEmail}
                    className="sm:col-span-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="sm:hidden lg:inline">Tambah</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  {syncAllowedEmails.filter(
                    (e) => normalizeSyncEmail(e.email) !== normalizeSyncEmail(syncOwnerEmail)
                  ).length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      Belum ada email tambahan selain Pemilik Utama (Developer).
                    </p>
                  ) : (
                    syncAllowedEmails
                      .filter(
                        (e) => normalizeSyncEmail(e.email) !== normalizeSyncEmail(syncOwnerEmail)
                      )
                      .map((entry) => {
                        const matchingAdminAccounts = allUsers.filter(
                          (u) => u.isActive && u.role === 'ADMIN'
                        );
                        return (
                          <div
                            key={entry.email}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                  {entry.email}
                                </p>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                                  Admin
                                </span>
                              </div>
                              {entry.label && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {entry.label}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {(matchingAdminAccounts.length > 1 || Boolean(entry.userId)) && (
                                <select
                                  aria-label={`Pilih akun Admin untuk ${entry.email}`}
                                  value={entry.userId || ''}
                                  onChange={(e) => {
                                    const nextUid = e.target.value || undefined;
                                    setSyncAllowedEmails((prev) =>
                                      prev.map((item) =>
                                        item.email === entry.email
                                          ? { ...item, role: 'ADMIN', userId: nextUid }
                                          : item
                                      )
                                    );
                                  }}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-800 dark:text-slate-100"
                                >
                                  <option value="">Akun Admin Utama</option>
                                  {matchingAdminAccounts.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.fullName}
                                    </option>
                                  ))}
                                </select>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  setSyncAllowedEmails((prev) =>
                                    prev.filter((item) => item.email !== entry.email)
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 text-[11px] font-semibold cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Cabut Akses</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 cursor-pointer bg-slate-50 dark:bg-slate-950">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Wajibkan Sandi Room Saat Login &amp; Aktifkan Sinkronisasi Real-Time
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Jika aktif, siapa pun (termasuk Pemilik / Admin / Kasir di perangkat baru) harus memasukkan Email Google terdaftar &amp; Sandi Khusus Room untuk membuka dan menyinkronkan data.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={syncEnabled}
                  onChange={(e) => setSyncEnabled(e.target.checked)}
                  className="w-4 h-4 accent-teal-700 shrink-0"
                />
              </label>

              {syncSaveFeedback && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                    syncSaveFeedback.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                      : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'
                  }`}
                >
                  {syncSaveFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={Boolean(roomSync?.syncing)}
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {roomSync?.syncing
                    ? 'Menyimpan & Menyinkronkan...'
                    : 'Simpan Pengaturan Room & Sinkronkan'}
                </button>

                {roomSync?.roomLink && onDetachLocalRoom && (
                  <button
                    type="button"
                    onClick={onDetachLocalRoom}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Lepas Tautan Perangkat Ini
                  </button>
                )}
              </div>
            </form>
          </SettingsAccordionCard>
        )}

        {/* 2. TEMA TAMPILAN APLIKASI */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.THEME)}
          onToggle={() => toggleSection('THEME')}
          icon={
            settings.themeMode === 'DARK' ? (
              <Moon className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            ) : settings.themeMode === 'LIQUID_GLASS' ? (
              <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            ) : (
              <Sun className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            )
          }
          title={t('Tema Tampilan Aplikasi', 'App Appearance Theme')}
          subtitle={t(
            'Pilih mode Cerah, Gelap, atau Liquid Glass transparan modern',
            'Choose Light, Dark, or modern transparent Liquid Glass mode'
          )}
          badge={
            settings.themeMode === 'DARK'
              ? t('Gelap', 'Dark')
              : settings.themeMode === 'LIQUID_GLASS'
              ? 'Liquid Glass'
              : t('Cerah', 'Light')
          }
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih tampilan antarmuka aplikasi kasir yang paling nyaman digunakan.
            </p>
            <div className="flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800 w-fit">
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeMode: 'LIGHT' })}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  settings.themeMode === 'LIGHT'
                    ? 'bg-white text-teal-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Cerah</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeMode: 'DARK' })}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  settings.themeMode === 'DARK'
                    ? 'bg-slate-800 text-teal-300 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Gelap</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeMode: 'LIQUID_GLASS' })}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  settings.themeMode === 'LIQUID_GLASS'
                    ? 'bg-gradient-to-r from-cyan-500 to-teal-500 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Liquid Glass</span>
              </button>
            </div>
          </div>
        </SettingsAccordionCard>

        {/* 3. SUARA AI KASIR & ABSENSI */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.AI_VOICE)}
          onToggle={() => toggleSection('AI_VOICE')}
          icon={<Volume2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={t('Suara AI Kasir & Absensi', 'AI Cashier & Attendance Voice')}
          subtitle={t(
            'Pengumuman suara otomatis saat transaksi, pesanan online, stok menipis, hutang H-2 & absensi',
            'Automatic voice alerts for checkout, online orders, low stock, due debts D-2 & attendance'
          )}
          badge={
            settings.aiVoiceEnabled !== false
              ? settings.aiVoiceProvider === 'BROWSER'
                ? t('Aktif · Browser', 'Active · Browser')
                : t('Aktif · AI', 'Active · AI')
              : t('Nonaktif', 'Disabled')
          }
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Aktifkan pengumuman suara otomatis di seluruh aktivitas kasir &amp; absensi
              </p>
              <input
                type="checkbox"
                checked={settings.aiVoiceEnabled !== false}
                onChange={(e) => onUpdateSettings({ aiVoiceEnabled: e.target.checked })}
                aria-label="Aktifkan Suara AI"
                className="w-4 h-4 accent-teal-700 shrink-0 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Mesin Suara
                </label>
                <select
                  value={settings.aiVoiceProvider || 'GEMINI_AI'}
                  disabled={settings.aiVoiceEnabled === false}
                  onChange={(e) =>
                    onUpdateSettings({
                      aiVoiceProvider: e.target.value as 'GEMINI_AI' | 'BROWSER',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="GEMINI_AI">Suara AI Natural (Server)</option>
                  <option value="BROWSER">Suara Browser Indonesia (Offline)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Karakter Suara AI
                </label>
                <select
                  value={settings.aiVoiceName || 'Kore'}
                  disabled={
                    settings.aiVoiceEnabled === false ||
                    settings.aiVoiceProvider === 'BROWSER'
                  }
                  onChange={(e) =>
                    onUpdateSettings({ aiVoiceName: e.target.value as AiVoiceName })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="Kore">Kore — Wanita Ramah &amp; Jelas</option>
                  <option value="Zephyr">Zephyr — Wanita Cerah</option>
                  <option value="Puck">Puck — Pria Energik</option>
                  <option value="Charon">Charon — Pria Tegas</option>
                  <option value="Fenrir">Fenrir — Pria Berwibawa</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Notif suara stok menipis (saat login &amp; kasir checkout)</span>
                <input
                  type="checkbox"
                  disabled={settings.aiVoiceEnabled === false}
                  checked={settings.aiVoiceLowStockEnabled !== false}
                  onChange={(e) => onUpdateSettings({ aiVoiceLowStockEnabled: e.target.checked })}
                  className="w-4 h-4 accent-teal-700 shrink-0"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Notif suara hutang jatuh tempo H-2 / mendekati tempo</span>
                <input
                  type="checkbox"
                  disabled={settings.aiVoiceEnabled === false}
                  checked={settings.aiVoiceDebtDueEnabled !== false}
                  onChange={(e) => onUpdateSettings({ aiVoiceDebtDueEnabled: e.target.checked })}
                  className="w-4 h-4 accent-teal-700 shrink-0"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Notif suara operasional (Void/Retur, PO Masuk, Opname, Transfer &amp; Kas Kecil)</span>
                <input
                  type="checkbox"
                  disabled={settings.aiVoiceEnabled === false}
                  checked={settings.aiVoiceOperationalAlertsEnabled !== false}
                  onChange={(e) =>
                    onUpdateSettings({ aiVoiceOperationalAlertsEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-teal-700 shrink-0"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testingVoice}
                onClick={handleTestAiVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{testingVoice ? 'Memproses Suara...' : 'Tes Suara Transaksi'}</span>
              </button>
              <button
                type="button"
                disabled={testingVoice}
                onClick={handleTestOnlineOrderVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Tes Notif Pesanan Online</span>
              </button>
              <button
                type="button"
                disabled={testingVoice}
                onClick={handleTestLowStockVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-600 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Tes Suara Stok Menipis</span>
              </button>
              <button
                type="button"
                disabled={testingVoice}
                onClick={handleTestDebtDueVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-600 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Tes Suara Hutang H-2</span>
              </button>
              {voiceTestStatus && (
                <span
                  className={`text-xs font-medium ${
                    voiceTestStatus.ok
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {voiceTestStatus.text}
                </span>
              )}
            </div>
          </div>
        </SettingsAccordionCard>

        {/* 4. PAJAK PPN & ATURAN POIN LOYALITAS */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.TAX_LOYALTY)}
          onToggle={() => toggleSection('TAX_LOYALTY')}
          icon={<Percent className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={t('Pajak PPN & Aturan Poin Loyalitas', 'VAT Tax & Loyalty Points Rules')}
          subtitle={t(
            'Atur tarif PPN kasir, mode harga inklusif/eksklusif, dan poin pelanggan',
            'Configure POS tax rate, inclusive/exclusive pricing mode, and customer points'
          )}
          badge={`${settings.taxEnabled ? `${t('PPN', 'VAT')} ${settings.taxPercent}%` : t('PPN Off', 'VAT Off')} · ${
            settings.pointsEnabled !== false ? t('Poin Aktif', 'Points On') : t('Poin Off', 'Points Off')
          }`}
        >
          <form onSubmit={handleSaveTaxAndLoyalty} className="space-y-4">

            <div className="space-y-2.5">
              <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Aktifkan PPN otomatis di kasir</span>
                <input
                  type="checkbox"
                  checked={settings.taxEnabled}
                  disabled={!canEditStore}
                  onChange={(e) => onUpdateSettings({ taxEnabled: e.target.checked })}
                  className="w-4 h-4 accent-teal-700"
                />
              </label>

              <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Harga produk sudah termasuk PPN (Inklusif)</span>
                <input
                  type="checkbox"
                  checked={settings.taxInclusive}
                  disabled={!canEditStore}
                  onChange={(e) => onUpdateSettings({ taxInclusive: e.target.checked })}
                  className="w-4 h-4 accent-teal-700"
                />
              </label>

              <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Aktifkan perolehan poin loyalitas (Nominal per 1 Poin)</span>
                <input
                  type="checkbox"
                  checked={settings.pointsEnabled !== false}
                  disabled={!canEditStore}
                  onChange={(e) => onUpdateSettings({ pointsEnabled: e.target.checked })}
                  className="w-4 h-4 accent-teal-700"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Tarif Pajak PPN (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  disabled={!canEditStore}
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  <Award className="w-3.5 h-3.5 inline mr-1 text-teal-600" />
                  Nominal per 1 Poin (Rp)
                  {settings.pointsEnabled === false && (
                    <span className="ml-1.5 text-[11px] font-normal text-amber-600 dark:text-amber-400">
                      (Nonaktif)
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  disabled={!canEditStore || settings.pointsEnabled === false}
                  value={pointsPerAmount}
                  onChange={(e) => setPointsPerAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </div>
            </div>

            {settings.pointsEnabled === false && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perolehan poin belanja pelanggan sedang dinonaktifkan. Transaksi kasir tidak akan menambah poin baru sampai fitur ini diaktifkan kembali.
              </p>
            )}

            {canEditStore && (
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                Simpan Pajak & Poin
              </button>
            )}
          </form>
        </SettingsAccordionCard>

        {/* 5. PROFIL USAHA & LOGO TOKO */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.STORE_PROFILE)}
          onToggle={() => toggleSection('STORE_PROFILE')}
          icon={<Store className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={t('Profil Usaha & Logo Toko', 'Business Profile & Store Logo')}
          subtitle={t(
            'Informasi usaha & logo untuk header aplikasi, nota online, PDF, dan struk thermal',
            'Business info & logo shown in app header, online invoices, PDF, and thermal receipts'
          )}
          badge={settings.storeName}
        >
          <form onSubmit={handleSaveStoreProfile} className="space-y-4">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Informasi usaha &amp; logo ini tampil pada header aplikasi, nota online, PDF, dan struk thermal.
            </p>

          <div className="flex items-center gap-4">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="Logo Toko"
                className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold text-xl border border-teal-200 dark:border-teal-900">
                {settings.storeName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Logo Toko</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!canEditStore}
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {settings.logoUrl && canEditStore && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ logoUrl: undefined })}
                  className="block text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Hapus logo
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Nama Toko / Usaha
            </label>
            <input
              type="text"
              disabled={!canEditStore}
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Alamat Toko (Tampil di Struk & PDF)
            </label>
            <input
              type="text"
              disabled={!canEditStore}
              value={storeAddress}
              onChange={(e) => setStoreAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Telepon / WhatsApp Toko
            </label>
            <input
              type="text"
              disabled={!canEditStore}
              value={storePhone}
              onChange={(e) => setStorePhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
            />
          </div>

          {canEditStore && (
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              Simpan Profil Usaha
            </button>
          )}
        </form>
        </SettingsAccordionCard>

        {/* 6. GALERI LOGO AYS979POSPRO (IKON LAYAR HP & DESKTOP LAPTOP) */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.APP_LOGOS)}
          onToggle={() => toggleSection('APP_LOGOS')}
          icon={<Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />}
          title={t(
            'Pilihan Logo Ays979PosPro — Ikon Layar HP & Desktop Laptop',
            'Ays979PosPro Logo Picker — Phone & Desktop App Icon'
          )}
          subtitle={t(
            'Pilih ikon aplikasi untuk Home Screen HP, Desktop Laptop, atau Logo Toko',
            'Select an app icon for Mobile Home Screen, Desktop Shortcut, or Store Logo'
          )}
          badge={selectedLogoPreview.name}
        >
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih salah satu desain ikon aplikasi untuk tampilan shortcut di Home Screen HP (Android/iPhone), Desktop/Taskbar Laptop, maupun logo toko.
            </p>

            {/* Live Mini Preview Layar HP & Desktop Laptop */}
            <div className="flex items-center gap-4 shrink-0 rounded-xl bg-slate-100/90 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                  <Smartphone className="w-3 h-3" />
                  <span>Layar HP</span>
                </div>
                <div className="flex flex-col items-center">
                  <img
                    src={selectedLogoPreview.imageSrc}
                    alt={selectedLogoPreview.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-[12px] object-cover shadow-md border border-white/60"
                  />
                  <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 mt-1">
                    Ays979PosPro
                  </span>
                </div>
              </div>
              <div className="h-12 w-px bg-slate-300 dark:bg-slate-700" />
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                  <Laptop className="w-3 h-3" />
                  <span>Desktop Laptop</span>
                </div>
                <div className="flex flex-col items-center">
                  <img
                    src={selectedLogoPreview.imageSrc}
                    alt={selectedLogoPreview.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover shadow-md border border-slate-300 dark:border-slate-700"
                  />
                  <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 mt-1">
                    Ays979PosPro
                  </span>
                </div>
              </div>
            </div>
          </div>

          {appIconMessage && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{appIconMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {AYS979_APP_LOGOS.map((opt) => {
              const isSelected = activeAppIconId === opt.id;
              const isBusy = applyingIconId === opt.id;
              return (
                <div
                  key={opt.id}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 ring-1 ring-teal-500/40'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveAppIconId(opt.id)}
                        className="shrink-0 cursor-pointer"
                        title="Pratinjau di layar HP & Laptop"
                      >
                        <img
                          src={opt.imageSrc}
                          alt={opt.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-2xl object-cover shadow-sm border border-slate-200 dark:border-slate-700"
                        />
                      </button>
                      <div className="min-w-0 space-y-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${opt.badgeColor}`}
                        >
                          {opt.styleLabel}
                        </span>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {opt.name}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {opt.description}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleInstallAsDeviceIcon(opt)}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>
                        {isBusy
                          ? 'Memasang...'
                          : isSelected
                          ? 'Aktif di Ikon HP & Laptop'
                          : 'Pasang Ikon HP & Laptop'}
                      </span>
                    </button>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!canEditStore}
                        onClick={() => void handleUseAsStoreLogo(opt)}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        <Store className="w-3 h-3" />
                        <span>Logo Toko</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadAppLogo(opt)}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>PNG 512px</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </SettingsAccordionCard>

        {/* 7. LINK WEB TOKO ONLINE & PESANAN WHATSAPP (KONEK KE POS) */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.ONLINE_STORE)}
          onToggle={() => toggleSection('ONLINE_STORE')}
          icon={<Globe className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={t(
            'Web Toko Online, Jam Buka & Tutup & Pesan WhatsApp',
            'Online Storefront, Open/Close Hours & WhatsApp Orders'
          )}
          subtitle={t(
            'Link katalog publik, jadwal operasional harian, lokasi Maps & tema web toko',
            'Public catalog link, daily opening hours, Maps pin & storefront theme'
          )}
          badge={
            settings.onlineStoreEnabled !== false
              ? t('Toko Online Aktif', 'Storefront Active')
              : t('Nonaktif', 'Disabled')
          }
        >
        <form
          onSubmit={handleSaveOnlineStore}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Link dapat dibuka bebas oleh semua orang tanpa login POS (khusus ambil di lokasi toko, tanpa pengantaran), lalu pesanan otomatis masuk ke kasir dan WhatsApp toko.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              {settings.onlineStoreSavedAt ? (
                <span
                  title={`Disimpan oleh Pemilik pada ${formatDateTime(settings.onlineStoreSavedAt)}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                >
                  <Lock className="w-3 h-3" />
                  <span>Terkunci Tersimpan ({formatDateTime(settings.onlineStoreSavedAt)})</span>
                </span>
              ) : null}

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
                <span
                  className={
                    settings.onlineStoreEnabled !== false
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {settings.onlineStoreEnabled !== false ? 'Toko Online Aktif' : 'Nonaktif'}
                </span>
                <input
                  type="checkbox"
                  checked={settings.onlineStoreEnabled !== false}
                  disabled={!canManageOnlineStore}
                  onChange={(e) => onUpdateSettings({ onlineStoreEnabled: e.target.checked })}
                  aria-label="Aktifkan Web Toko Online"
                  className="w-4 h-4 accent-teal-700 disabled:opacity-50"
                />
              </label>
            </div>
          </div>

          {/* Link Preview & Actions */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Link Web Toko Online Saat Ini
                </p>
                <p className="font-mono text-xs sm:text-sm font-bold text-teal-700 dark:text-teal-400 truncate">
                  {activeOnlineStoreUrl}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyOnlineStoreUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
                >
                  {copiedOnlineLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedOnlineLink ? 'Disalin' : 'Salin Link'}</span>
                </button>
                {onPreviewOnlineStore && (
                  <button
                    type="button"
                    onClick={onPreviewOnlineStore}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Web Toko</span>
                  </button>
                )}
                <a
                  href={activeOnlineStoreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Tab Baru</span>
                </a>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Catatan akses lintas perangkat: agar link bisa dibuka dari HP/perangkat pelanggan lain, bagikan aplikasi menggunakan <strong>URL Share/Publish</strong> (bukan link preview editor dev), lalu buka &amp; simpan pengaturan toko sekali di domain publik tersebut.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <Link2 className="w-3.5 h-3.5 inline mr-1" />
                Custom Slug Link Toko (Khusus Pemilik)
              </label>
              <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden">
                <span className="px-2.5 py-2 text-xs font-mono text-slate-500 bg-slate-100 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
                  /toko/
                </span>
                <input
                  type="text"
                  disabled={!canManageOnlineStore}
                  value={onlineSlug}
                  onChange={(e) => setOnlineSlug(e.target.value)}
                  placeholder="nama-toko-anda"
                  className="flex-1 px-3 py-2 bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <MessageCircle className="w-3.5 h-3.5 inline mr-1 text-emerald-600" />
                Nomor WhatsApp Penerima Pesanan
              </label>
              <input
                type="text"
                disabled={!canManageOnlineStore}
                value={onlineWhatsapp}
                onChange={(e) => setOnlineWhatsapp(e.target.value)}
                placeholder="6281234567890"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Judul Utama Halaman Toko Online
              </label>
              <input
                type="text"
                disabled={!canManageOnlineStore}
                value={onlineTitle}
                onChange={(e) => setOnlineTitle(e.target.value)}
                placeholder="Judul menarik untuk toko online Anda"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Deskripsi Singkat / Promo Toko
              </label>
              <input
                type="text"
                disabled={!canManageOnlineStore}
                value={onlineDescription}
                onChange={(e) => setOnlineDescription(e.target.value)}
                placeholder="Jam buka, info ambil di toko, atau promo spesial..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
            <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-teal-600" />
                    <span>Lokasi Toko &amp; Link Google Maps (Rute Customer ke Toko)</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tempel link Google Maps toko Anda (contoh: maps.app.goo.gl/... atau google.com/maps/...) agar pelanggan mendapat petunjuk jarak &amp; arah dari titik mereka ke toko.
                  </p>
                </div>
                {typeof onlineLatitude === 'number' && typeof onlineLongitude === 'number' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-[11px] font-mono font-semibold text-teal-800 dark:text-teal-300">
                    <span>
                      {onlineLatitude.toFixed(6)}, {onlineLongitude.toFixed(6)}
                    </span>
                    {canManageOnlineStore && (
                      <button
                        type="button"
                        onClick={() => {
                          setOnlineLatitude(undefined);
                          setOnlineLongitude(undefined);
                        }}
                        aria-label="Hapus koordinat"
                        className="text-red-600 hover:text-red-700 cursor-pointer ml-1"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  disabled={!canManageOnlineStore}
                  value={onlineMapsUrl}
                  onChange={(e) => {
                    const next = e.target.value;
                    setOnlineMapsUrl(next);
                    const direct = parseMapsCoordinatesFromUrl(next);
                    if (direct) {
                      setOnlineLatitude(direct.latitude);
                      setOnlineLongitude(direct.longitude);
                    }
                  }}
                  placeholder="https://maps.app.goo.gl/... atau link titik Google Maps toko"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
                {canManageOnlineStore && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={resolvingMapsLink || !onlineMapsUrl.trim()}
                      onClick={handleDetectCoordsFromMapsUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5 text-teal-600" />
                      <span>{resolvingMapsLink ? 'Membaca...' : 'Deteksi Koordinat'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={capturingStoreGps}
                      onClick={handleCaptureStoreGps}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <LocateFixed className="w-3.5 h-3.5" />
                      <span>{capturingStoreGps ? 'Mengambil GPS...' : 'Ambil GPS Toko'}</span>
                    </button>
                  </div>
                )}
              </div>

              {(onlineMapsUrl.trim() ||
                (typeof onlineLatitude === 'number' && typeof onlineLongitude === 'number')) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Arah di dalam Web Toko Online (kompas &amp; estimasi jarak) serta tombol buka aplikasi Google Maps akan memakai titik lokasi ini.
                  </span>
                  <a
                    href={buildStoreMapsPinUrl({
                      storeMapsUrl: onlineMapsUrl,
                      storeLatitude: onlineLatitude,
                      storeLongitude: onlineLongitude,
                      storeAddress: settings.storeAddress,
                      storeName: settings.storeName,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Tes Buka Maps</span>
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Theme Presets & Banner Upload */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            <div className="lg:col-span-8 space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tema Tampilan Web Toko Online
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ONLINE_STORE_THEME_OPTIONS.map((opt) => {
                  const selected = (settings.onlineStoreTheme || 'EMERALD_EDITORIAL') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canManageOnlineStore}
                      onClick={() => onUpdateSettings({ onlineStoreTheme: opt.id })}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 flex items-start gap-3 ${
                        selected
                          ? 'border-teal-700 bg-teal-50/70 dark:bg-teal-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg bg-gradient-to-br ${opt.swatch} shrink-0`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {opt.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-3">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Banner &amp; Visibilitas Stok
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 ${
                    canManageOnlineStore ? 'cursor-pointer' : 'opacity-50 pointer-events-none'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{settings.onlineStoreBannerUrl ? 'Ganti Banner' : 'Upload Banner Custom'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!canManageOnlineStore}
                    onChange={handleOnlineBannerUpload}
                    className="hidden"
                  />
                </label>
                {settings.onlineStoreBannerUrl && canManageOnlineStore && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ onlineStoreBannerUrl: undefined })}
                    className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    Pakai Banner Bawaan
                  </button>
                )}
              </div>

              <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <span>Tampilkan sisa stok di web toko</span>
                <input
                  type="checkbox"
                  disabled={!canManageOnlineStore}
                  checked={settings.onlineStoreShowStock !== false}
                  onChange={(e) => onUpdateSettings({ onlineStoreShowStock: e.target.checked })}
                  className="w-4 h-4 accent-teal-700"
                />
              </label>
            </div>
          </div>

          {/* Jadwal Jam Buka & Tutup Toko Online Setiap Hari (Pemilik & Admin) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>Waktu Buka &amp; Tutup Web Toko Online Setiap Hari</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dapat diatur oleh role <strong>Pemilik</strong> &amp; <strong>Admin</strong>. Pelanggan dapat melihat jadwal ini dan hanya dapat mengirim pesanan pada jam buka.
                </p>
              </div>
              {canManageOnlineStoreHours && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleApplyMondayHoursToAll}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Samakan Ikuti Senin
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefaultOperatingHours}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Default 08:00 – 21:00
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {onlineOperatingHours.map((row) => (
                <div
                  key={row.day}
                  className={`rounded-lg border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                    row.isOpen
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      : 'bg-slate-100/80 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800/70'
                  }`}
                >
                  <label className="flex items-center gap-2 min-w-[115px] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={!canManageOnlineStoreHours}
                      checked={row.isOpen}
                      onChange={(e) => handleUpdateDayHours(row.day, { isOpen: e.target.checked })}
                      aria-label={`Aktifkan buka hari ${WEEKDAY_LABELS_ID[row.day]}`}
                      className="w-4 h-4 accent-teal-700 disabled:opacity-50"
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {WEEKDAY_LABELS_ID[row.day]}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        row.isOpen
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {row.isOpen ? 'Buka' : 'Tutup'}
                    </span>
                  </label>

                  {row.isOpen ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        disabled={!canManageOnlineStoreHours}
                        value={row.openTime}
                        onChange={(e) =>
                          handleUpdateDayHours(row.day, { openTime: e.target.value })
                        }
                        aria-label={`Jam buka ${WEEKDAY_LABELS_ID[row.day]}`}
                        className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 disabled:opacity-60"
                      />
                      <span className="text-xs text-slate-400">–</span>
                      <input
                        type="time"
                        disabled={!canManageOnlineStoreHours}
                        value={row.closeTime}
                        onChange={(e) =>
                          handleUpdateDayHours(row.day, { closeTime: e.target.value })
                        }
                        aria-label={`Jam tutup ${WEEKDAY_LABELS_ID[row.day]}`}
                        className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 disabled:opacity-60"
                      />
                    </div>
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Libur / Tutup Seharian
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {canManageOnlineStore
                ? 'Pengaturan Toko Online & jam operasional yang sudah disimpan akan dikunci dan tidak akan berubah otomatis.'
                : canManageOnlineStoreHours
                ? 'Role Admin dapat mengatur & menyimpan Waktu Buka & Tutup setiap hari; pengaturan link/tema lainnya khusus Pemilik.'
                : 'Mode lihat: hubungi Pemilik atau Admin untuk mengubah pengaturan Toko Online.'}
            </span>
            {(canManageOnlineStore || canManageOnlineStoreHours) && (
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                {canManageOnlineStore ? 'Simpan Toko Online' : 'Simpan Jam Buka & Tutup'}
              </button>
            )}
          </div>
        </form>
        </SettingsAccordionCard>

        {/* 8. SETTING PRINTER THERMAL BLUETOOTH */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.PRINTER)}
          onToggle={() => toggleSection('PRINTER')}
          icon={<Printer className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={t('Printer Thermal Struk (58mm & 80mm)', 'Thermal Receipt Printer (58mm & 80mm)')}
          subtitle={t(
            'Bluetooth BLE, USB/Serial, ukuran kertas, footer & foto QRIS di struk',
            'Bluetooth BLE, USB/Serial, paper width, footer & QRIS image on receipts'
          )}
          badge={`${settings.paperWidth === 'MM_58' ? '58mm' : '80mm'} · ${
            settings.printerName || 'Printer'
          }`}
        >
        <form
          onSubmit={handleSavePrinter}
          className="space-y-4"
        >

          {inIframe && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200">
              <p className="leading-relaxed">
                Aplikasi sedang berjalan di dalam <strong>preview iframe</strong> sehingga browser membatasi akses scan Bluetooth langsung. Buka di tab browser mandiri agar fitur <strong>Cari Printer Bluetooth Terdekat</strong> aktif.
              </p>
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka di Tab Baru (Aktifkan Bluetooth)</span>
              </a>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={scanningBt}
              onClick={handleScanNearbyBluetooth}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>{scanningBt ? 'Memindai...' : 'Cari Bluetooth Terdekat'}</span>
            </button>
            <button
              type="button"
              onClick={handleTestDriverPrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950 text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Tes Driver Thermal</span>
            </button>
            <button
              type="button"
              onClick={() => handleTestBluetoothPrint()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              <Bluetooth className="w-3.5 h-3.5" />
              <span>Tes Bluetooth BLE</span>
            </button>
            <button
              type="button"
              disabled={scanningBt}
              onClick={handleScanNearbySerial}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5" />
              <span>Cari USB / Serial SPP</span>
            </button>
          </div>

          {printerTestStatus && (
            <div
              className={`rounded-lg px-3 py-2.5 text-xs leading-relaxed border space-y-2 ${
                printerTestStatus.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
              }`}
            >
              <p className="font-medium">{printerTestStatus.message}</p>
              {printerTestStatus.blockedInIframe && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka di Tab Baru Sekarang</span>
                </a>
              )}
            </div>
          )}

          {savedPrinters.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Printer Tersimpan ({savedPrinters.length})
              </p>
              <div className="space-y-2">
                {savedPrinters.map((sp) => {
                  const isActive = sp.id === settings.activePrinterId;
                  return (
                    <div
                      key={sp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {sp.name}
                          {isActive && (
                            <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-bold">
                              • Aktif
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {sp.connectionType} · {sp.address}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => applySavedPrinter(sp)}
                            className="px-2.5 py-1 rounded-md border border-teal-600 text-teal-700 dark:text-teal-300 font-semibold hover:bg-teal-50 dark:hover:bg-teal-950 cursor-pointer"
                          >
                            Pakai
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            sp.connectionType === 'SERIAL'
                              ? handleTestSerialPrint()
                              : sp.connectionType === 'MANUAL'
                              ? handleTestDriverPrint()
                              : handleTestBluetoothPrint(sp.id)
                          }
                          className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          Tes Cetak
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedPrinter(sp.id)}
                          aria-label={`Hapus printer ${sp.name}`}
                          className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {(['MM_58', 'MM_80'] as PaperWidth[]).map((pw) => (
              <button
                key={pw}
                type="button"
                onClick={() => onUpdateSettings({ paperWidth: pw })}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  settings.paperWidth === pw
                    ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                Kertas Thermal {pw === 'MM_58' ? '58mm' : '80mm'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Nama Perangkat Printer
              </label>
              <input
                type="text"
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                MAC Address / Bluetooth ID
              </label>
              <input
                type="text"
                value={printerAddress}
                onChange={(e) => setPrinterAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Catatan Kaki / Footer Struk
            </label>
            <input
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>Tampilkan Logo Toko pada Preview &amp; Struk Thermal</span>
            <input
              type="checkbox"
              checked={settings.printLogo}
              onChange={(e) => onUpdateSettings({ printLogo: e.target.checked })}
              className="w-4 h-4 accent-teal-700"
            />
          </label>

          {/* FOTO QRIS TOKO & ENABLE/DISABLE CETAK THERMAL */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Foto QRIS Toko &amp; Cetak Thermal
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload gambar QRIS statis toko agar muncul di kasir dan dapat dicetak di struk thermal.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {settings.qrisImageUrl ? (
                <img
                  src={settings.qrisImageUrl}
                  alt="Foto QRIS Toko"
                  className="w-24 h-24 rounded-xl object-contain bg-white p-1 border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-24 h-24 rounded-xl bg-slate-100 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-slate-400 shrink-0">
                  <QrCode className="w-8 h-8 mb-1" />
                  <span className="text-[10px]">Belum ada QRIS</span>
                </div>
              )}

              <div className="space-y-2 flex-1 min-w-[200px]">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{settings.qrisImageUrl ? 'Ganti Foto QRIS' : 'Upload Foto QRIS'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleQrisUpload}
                      className="hidden"
                    />
                  </label>
                  {settings.qrisImageUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ qrisImageUrl: undefined, printQris: false })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Foto QRIS</span>
                    </button>
                  )}
                </div>

                <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span>Cetak Foto QRIS pada Struk Thermal (Enable / Disable)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.printQris)}
                    disabled={!settings.qrisImageUrl}
                    onChange={(e) => onUpdateSettings({ printQris: e.target.checked })}
                    className="w-4 h-4 accent-teal-700 disabled:opacity-50"
                  />
                </label>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
          >
            Simpan Pengaturan Printer
          </button>
        </form>
        </SettingsAccordionCard>

        {/* 9. PERANGKAT, PEMBAYARAN & SINKRONISASI E-COMMERCE */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.PAYMENT_ECOMMERCE)}
          onToggle={() => toggleSection('PAYMENT_ECOMMERCE')}
          icon={<CreditCard className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={t(
            'Perangkat, Metode Bayar & Sinkronisasi E-Commerce',
            'Devices, Payment Methods & E-Commerce Sync'
          )}
          subtitle={t(
            'Barcode scanner, foto QRIS, rekening Bank / E-Wallet & integrasi stok',
            'Barcode scanner, QRIS image, Bank / E-Wallet accounts & stock sync'
          )}
          badge={`${(settings.paymentAccounts || []).filter((a) => a.isActive).length} ${t('Rekening', 'Accounts')}`}
        >
        <div className="space-y-4">

          <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 text-slate-400" />
                Barcode Scanner USB / Bluetooth HID
              </span>
              <input
                type="checkbox"
                checked={settings.scannerHidEnabled}
                onChange={(e) => onUpdateSettings({ scannerHidEnabled: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span>Pembayaran QRIS Dinamis / Statis</span>
              <input
                type="checkbox"
                checked={settings.qrisEnabled}
                disabled={!canEditStore}
                onChange={(e) => onUpdateSettings({ qrisEnabled: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span>Pembayaran Transfer Bank / Kartu Debit</span>
              <input
                type="checkbox"
                checked={settings.transferEnabled}
                disabled={!canEditStore}
                onChange={(e) => onUpdateSettings({ transferEnabled: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span>Pembayaran Piutang / Tempo Pelanggan</span>
              <input
                type="checkbox"
                checked={settings.piutangEnabled}
                disabled={!canEditStore}
                onChange={(e) => onUpdateSettings({ piutangEnabled: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
            </label>
          </div>

          {/* QRIS FOTO & DAFTAR REKENING BANK / E-WALLET TOKO */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                QRIS, Rekening Bank &amp; E-Wallet Toko
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Data ini ditampilkan di Kasir POS maupun Web Toko Online. Pelanggan non-tunai wajib upload &amp; bagikan bukti pembayaran, sedangkan Cash tetap tersedia.
              </p>
            </div>

            {/* Quick QRIS Upload Preview */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {settings.qrisImageUrl ? (
                  <img
                    src={settings.qrisImageUrl}
                    alt="QRIS Toko"
                    className="w-12 h-12 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                    <QrCode className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Foto QRIS Pembayaran
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {settings.qrisImageUrl
                      ? 'QRIS sudah terpasang & muncul di Kasir dan Web Toko Online'
                      : 'Belum ada foto QRIS — upload foto QRIS Anda'}
                  </p>
                </div>
              </div>
              <label
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                  canEditStore ? 'cursor-pointer' : 'opacity-50 pointer-events-none'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{settings.qrisImageUrl ? 'Ganti Foto QRIS' : 'Upload Foto QRIS'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!canEditStore}
                  onChange={handleQrisUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* Form Tambah Bank / E-Wallet */}
            <form onSubmit={handleAddPaymentAccount} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <select
                  value={payAccType}
                  disabled={!canEditStore}
                  onChange={(e) => setPayAccType(e.target.value as 'BANK' | 'EWALLET')}
                  aria-label="Jenis akun pembayaran"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="BANK">Transfer Bank</option>
                  <option value="EWALLET">E-Wallet (DANA/OVO/GoPay/dll)</option>
                </select>
                <input
                  type="text"
                  disabled={!canEditStore}
                  value={payProvider}
                  onChange={(e) => setPayProvider(e.target.value)}
                  placeholder={payAccType === 'BANK' ? 'Nama Bank (cth: BCA, BRI)' : 'Nama E-Wallet (cth: DANA, GoPay)'}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
                <input
                  type="text"
                  disabled={!canEditStore}
                  value={payNumber}
                  onChange={(e) => setPayNumber(e.target.value)}
                  placeholder={payAccType === 'BANK' ? 'Nomor Rekening' : 'Nomor HP / ID E-Wallet'}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
                <input
                  type="text"
                  disabled={!canEditStore}
                  value={payHolder}
                  onChange={(e) => setPayHolder(e.target.value)}
                  placeholder="Atas Nama (cth: Toko AysPOS)"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(payAccType === 'BANK'
                    ? ['BCA', 'BRI', 'Mandiri', 'BNI', 'BSI', 'SeaBank']
                    : ['DANA', 'GoPay', 'OVO', 'ShopeePay', 'LinkAja']
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canEditStore}
                      onClick={() => setPayProvider(preset)}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-teal-50 dark:hover:bg-teal-950 cursor-pointer disabled:opacity-50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={!canEditStore}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Bank / E-Wallet</span>
                </button>
              </div>
            </form>

            {/* Daftar Rekening Bank & E-Wallet */}
            {(settings.paymentAccounts || []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                Belum ada rekening Bank atau E-Wallet yang ditambahkan.
              </p>
            ) : (
              <div className="space-y-2">
                {(settings.paymentAccounts || []).map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            acc.type === 'BANK'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                              : 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                          }`}
                        >
                          {acc.type === 'BANK' ? 'Bank' : 'E-Wallet'}
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {acc.providerName}
                        </span>
                        <span className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-300">
                          {acc.accountNumber}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        a.n. {acc.accountHolder}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canEditStore}
                        onClick={() => handleTogglePaymentAccount(acc.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                          acc.isActive
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {acc.isActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                      {canEditStore && (
                        <button
                          type="button"
                          onClick={() => handleDeletePaymentAccount(acc.id)}
                          aria-label={`Hapus ${acc.providerName}`}
                          className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              Integrasi Stok E-Commerce
            </p>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Sinkronisasi Stok Shopee</span>
              <input
                type="checkbox"
                checked={settings.ecommerceShopeeSync}
                disabled={!canEditStore}
                onChange={(e) => onUpdateSettings({ ecommerceShopeeSync: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Sinkronisasi Stok Tokopedia</span>
              <input
                type="checkbox"
                checked={settings.ecommerceTokopediaSync}
                disabled={!canEditStore}
                onChange={(e) => onUpdateSettings({ ecommerceTokopediaSync: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
            </label>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Terakhir sinkron:{' '}
                {settings.lastSyncAt ? formatDateTime(settings.lastSyncAt) : 'Belum pernah'}
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ lastSyncAt: Date.now() })}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sinkronkan Sekarang</span>
              </button>
            </div>
          </div>
        </div>
        </SettingsAccordionCard>

        {/* 10. MULTI-CABANG / OUTLET (HANYA PEMILIK DAPAT EDIT) */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.OUTLETS)}
          onToggle={() => toggleSection('OUTLETS')}
          icon={<Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={`${t('Cabang & Gudang', 'Outlets & Warehouses')} (${outlets.length})`}
          subtitle={
            canManageOutlets
              ? t(
                  'Kelola daftar cabang toko, outlet pusat, dan gudang stok',
                  'Manage store branches, main outlet, and stock warehouses'
                )
              : t(
                  'Mode lihat — hanya Pemilik dapat mengubah Cabang & Gudang',
                  'View only — only Owner can edit Outlets & Warehouses'
                )
          }
          badge={`${outlets.length} ${t('Cabang', 'Outlets')}`}
        >
        <div className="space-y-4">

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {outlets.map((o) => {
              const isEditing = canManageOutlets && editingOutlet?.id === o.id;
              if (isEditing && editingOutlet) {
                return (
                  <div key={o.id} className="py-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Nama Cabang / Gudang
                        </label>
                        <input
                          type="text"
                          value={editingOutlet.name}
                          onChange={(e) =>
                            setEditingOutlet({ ...editingOutlet, name: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          No. Telepon
                        </label>
                        <input
                          type="text"
                          value={editingOutlet.phone}
                          onChange={(e) =>
                            setEditingOutlet({ ...editingOutlet, phone: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Alamat Lengkap
                      </label>
                      <input
                        type="text"
                        value={editingOutlet.address}
                        onChange={(e) =>
                          setEditingOutlet({ ...editingOutlet, address: e.target.value })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingOutlet.isMain}
                        onChange={(e) =>
                          setEditingOutlet({ ...editingOutlet, isMain: e.target.checked })
                        }
                        className="w-4 h-4 accent-teal-700"
                      />
                      <span>Tetapkan sebagai Cabang Pusat</span>
                    </label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingOutlet.name.trim()) return;
                          onSaveOutlet({
                            ...editingOutlet,
                            name: editingOutlet.name.trim(),
                            address: editingOutlet.address.trim() || '-',
                            phone: editingOutlet.phone.trim() || '-',
                          });
                          setEditingOutlet(null);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Simpan Perubahan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingOutlet(null)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Batal</span>
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={o.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {o.name}{' '}
                      {o.isMain && (
                        <span className="text-xs font-medium text-teal-700 dark:text-teal-400 ml-1">
                          (Pusat)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {o.address} · {o.phone}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canManageOutlets ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingOutlet({ ...o })}
                          aria-label={`Edit ${o.name}`}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {!o.isMain && outlets.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteOutlet(o.id)}
                            aria-label={`Hapus ${o.name}`}
                            className="p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {canManageOutlets && (
            <form onSubmit={handleAddOutlet} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tambah Cabang / Gudang Baru
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newOutletName}
                  onChange={(e) => setNewOutletName(e.target.value)}
                  placeholder="Nama cabang (mis. Cabang Kemang)"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={newOutletPhone}
                  onChange={(e) => setNewOutletPhone(e.target.value)}
                  placeholder="No. Telepon"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newOutletAddress}
                  onChange={(e) => setNewOutletAddress(e.target.value)}
                  placeholder="Alamat cabang"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </div>
            </form>
          )}
        </div>
        </SettingsAccordionCard>

        {/* 11. GANTI PASSWORD */}
        <SettingsAccordionCard
          isOpen={Boolean(openSections.PASSWORD)}
          onToggle={() => toggleSection('PASSWORD')}
          icon={<KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
          title={`${t('Ganti Password Akun', 'Change Account Password')} (${currentUser.fullName})`}
          subtitle={t('Perbarui kata sandi masuk akun Anda', 'Update your account login password')}
          badge={`@${currentUser.username}`}
        >
        <form
          onSubmit={handlePasswordSubmit}
          className="space-y-4"
        >

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Password Lama
              </label>
              <div className="relative">
                <input
                  type={showOldPass ? 'text' : 'password'}
                  value={oldPass}
                  onChange={(e) => {
                    setOldPass(e.target.value);
                    setPassStatus(null);
                  }}
                  required
                  className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowOldPass((v) => !v)}
                  aria-label={showOldPass ? 'Sembunyikan password lama' : 'Lihat password lama'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                >
                  {showOldPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Password Baru
                </label>
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    value={newPass}
                    onChange={(e) => {
                      setNewPass(e.target.value);
                      setPassStatus(null);
                    }}
                    required
                    minLength={4}
                    className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass((v) => !v)}
                    aria-label={showNewPass ? 'Sembunyikan password baru' : 'Lihat password baru'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Konfirmasi Password Baru
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    value={confirmPass}
                    onChange={(e) => {
                      setConfirmPass(e.target.value);
                      setPassStatus(null);
                    }}
                    required
                    minLength={4}
                    className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass((v) => !v)}
                    aria-label={
                      showConfirmPass
                        ? 'Sembunyikan konfirmasi password'
                        : 'Lihat konfirmasi password'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                  >
                    {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {passStatus && (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-medium ${
                passStatus.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                  : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900'
              }`}
            >
              {passStatus.text}
            </div>
          )}

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
          >
            Perbarui Password
          </button>
        </form>
        </SettingsAccordionCard>

        {/* 12. DEVELOPER TOOLS & BACKUP */}
        {canAccessDeveloperMenu && (
          <SettingsAccordionCard
            isOpen={Boolean(openSections.DEVELOPER)}
            onToggle={() => toggleSection('DEVELOPER')}
            icon={<ShieldCheck className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />}
            title={t('Mode Developer & Utilitas Sistem', 'Developer Mode & System Utilities')}
            subtitle={t(
              'Kelola user & sandi, pindah akun staf, backup JSON, dan reset sistem',
              'Manage users & passwords, impersonate staff accounts, JSON backup & system reset'
            )}
            badge={`${allUsers.length} ${t('Akun', 'Users')} · ${allDatabaseState.products.length} ${t(
              'Produk',
              'Products'
            )}`}
            borderClass="border-indigo-200 dark:border-indigo-900"
          >
          <div className="space-y-4">

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Akses Cepat Akun Staf
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Uji tampilan akun Admin secara langsung, atau buka halaman Developer untuk melihat serta mengubah semua user &amp; sandi.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={onOpenDeveloperConsole}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Cek &amp; Ubah User &amp; Sandi</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {allUsers
                    .filter((u) => isDeveloper || u.role !== 'PEMILIK')
                    .map((u) => {
                      const isSelf = u.id === currentUser.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          disabled={isSelf}
                          onClick={() => onSwitchAccount(u.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isSelf
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-default'
                              : 'bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60'
                          }`}
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>
                            {u.username} ({u.role})
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>

              {isDeveloper && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Backup &amp; Reset Data Sistem
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Unduh salinan data operasional, isi ulang data demo awal, atau reset aplikasi menjadi <strong>0 seperti baru</strong>.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const safeSnapshot = {
                        ...allDatabaseState,
                        users: allDatabaseState.users.map(
                          ({ passwordHash: _ph, devVault: _dv, ...rest }) => rest
                        ),
                      };
                      const blob = new Blob([JSON.stringify(safeSnapshot, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `ayspos-backup-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      onNotify('Backup JSON berhasil diunduh');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Backup JSON</span>
                  </button>

                  {!confirmResetDemo ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetDemo(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reset Data Demo</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onResetDemoData();
                          setConfirmResetDemo(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Konfirmasi Demo
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetDemo(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowZeroResetModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Aplikasi ke 0 (Seperti Baru)</span>
                  </button>
                </div>
              </div>
              )}
            </div>
          </div>
          </SettingsAccordionCard>
        )}
      </div>

      {showZeroResetModal && isDeveloper && (
        <ResetAppModal
          dbState={allDatabaseState}
          onConfirmResetToZero={onResetToZero}
          onClose={() => setShowZeroResetModal(false)}
        />
      )}
    </div>
  );
};
