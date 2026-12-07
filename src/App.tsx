import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  BellRing,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  Languages,
  LogOut,
  Menu,
  Moon,
  RotateCcw,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import { AttendanceView } from './components/AttendanceView';
import { DashboardView } from './components/DashboardView';
import { DeveloperConsoleView } from './components/DeveloperConsoleView';
import { InventoryView } from './components/InventoryView';
import { LoginView } from './components/LoginView';
import { MasterDataView } from './components/MasterDataView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PosView } from './components/PosView';
import { PublicReceiptView } from './components/PublicReceiptView';
import { PublicStorefrontView } from './components/PublicStorefrontView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { SettingsView } from './components/SettingsView';
import { usePosStore } from './store/usePosStore';
import type { AppMenuId, StoreSettings, Transaction, User } from './types/pos';
import { formatRupiah } from './utils/formatters';
import { restoreSavedDeviceAppIcon } from './utils/appLogos';
import { useAppLanguage } from './utils/i18n';
import { getLocalizedRoleLabel } from './utils/i18nHelpers';
import { canUserAccessMenu, isMenuGloballyEnabled } from './utils/menuPermissions';
import {
  buildStorefrontSnapshotFromState,
  fetchStorefrontFromServer,
  parseOnlineStoreRouteFromLocation,
  sanitizeStoreSlug,
  type ParsedOnlineStoreRoute,
  type PublicStorefrontSnapshot,
} from './utils/onlineStore';
import {
  decodeOnlineReceiptData,
  fetchOnlineReceipt,
  parseReceiptRouteFromLocation,
  type ParsedReceiptRoute,
} from './utils/receiptExport';

type RouteId =
  | 'DASHBOARD'
  | 'POS'
  | 'ATTENDANCE'
  | 'MASTER'
  | 'INVENTORY'
  | 'DEVELOPER'
  | 'SETTINGS';

const ACTIVE_ROUTE_STORAGE_KEY = 'ayspos_active_route_v1';
const STOREFRONT_CACHE_STORAGE_KEY = 'ayspos_storefront_cache_v1';
const VALID_ROUTES: RouteId[] = [
  'DASHBOARD',
  'POS',
  'ATTENDANCE',
  'MASTER',
  'INVENTORY',
  'DEVELOPER',
  'SETTINGS',
];

