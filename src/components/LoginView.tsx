import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Store,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAppLanguage } from '../utils/i18n';
import type { RoomLinkLocalInfo, RoomSyncMeta } from '../utils/roomSync';
import { PWAInstallButton } from './PWAInstallButton';

export interface LoginRoomSyncState {
  roomLink: RoomLinkLocalInfo | null;
  roomMeta: RoomSyncMeta | null;
  isRoomUnlocked: boolean;
  serverRoomLockRequired: boolean;
  kvAvailable: boolean;
  lastSyncAt: number | null;
  syncing: boolean;
  error: string | null;
}

interface LoginViewProps {
  storeName: string;
  onLogin: (username: string, password: string) => { ok: boolean; error?: string };
  roomSync?: LoginRoomSyncState;
  onUnlockRoom?: (
    roomCode: string,
    email: string,
    roomPassword: string
  ) => Promise<{ ok: boolean; error?: string; notFound?: boolean; meta?: RoomSyncMeta }>;
  onDetachLocalRoom?: () => void;
  alreadyLoggedIn?: boolean;
}

export const LoginView: React.FC<LoginViewProps> = ({
  storeName,
  onLogin,
  roomSync,
  onUnlockRoom,
  onDetachLocalRoom,
  alreadyLoggedIn = false,
}) => {
  const { t } = useAppLanguage();
  const roomGateForced = Boolean(
    roomSync &&
      !roomSync.isRoomUnlocked &&
      (roomSync.roomLink?.enabled || roomSync.serverRoomLockRequired)
  );

  const [mode, setMode] = useState<'ACCOUNT' | 'ROOM'>(
    roomGateForced ? 'ROOM' : 'ACCOUNT'
  );

  // Account login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Room gate fields
  const [roomCode, setRoomCode] = useState(roomSync?.roomLink?.roomCode || '');
  const [googleEmail, setGoogleEmail] = useState(roomSync?.roomLink?.email || '');
  const [roomPassword, setRoomPassword] = useState('');
  const [showRoomPass, setShowRoomPass] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(roomSync?.error || null);
  const [roomNotFound, setRoomNotFound] = useState(false);

  useEffect(() => {
    if (roomGateForced) {
      setMode('ROOM');
    } else if (roomSync?.isRoomUnlocked) {
      setMode('ACCOUNT');
    }
  }, [roomGateForced, roomSync?.isRoomUnlocked]);

  useEffect(() => {
    if (roomSync?.roomLink?.roomCode && !roomCode) {
      setRoomCode(roomSync.roomLink.roomCode);
    }
    if (roomSync?.roomLink?.email && !googleEmail) {
      setGoogleEmail(roomSync.roomLink.email);
    }
  }, [roomSync?.roomLink?.roomCode, roomSync?.roomLink?.email]);

  useEffect(() => {
    if (roomSync?.error) {
      setRoomError(roomSync.error);
    }
  }, [roomSync?.error]);

  const handleAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomGateForced) {
      setMode('ROOM');
      return;
    }
    const res = onLogin(username, password);
    if (!res.ok) {
      setError(res.error || t('Login gagal', 'Sign in failed'));
    } else {
      setError(null);
    }
  };

  const handleRoomUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUnlockRoom) return;
    if (!roomCode.trim()) {
      setRoomError(t('Masukkan Kode Room / Toko terlebih dahulu.', 'Please enter the Room / Store Code.'));
      return;
    }
    setRoomError(null);
    setRoomNotFound(false);
    const res = await onUnlockRoom(roomCode, googleEmail, roomPassword);
    if (!res.ok) {
      setRoomError(res.error || t('Gagal membuka room toko', 'Failed to unlock store room'));
      setRoomNotFound(Boolean(res.notFound));
      return;
    }
    setRoomPassword('');
    setRoomError(null);
    setRoomNotFound(false);
    setMode('ACCOUNT');
  };

  const showRoomForm = roomGateForced || mode === 'ROOM';

  return (
    <div className="lg-shell-bg min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
      <div className="lg-login-card w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              AysPOS
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{storeName}</p>
          </div>
        </div>

        {/* Switcher only when Room Gate is NOT locking the device */}
        {!roomGateForced && onUnlockRoom && !roomSync?.isRoomUnlocked && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => {
                setMode('ACCOUNT');
                setRoomError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'ACCOUNT'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t('Login Akun Toko', 'Store Account Login')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('ROOM');
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'ROOM'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t('Gabung Room Email', 'Join Email Room')}</span>
            </button>
          </div>
        )}

        {roomSync?.isRoomUnlocked && roomSync.roomLink && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="font-semibold truncate">
                  {t('Room Tersinkron:', 'Room Synced:')} {roomSync.roomLink.roomCode}
                </p>
                <p className="text-[11px] opacity-85 truncate">{roomSync.roomLink.email}</p>
              </div>
            </div>
          </div>
        )}

        {showRoomForm ? (
          <>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {alreadyLoggedIn
                  ? t('Verifikasi Ulang Sandi Room Toko', 'Re-verify Store Room Password')
                  : t('Masuk Room Toko (Email Google)', 'Enter Store Room (Google Email)')}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  'Masukkan Kode Room, email Google yang sudah didaftarkan, dan Sandi Khusus Room dari Pemilik / Admin — Anda akan langsung masuk ke role terkait dan data toko langsung tersinkron.',
                  'Enter the Room Code, registered Google email, and special Room Password from Owner / Admin — you will sign in directly into your assigned role with synced store data.'
                )}
              </p>
            </div>

            <form onSubmit={handleRoomUnlockSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('Kode Room / Toko', 'Room / Store Code')}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={roomCode}
                    onChange={(e) => {
                      setRoomCode(e.target.value);
                      setRoomError(null);
                    }}
                    required
                    placeholder={t('Tulis kode room / toko...', 'Enter room / store code...')}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('Email Google Terdaftar', 'Registered Google Email')}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={googleEmail}
                    onChange={(e) => {
                      setGoogleEmail(e.target.value);
                      setRoomError(null);
                    }}
                    required
                    placeholder="contoh@gmail.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('Sandi Khusus Room dari Pemilik / Admin', 'Special Room Password from Owner / Admin')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showRoomPass ? 'text' : 'password'}
                    value={roomPassword}
                    onChange={(e) => {
                      setRoomPassword(e.target.value);
                      setRoomError(null);
                    }}
                    required
                    placeholder={t('Masukkan sandi room toko', 'Enter store room password')}
                    className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRoomPass(!showRoomPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={t('Tampilkan sandi room', 'Show room password')}
                  >
                    {showRoomPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {roomError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 space-y-2">
                  <p>{roomError}</p>
                  {roomNotFound && roomSync?.roomLink && onDetachLocalRoom && (
                    <button
                      type="button"
                      onClick={onDetachLocalRoom}
                      className="underline font-semibold text-red-800 dark:text-red-200 cursor-pointer"
                    >
                      {t('Lepas tautan room lama di perangkat ini', 'Detach stale room link on this device')}
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={Boolean(roomSync?.syncing)}
                className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {roomSync?.syncing && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>
                  {roomSync?.syncing
                    ? t('Menyambungkan Room...', 'Connecting Room...')
                    : alreadyLoggedIn
                    ? t('Buka Kunci & Sinkronkan', 'Unlock & Sync Room')
                    : t('Masuk Room & Sinkronkan Data', 'Enter Room & Sync Data')}
                </span>
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t(
                'Masuk menggunakan akun sesuai peran Anda untuk mengakses kasir POS, laporan omzet, dan manajemen stok.',
                'Sign in with your role account to access POS cashier, revenue reports, and stock management.'
              )}
            </p>

            <form onSubmit={handleAccountSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setError(null);
                    }}
                    placeholder={t('Masukkan username', 'Enter username')}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder={t('Masukkan password', 'Enter password')}
                    className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={t('Tampilkan password', 'Show password')}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                {t('Masuk', 'Sign In')}
              </button>
            </form>
          </>
        )}

        <PWAInstallButton variant="card" appTitle="AysPOS" />
      </div>
    </div>
  );
};
