import type { MultiStoreRootState, StoreWorkspace } from '../data/seedData';
import type { User } from '../types/pos';

export const ROOM_LINK_STORAGE_KEY = 'ayspos_room_link_v1';

export interface RoomAllowedEmailEntry {
  email: string;
  role: User['role'];
  userId?: string;
  label?: string;
  addedAt: number;
}

export interface RoomSyncMeta {
  roomCode: string;
  ownerEmail: string;
  allowedEmails: RoomAllowedEmailEntry[];
  enabled: boolean;
  revision: number;
  updatedAt: number;
  updatedByEmail: string;
}

export interface RoomLinkLocalInfo {
  roomCode: string;
  email: string;
  enabled: boolean;
  ownerEmail?: string;
  role?: User['role'];
}

export interface RoomSyncServerStatus {
  ok: boolean;
  kv: boolean;
  requireRoomLock: boolean;
}

export function sanitizeRoomCode(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'toko-ayspos';
}

export function normalizeSyncEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase().slice(0, 120);
}

export function isValidSyncEmail(raw: unknown): boolean {
  const email = normalizeSyncEmail(raw);
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
}

export function loadLocalRoomLink(): RoomLinkLocalInfo | null {
  try {
    const raw = localStorage.getItem(ROOM_LINK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomLinkLocalInfo>;
    if (!parsed || typeof parsed.roomCode !== 'string' || !parsed.roomCode.trim()) {
      return null;
    }
    return {
      roomCode: sanitizeRoomCode(parsed.roomCode),
      email: normalizeSyncEmail(parsed.email),
      enabled: parsed.enabled !== false,
      ...(typeof parsed.ownerEmail === 'string' && parsed.ownerEmail.trim()
        ? { ownerEmail: normalizeSyncEmail(parsed.ownerEmail) }
        : {}),
      ...(parsed.role === 'PEMILIK' || parsed.role === 'ADMIN' ? { role: parsed.role } : {}),
    };
  } catch {
    return null;
  }
}

export function saveLocalRoomLink(info: RoomLinkLocalInfo | null): void {
  try {
    if (!info) {
      localStorage.removeItem(ROOM_LINK_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      ROOM_LINK_STORAGE_KEY,
      JSON.stringify({
        roomCode: sanitizeRoomCode(info.roomCode),
        email: normalizeSyncEmail(info.email),
        enabled: info.enabled,
        ...(info.ownerEmail ? { ownerEmail: normalizeSyncEmail(info.ownerEmail) } : {}),
        ...(info.role ? { role: info.role } : {}),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function compactRootStateForCloudSync(
  root: MultiStoreRootState,
  maxBytes = 780_000
): MultiStoreRootState {
  const serialized = JSON.stringify(root);
  if (serialized.length <= maxBytes) return root;

  const trimmedStores: Record<string, StoreWorkspace> = {};
  for (const [sid, ws] of Object.entries(root.storesById)) {
    trimmedStores[sid] = {
      ...ws,
      products: ws.products.map((p) =>
        p.photoUrl && p.photoUrl.startsWith('data:image/') && p.photoUrl.length > 40_000
          ? { ...p, photoUrl: undefined }
          : p
      ),
      attendanceRecords: ws.attendanceRecords.slice(0, 300).map((rec) => ({
        ...rec,
        clockInPhoto: rec.clockInPhoto && rec.clockInPhoto.length > 20_000 ? '' : rec.clockInPhoto,
        clockOutPhoto:
          rec.clockOutPhoto && rec.clockOutPhoto.length > 20_000 ? undefined : rec.clockOutPhoto,
      })),
      settings: {
        ...ws.settings,
        onlineStoreBannerUrl:
          ws.settings.onlineStoreBannerUrl && ws.settings.onlineStoreBannerUrl.length > 80_000
            ? undefined
            : ws.settings.onlineStoreBannerUrl,
      },
    };
  }

  return {
    ...root,
    storesById: trimmedStores,
  };
}

function mergeRecordsById<T extends { id: string }>(
  remoteList: T[],
  localList: T[],
  preferUpdated?: (remoteItem: T, localItem: T) => T
): T[] {
  const map = new Map<string, T>();
  for (const item of remoteList) {
    if (item && typeof item.id === 'string') {
      map.set(item.id, item);
    }
  }
  for (const localItem of localList) {
    if (!localItem || typeof localItem.id !== 'string') continue;
    const existing = map.get(localItem.id);
    if (!existing) {
      map.set(localItem.id, localItem);
    } else if (preferUpdated) {
      map.set(localItem.id, preferUpdated(existing, localItem));
    }
  }
  return Array.from(map.values());
}

export function mergeStoreWorkspace(
  remoteWs: StoreWorkspace,
  localWs: StoreWorkspace | undefined
): StoreWorkspace {
  if (!localWs) return remoteWs;

  const mergedProducts = mergeRecordsById(remoteWs.products, localWs.products, (r, l) => ({
    ...r,
    photoUrl: r.photoUrl || l.photoUrl,
  }));

  const mergedAttendance = mergeRecordsById(
    remoteWs.attendanceRecords,
    localWs.attendanceRecords,
    (r, l) => ({
      ...r,
      clockInPhoto: r.clockInPhoto || l.clockInPhoto,
      clockOutPhoto: r.clockOutPhoto || l.clockOutPhoto,
      clockOutAt: r.clockOutAt ?? l.clockOutAt,
      verifiedAt: r.verifiedAt ?? l.verifiedAt,
    })
  );

  const mergedTransactions = mergeRecordsById(
    remoteWs.transactions,
    localWs.transactions,
    (r, l) => {
      const rPaid = r.debtPaidAmount || 0;
      const lPaid = l.debtPaidAmount || 0;
      if (l.status !== 'COMPLETED' && r.status === 'COMPLETED') return l;
      if (lPaid > rPaid) return l;
      return r;
    }
  );

  const mergedShifts = mergeRecordsById(remoteWs.shifts, localWs.shifts, (r, l) => {
    if (l.status === 'CLOSED' && r.status === 'OPEN') return l;
    return r;
  });

  const mergedTransfers = mergeRecordsById(
    remoteWs.stockTransfers,
    localWs.stockTransfers,
    (r, l) => (l.status === 'RECEIVED' && r.status !== 'RECEIVED' ? l : r)
  );

  return {
    ...remoteWs,
    outlets: mergeRecordsById(remoteWs.outlets, localWs.outlets),
    products: mergedProducts,
    customers: mergeRecordsById(remoteWs.customers, localWs.customers),
    suppliers: mergeRecordsById(remoteWs.suppliers, localWs.suppliers),
    shifts: mergedShifts,
    pettyCash: mergeRecordsById(remoteWs.pettyCash, localWs.pettyCash),
    transactions: mergedTransactions,
    purchaseOrders: mergeRecordsById(remoteWs.purchaseOrders, localWs.purchaseOrders),
    stockMovements: mergeRecordsById(remoteWs.stockMovements, localWs.stockMovements).slice(
      0,
      2000
    ),
    stockTransfers: mergedTransfers,
    loyaltyRewards: mergeRecordsById(remoteWs.loyaltyRewards, localWs.loyaltyRewards),
    pointHistory: mergeRecordsById(remoteWs.pointHistory, localWs.pointHistory).slice(0, 1000),
    attendanceRecords: mergedAttendance,
    settings: {
      ...remoteWs.settings,
      logoUrl: remoteWs.settings.logoUrl || localWs.settings.logoUrl,
      qrisImageUrl: remoteWs.settings.qrisImageUrl || localWs.settings.qrisImageUrl,
      onlineStoreBannerUrl:
        remoteWs.settings.onlineStoreBannerUrl || localWs.settings.onlineStoreBannerUrl,
    },
  };
}

export function mergeMultiStoreRootState(
  remote: MultiStoreRootState,
  local: MultiStoreRootState
): MultiStoreRootState {
  const storeIds = Array.from(new Set([...remote.storeOrder, ...local.storeOrder]));
  const storesById: Record<string, StoreWorkspace> = {};
  for (const sid of storeIds) {
    const rWs = remote.storesById[sid];
    const lWs = local.storesById[sid];
    if (rWs) {
      storesById[sid] = mergeStoreWorkspace(rWs, lWs);
    } else if (lWs) {
      storesById[sid] = lWs;
    }
  }

  const validOrder = storeIds.filter((id) => Boolean(storesById[id]));
  const mergedUsers = mergeRecordsById<User>(remote.users, local.users, (r, l) => {
    const rTs = r.passwordUpdatedAt || r.lastLoginAt || 0;
    const lTs = l.passwordUpdatedAt || l.lastLoginAt || 0;
    return lTs > rTs ? l : r;
  });

  return {
    activeStoreId: storesById[remote.activeStoreId]
      ? remote.activeStoreId
      : validOrder[0] || local.activeStoreId,
    storeOrder: validOrder,
    storesById,
    users: mergedUsers,
  };
}

export async function fetchRoomSyncStatus(): Promise<RoomSyncServerStatus | null> {
  try {
    const resp = await fetch('/api/room-sync/status', { cache: 'no-store' });
    if (!resp.ok) return null;
    return (await resp.json()) as RoomSyncServerStatus;
  } catch {
    return null;
  }
}

export async function setupOrUpdateRoomSync(payload: {
  roomCode: string;
  ownerEmail: string;
  roomPassword?: string;
  currentRoomPassword?: string;
  allowedEmails: Array<{ email: string; role?: User['role']; userId?: string; label?: string }>;
  enabled: boolean;
  rootState?: MultiStoreRootState;
  token?: string | null;
}): Promise<{
  ok: boolean;
  error?: string;
  token?: string;
  meta?: RoomSyncMeta;
  kvSaved?: boolean;
}> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (payload.token) {
      headers.Authorization = `Bearer ${payload.token}`;
    }
    const resp = await fetch('/api/room-sync/setup', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        roomCode: sanitizeRoomCode(payload.roomCode),
        ownerEmail: normalizeSyncEmail(payload.ownerEmail),
        ...(payload.roomPassword ? { roomPassword: payload.roomPassword } : {}),
        ...(payload.currentRoomPassword
          ? { currentRoomPassword: payload.currentRoomPassword }
          : {}),
        allowedEmails: payload.allowedEmails.map((entry) => ({
          email: normalizeSyncEmail(entry.email),
          role: 'ADMIN' as const,
          ...(entry.userId ? { userId: entry.userId.trim().slice(0, 64) } : {}),
          ...(entry.label ? { label: entry.label.trim().slice(0, 40) } : {}),
        })),
        enabled: payload.enabled,
        ...(payload.rootState
          ? { rootState: compactRootStateForCloudSync(payload.rootState) }
          : {}),
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      token?: string;
      meta?: RoomSyncMeta;
      kvSaved?: boolean;
    };
    if (!resp.ok || !json.ok) {
      return { ok: false, error: json.error || 'Gagal menyimpan pengaturan room sinkronisasi.' };
    }
    return {
      ok: true,
      token: json.token,
      meta: json.meta,
      kvSaved: json.kvSaved,
    };
  } catch {
    return { ok: false, error: 'Tidak dapat terhubung ke server sinkronisasi.' };
  }
}

export async function unlockRoomSync(payload: {
  roomCode: string;
  email: string;
  roomPassword: string;
}): Promise<{
  ok: boolean;
  error?: string;
  notFound?: boolean;
  token?: string;
  assignedRole?: User['role'];
  assignedUserId?: string;
  meta?: RoomSyncMeta;
  rootState?: MultiStoreRootState | null;
}> {
  try {
    const code = sanitizeRoomCode(payload.roomCode);
    const resp = await fetch(`/api/room-sync/${encodeURIComponent(code)}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: normalizeSyncEmail(payload.email),
        roomPassword: payload.roomPassword,
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      notFound?: boolean;
      token?: string;
      assignedRole?: User['role'];
      assignedUserId?: string;
      meta?: RoomSyncMeta;
      rootState?: MultiStoreRootState | null;
    };
    if (!resp.ok || !json.ok) {
      return {
        ok: false,
        notFound: resp.status === 404 || json.notFound,
        error: json.error || 'Email atau sandi room tidak cocok.',
      };
    }
    return {
      ok: true,
      token: json.token,
      assignedRole: json.assignedRole === 'PEMILIK' ? 'PEMILIK' : 'ADMIN',
      ...(typeof json.assignedUserId === 'string' && json.assignedUserId
        ? { assignedUserId: json.assignedUserId }
        : {}),
      meta: json.meta,
      rootState: json.rootState || null,
    };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server room. Periksa koneksi internet.' };
  }
}

export async function pullRoomSyncState(payload: {
  roomCode: string;
  token: string;
  sinceRevision?: number;
}): Promise<{
  ok: boolean;
  unauthorized?: boolean;
  changed?: boolean;
  meta?: RoomSyncMeta;
  rootState?: MultiStoreRootState | null;
}> {
  try {
    const code = sanitizeRoomCode(payload.roomCode);
    const qs =
      typeof payload.sinceRevision === 'number'
        ? `?sinceRevision=${encodeURIComponent(String(payload.sinceRevision))}`
        : '';
    const resp = await fetch(`/api/room-sync/${encodeURIComponent(code)}${qs}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${payload.token}`,
      },
    });
    if (resp.status === 401 || resp.status === 403) {
      return { ok: false, unauthorized: true };
    }
    if (!resp.ok) return { ok: false };
    const json = (await resp.json()) as {
      ok?: boolean;
      changed?: boolean;
      meta?: RoomSyncMeta;
      rootState?: MultiStoreRootState | null;
    };
    if (!json.ok) return { ok: false };
    return {
      ok: true,
      changed: json.changed !== false,
      meta: json.meta,
      rootState: json.rootState || null,
    };
  } catch {
    return { ok: false };
  }
}

export async function pushRoomSyncState(payload: {
  roomCode: string;
  token: string;
  baseRevision: number;
  rootState: MultiStoreRootState;
}): Promise<{
  ok: boolean;
  unauthorized?: boolean;
  conflict?: boolean;
  meta?: RoomSyncMeta;
  latestState?: MultiStoreRootState | null;
  error?: string;
}> {
  try {
    const code = sanitizeRoomCode(payload.roomCode);
    const compacted = compactRootStateForCloudSync(payload.rootState);
    const resp = await fetch(`/api/room-sync/${encodeURIComponent(code)}/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${payload.token}`,
      },
      body: JSON.stringify({
        baseRevision: payload.baseRevision,
        rootState: compacted,
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      conflict?: boolean;
      meta?: RoomSyncMeta;
      latestState?: MultiStoreRootState | null;
      error?: string;
    };
    if (resp.status === 401 || resp.status === 403) {
      return { ok: false, unauthorized: true, error: json.error };
    }
    if (resp.status === 409 && json.conflict) {
      return {
        ok: false,
        conflict: true,
        meta: json.meta,
        latestState: json.latestState || null,
      };
    }
    if (!resp.ok || !json.ok) {
      return { ok: false, error: json.error || 'Gagal menyinkronkan data ke server.' };
    }
    return {
      ok: true,
      meta: json.meta,
    };
  } catch {
    return { ok: false, error: 'Gagal terhubung ke server sinkronisasi.' };
  }
}