export function App() {
  const store = usePosStore();
  const { currentUser, developerUser, isDeveloperSession, state, activeOutlet, openShift, toast } = store;
  const { lang, toggleLang, t } = useAppLanguage();
  const roleLabel = (role: User['role']) => getLocalizedRoleLabel(lang, role, 'full');

  const [activeRoute, setActiveRoute] = useState<RouteId>(() => {
    if (typeof window === 'undefined') return 'DASHBOARD';
    try {
      const saved = localStorage.getItem(ACTIVE_ROUTE_STORAGE_KEY) as RouteId | null;
      return saved && VALID_ROUTES.includes(saved) ? saved : 'DASHBOARD';
    } catch {
      return 'DASHBOARD';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_ROUTE_STORAGE_KEY, activeRoute);
    } catch {
      // ignore storage errors
    }
  }, [activeRoute]);

  useEffect(() => {
    restoreSavedDeviceAppIcon();
  }, []);

  const [openOnlineOrdersSignal, setOpenOnlineOrdersSignal] = useState(0);
  const [openDebtsSignal, setOpenDebtsSignal] = useState(0);
  const [openRoomSyncSignal, setOpenRoomSyncSignal] = useState(0);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [onlineStoreRoute, setOnlineStoreRoute] = useState<ParsedOnlineStoreRoute | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseOnlineStoreRouteFromLocation(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
  });
  const [publicRoute, setPublicRoute] = useState<ParsedReceiptRoute | null>(() => {
    if (typeof window === 'undefined') return null;
    if (
      parseOnlineStoreRouteFromLocation(
        window.location.pathname,
        window.location.search,
        window.location.hash
      )
    ) {
      return null;
    }
    return parseReceiptRouteFromLocation(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
  });
  const [remoteReceiptData, setRemoteReceiptData] = useState<{
    tx: Transaction;
    settings: StoreSettings;
  } | null>(null);
  const [loadingRemoteReceipt, setLoadingRemoteReceipt] = useState(false);

  const [remoteStorefront, setRemoteStorefront] = useState<PublicStorefrontSnapshot | null>(null);
  const [loadingRemoteStorefront, setLoadingRemoteStorefront] = useState(false);
  const [previewOnlineStore, setPreviewOnlineStore] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const nextStore = parseOnlineStoreRouteFromLocation(
        window.location.pathname,
        window.location.search,
        window.location.hash
      );
      setOnlineStoreRoute(nextStore);
      if (!nextStore) {
        setPreviewOnlineStore(false);
        setPublicRoute(
          parseReceiptRouteFromLocation(
            window.location.pathname,
            window.location.search,
            window.location.hash
          )
        );
      } else {
        setPublicRoute(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const localOrTokenReceiptData = useMemo(() => {
    if (!publicRoute) return null;
    if (publicRoute.kind === 'token') {
      const decoded = decodeOnlineReceiptData(publicRoute.token);
      if (decoded) return decoded;
      return store.findLocalTransactionAcrossStores(publicRoute.token);
    }
    return store.findLocalTransactionAcrossStores(publicRoute.invoiceNumber);
  }, [publicRoute, store.rootState]);

  useEffect(() => {
    let active = true;
    if (!publicRoute || publicRoute.kind !== 'short') {
      setRemoteReceiptData(null);
      setLoadingRemoteReceipt(false);
      return;
    }
    setLoadingRemoteReceipt(true);
    fetchOnlineReceipt(publicRoute.storeSlug, publicRoute.invoiceNumber)
      .then((fetched) => {
        if (!active) return;
        setRemoteReceiptData(fetched);
      })
      .finally(() => {
        if (active) setLoadingRemoteReceipt(false);
      });
    return () => {
      active = false;
    };
  }, [publicRoute]);

  useEffect(() => {
    let active = true;
    if (!onlineStoreRoute) {
      setRemoteStorefront(null);
      setLoadingRemoteStorefront(false);
      return;
    }

    try {
      const cachedRaw = localStorage.getItem(STOREFRONT_CACHE_STORAGE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as PublicStorefrontSnapshot;
        if (cached && cached.storeSlug) {
          setRemoteStorefront(cached);
        }
      }
    } catch {
      // ignore cache errors
    }

    const loadStorefront = (showLoading: boolean) => {
      if (showLoading) setLoadingRemoteStorefront(true);
      fetchStorefrontFromServer(onlineStoreRoute.slug)
        .then((fetched) => {
          if (!active) return;
          if (fetched) {
            setRemoteStorefront(fetched);
            try {
              localStorage.setItem(STOREFRONT_CACHE_STORAGE_KEY, JSON.stringify(fetched));
            } catch {
              // ignore cache errors
            }
          }
        })
        .finally(() => {
          if (active && showLoading) setLoadingRemoteStorefront(false);
        });
    };

    loadStorefront(true);
    const interval = setInterval(() => loadStorefront(false), 12000);
    const onFocus = () => loadStorefront(false);
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
      window.addEventListener('online', onFocus);
    }

    return () => {
      active = false;
      clearInterval(interval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('online', onFocus);
      }
    };
  }, [onlineStoreRoute]);

  const localStorefrontSnapshot = useMemo(
    () => buildStorefrontSnapshotFromState(state.settings, state.products),
    [state.settings, state.products]
  );

  const activeStorefront = useMemo(() => {
    if (previewOnlineStore) return localStorefrontSnapshot;
    if (!onlineStoreRoute) return null;
    if (remoteStorefront) return remoteStorefront;
    const localSlug = sanitizeStoreSlug(state.settings.onlineStoreSlug || state.settings.storeName);
    if (localSlug === onlineStoreRoute.slug) {
      return localStorefrontSnapshot;
    }
    return localStorefrontSnapshot;
  }, [
    previewOnlineStore,
    onlineStoreRoute,
    remoteStorefront,
    localStorefrontSnapshot,
    state.settings.onlineStoreSlug,
    state.settings.storeName,
  ]);

  const publicReceiptData = useMemo(() => {
    const base = remoteReceiptData || localOrTokenReceiptData;
    if (!base) return null;
    if (
      !remoteReceiptData &&
      state.settings.storeName.trim().toLowerCase() === base.settings.storeName.trim().toLowerCase()
    ) {
      return {
        ...base,
        settings: {
          ...base.settings,
          onlineStoreEnabled: state.settings.onlineStoreEnabled,
          onlineStoreSlug: sanitizeStoreSlug(
            state.settings.onlineStoreSlug || state.settings.storeName
          ),
        },
      };
    }
    return base;
  }, [remoteReceiptData, localOrTokenReceiptData, state.settings]);

  const handleExitPublicView = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('nota');
      window.history.replaceState({}, '', `/${url.search}`);
    }
    setRemoteReceiptData(null);
    setPublicRoute(null);
  };

  const handleOpenOnlineStoreFromReceipt = (slug: string) => {
    const cleanSlug = sanitizeStoreSlug(slug);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/toko/${encodeURIComponent(cleanSlug)}`);
    }
    setRemoteReceiptData(null);
    setPublicRoute(null);
    setPreviewOnlineStore(false);
    setOnlineStoreRoute({ slug: cleanSlug });
  };

  const handleEnterPreviewOnlineStore = () => {
    const slug = sanitizeStoreSlug(state.settings.onlineStoreSlug || state.settings.storeName);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/toko/${encodeURIComponent(slug)}`);
    }
    setPublicRoute(null);
    setOnlineStoreRoute({ slug });
    setPreviewOnlineStore(true);
  };

  const handleExitStorefront = () => {
    setPreviewOnlineStore(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('toko');
      url.searchParams.delete('store');
      window.history.replaceState({}, '', `/${url.search}`);
    }
    setRemoteStorefront(null);
    setOnlineStoreRoute(null);
  };

  // Support ?autostart=1 for automated quick entry
  useEffect(() => {
    const roomLocked = Boolean(
      (store.roomSync.roomLink?.enabled || store.roomSync.serverRoomLockRequired) &&
        !store.roomSync.isRoomUnlocked
    );
    if (
      publicRoute === null &&
      onlineStoreRoute === null &&
      !currentUser &&
      !roomLocked &&
      typeof window !== 'undefined'
    ) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const res = store.login('admin', '@dmin123');
        if (!res.ok) {
          store.login('pemilik', 'achmadyunus979');
        }
      }
    }
  }, [
    currentUser,
    publicRoute,
    onlineStoreRoute,
    store.roomSync.roomLink?.enabled,
    store.roomSync.serverRoomLockRequired,
    store.roomSync.isRoomUnlocked,
  ]);

  const navItems = useMemo(() => {
    if (!currentUser) return [];
    const role = currentUser.role;
    const isOwner = role === 'PEMILIK';

    const menuLabel = (menuId: AppMenuId, baseLabel: string) => {
      if (isOwner && !isMenuGloballyEnabled(menuId, state.settings, state.attendanceConfig)) {
        return `${baseLabel} (${t('Nonaktif', 'Disabled')})`;
      }
      return baseLabel;
    };

    const defs: { id: RouteId; label: string; icon: React.ReactNode; visible: boolean }[] = [
      {
        id: 'DASHBOARD',
        label: menuLabel('DASHBOARD', t('Dashboard & Laporan', 'Dashboard & Reports')),
        icon: <BarChart3 className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'DASHBOARD', state.settings, state.attendanceConfig),
      },
      {
        id: 'POS',
        label: menuLabel('POS', t('Kasir (POS)', 'Cashier (POS)')),
        icon: <ShoppingBag className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'POS', state.settings, state.attendanceConfig),
      },
      {
        id: 'ATTENDANCE',
        label: menuLabel('ATTENDANCE', t('Absensi Karyawan', 'Employee Attendance')),
        icon: <UserCheck className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'ATTENDANCE', state.settings, state.attendanceConfig),
      },
      {
        id: 'MASTER',
        label: menuLabel('MASTER', 'Master Data'),
        icon: <Database className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'MASTER', state.settings, state.attendanceConfig),
      },
      {
        id: 'INVENTORY',
        label: menuLabel('INVENTORY', t('Stok & Inventory', 'Stock & Inventory')),
        icon: <Boxes className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'INVENTORY', state.settings, state.attendanceConfig),
      },
      {
        id: 'DEVELOPER',
        label: menuLabel('DEVELOPER', t('Developer & Akun', 'Developer & Accounts')),
        icon: <ShieldCheck className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'DEVELOPER', state.settings, state.attendanceConfig),
      },
      {
        id: 'SETTINGS',
        label: menuLabel('SETTINGS', t('Pengaturan', 'Settings')),
        icon: <SettingsIcon className="w-4 h-4" />,
        visible: canUserAccessMenu(currentUser, 'SETTINGS', state.settings, state.attendanceConfig),
      },
    ];
    return defs.filter((item) => item.visible);
  }, [currentUser, state.settings, state.attendanceConfig, lang, t]);

  const pickDefaultRouteForUser = (user: Pick<User, 'id' | 'role'>): RouteId => {
    const preferredOrder: RouteId[] = [
      'DASHBOARD',
      'POS',
      'ATTENDANCE',
      'MASTER',
      'INVENTORY',
      'DEVELOPER',
      'SETTINGS',
    ];

    const match = preferredOrder.find((id) =>
      canUserAccessMenu(user, id as AppMenuId, state.settings, state.attendanceConfig)
    );
    return match || 'ATTENDANCE';
  };

  // Keep activeRoute valid when role or enabled menus change
  useEffect(() => {
    if (!currentUser || navItems.length === 0) return;
    if (!navItems.some((n) => n.id === activeRoute)) {
      setActiveRoute(navItems[0].id);
    }
  }, [currentUser, navItems, activeRoute]);

  const handleLogin = (username: string, password: string) => {
    const res = store.login(username, password);
    if (res.ok && res.role) {
      const loggedUser = state.users.find(
        (u) => u.username.toLowerCase() === username.trim().toLowerCase()
      );
      if (loggedUser) {
        setActiveRoute(pickDefaultRouteForUser(loggedUser));
      } else {
        setActiveRoute('DASHBOARD');
      }
    }
    return res;
  };

  const handleDeveloperSwitchAccount = (targetUserId: string) => {
    const res = store.switchAccountAsDeveloper(targetUserId);
    if (res.ok) {
      const targetUser = state.users.find((u) => u.id === targetUserId);
      if (targetUser) {
        setActiveRoute(pickDefaultRouteForUser(targetUser));
      } else {
        setActiveRoute('DASHBOARD');
      }
    }
    return res;
  };

  const handleReturnToDeveloper = () => {
    store.returnToDeveloperAccount();
    setActiveRoute('DASHBOARD');
  };

  if (previewOnlineStore || onlineStoreRoute !== null) {
    return (
      <>
        <PublicStorefrontView
          storefront={activeStorefront}
          loading={!previewOnlineStore && loadingRemoteStorefront && !activeStorefront}
          isPreviewMode={previewOnlineStore}
          onExitToPos={handleExitStorefront}
          onOrderSubmittedLocal={store.submitLocalOnlineOrder}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (publicRoute !== null) {
    return (
      <>
        <PublicReceiptView
          data={publicReceiptData}
          loading={loadingRemoteReceipt}
          onExitPublicView={handleExitPublicView}
          onOpenOnlineStore={handleOpenOnlineStoreFromReceipt}
        />
        <OfflineIndicator />
      </>
    );
  }

  const needsRoomGate = Boolean(
    (store.roomSync.roomLink?.enabled || store.roomSync.serverRoomLockRequired) &&
      !store.roomSync.isRoomUnlocked
  );

  if (!currentUser || needsRoomGate) {
    return (
      <>
        <LoginView
          storeName={state.settings.storeName || 'Sistem Kasir & Manajemen Stok'}
          onLogin={handleLogin}
          roomSync={store.roomSync}
          onUnlockRoom={store.unlockAndJoinRoom}
          onDetachLocalRoom={store.detachLocalRoom}
          alreadyLoggedIn={Boolean(currentUser)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const nextThemeMode =
    state.settings.themeMode === 'LIGHT'
      ? 'DARK'
      : state.settings.themeMode === 'DARK'
      ? 'LIQUID_GLASS'
      : 'LIGHT';

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="lg-glass-sidebar flex flex-col h-full bg-[#162231] text-slate-200 select-none">
      {/* BRAND HEADER */}
      <div className="h-16 px-5 flex items-center justify-between gap-3 border-b border-slate-800/40 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {state.settings.logoUrl ? (
            <img
              src={state.settings.logoUrl}
              alt={state.settings.storeName}
              className="w-9 h-9 rounded-xl object-cover shrink-0 ring-1 ring-white/15"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Store className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="lg-sidebar-brand-title text-base font-extrabold tracking-tight text-white truncate">
              AysPOS
            </p>
            <p className="lg-sidebar-muted text-[11px] text-slate-400 truncate">
              {state.settings.storeName}
            </p>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label={t('Tutup menu navigasi', 'Close navigation menu')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* VERTICAL NAV LIST */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        <div>
          <p className="lg-sidebar-muted px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            {t('Aplikasi Kasir & Inventori', 'POS & Inventory App')}
          </p>
          <p className="lg-sidebar-muted px-3 text-[11px] text-slate-500 mt-0.5">
            {t('Navigasi Modul Utama', 'Main Module Navigation')}
          </p>
        </div>

        <nav aria-label={t('Menu Utama', 'Main Menu')} className="space-y-1.5">
          {navItems.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveRoute(item.id);
                  if (isMobileDrawer) setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500 to-teal-500 text-white shadow-md shadow-cyan-950/30'
                    : 'lg-sidebar-nav-idle text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className={active ? 'text-white' : 'lg-sidebar-muted text-slate-400'}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    active ? 'text-white translate-x-0.5' : 'lg-sidebar-muted text-slate-500'
                  }`}
                />
              </button>
            );
          })}
        </nav>
      </div>

      {/* ACCOUNT & DEVELOPER FOOTER */}
      <div className="lg-sidebar-footer p-4 border-t border-slate-800/90 space-y-3 shrink-0 bg-[#121c29]">
        <div className="lg-sidebar-card rounded-xl bg-slate-800/60 border border-slate-700/70 p-3 space-y-2">
          <div>
            <p className="lg-sidebar-user-name text-xs font-bold text-white truncate">
              {currentUser.fullName}
            </p>
            <p className="lg-sidebar-muted text-[11px] text-slate-400">
              {t('Peran:', 'Role:')} {roleLabel(currentUser.role)}
            </p>
            <p className="text-[11px] text-cyan-500 mt-1 font-semibold">
              {openShift
                ? `${t('Shift Buka', 'Open Shift')} (${openShift.userName})`
                : t('Shift Kasir Tertutup', 'Cashier Shift Closed')}
            </p>
          </div>

          {isDeveloperSession && (
            <div className="pt-2 border-t border-slate-700/40 space-y-1.5">
              <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-teal-500">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{t('Akses Akun (Developer)', 'Account Access (Developer)')}</span>
              </label>
              <select
                value={currentUser.id}
                onChange={(e) => {
                  handleDeveloperSwitchAccount(e.target.value);
                  if (isMobileDrawer) setMobileMenuOpen(false);
                }}
                aria-label={t('Pindah akun sebagai Developer', 'Switch account as Developer')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700/60 bg-slate-900/90 text-xs font-semibold text-slate-100"
              >
                {state.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({roleLabel(u.role)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            store.logout();
          }}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-slate-700/60 bg-slate-800/50 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('Keluar Akun', 'Sign Out')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="lg-shell-bg min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* LEFT DESKTOP VERTICAL SIDEBAR */}
      {desktopSidebarOpen && (
        <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto shrink-0 border-r border-slate-800">
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* MOBILE VERTICAL SLIDE-OVER DRAWER */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[82vw] h-full shadow-2xl z-10 flex flex-col">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* MAIN CONTENT SHELL */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOP HEADER */}
        <header className="no-print lg-glass-header sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                  setDesktopSidebarOpen((v) => !v);
                } else {
                  setMobileMenuOpen(true);
                }
              }}
              aria-label={t('Buka menu navigasi', 'Open navigation menu')}
              className="p-2 rounded-lg bg-[#162231] text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {navItems.find((n) => n.id === activeRoute)?.label || 'AysPOS'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate lg:hidden">
                {currentUser.fullName} · {roleLabel(currentUser.role)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[170px] truncate">
              <Store className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span className="truncate">{state.settings.storeName}</span>
            </span>

            <select
              value={activeOutlet.id}
              onChange={(e) => store.setActiveOutletId(e.target.value)}
              aria-label={t('Pilih Outlet Aktif', 'Select Active Outlet')}
              className="px-2 sm:px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[112px] sm:max-w-[175px]"
            >
              {state.outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            <PWAInstallButton variant="header" appTitle="AysPOS" />

            <button
              type="button"
              onClick={() =>
                store.updateSettings({
                  themeMode: nextThemeMode,
                })
              }
              title={`${t('Tema aktif:', 'Active theme:')} ${
                state.settings.themeMode === 'DARK'
                  ? t('Gelap', 'Dark')
                  : state.settings.themeMode === 'LIQUID_GLASS'
                  ? 'Liquid Glass'
                  : t('Cerah', 'Light')
              }`}
              aria-label={t(`Ubah Tema ke ${nextThemeMode}`, `Switch theme to ${nextThemeMode}`)}
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              {state.settings.themeMode === 'DARK' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : state.settings.themeMode === 'LIQUID_GLASS' ? (
                <Sparkles className="w-4 h-4 text-cyan-600" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleLang}
              title={t(
                'Bahasa aplikasi: Indonesia (klik untuk ubah ke English)',
                'App language: English (click to switch to Bahasa Indonesia)'
              )}
              aria-label={t(
                'Ubah bahasa aplikasi ke English',
                'Switch app language to Bahasa Indonesia'
              )}
              className="inline-flex items-center gap-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-xs font-bold leading-none shrink-0"
            >
              <Languages className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span className="uppercase tracking-tight">{lang}</span>
            </button>
          </div>
        </header>

        {/* MODE DEVELOPER ACTIVE IMPERSONATION BANNER */}
        {developerUser && (
          <div className="no-print bg-indigo-50 dark:bg-indigo-950/60 border-b border-indigo-200 dark:border-indigo-900 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-indigo-950 dark:text-indigo-100">
              <ArrowLeftRight className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0" />
              <span>
                <strong>{t('Mode Developer:', 'Developer Mode:')}</strong>{' '}
                {t('Sedang mengakses akun', 'Currently accessing account')}{' '}
                <strong>{currentUser.fullName}</strong> (@{currentUser.username} ·{' '}
                {roleLabel(currentUser.role)})
              </span>
            </div>
            <button
              type="button"
              onClick={handleReturnToDeveloper}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {t('Kembali ke', 'Return to')} {developerUser.username} (Developer)
              </span>
            </button>
          </div>
        )}

        {/* VIEW CONTENT */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-4">
          {store.latestIncomingOnlineOrder && (
            <div
              role="alert"
              className="no-print rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4 animate-bounce" />
                </div>
                <div className="min-w-0 space-y-1 text-xs">
                  <p className="font-bold text-emerald-950 dark:text-emerald-100 text-sm">
                    {t('Pesanan Online Masuk', 'Incoming Online Order')} ({store.latestIncomingOnlineOrder.orderNumber})
                  </p>
                  <p className="text-emerald-900 dark:text-emerald-200 leading-relaxed">
                    <strong>{t('Pemesan:', 'Customer:')}</strong> {store.latestIncomingOnlineOrder.customerName}
                    {' · '}
                    <strong>WA:</strong> {store.latestIncomingOnlineOrder.customerWhatsapp || '-'}
                    {' · '}
                    <strong>Total:</strong>{' '}
                    <span className="font-mono font-bold">
                      {formatRupiah(store.latestIncomingOnlineOrder.totalAmount)}
                    </span>
                  </p>
                  <p className="text-emerald-800 dark:text-emerald-300 truncate">
                    <strong>{t('Alamat:', 'Address:')}</strong> {store.latestIncomingOnlineOrder.customerAddress}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    store.latestIncomingOnlineOrder &&
                    store.replayIncomingOnlineOrderVoice(store.latestIncomingOnlineOrder)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-semibold cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{t('Putar Suara', 'Play Voice')}</span>
                </button>
                {canUserAccessMenu(currentUser, 'POS', state.settings, state.attendanceConfig) && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('POS');
                      setOpenOnlineOrdersSignal((n) => n + 1);
                      store.dismissIncomingOnlineOrder();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <span>{t('Cek Menu Pesanan Online', 'Check Online Orders')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={store.dismissIncomingOnlineOrder}
                  aria-label={t('Tutup notifikasi pesanan online', 'Dismiss online order alert')}
                  className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {store.lowStockProducts.length > 0 &&
            !store.lowStockBannerDismissed &&
            state.settings.aiVoiceLowStockEnabled !== false && (
              <div
                role="alert"
                className="no-print rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 text-xs space-y-0.5">
                    <p className="font-bold text-amber-950 dark:text-amber-100">
                      {t('Peringatan Stok Menipis', 'Low Stock Alert')} ({store.lowStockProducts.length}{' '}
                      {t('produk', 'products')})
                    </p>
                    <p className="text-amber-900 dark:text-amber-200 truncate">
                      {store.lowStockProducts
                        .slice(0, 3)
                        .map(
                          (p) =>
                            `${p.name} (${t('sisa', 'left')} ${p.stock} ${p.baseUnit}, min ${p.minStock})`
                        )
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={store.replayLowStockVoice}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{t('Putar Suara', 'Play Voice')}</span>
                  </button>
                  {canUserAccessMenu(
                    currentUser,
                    'INVENTORY',
                    state.settings,
                    state.attendanceConfig
                  ) && (
                    <button
                      type="button"
                      onClick={() => setActiveRoute('INVENTORY')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <span>{t('Cek Gudang', 'Check Inventory')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={store.dismissLowStockBanner}
                    aria-label={t('Tutup peringatan stok menipis', 'Dismiss low stock alert')}
                    className="p-1.5 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

          {store.dueDebtAlerts.length > 0 &&
            !store.dueDebtBannerDismissed &&
            state.settings.aiVoiceDebtDueEnabled !== false && (
              <div
                role="alert"
                className="no-print rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 text-xs space-y-0.5">
                    <p className="font-bold text-rose-950 dark:text-rose-100">
                      {t('Pengingat Piutang Jatuh Tempo H-2', 'Receivables Due Reminder D-2')} (
                      {store.dueDebtAlerts.length} {t('nota', 'invoices')})
                    </p>
                    <p className="text-rose-900 dark:text-rose-200 truncate">
                      {store.dueDebtAlerts
                        .slice(0, 2)
                        .map(
                          (item) =>
                            `${item.tx.customerName} (${item.urgencyLabel} · ${formatRupiah(
                              item.remaining
                            )})`
                        )
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={store.replayDebtDueVoice}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-400 dark:border-rose-700 text-rose-900 dark:text-rose-100 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-semibold cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{t('Putar Suara', 'Play Voice')}</span>
                  </button>
                  {canUserAccessMenu(currentUser, 'POS', state.settings, state.attendanceConfig) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRoute('POS');
                        setOpenDebtsSignal((n) => n + 1);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <span>{t('Cek Hutang', 'Check Debts')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={store.dismissDueDebtBanner}
                    aria-label={t('Tutup pengingat hutang jatuh tempo', 'Dismiss due debt reminder')}
                    className="p-1.5 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          {currentUser.role === 'PEMILIK' &&
            activeRoute !== 'ATTENDANCE' &&
            !isMenuGloballyEnabled(
              activeRoute as AppMenuId,
              state.settings,
              state.attendanceConfig
            ) && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-900 dark:text-amber-200 font-medium">
                  {t(
                    'Menu ini sedang Dinonaktifkan oleh Pemilik — peran lain tidak dapat melihat atau mengaksesnya.',
                    'This menu is Disabled by the Owner — other roles cannot view or access it.'
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => store.setMenuEnabled(activeRoute as AppMenuId, true)}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
                >
                  {t('Aktifkan Menu Ini', 'Enable This Menu')}
                </button>
              </div>
            )}

          {navItems.length === 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 max-w-lg mx-auto my-8">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('Tidak Ada Menu Aktif untuk Akun Ini', 'No Active Menus for This Account')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t(
                  'Semua menu sedang dinonaktifkan oleh Pemilik toko. Hubungi Pemilik untuk mengaktifkan akses menu yang Anda butuhkan.',
                  'All menus are currently disabled by the Store Owner. Contact the Owner to enable access to the menus you need.'
                )}
              </p>
            </div>
          )}

          {activeRoute === 'DASHBOARD' &&
            canUserAccessMenu(currentUser, 'DASHBOARD', state.settings, state.attendanceConfig) && (
              <DashboardView
                transactions={state.transactions}
                products={state.products}
                purchaseOrders={state.purchaseOrders}
                stockMovements={state.stockMovements}
                pettyCash={state.pettyCash}
                outlets={state.outlets}
                onOpenReceipt={(tx) => setReceiptTx(tx)}
              />
            )}

          {activeRoute === 'POS' &&
            canUserAccessMenu(currentUser, 'POS', state.settings, state.attendanceConfig) && (
              <PosView
                currentUser={currentUser}
                products={state.products}
                customers={state.customers}
                loyaltyRewards={state.loyaltyRewards}
                transactions={state.transactions}
                openShift={openShift}
                pettyCash={state.pettyCash}
                settings={state.settings}
                cart={store.cart}
                selectedCustomer={store.selectedCustomer}
                selectedReward={store.selectedReward}
                orderDiscount={store.orderDiscount}
                applyTax={store.applyTax}
                onAddProduct={store.addToCart}
                onScanBarcode={store.scanBarcodeOrSku}
                onUpdateQty={store.updateCartQty}
                onUpdateItemDiscount={store.updateCartItemDiscount}
                onChangeItemUnit={store.changeCartItemUnit}
                onClearCart={store.clearCart}
                onSelectCustomer={store.setSelectedCustomerId}
                onSelectReward={store.setSelectedRewardId}
                onSetOrderDiscount={store.setOrderDiscount}
                onSetApplyTax={store.setApplyTax}
                onOpenShift={store.openNewShift}
                onAddPettyCash={store.addPettyCash}
                onCloseShift={store.closeActiveShift}
                onCheckout={store.completeSale}
                onOpenReceipt={(tx) => setReceiptTx(tx)}
                onAuthorizeVoidOrReturn={store.authorizeVoidOrReturn}
                onPayDebt={store.payDebtTransaction}
                onlineOrders={store.onlineOrders}
                openOnlineOrdersSignal={openOnlineOrdersSignal}
                openDebtsSignal={openDebtsSignal}
                onRefreshOnlineOrders={store.refreshOnlineOrders}
                onLoadOnlineOrder={store.loadOnlineOrderToPos}
                onCancelOnlineOrder={store.cancelOnlineOrder}
                onNotify={(msg) => store.setToast(msg)}
              />
            )}

          {activeRoute === 'ATTENDANCE' &&
            canUserAccessMenu(
              currentUser,
              'ATTENDANCE',
              state.settings,
              state.attendanceConfig
            ) && (
              <AttendanceView
                currentUser={currentUser}
                users={state.users}
                outlets={state.outlets}
                activeOutlet={activeOutlet}
                attendanceConfig={state.attendanceConfig}
                attendanceRecords={state.attendanceRecords}
                onClockIn={store.clockInAttendance}
                onClockOut={store.clockOutAttendance}
                onSubmitLeave={store.submitLeaveAttendance}
                onUpdateConfig={store.updateAttendanceConfig}
                onSetRoleConfig={store.setRoleAttendanceConfig}
                onResetRoleConfig={store.resetRoleAttendanceConfig}
                onToggleModuleEnabled={store.setAttendanceModuleEnabled}
                onSetAdminAccess={store.setAdminAttendanceAccess}
                onVerifyRecord={store.verifyAttendanceRecord}
                onDeleteRecord={store.deleteAttendanceRecord}
                onNotify={(msg) => store.setToast(msg)}
              />
            )}

          {activeRoute === 'MASTER' &&
            canUserAccessMenu(currentUser, 'MASTER', state.settings, state.attendanceConfig) && (
              <MasterDataView
                currentUser={currentUser}
                isDeveloper={canUserAccessMenu(
                  currentUser,
                  'DEVELOPER',
                  state.settings,
                  state.attendanceConfig
                )}
                stores={store.stores}
                activeStoreId={store.activeStoreId}
                allOutletsByStore={store.allOutletsByStore}
                products={state.products}
                customers={state.customers}
                suppliers={state.suppliers}
                users={state.users}
                outlets={state.outlets}
                transactions={state.transactions}
                purchaseOrders={state.purchaseOrders}
                loyaltyRewards={state.loyaltyRewards}
                pointHistory={state.pointHistory}
                onSaveProduct={store.saveProduct}
                onDeleteProduct={store.deleteProduct}
                onSaveCustomer={store.saveCustomer}
                onPayReceivable={store.payCustomerReceivable}
                onDeleteCustomer={store.deleteCustomer}
                onRedeemReward={store.redeemRewardForCustomer}
                onSaveReward={store.saveLoyaltyReward}
                onDeleteReward={store.deleteLoyaltyReward}
                onSaveSupplier={store.saveSupplier}
                onDeleteSupplier={store.deleteSupplier}
                onImportProducts={store.importProductsFromSheet}
                onImportCustomers={store.importCustomersFromSheet}
                onImportSuppliers={store.importSuppliersFromSheet}
                onSaveUser={store.saveUser}
                onDeleteUser={store.deleteUser}
                onSwitchAccount={handleDeveloperSwitchAccount}
                onNotify={(msg) => store.setToast(msg)}
              />
            )}

          {activeRoute === 'INVENTORY' &&
            canUserAccessMenu(currentUser, 'INVENTORY', state.settings, state.attendanceConfig) && (
              <InventoryView
                products={state.products}
                suppliers={state.suppliers}
                outlets={state.outlets}
                activeOutlet={activeOutlet}
                purchaseOrders={state.purchaseOrders}
                stockMovements={state.stockMovements}
                stockTransfers={state.stockTransfers}
                onCreatePurchaseOrder={store.createPurchaseOrder}
                onPerformStockOpname={store.performStockOpname}
                onCreateTransfer={store.createStockTransfer}
                onReceiveTransfer={store.receiveStockTransfer}
              />
            )}

          {activeRoute === 'DEVELOPER' &&
            canUserAccessMenu(
              currentUser,
              'DEVELOPER',
              state.settings,
              state.attendanceConfig
            ) && (
              <DeveloperConsoleView
                currentUser={currentUser}
                canSystemReset={isDeveloperSession}
                dbState={state}
                stores={store.stores}
                activeStoreId={store.activeStoreId}
                allOutletsByStore={store.allOutletsByStore}
                users={state.users}
                outlets={state.outlets}
                transactions={state.transactions}
                onSaveUser={store.saveUser}
                onDeleteUser={store.deleteUser}
                onSwitchAccount={handleDeveloperSwitchAccount}
                onResetDemoData={store.resetDemoData}
                onResetToZero={store.resetAppToZero}
                onNotify={(msg) => store.setToast(msg)}
                roomSync={store.roomSync}
                onSyncRoomNow={store.syncRoomNow}
                onOpenRoomSyncSettings={() => {
                  setOpenRoomSyncSignal((n) => n + 1);
                  setActiveRoute('SETTINGS');
                }}
              />
            )}

          {activeRoute === 'SETTINGS' &&
            canUserAccessMenu(currentUser, 'SETTINGS', state.settings, state.attendanceConfig) && (
              <SettingsView
                currentUser={currentUser}
                isDeveloper={isDeveloperSession}
                stores={store.stores}
                activeStoreId={store.activeStoreId}
                allUsers={state.users}
                allDatabaseState={state}
                settings={state.settings}
                attendanceConfig={state.attendanceConfig}
                outlets={state.outlets}
                onSwitchStore={store.switchActiveStore}
                onCreateStore={store.createStoreWorkspace}
                onDeleteStore={store.deleteStoreWorkspace}
                onUpdateSettings={store.updateSettings}
                onToggleAttendanceEnabled={store.setAttendanceModuleEnabled}
                onSetMenuEnabled={store.setMenuEnabled}
                onSetAllMenusEnabled={store.setAllMenusEnabled}
                onSetRoleMenuAccess={store.setRoleMenuAccess}
                onResetRoleMenuAccess={store.resetRoleMenuAccess}
                onSetUserMenuAccess={store.setUserMenuAccess}
                onSetKaryawanMenuAccess={store.setKaryawanMenuAccess}
                onSaveOutlet={store.saveOutlet}
                onDeleteOutlet={store.deleteOutlet}
                onChangePassword={store.changePassword}
                onSwitchAccount={handleDeveloperSwitchAccount}
                onOpenDeveloperConsole={() => setActiveRoute('DEVELOPER')}
                onPreviewOnlineStore={handleEnterPreviewOnlineStore}
                onResetDemoData={store.resetDemoData}
                onResetToZero={store.resetAppToZero}
                onLogout={store.logout}
                onNotify={(msg) => store.setToast(msg)}
                roomSync={store.roomSync}
                onConfigureRoomSync={store.configureRoomSync}
                onSyncRoomNow={store.syncRoomNow}
                onDetachLocalRoom={store.detachLocalRoom}
                openRoomSyncSignal={openRoomSyncSignal}
              />
            )}
        </main>
      </div>

      {/* TOAST BANNER */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* THERMAL RECEIPT / WHATSAPP / PDF MODAL */}
      {receiptTx && (
        <ReceiptModal
          tx={receiptTx}
          settings={state.settings}
          onChangePaperWidth={(paperWidth) => store.updateSettings({ paperWidth })}
          onUpdateSettings={(patch) => store.updateSettings(patch)}
          onNotify={(msg) => store.setToast(msg)}
          onClose={() => setReceiptTx(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}

export default App;
