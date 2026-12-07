import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkUserPassword,
  detectKnownDemoPassword,
  formatNumber,
  formatRupiah,
  generateTempPassword,
  makePasswordHash,
  revealDevCredential,
  sealDevCredential,
  verifyPasswordHash,
} from './formatters';
import {
  buildEscPosBytes,
  buildFallbackTokenReceiptUrl,
  buildOnlineReceiptUrl,
  buildPublicReceiptPayload,
  buildReceiptPreviewLines,
  buildThermalPrintHtml,
  buildWhatsAppReceiptText,
  decodeOnlineReceiptData,
  encodeOnlineReceiptData,
  getPaperCharWidth,
  getTransactionDebtInfo,
  parseReceiptRouteFromLocation,
  slugifyStoreName,
  upsertSavedPrinter,
} from './receiptExport';
import {
  createBlankPosState,
  createInitialMultiStoreState,
  shouldHydrateUntouchedSampleWorkspace,
} from '../data/seedData';
import {
  buildDebtDueAnnouncementText,
  buildLowStockAnnouncementText,
  buildPettyCashAnnouncementText,
  buildPurchaseOrderAnnouncementText,
  buildStockOpnameAnnouncementText,
  buildStockTransferReceivedAnnouncementText,
  buildVoidOrReturnAnnouncementText,
  evaluateDebtDueAlert,
} from './voiceAnnouncer';
import {
  buildAttendanceCsv,
  calculateDistanceMeters,
  canAccessAttendanceMenu,
  enrichLocationWithGeofence,
  evaluateClockInStatus,
  evaluateClockOutMetrics,
  getAttendancePermissions,
  getEffectiveAttendanceConfigForRole,
  hasCustomRoleAttendanceConfig,
} from './attendanceHelpers';
import {
  ALL_TOGGLEABLE_MENUS,
  CONFIGURABLE_ROLES,
  canUserAccessMenu,
  createDefaultEnabledMenus,
  getEffectiveAdminMenuAccess,
  getEffectiveRoleMenuAccess,
  getEffectiveUserMenuAccess,
  hasCustomUserMenuOverride,
} from './menuPermissions';
import {
  SHEET_TEMPLATES,
  parseCustomersSheetRows,
  parseProductsSheetRows,
  parseSuppliersSheetRows,
} from './sheetImportExport';
import { applyPurchaseOrderItemToProduct } from './purchaseHelpers';
import {
  buildAttendanceAnnouncementText,
  buildOnlineOrderAnnouncementText,
  buildSaleAnnouncementText,
  formatWhatsappForSpeech,
} from './voiceAnnouncer';
import {
  buildPaymentProofUrl,
  buildStoreMapsDirectionsUrl,
  buildStoreMapsPinUrl,
  buildStorefrontSnapshotFromState,
  buildWhatsAppOrderLink,
  buildWhatsAppOrderMessage,
  calculateRouteSummary,
  createDefaultOperatingHours,
  evaluateOnlineStoreOpenStatus,
  normalizeWhatsappNumber,
  parseMapsCoordinatesFromUrl,
  parseOnlineStoreRouteFromLocation,
  sanitizeOperatingHours,
  sanitizeStoreSlug,
} from './onlineStore';
import {
  DEFAULT_APP_LANGUAGE,
  getLocalizedRoleLabel,
  getNextAppLanguage,
  normalizeAppLanguage,
  translateText,
} from './i18nHelpers';
import {
  compactRootStateForCloudSync,
  isValidSyncEmail,
  mergeMultiStoreRootState,
  normalizeSyncEmail,
  sanitizeRoomCode,
} from './roomSync';
import type {
  AttendanceConfig,
  AttendanceRecord,
  SavedPrinter,
  StoreSettings,
  Transaction,
  User,
} from '../types/pos';

const sampleSettings: StoreSettings = {
  storeName: 'AysPOS Roastery',
  storeAddress: 'Jl. Senopati No. 45, Jakarta Selatan',
  storePhone: '021-5558899',
  taxPercent: 11,
  taxEnabled: true,
  taxInclusive: false,
  pointsEnabled: true,
  pointsPerAmount: 10000,
  themeMode: 'LIGHT',
  paperWidth: 'MM_58',
  printerName: 'Epson TM-T82',
  printerAddress: '00:11:22:33:44:55',
  printLogo: true,
  receiptFooter: 'Terima kasih sudah berbelanja',
  scannerHidEnabled: true,
  qrisEnabled: true,
  transferEnabled: true,
  piutangEnabled: true,
  ecommerceShopeeSync: true,
  ecommerceTokopediaSync: false,
};

const sampleTx: Transaction = {
  id: 'tx-1',
  invoiceNumber: 'INV-20261122-0001',
  shiftId: 'shf-1',
  outletId: 'out-1',
  outletName: 'Outlet Pusat',
  cashierId: 'usr-2',
  cashierName: 'Siti Kasir',
  customerId: 'cust-1',
  customerName: 'Budi Santoso',
  customerWhatsapp: '628123456789',
  subtotal: 50000,
  discountAmount: 5000,
  taxPercent: 11,
  taxAmount: 4950,
  totalAmount: 49950,
  totalCost: 25000,
  paymentMethod: 'TUNAI',
  paidAmount: 50000,
  changeAmount: 50,
  status: 'COMPLETED',
  items: [
    {
      productId: 'prd-1',
      productName: 'Kopi Susu Gula Aren',
      sku: 'KPI-001',
      unitName: 'cup',
      unitMultiplier: 1,
      quantity: 2,
      unitPrice: 25000,
      costPrice: 12000,
      discountAmount: 0,
      subtotal: 50000,
      returnedQty: 0,
    },
  ],
  createdAt: Date.UTC(2026, 10, 22, 10, 0, 0),
};

test('formatRupiah and formatNumber format Indonesian locale numbers', () => {
  assert.equal(formatRupiah(25000), 'Rp 25.000');
  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatNumber(1250), '1.250');
});

test('password hashing verifies valid and rejects invalid passwords', () => {
  const hash = makePasswordHash('admin123');
  assert.equal(verifyPasswordHash('admin123', hash), true);
  assert.equal(verifyPasswordHash('wrongpass', hash), false);
  assert.equal(verifyPasswordHash('admin123', 'malformed'), false);
});

test('receipt preview supports 58mm (32 chars) and 80mm (48 chars)', () => {
  assert.equal(getPaperCharWidth('MM_58'), 32);
  assert.equal(getPaperCharWidth('MM_80'), 48);

  const lines58 = buildReceiptPreviewLines(sampleTx, { ...sampleSettings, paperWidth: 'MM_58' });
  assert.ok(lines58.some((l) => l.includes('INV-20261122-0001')));
  assert.equal(lines58.some((l) => l.includes('Thermal 58mm')), false);
  assert.ok(lines58.every((l) => l.length <= 32));

  const lines80 = buildReceiptPreviewLines(sampleTx, { ...sampleSettings, paperWidth: 'MM_80' });
  assert.ok(lines80.some((l) => l.includes('INV-20261122-0001')));
  assert.equal(lines80.some((l) => l.includes('Thermal 80mm')), false);
  assert.ok(lines80.every((l) => l.length <= 48));
});

test('ESC/POS byte generator includes init and partial cut commands', () => {
  const bytes = buildEscPosBytes(['AYSPOS', 'TOTAL Rp 50.000']);
  assert.equal(bytes[0], 0x1b);
  assert.equal(bytes[1], 0x40);
  const tail = Array.from(bytes.slice(-4));
  assert.deepEqual(tail, [0x1d, 0x56, 0x42, 0x00]);
});

test('buildThermalPrintHtml produces isolated 58mm and 80mm thermal pages', () => {
  const html58 = buildThermalPrintHtml(['AYSPOS <Test>', 'TOTAL Rp 50.000'], {
    ...sampleSettings,
    paperWidth: 'MM_58',
  });
  assert.ok(html58.includes('size: 58mm auto'));
  assert.ok(html58.includes('AYSPOS &lt;Test&gt;'));

  const html80 = buildThermalPrintHtml(['AYSPOS', 'TOTAL Rp 50.000'], {
    ...sampleSettings,
    paperWidth: 'MM_80',
  });
  assert.ok(html80.includes('size: 80mm auto'));
});

test('upsertSavedPrinter inserts new printers and updates duplicates cleanly', () => {
  const p1: SavedPrinter = {
    id: 'ble-1',
    name: 'RPP02N',
    address: 'AA:BB:CC:11:22:33',
    connectionType: 'BLE',
    paperWidth: 'MM_58',
    lastConnectedAt: 1000,
  };
  const first = upsertSavedPrinter(undefined, p1);
  assert.equal(first.length, 1);

  const updated = upsertSavedPrinter(first, {
    ...p1,
    name: 'RPP02N Kasir 1',
    lastConnectedAt: 2000,
  });
  assert.equal(updated.length, 1);
  assert.equal(updated[0].name, 'RPP02N Kasir 1');
});

test('developer password helpers detect demo passwords, check candidate match, and generate random passwords', () => {
  const adminDemoHash = makePasswordHash('@dmin123');
  assert.equal(detectKnownDemoPassword(adminDemoHash), '@dmin123');
  assert.deepEqual(checkUserPassword('@dmin123', adminDemoHash), {
    matched: true,
    matchedDefault: '@dmin123',
  });
  assert.deepEqual(checkUserPassword('salah', adminDemoHash), {
    matched: false,
    matchedDefault: '@dmin123',
  });

  const customHash = makePasswordHash('rahasiaKuat99');
  assert.equal(detectKnownDemoPassword(customHash), null);
  assert.deepEqual(checkUserPassword('rahasiaKuat99', customHash), {
    matched: true,
    matchedDefault: null,
  });

  const generated = generateTempPassword(10);
  assert.equal(generated.length, 10);
  assert.match(generated, /^[A-Za-z0-9]+$/);
});

test('sealDevCredential and revealDevCredential seal custom passwords and verify against passwordHash', () => {
  const customPass = 'SandiBaru#2026';
  const hash = makePasswordHash(customPass);
  const vault = sealDevCredential(customPass, 'usr-99', hash);
  assert.ok(vault.startsWith('npv1:'));
  assert.ok(!vault.includes(customPass));

  const revealed = revealDevCredential({ id: 'usr-99', passwordHash: hash, devVault: vault });
  assert.equal(revealed, customPass);

  // If passwordHash was changed without updating devVault, revealDevCredential rejects stale vault
  const changedHash = makePasswordHash('LainLagi99');
  assert.equal(
    revealDevCredential({ id: 'usr-99', passwordHash: changedHash, devVault: vault }),
    null
  );
});

test('encodeOnlineReceiptData and decodeOnlineReceiptData round-trip public fields safely and scrub internal cost', () => {
  const unicodeTx: Transaction = {
    ...sampleTx,
    customerName: 'Ibu Susi — Café',
    items: [
      {
        ...sampleTx.items[0],
        productName: 'Kopi Tubruk® Spesial Café',
        costPrice: 12000,
      },
    ],
  };

  const token = encodeOnlineReceiptData(unicodeTx, sampleSettings);
  assert.ok(token.startsWith('np2'));
  assert.match(token, /^[0-9A-Za-z]+$/);

  const decoded = decodeOnlineReceiptData(token);
  assert.ok(decoded !== null);
  assert.equal(decoded.tx.invoiceNumber, unicodeTx.invoiceNumber);
  assert.equal(decoded.tx.customerName, 'Ibu Susi — Café');
  assert.equal(decoded.tx.items[0].productName, 'Kopi Tubruk® Spesial Café');
  assert.equal(decoded.tx.totalAmount, unicodeTx.totalAmount);
  assert.equal(decoded.tx.totalCost, 0);
  assert.equal(decoded.tx.items[0].costPrice, 0);
  assert.equal(decoded.settings.storeName, sampleSettings.storeName);

  // Recover cleanly even if Android Share glued another URL or punctuation onto the end
  const withDuplicatedUrl = decodeOnlineReceiptData(
    `${token}https://ais-dev.example.run.app/?nota=extra`
  );
  assert.ok(withDuplicatedUrl !== null);
  assert.equal(withDuplicatedUrl.tx.invoiceNumber, unicodeTx.invoiceNumber);

  const withTrailingPunctuation = decodeOnlineReceiptData(`${token}.)`);
  assert.ok(withTrailingPunctuation !== null);
  assert.equal(withTrailingPunctuation.tx.invoiceNumber, unicodeTx.invoiceNumber);

  // Reject malformed / invalid tokens cleanly
  assert.equal(decodeOnlineReceiptData(''), null);
  assert.equal(decodeOnlineReceiptData('not-a-valid-token'), null);
  assert.equal(decodeOnlineReceiptData('e30'), null);
});

test('buildOnlineReceiptUrl produces clean shortened URL and buildWhatsAppReceiptText embeds it', () => {
  assert.equal(slugifyStoreName('AysPOS Roastery & Café'), 'AysPOS-Roastery-Caf');
  const url = buildOnlineReceiptUrl(
    sampleTx,
    sampleSettings,
    'https://ayspos.example.com/?autostart=1#cashier'
  );
  assert.equal(url, 'https://ayspos.example.com/AysPOS-Roastery/INV-20261122-0001');

  const { text, receiptUrl } = buildWhatsAppReceiptText(
    sampleTx,
    sampleSettings,
    'https://ayspos.example.com/'
  );
  assert.equal(receiptUrl, 'https://ayspos.example.com/AysPOS-Roastery/INV-20261122-0001');
  assert.ok(text.includes('Link Nota Online (Buka di Browser):'));
  assert.ok(text.includes(receiptUrl));

  const fallbackUrl = buildFallbackTokenReceiptUrl(
    sampleTx,
    sampleSettings,
    'https://ayspos.example.com/'
  );
  assert.equal(fallbackUrl.startsWith('https://ayspos.example.com/?nota=np2'), true);
  const parsedToken = new URL(fallbackUrl).searchParams.get('nota') || '';
  const roundTrip = decodeOnlineReceiptData(parsedToken);
  assert.ok(roundTrip !== null);
  assert.equal(roundTrip.tx.invoiceNumber, sampleTx.invoiceNumber);

  const payload = buildPublicReceiptPayload(sampleTx, sampleSettings);
  assert.equal(payload.storeSlug, 'AysPOS-Roastery');
  assert.equal(payload.inv, sampleTx.invoiceNumber);
  assert.equal('totalCost' in payload, false);
});

test('parseReceiptRouteFromLocation supports shortened paths, double-slash, hash, and token formats', () => {
  assert.deepEqual(
    parseReceiptRouteFromLocation('/TokoBerkah/INV-20261123-0001', '', ''),
    { kind: 'short', storeSlug: 'TokoBerkah', invoiceNumber: 'INV-20261123-0001' }
  );
  assert.deepEqual(
    parseReceiptRouteFromLocation('/TokoBerkah//INV-20261123-0001', '', ''),
    { kind: 'short', storeSlug: 'TokoBerkah', invoiceNumber: 'INV-20261123-0001' }
  );
  assert.deepEqual(
    parseReceiptRouteFromLocation('/', '', '#/TokoBerkah//INV-20261123-0001'),
    { kind: 'short', storeSlug: 'TokoBerkah', invoiceNumber: 'INV-20261123-0001' }
  );
  assert.deepEqual(
    parseReceiptRouteFromLocation('/', '?nota=TokoBerkah//INV-20261123-0001', ''),
    { kind: 'short', storeSlug: 'TokoBerkah', invoiceNumber: 'INV-20261123-0001' }
  );
  assert.deepEqual(
    parseReceiptRouteFromLocation('/', '?nota=np2abc123', ''),
    { kind: 'token', token: 'np2abc123' }
  );
  assert.equal(parseReceiptRouteFromLocation('/', '', ''), null);
  assert.equal(parseReceiptRouteFromLocation('/api/receipts', '', ''), null);
});

test('createBlankPosState wipes operational data to 0 and preserves Pemilik & Admin accounts by default', () => {
  const customHash = makePasswordHash('SandiPemilik88');
  const customOwner: User = {
    id: 'usr-0',
    username: 'bos_utama',
    fullName: 'Bos Utama',
    passwordHash: customHash,
    role: 'PEMILIK',
    outletId: 'out-2',
    isActive: true,
    passwordUpdatedAt: 1000,
    lastLoginAt: 2000,
    devVault: sealDevCredential('SandiPemilik88', 'usr-0', customHash),
  };
  const customAdminHash = makePasswordHash('SandiAdmin88');
  const customAdmin: User = {
    id: 'usr-1',
    username: 'admin_toko',
    fullName: 'Pengelola Toko',
    passwordHash: customAdminHash,
    role: 'ADMIN',
    outletId: 'out-2',
    isActive: true,
    devVault: sealDevCredential('SandiAdmin88', 'usr-1', customAdminHash),
  };

  const blank = createBlankPosState(customOwner, false, customAdmin);

  assert.equal(blank.products.length, 0);
  assert.equal(blank.customers.length, 0);
  assert.equal(blank.suppliers.length, 0);
  assert.equal(blank.shifts.length, 0);
  assert.equal(blank.pettyCash.length, 0);
  assert.equal(blank.transactions.length, 0);
  assert.equal(blank.purchaseOrders.length, 0);
  assert.equal(blank.stockMovements.length, 0);
  assert.equal(blank.stockTransfers.length, 0);
  assert.equal(blank.loyaltyRewards.length, 0);
  assert.equal(blank.pointHistory.length, 0);

  assert.equal(blank.outlets.length, 1);
  assert.equal(blank.outlets[0].id, 'out-1');
  assert.equal(blank.outlets[0].isMain, true);

  assert.equal(blank.users.length, 2);
  assert.equal(blank.users[0].role, 'PEMILIK');
  assert.equal(blank.users[0].username, 'bos_utama');
  assert.equal(blank.users[0].outletId, 'out-1');
  assert.equal(verifyPasswordHash('SandiPemilik88', blank.users[0].passwordHash), true);
  assert.equal(revealDevCredential(blank.users[0]), 'SandiPemilik88');

  assert.equal(blank.users[1].role, 'ADMIN');
  assert.equal(blank.users[1].username, 'admin_toko');
  assert.equal(blank.users[1].outletId, 'out-1');
  assert.equal(verifyPasswordHash('SandiAdmin88', blank.users[1].passwordHash), true);
  assert.equal(revealDevCredential(blank.users[1]), 'SandiAdmin88');

  assert.equal(blank.settings.storeName, 'Toko Baru');
  assert.equal(blank.settings.taxEnabled, false);
  assert.deepEqual(blank.settings.savedPrinters, []);
});

test('createBlankPosState resets Pemilik and Admin credentials to default when requested', () => {
  const customHash = makePasswordHash('SandiPemilik88');
  const customOwner: User = {
    id: 'usr-99',
    username: 'bos_utama',
    fullName: 'Bos Utama',
    passwordHash: customHash,
    role: 'PEMILIK',
    outletId: 'out-2',
    isActive: true,
  };

  const blankReset = createBlankPosState(customOwner, true);
  assert.equal(blankReset.users.length, 2);
  assert.equal(blankReset.users[0].id, 'usr-0');
  assert.equal(blankReset.users[0].username, 'pemilik');
  assert.equal(blankReset.users[0].role, 'PEMILIK');
  assert.equal(verifyPasswordHash('achmadyunus979', blankReset.users[0].passwordHash), true);
  assert.equal(revealDevCredential(blankReset.users[0]), 'achmadyunus979');

  assert.equal(blankReset.users[1].id, 'usr-1');
  assert.equal(blankReset.users[1].username, 'admin');
  assert.equal(blankReset.users[1].role, 'ADMIN');
  assert.equal(verifyPasswordHash('@dmin123', blankReset.users[1].passwordHash), true);
  assert.equal(revealDevCredential(blankReset.users[1]), '@dmin123');
});

test('getTransactionDebtInfo handles unpaid, partial, settled, and legacy PIUTANG transactions', () => {
  const unpaidDebt: Transaction = {
    ...sampleTx,
    paymentMethod: 'PIUTANG',
    totalAmount: 100000,
    paidAmount: 0,
    debtPaidAmount: 0,
  };
  assert.deepEqual(getTransactionDebtInfo(unpaidDebt), {
    isDebt: true,
    total: 100000,
    paid: 0,
    remaining: 100000,
    isSettled: false,
    paidAt: undefined,
  });

  const partialDebt: Transaction = {
    ...sampleTx,
    paymentMethod: 'PIUTANG',
    totalAmount: 100000,
    paidAmount: 40000,
    debtPaidAmount: 40000,
  };
  const partialInfo = getTransactionDebtInfo(partialDebt);
  assert.equal(partialInfo.paid, 40000);
  assert.equal(partialInfo.remaining, 60000);
  assert.equal(partialInfo.isSettled, false);

  const settledAt = Date.UTC(2026, 10, 23, 8, 0, 0);
  const settledDebt: Transaction = {
    ...sampleTx,
    paymentMethod: 'PIUTANG',
    totalAmount: 100000,
    paidAmount: 100000,
    debtPaidAmount: 100000,
    debtPaidAt: settledAt,
  };
  assert.deepEqual(getTransactionDebtInfo(settledDebt), {
    isDebt: true,
    total: 100000,
    paid: 100000,
    remaining: 0,
    isSettled: true,
    paidAt: settledAt,
  });

  const legacyUnmarkedDebt: Transaction = {
    ...sampleTx,
    paymentMethod: 'PIUTANG',
    totalAmount: 100000,
    paidAmount: 100000,
  };
  assert.equal(getTransactionDebtInfo(legacyUnmarkedDebt).remaining, 100000);
  assert.equal(getTransactionDebtInfo(legacyUnmarkedDebt).isSettled, false);
});

test('debt receipts render status and remaining debt in preview, WhatsApp text, and online token', () => {
  const unpaidDebt: Transaction = {
    ...sampleTx,
    paymentMethod: 'PIUTANG',
    totalAmount: 100000,
    paidAmount: 25000,
    debtPaidAmount: 25000,
  };

  const previewLines = buildReceiptPreviewLines(unpaidDebt, sampleSettings);
  assert.ok(previewLines.some((l) => l.includes('Sisa Hutang') && l.includes('Rp 75.000')));
  assert.ok(previewLines.some((l) => l.includes('BELUM TERBAYAR')));

  const { text } = buildWhatsAppReceiptText(unpaidDebt, sampleSettings, 'https://ayspos.example.com/');
  assert.ok(text.includes('Sisa Hutang : Rp 75.000'));
  assert.ok(text.includes('BELUM TERBAYAR'));

  const token = encodeOnlineReceiptData(unpaidDebt, sampleSettings);
  const decoded = decodeOnlineReceiptData(token);
  assert.ok(decoded !== null);
  const decodedInfo = getTransactionDebtInfo(decoded.tx);
  assert.equal(decodedInfo.isDebt, true);
  assert.equal(decodedInfo.paid, 25000);
  assert.equal(decodedInfo.remaining, 75000);
  assert.equal(decodedInfo.isSettled, false);
});

test('attendance clock-in and clock-out evaluate lateness, duration, early leave, and overtime', () => {
  const cfg: AttendanceConfig = {
    enabled: true,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    outletLatitude: -6.208763,
    outletLongitude: 106.845599,
    requireGps: true,
    adminAccessByUserId: {},
  };

  const onTimeTs = new Date(2026, 10, 23, 8, 12, 0).getTime();
  assert.deepEqual(evaluateClockInStatus(onTimeTs, cfg), {
    status: 'TEPAT_WAKTU',
    lateMinutes: 0,
  });

  const lateTs = new Date(2026, 10, 23, 8, 35, 0).getTime();
  assert.deepEqual(evaluateClockInStatus(lateTs, cfg), {
    status: 'TERLAMBAT',
    lateMinutes: 35,
  });

  const inTs = new Date(2026, 10, 23, 8, 0, 0).getTime();
  const outEarlyTs = new Date(2026, 10, 23, 16, 15, 0).getTime();
  assert.deepEqual(evaluateClockOutMetrics(inTs, outEarlyTs, cfg), {
    workDurationMinutes: 495,
    earlyLeaveMinutes: 45,
    overtimeMinutes: 0,
  });

  const outOvertimeTs = new Date(2026, 10, 23, 18, 10, 0).getTime();
  assert.deepEqual(evaluateClockOutMetrics(inTs, outOvertimeTs, cfg), {
    workDurationMinutes: 610,
    earlyLeaveMinutes: 0,
    overtimeMinutes: 70,
  });
});

test('attendance geofence distance and Owner-to-Admin access permissions work strictly as configured', () => {
  const cfg: AttendanceConfig = {
    enabled: true,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    outletLatitude: -6.208763,
    outletLongitude: 106.845599,
    requireGps: true,
    adminAccessByUserId: {
      'usr-admin-view-only': {
        viewAttendance: true,
        viewLocation: false,
        manageAttendance: false,
      },
      'usr-admin-loc': {
        viewAttendance: false,
        viewLocation: true,
        manageAttendance: false,
      },
    },
  };

  const distSame = calculateDistanceMeters(-6.208763, 106.845599, -6.208763, 106.845599);
  assert.equal(distSame, 0);

  const nearLoc = enrichLocationWithGeofence(
    { latitude: -6.209, longitude: 106.8458, accuracyMeters: 12 },
    cfg
  );
  assert.equal(nearLoc.withinGeofence, true);

  const farLoc = enrichLocationWithGeofence(
    { latitude: -6.22, longitude: 106.86, accuracyMeters: 15 },
    cfg
  );
  assert.equal(farLoc.withinGeofence, false);

  const mkUser = (id: string, role: User['role']): User => ({
    id,
    username: id,
    fullName: id,
    passwordHash: 'h',
    role,
    outletId: 'out-1',
    isActive: true,
  });

  assert.deepEqual(getAttendancePermissions(mkUser('usr-0', 'PEMILIK'), cfg), {
    isOwner: true,
    canViewAll: true,
    canViewLocation: true,
    canManage: true,
  });

  assert.deepEqual(getAttendancePermissions(mkUser('usr-admin-default', 'ADMIN'), cfg), {
    isOwner: false,
    canViewAll: false,
    canViewLocation: false,
    canManage: false,
  });

  assert.deepEqual(getAttendancePermissions(mkUser('usr-admin-view-only', 'ADMIN'), cfg), {
    isOwner: false,
    canViewAll: true,
    canViewLocation: false,
    canManage: false,
  });

  assert.deepEqual(getAttendancePermissions(mkUser('usr-admin-loc', 'ADMIN'), cfg), {
    isOwner: false,
    canViewAll: true,
    canViewLocation: true,
    canManage: false,
  });

  assert.deepEqual(getAttendancePermissions(mkUser('usr-2', 'ADMIN'), cfg), {
    isOwner: false,
    canViewAll: false,
    canViewLocation: false,
    canManage: false,
  });
});

test('buildAttendanceCsv masks GPS columns when includeLocation is false', () => {
  const rec: AttendanceRecord = {
    id: 'att-1',
    userId: 'usr-1',
    userName: 'Admin Operasional',
    userRole: 'ADMIN',
    outletId: 'out-1',
    outletName: 'Outlet Pusat',
    dateKey: '2026-11-23',
    clockInAt: Date.UTC(2026, 10, 23, 1, 0, 0),
    clockInPhoto: 'data:image/jpeg;base64,xxx',
    clockInLocation: {
      latitude: -6.208763,
      longitude: 106.845599,
      distanceMeters: 20,
      withinGeofence: true,
      addressLabel: 'Jl. Sudirman Jakarta',
      capturedAt: Date.UTC(2026, 10, 23, 1, 0, 0),
    },
    status: 'TEPAT_WAKTU',
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    overtimeMinutes: 0,
    workDurationMinutes: 480,
  };

  const withLoc = buildAttendanceCsv([rec], true);
  assert.ok(withLoc.includes('Koordinat Masuk'));
  assert.ok(withLoc.includes('-6.208763, 106.845599'));
  assert.ok(withLoc.includes('Jl. Sudirman Jakarta'));

  const withoutLoc = buildAttendanceCsv([rec], false);
  assert.equal(withoutLoc.includes('Koordinat Masuk'), false);
  assert.equal(withoutLoc.includes('-6.208763'), false);
  assert.ok(withoutLoc.includes('Admin Operasional'));
});

test('disabling Attendance menu blocks all non-Pemilik roles while keeping Pemilik control active', () => {
  const disabledCfg: AttendanceConfig = {
    enabled: false,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    requireGps: true,
    adminAccessByUserId: {
      'usr-admin': {
        viewAttendance: true,
        viewLocation: true,
        manageAttendance: true,
      },
    },
  };

  const mkUser = (id: string, role: User['role']): User => ({
    id,
    username: id,
    fullName: id,
    passwordHash: 'h',
    role,
    outletId: 'out-1',
    isActive: true,
  });

  const owner = mkUser('usr-0', 'PEMILIK');
  const admin = mkUser('usr-admin', 'ADMIN');
  const admin2 = mkUser('usr-admin-2', 'ADMIN');

  assert.equal(canAccessAttendanceMenu(owner, disabledCfg), true);
  assert.equal(canAccessAttendanceMenu(admin, disabledCfg), false);
  assert.equal(canAccessAttendanceMenu(admin2, disabledCfg), false);

  assert.deepEqual(getAttendancePermissions(admin, disabledCfg), {
    isOwner: false,
    canViewAll: false,
    canViewLocation: false,
    canManage: false,
  });

  const enabledCfg = { ...disabledCfg, enabled: true };
  assert.equal(canAccessAttendanceMenu(admin, enabledCfg), true);
  assert.equal(canAccessAttendanceMenu(admin2, enabledCfg), true);
});

test('Pemilik can enable/disable any menu and override individual ADMIN account access', () => {
  assert.deepEqual(
    CONFIGURABLE_ROLES.map((r) => r.id),
    ['ADMIN']
  );

  const mkUser = (id: string, role: User['role']): User => ({
    id,
    username: id,
    fullName: id,
    passwordHash: 'h',
    role,
    outletId: 'out-1',
    isActive: true,
  });

  const owner = mkUser('usr-0', 'PEMILIK');
  const adminA = mkUser('usr-1', 'ADMIN');
  const adminB = mkUser('usr-1b', 'ADMIN');

  const attCfg: AttendanceConfig = {
    enabled: true,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    requireGps: true,
    adminAccessByUserId: {},
  };

  const baseSettings: StoreSettings = {
    ...sampleSettings,
    enabledMenus: createDefaultEnabledMenus(true),
    userMenuAccessByUserId: {
      'usr-1b': {
        ATTENDANCE: true,
        POS: true,
        INVENTORY: false,
        MASTER: false,
        DASHBOARD: false,
        DEVELOPER: false,
        SETTINGS: false,
      },
    },
  };

  // Default ADMIN (adminA) gets ONLY the 5 operational menus: Dashboard, Kasir, Master Data, Gudang / Stok, Pengaturan
  assert.equal(canUserAccessMenu(adminA, 'DASHBOARD', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'POS', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'MASTER', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'INVENTORY', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'SETTINGS', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'ATTENDANCE', baseSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminA, 'DEVELOPER', baseSettings, attCfg), false);

  // AdminB with custom override
  assert.equal(canUserAccessMenu(adminB, 'ATTENDANCE', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminB, 'POS', baseSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminB, 'INVENTORY', baseSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminB, 'DASHBOARD', baseSettings, attCfg), false);

  assert.deepEqual(getEffectiveAdminMenuAccess('usr-1', baseSettings), {
    ATTENDANCE: false,
    POS: true,
    INVENTORY: true,
    MASTER: true,
    DASHBOARD: true,
    DEVELOPER: false,
    SETTINGS: true,
  });

  // Global disable of POS and INVENTORY blocks ADMIN while PEMILIK retains access
  const restrictedSettings: StoreSettings = {
    ...baseSettings,
    enabledMenus: {
      ...createDefaultEnabledMenus(true),
      POS: false,
      INVENTORY: false,
    },
  };

  assert.equal(canUserAccessMenu(owner, 'POS', restrictedSettings, attCfg), true);
  assert.equal(canUserAccessMenu(owner, 'INVENTORY', restrictedSettings, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'POS', restrictedSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminA, 'INVENTORY', restrictedSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminB, 'POS', restrictedSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminB, 'ATTENDANCE', restrictedSettings, attCfg), true);
});

test('Pemilik can configure menu access for ADMIN role and per ADMIN account', () => {
  const mkUser = (id: string, role: User['role']): User => ({
    id,
    username: id,
    fullName: id,
    passwordHash: 'h',
    role,
    outletId: 'out-1',
    isActive: true,
  });

  const owner = mkUser('usr-0', 'PEMILIK');
  const adminA = mkUser('usr-1', 'ADMIN');
  const adminB = mkUser('usr-1b', 'ADMIN');

  const attCfg: AttendanceConfig = {
    enabled: true,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    requireGps: true,
    adminAccessByUserId: {
      'usr-1': {
        viewAttendance: true,
        viewLocation: true,
        manageAttendance: false,
      },
      'usr-1b': {
        viewAttendance: true,
        viewLocation: false,
        manageAttendance: true,
      },
    },
  };

  const roleConfiguredSettings: StoreSettings = {
    ...sampleSettings,
    enabledMenus: createDefaultEnabledMenus(true),
    roleMenuAccess: {
      ADMIN: {
        DASHBOARD: true,
        POS: true,
        ATTENDANCE: true,
        MASTER: true,
        INVENTORY: false,
        SETTINGS: false,
      },
    },
    userMenuAccessByUserId: {
      'usr-1b': {
        DASHBOARD: false,
        POS: true,
        ATTENDANCE: true,
        MASTER: false,
        INVENTORY: true,
        SETTINGS: false,
      },
    },
    karyawanAccessByUserId: {},
  };

  // Role-level customization applied to adminA
  assert.equal(canUserAccessMenu(adminA, 'SETTINGS', roleConfiguredSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminA, 'INVENTORY', roleConfiguredSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminA, 'DASHBOARD', roleConfiguredSettings, attCfg), true);

  // Per-account override takes precedence over role setting for adminB
  assert.equal(hasCustomUserMenuOverride('usr-1', roleConfiguredSettings), false);
  assert.equal(hasCustomUserMenuOverride('usr-1b', roleConfiguredSettings), true);
  assert.equal(canUserAccessMenu(adminB, 'DASHBOARD', roleConfiguredSettings, attCfg), false);
  assert.equal(canUserAccessMenu(adminB, 'INVENTORY', roleConfiguredSettings, attCfg), true);
  assert.deepEqual(getEffectiveUserMenuAccess(adminB, roleConfiguredSettings), {
    DASHBOARD: false,
    POS: true,
    ATTENDANCE: true,
    MASTER: false,
    INVENTORY: true,
    DEVELOPER: false,
    SETTINGS: false,
  });

  // Clearing per-account override restores role inheritance
  const afterResetOverride: StoreSettings = {
    ...roleConfiguredSettings,
    userMenuAccessByUserId: {},
  };
  assert.equal(hasCustomUserMenuOverride('usr-1b', afterResetOverride), false);
  assert.equal(canUserAccessMenu(adminB, 'DASHBOARD', afterResetOverride, attCfg), true);
  assert.equal(canUserAccessMenu(adminB, 'INVENTORY', afterResetOverride, attCfg), false);
  assert.equal(getEffectiveRoleMenuAccess('ADMIN', afterResetOverride).DASHBOARD, true);

  // Global disable overrides role/user permissions for non-Pemilik, while Pemilik keeps access
  const globallyBlocked: StoreSettings = {
    ...roleConfiguredSettings,
    enabledMenus: {
      ...createDefaultEnabledMenus(true),
      POS: false,
    },
  };
  assert.equal(canUserAccessMenu(owner, 'POS', globallyBlocked, attCfg), true);
  assert.equal(canUserAccessMenu(adminA, 'POS', globallyBlocked, attCfg), false);
  assert.equal(canUserAccessMenu(adminB, 'POS', globallyBlocked, attCfg), false);

  // Attendance monitor / GPS / management permissions work per Admin account as granted by Pemilik
  assert.deepEqual(getAttendancePermissions(adminA, attCfg), {
    isOwner: false,
    canViewAll: true,
    canViewLocation: true,
    canManage: false,
  });
  assert.deepEqual(getAttendancePermissions(adminB, attCfg), {
    isOwner: false,
    canViewAll: true,
    canViewLocation: false,
    canManage: true,
  });
});

test('Work schedule & geofence radius apply per-role and Admin needs Pemilik permission to manage schedule', () => {
  const mkUser = (id: string, role: User['role']): User => ({
    id,
    username: id,
    fullName: id,
    passwordHash: 'h',
    role,
    outletId: 'out-1',
    isActive: true,
  });

  const owner = mkUser('usr-0', 'PEMILIK');
  const adminUnprivileged = mkUser('usr-1', 'ADMIN');
  const adminGranted = mkUser('usr-1b', 'ADMIN');

  const cfg: AttendanceConfig = {
    enabled: true,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    outletLatitude: -6.208763,
    outletLongitude: 106.845599,
    requireGps: true,
    adminAccessByUserId: {
      'usr-1b': {
        viewAttendance: true,
        viewLocation: true,
        manageAttendance: true,
      },
    },
    roleConfigs: {
      ADMIN: {
        workStartTime: '09:00',
        workEndTime: '18:00',
        lateToleranceMinutes: 10,
        geofenceRadiusMeters: 80,
        requireGps: false,
      },
    },
  };

  assert.equal(hasCustomRoleAttendanceConfig(cfg, 'ADMIN'), true);
  assert.equal(hasCustomRoleAttendanceConfig(cfg, 'PEMILIK'), false);

  // At 08:40: Default/Pemilik (08:00 + 15m) is TERLAMBAT, Admin (09:00 + 10m) is TEPAT_WAKTU
  const ts0840 = new Date(2026, 10, 23, 8, 40, 0).getTime();
  assert.equal(evaluateClockInStatus(ts0840, cfg, 'PEMILIK').status, 'TERLAMBAT');
  assert.equal(evaluateClockInStatus(ts0840, cfg, 'ADMIN').status, 'TEPAT_WAKTU');

  // Clock-out at 16:30: Admin (18:00) has 90m earlyLeave
  const ts0800 = new Date(2026, 10, 23, 8, 0, 0).getTime();
  const ts1630 = new Date(2026, 10, 23, 16, 30, 0).getTime();
  assert.equal(evaluateClockOutMetrics(ts0800, ts1630, cfg, 'ADMIN').earlyLeaveMinutes, 90);

  // Geofence radius per role (~220m away: outside ADMIN 80m)
  const sampleCoord = { latitude: -6.2107, longitude: 106.8456, accuracyMeters: 10 };
  const adminLoc = enrichLocationWithGeofence(sampleCoord, cfg, 'ADMIN');
  assert.equal(adminLoc.withinGeofence, false);
  assert.equal(getEffectiveAttendanceConfigForRole(cfg, 'ADMIN').requireGps, false);

  // Only Pemilik always has manage permission; Admin cannot open schedule settings unless granted by Pemilik
  assert.equal(getAttendancePermissions(owner, cfg).canManage, true);
  assert.equal(getAttendancePermissions(adminUnprivileged, cfg).canManage, false);
  assert.equal(getAttendancePermissions(adminGranted, cfg).canManage, true);
});

test('Developer & Akun menu is listed in ALL_TOGGLEABLE_MENUS and restricted by default for non-Pemilik roles', () => {
  assert.ok(ALL_TOGGLEABLE_MENUS.some((m) => m.id === 'DEVELOPER'));

  const mkUser = (id: string, role: User['role']): User => ({
    id,
    username: id,
    fullName: id,
    passwordHash: 'h',
    role,
    outletId: 'out-1',
    isActive: true,
  });

  const owner = mkUser('usr-0', 'PEMILIK');
  const admin = mkUser('usr-1', 'ADMIN');
  const admin2 = mkUser('usr-2', 'ADMIN');

  const attCfg: AttendanceConfig = {
    enabled: true,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    requireGps: true,
    adminAccessByUserId: {},
  };

  const defaultSettings: StoreSettings = {
    ...sampleSettings,
    enabledMenus: createDefaultEnabledMenus(true),
    roleMenuAccess: {},
    userMenuAccessByUserId: {},
  };

  // Default: only PEMILIK can access DEVELOPER
  assert.equal(canUserAccessMenu(owner, 'DEVELOPER', defaultSettings, attCfg), true);
  assert.equal(canUserAccessMenu(admin, 'DEVELOPER', defaultSettings, attCfg), false);
  assert.equal(canUserAccessMenu(admin2, 'DEVELOPER', defaultSettings, attCfg), false);

  // Granting DEVELOPER per role enables it, while global disable blocks non-Pemilik
  const grantedSettings: StoreSettings = {
    ...defaultSettings,
    roleMenuAccess: {
      ADMIN: { DEVELOPER: true },
    },
  };
  assert.equal(canUserAccessMenu(admin, 'DEVELOPER', grantedSettings, attCfg), true);
  assert.equal(canUserAccessMenu(admin2, 'DEVELOPER', grantedSettings, attCfg), true);

  const globallyDisabledSettings: StoreSettings = {
    ...grantedSettings,
    enabledMenus: {
      ...createDefaultEnabledMenus(true),
      DEVELOPER: false,
    },
  };
  assert.equal(canUserAccessMenu(owner, 'DEVELOPER', globallyDisabledSettings, attCfg), true);
  assert.equal(canUserAccessMenu(admin, 'DEVELOPER', globallyDisabledSettings, attCfg), false);
});

test('single-store workspace initializes store-1 with default settings, users, QRIS & AI voice defaults', async () => {
  const { DEFAULT_STORE_ID, buildActivePosState, createInitialMultiStoreState } = await import(
    '../data/seedData'
  );
  const root = createInitialMultiStoreState();

  assert.equal(DEFAULT_STORE_ID, 'store-1');
  assert.deepEqual(root.storeOrder, ['store-1']);
  assert.equal(root.storesById['store-1'].settings.storeName, 'Toko AysPOS');
  assert.equal(root.storesById['store-1'].settings.themeMode, 'LIGHT');
  assert.equal(root.storesById['store-1'].settings.printQris, false);
  assert.equal(root.storesById['store-1'].settings.aiVoiceEnabled, true);

  const usernames = root.users.map((u) => u.username);
  assert.deepEqual(usernames, ['pemilik', 'admin']);
  assert.ok(root.users.every((u) => u.role === 'PEMILIK' || u.role === 'ADMIN'));

  const scoped = buildActivePosState(root, 'store-1', false);
  assert.equal(scoped.settings.storeName, 'Toko AysPOS');
  assert.ok(scoped.users.every((u) => u.role !== 'PEMILIK'));
});

test('sheetImportExport provides required templates and parses product, customer, and supplier rows', () => {
  assert.deepEqual(SHEET_TEMPLATES.PRODUCTS.requiredColumns, ['nama', 'harga_jual']);
  assert.deepEqual(SHEET_TEMPLATES.CUSTOMERS.requiredColumns, ['nama']);
  assert.deepEqual(SHEET_TEMPLATES.SUPPLIERS.requiredColumns, ['nama']);

  const prodParsed = parseProductsSheetRows(
    [
      {
        nama: 'Matcha Latte',
        sku: 'MTC-01',
        kategori: 'Minuman',
        harga_beli: 'Rp 10.000',
        harga_jual: 'Rp 25.000',
        satuan: 'cup',
        stok: '15',
        stok_minimal: '3',
      },
      { nama: '', harga_jual: '10000' },
    ],
    'out-1'
  );
  assert.equal(prodParsed.items.length, 1);
  assert.equal(prodParsed.skipped, 1);
  assert.equal(prodParsed.items[0].name, 'Matcha Latte');
  assert.equal(prodParsed.items[0].costPrice, 10000);
  assert.equal(prodParsed.items[0].sellPrice, 25000);
  assert.equal(prodParsed.items[0].outletId, 'out-1');

  const custParsed = parseCustomersSheetRows([
    { nama: 'Sari Dewi', whatsapp: '6281111222333', alamat: 'Jl. Sudirman', poin: '20', piutang: '5.000' },
    { nama: '' },
  ]);
  assert.equal(custParsed.items.length, 1);
  assert.equal(custParsed.skipped, 1);
  assert.equal(custParsed.items[0].points, 20);
  assert.equal(custParsed.items[0].receivableBalance, 5000);

  const supParsed = parseSuppliersSheetRows([
    { nama: 'CV Kopi Nusantara', telepon: '021-888999', alamat: 'Bandung', catatan: 'Rutin' },
  ]);
  assert.equal(supParsed.items.length, 1);
  assert.equal(supParsed.skipped, 0);
  assert.equal(supParsed.items[0].name, 'CV Kopi Nusantara');
});

test('buildThermalPrintHtml includes QRIS image only when printQris is enabled and qrisImageUrl is set', () => {
  const lines = ['AysPOS Roastery', 'TOTAL Rp 50.000'];
  const qrisUrl = 'data:image/png;base64,FAKEQRISDATA';

  const enabledHtml = buildThermalPrintHtml(lines, {
    ...sampleSettings,
    qrisImageUrl: qrisUrl,
    printQris: true,
  });
  assert.ok(enabledHtml.includes('SCAN QRIS PEMBAYARAN'));
  assert.ok(enabledHtml.includes(qrisUrl));

  const disabledHtml = buildThermalPrintHtml(lines, {
    ...sampleSettings,
    qrisImageUrl: qrisUrl,
    printQris: false,
  });
  assert.equal(disabledHtml.includes('SCAN QRIS PEMBAYARAN'), false);
  assert.equal(disabledHtml.includes(qrisUrl), false);
});

test('voiceAnnouncer builds detailed Indonesian announcements including cashier, buyer, nominal, and payment method', () => {
  const cashSaleText = buildSaleAnnouncementText({
    ...sampleTx,
    cashierName: 'Siti Kasir',
    customerName: 'Budi Santoso',
    paymentMethod: 'TUNAI',
    totalAmount: 50000,
    paidAmount: 55000,
    changeAmount: 5000,
  });
  assert.ok(cashSaleText.includes('Siti Kasir'));
  assert.ok(cashSaleText.includes('Budi Santoso'));
  assert.ok(cashSaleText.includes('50.000'));
  assert.ok(cashSaleText.includes('55.000'));
  assert.ok(cashSaleText.includes('Tunai'));
  assert.ok(cashSaleText.includes('5.000'));

  const qrisSaleText = buildSaleAnnouncementText({
    ...sampleTx,
    cashierName: 'Rina Kasir',
    customerName: 'Andi Wijaya',
    paymentMethod: 'QRIS',
    totalAmount: 75000,
    paidAmount: 75000,
    changeAmount: 0,
  });
  assert.ok(qrisSaleText.includes('Rina Kasir'));
  assert.ok(qrisSaleText.includes('Andi Wijaya'));
  assert.ok(qrisSaleText.includes('75.000'));
  assert.ok(qrisSaleText.includes('QRIS'));

  const lateClockIn = buildAttendanceAnnouncementText('CLOCK_IN', 'Siti Kasir', 'TERLAMBAT', 12);
  assert.ok(lateClockIn.includes('Siti Kasir'));
  assert.ok(lateClockIn.includes('12 menit'));
});

test('onlineStore helpers parse storefront routes, normalize WA numbers, and build WhatsApp order links', () => {
  assert.equal(sanitizeStoreSlug('  Toko Kopi Jaya!! '), 'toko-kopi-jaya');
  assert.equal(normalizeWhatsappNumber('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsappNumber('8123456789'), '628123456789');

  assert.deepEqual(parseOnlineStoreRouteFromLocation('/toko/kopi-jaya', '', ''), {
    slug: 'kopi-jaya',
  });
  assert.deepEqual(parseOnlineStoreRouteFromLocation('/', '?toko=warung_maju', ''), {
    slug: 'warung-maju',
  });
  assert.deepEqual(parseOnlineStoreRouteFromLocation('/', '', '#/toko/toko-kita'), {
    slug: 'toko-kita',
  });
  assert.equal(parseOnlineStoreRouteFromLocation('/api/storefront/kopi-jaya', '', ''), null);

  // Storefront links must never collide with 2-segment receipt routes
  assert.equal(parseReceiptRouteFromLocation('/toko/toko-ayspos', '', ''), null);
  assert.equal(parseReceiptRouteFromLocation('/toko/kopi-jaya', '', ''), null);
  assert.equal(parseReceiptRouteFromLocation('/', '?toko=kopi-jaya', ''), null);
  assert.equal(parseReceiptRouteFromLocation('/', '', '#/toko/kopi-jaya'), null);

  const msg = buildWhatsAppOrderMessage({
    storeName: 'Toko Kopi Jaya',
    orderNumber: 'WEB-2026-001',
    customerName: 'Dewi Lestari',
    customerWhatsapp: '081311223344',
    customerAddress: 'Jl. Melati No. 8',
    paymentMethod: 'QRIS',
    items: [
      {
        productId: 'p1',
        productName: 'Kopi Arabika',
        sku: 'KOP-01',
        unitName: 'Pack',
        unitMultiplier: 1,
        quantity: 2,
        unitPrice: 45000,
        subtotal: 90000,
      },
    ],
    totalAmount: 90000,
    notes: 'Giling halus',
  });

  assert.ok(msg.includes('Toko Kopi Jaya'));
  assert.ok(msg.includes('WEB-2026-001'));
  assert.ok(msg.includes('Dewi Lestari'));
  assert.ok(msg.includes('Kopi Arabika'));
  assert.ok(msg.includes('Giling halus'));
  assert.ok(msg.includes('Hanya Ambil di Toko / Lokasi (Tanpa Pengantaran)'));
  assert.ok(msg.includes('Lokasi Ambil: Jl. Melati No. 8'));

  const waHref = buildWhatsAppOrderLink('0812-0000-1111', msg);
  assert.ok(waHref.startsWith('https://wa.me/6281200001111?text='));
});

test('default admin and pemilik seed users use @dmin123 and achmadyunus979', async () => {
  const { createInitialMultiStoreState } = await import('../data/seedData');
  const root = createInitialMultiStoreState();
  const pemilikUser = root.users.find((u) => u.username === 'pemilik' && u.role === 'PEMILIK');
  const adminUser = root.users.find((u) => u.username === 'admin' && u.role === 'ADMIN');
  assert.ok(pemilikUser);
  assert.ok(adminUser);
  assert.equal(verifyPasswordHash('achmadyunus979', pemilikUser.passwordHash), true);
  assert.equal(detectKnownDemoPassword(pemilikUser.passwordHash), 'achmadyunus979');
  assert.equal(verifyPasswordHash('@dmin123', adminUser.passwordHash), true);
  assert.equal(verifyPasswordHash('admin123', adminUser.passwordHash), false);
  assert.equal(detectKnownDemoPassword(adminUser.passwordHash), '@dmin123');
});

test('voiceAnnouncer builds incoming online order greeting with name, address, whatsapp, and total', () => {
  assert.equal(formatWhatsappForSpeech('0812-3456-7890'), '0 8 1 2, 3 4 5 6, 7 8 9 0');

  const onlineMsg = buildOnlineOrderAnnouncementText({
    id: 'web-100',
    orderNumber: 'WEB-20261126-1001',
    storeSlug: 'toko-ayspos',
    customerName: 'Rina Marlina',
    customerWhatsapp: '081234567890',
    customerAddress: 'Ambil di Toko (Jl. Kemang Raya No. 18)',
    paymentMethod: 'QRIS',
    items: [],
    totalAmount: 145000,
    status: 'NEW',
    createdAt: Date.now(),
  });

  assert.ok(
    onlineMsg.includes('Hallo tuan atau nona, pesanan online masuk, silahkan cek di menu pesanan online.')
  );
  assert.ok(onlineMsg.includes('Nama pemesan Rina Marlina'));
  assert.ok(onlineMsg.includes('alamat Ambil di Toko (Jl. Kemang Raya No. 18)'));
  assert.ok(onlineMsg.includes('nomor WhatsApp 0 8 1 2, 3 4 5 6, 7 8 9 0'));
  assert.ok(onlineMsg.includes('total 145.000 rupiah'));
});

test('onlineStore includes active paymentAccounts in snapshot and embeds transfer target & proof URL in WhatsApp message', () => {
  const settingsWithAccounts: StoreSettings = {
    ...sampleSettings,
    onlineStoreSlug: 'toko-ayspos',
    paymentAccounts: [
      {
        id: 'acc-1',
        type: 'BANK',
        providerName: 'BCA',
        accountNumber: '1234567890',
        accountHolder: 'Toko AysPOS',
        isActive: true,
      },
      {
        id: 'acc-2',
        type: 'EWALLET',
        providerName: 'DANA',
        accountNumber: '081299998888',
        accountHolder: 'Toko AysPOS',
        isActive: false,
      },
    ],
  };

  const snapshot = buildStorefrontSnapshotFromState(settingsWithAccounts, []);
  assert.equal(snapshot.paymentAccounts?.length, 1);
  assert.equal(snapshot.paymentAccounts?.[0].providerName, 'BCA');

  const proofUrl = buildPaymentProofUrl('toko-ayspos', 'ord-77', 'https://ayspos.example.com/');
  assert.equal(proofUrl, 'https://ayspos.example.com/api/storefront/toko-ayspos/orders/ord-77/proof');

  const waMsg = buildWhatsAppOrderMessage({
    storeName: 'Toko AysPOS',
    orderNumber: 'WEB-20261127-0077',
    customerName: 'Andi',
    customerWhatsapp: '08123456789',
    customerAddress: 'Ambil di Toko',
    paymentMethod: 'TRANSFER',
    paymentAccountLabel: 'BCA - 1234567890 (Toko AysPOS)',
    paymentProofLink: proofUrl,
    items: [
      {
        productId: 'p1',
        productName: 'Kopi Susu',
        sku: 'KP-1',
        unitName: 'cup',
        unitMultiplier: 1,
        quantity: 2,
        unitPrice: 20000,
        subtotal: 40000,
      },
    ],
    totalAmount: 40000,
  });

  assert.ok(waMsg.includes('Tujuan Transfer: BCA - 1234567890 (Toko AysPOS)'));
  assert.ok(waMsg.includes(`Bukti Pembayaran: ${proofUrl}`));
});

test('onlineStore Maps helpers parse Google Maps URLs, build customer-to-store directions URLs, and compute route summary', () => {
  const fromAt = parseMapsCoordinatesFromUrl(
    'https://www.google.com/maps/place/Toko/@-6.260718,106.814122,17z/data=!3m1'
  );
  assert.deepEqual(fromAt, { latitude: -6.260718, longitude: 106.814122 });

  const fromBang = parseMapsCoordinatesFromUrl(
    'https://www.google.com/maps/place/Toko/data=!4m6!3m5!1s0x1!8m2!3d-6.208763!4d106.845599'
  );
  assert.deepEqual(fromBang, { latitude: -6.208763, longitude: 106.845599 });

  const fromQuery = parseMapsCoordinatesFromUrl(
    'https://maps.google.com/?q=-6.917464,107.619123'
  );
  assert.deepEqual(fromQuery, { latitude: -6.917464, longitude: 107.619123 });

  const dirUrl = buildStoreMapsDirectionsUrl({
    storeMapsUrl: 'https://www.google.com/maps/@-6.260718,106.814122,17z',
    customerLatitude: -6.2,
    customerLongitude: 106.8,
  });
  assert.ok(dirUrl.startsWith('https://www.google.com/maps/dir/?'));
  assert.ok(dirUrl.includes('origin=-6.2%2C106.8'));
  assert.ok(dirUrl.includes('destination=-6.260718%2C106.814122'));

  const pinUrl = buildStoreMapsPinUrl({
    storeMapsUrl: 'https://maps.app.goo.gl/abc123',
    storeAddress: 'Jl. Kemang Raya No. 18',
  });
  assert.equal(pinUrl, 'https://maps.app.goo.gl/abc123');

  const route = calculateRouteSummary(-6.2, 106.8, -6.2, 106.81);
  assert.ok(route.straightMeters > 900 && route.straightMeters < 1300);
  assert.equal(route.cardinalDirection, 'Timur');
  assert.ok(route.bearingDeg >= 85 && route.bearingDeg <= 95);
  assert.ok(route.etaMinutes >= 1);
});

test('createInitialMultiStoreState seeds realistic POS data including low-stock items and H-2 due debts', () => {
  const root = createInitialMultiStoreState();
  const ws = root.storesById['store-1'];

  assert.ok(ws.products.length >= 8);
  assert.ok(ws.customers.length >= 3);
  assert.ok(ws.suppliers.length >= 2);
  assert.ok(ws.shifts.some((s) => s.status === 'OPEN'));
  assert.ok(ws.shifts.some((s) => s.status === 'CLOSED'));
  assert.ok(ws.pettyCash.length >= 1);
  assert.ok(ws.transactions.length >= 5);
  assert.ok(ws.purchaseOrders.length >= 1);
  assert.ok(ws.stockMovements.length >= 3);
  assert.ok(ws.pointHistory.length >= 1);

  const lowStock = ws.products.filter((p) => p.stock <= p.minStock);
  assert.ok(lowStock.length >= 2);

  const dueAlerts = ws.transactions
    .map((tx) => evaluateDebtDueAlert(tx))
    .filter((a): a is NonNullable<typeof a> => a !== null);
  assert.ok(dueAlerts.some((a) => a.daysUntilDue === 2));
  assert.ok(dueAlerts.some((a) => a.daysUntilDue === 1));

  assert.equal(shouldHydrateUntouchedSampleWorkspace(ws), false);
  const oldUntouched = {
    ...ws,
    products: ws.products.slice(0, 5),
    shifts: [],
    transactions: [],
    purchaseOrders: [],
  };
  assert.equal(shouldHydrateUntouchedSampleWorkspace(oldUntouched), true);
});

test('evaluateDebtDueAlert and voice builders generate accurate H-2 debt, low-stock, and operational announcements', () => {
  const baseNow = new Date(2026, 10, 10, 10, 0, 0).getTime(); // Nov 10, 2026 10:00 local
  const makeDebtTx = (dueDaysOffset: number, settled = false): Transaction => ({
    ...sampleTx,
    invoiceNumber: `INV-DUE-${dueDaysOffset}`,
    customerName: 'Budi Santoso',
    paymentMethod: 'PIUTANG',
    totalAmount: 200000,
    paidAmount: settled ? 200000 : 50000,
    debtPaidAmount: settled ? 200000 : 50000,
    dueDate: new Date(2026, 10, 10 + dueDaysOffset, 15, 0, 0).getTime(),
  });

  assert.equal(evaluateDebtDueAlert(makeDebtTx(3), baseNow), null);
  assert.equal(evaluateDebtDueAlert(makeDebtTx(2, true), baseNow), null);

  const h2 = evaluateDebtDueAlert(makeDebtTx(2), baseNow);
  assert.ok(h2);
  assert.equal(h2.daysUntilDue, 2);
  assert.equal(h2.remaining, 150000);
  assert.equal(h2.urgencyLabel, 'Jatuh Tempo H-2');

  const h1 = evaluateDebtDueAlert(makeDebtTx(1), baseNow);
  assert.ok(h1);
  assert.equal(h1.urgencyLabel, 'Jatuh Tempo Besok (H-1)');

  const h0 = evaluateDebtDueAlert(makeDebtTx(0), baseNow);
  assert.ok(h0);
  assert.equal(h0.urgencyLabel, 'Jatuh Tempo Hari Ini');

  const overdue = evaluateDebtDueAlert(makeDebtTx(-3), baseNow);
  assert.ok(overdue);
  assert.equal(overdue.urgencyLabel, 'Terlambat 3 hari');

  const debtSpeech = buildDebtDueAnnouncementText([h2]);
  assert.ok(debtSpeech.includes('Budi Santoso'));
  assert.ok(debtSpeech.includes('H minus 2'));
  assert.ok(debtSpeech.includes('150.000'));

  const lowStockSpeech = buildLowStockAnnouncementText([
    {
      id: 'p1',
      name: 'Sirup Hazelnut',
      sku: 'SYR',
      barcode: '123',
      category: 'Bahan',
      brand: 'Monin',
      costPrice: 10000,
      sellPrice: 20000,
      baseUnit: 'botol',
      units: [{ unitName: 'botol', multiplier: 1, sellPrice: 20000 }],
      stock: 2,
      minStock: 6,
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: baseNow,
      createdAt: baseNow,
    },
  ]);
  assert.ok(lowStockSpeech.includes('Sirup Hazelnut'));
  assert.ok(lowStockSpeech.includes('2 botol'));

  assert.ok(
    buildVoidOrReturnAnnouncementText('INV-001', true, 50000, 'Siti').includes('di-void')
  );
  assert.ok(
    buildPurchaseOrderAnnouncementText('PO-001', 'PT Kopi', 3, 450000).includes('PT Kopi')
  );
  assert.ok(
    buildStockTransferReceivedAnnouncementText('TRF-01', 'Gula Aren', 5, 'Outlet Pusat').includes(
      'TRF-01'
    )
  );
  assert.ok(buildStockOpnameAnnouncementText('Matcha', 12, 'pcs').includes('12 pcs'));
  assert.ok(buildPettyCashAnnouncementText('Es Batu', 25000).includes('Es Batu'));
});

test('onlineStore operating hours sanitize 7 days and evaluate open/closed/next-open status', () => {
  const defaults = createDefaultOperatingHours();
  assert.equal(defaults.length, 7);
  assert.equal(defaults[0].day, 'MON');
  assert.equal(defaults[6].day, 'SUN');

  const sanitized = sanitizeOperatingHours([
    { day: 'MON', isOpen: true, openTime: '09:00', closeTime: '17:00' },
    { day: 'SUN', isOpen: false, openTime: '99:99', closeTime: 'bad' },
  ]);
  assert.equal(sanitized[0].openTime, '09:00');
  assert.equal(sanitized[6].isOpen, false);
  assert.equal(sanitized[6].openTime, '08:00'); // invalid fell back

  // Monday 10:30 local -> open
  const monOpen = evaluateOnlineStoreOpenStatus(sanitized, new Date(2026, 10, 23, 10, 30, 0));
  assert.equal(monOpen.todayKey, 'MON');
  assert.equal(monOpen.isOpenNow, true);
  assert.equal(monOpen.statusLabel, 'Buka Sekarang');

  // Monday 18:00 local -> closed, next open besok 08:00
  const monClosed = evaluateOnlineStoreOpenStatus(sanitized, new Date(2026, 10, 23, 18, 0, 0));
  assert.equal(monClosed.isOpenNow, false);
  assert.equal(monClosed.statusLabel, 'Sedang Tutup');
  assert.ok(monClosed.nextOpenLabel?.includes('besok'));

  // Sunday full-day closed -> Tutup Hari Ini, next open besok 09:00
  const sunClosed = evaluateOnlineStoreOpenStatus(sanitized, new Date(2026, 10, 29, 12, 0, 0));
  assert.equal(sunClosed.todayKey, 'SUN');
  assert.equal(sunClosed.isOpenNow, false);
  assert.equal(sunClosed.statusLabel, 'Tutup Hari Ini');
  assert.ok(sunClosed.nextOpenLabel?.includes('09:00'));

  // Overnight shift (Sat 20:00 - 02:00) checked Sun 01:15
  const overnightHours = sanitizeOperatingHours([
    { day: 'SAT', isOpen: true, openTime: '20:00', closeTime: '02:00' },
    { day: 'SUN', isOpen: false, openTime: '08:00', closeTime: '21:00' },
  ]);
  const sunEarly = evaluateOnlineStoreOpenStatus(overnightHours, new Date(2026, 10, 29, 1, 15, 0));
  assert.equal(sunEarly.isOpenNow, true);

  // Snapshot preserves sanitized operating hours
  const snap = buildStorefrontSnapshotFromState(
    { ...sampleSettings, onlineStoreOperatingHours: sanitized },
    []
  );
  assert.equal(snap.onlineStoreOperatingHours?.length, 7);
  assert.equal(snap.onlineStoreOperatingHours?.[0].openTime, '09:00');
  assert.equal(snap.onlineStoreOperatingHours?.[6].isOpen, false);
});

test('i18nHelpers normalizes, toggles, and translates ID/EN labels cleanly', () => {
  assert.equal(DEFAULT_APP_LANGUAGE, 'id');
  assert.equal(normalizeAppLanguage('en'), 'en');
  assert.equal(normalizeAppLanguage('en-US'), 'en');
  assert.equal(normalizeAppLanguage('id-ID'), 'id');
  assert.equal(normalizeAppLanguage('unknown'), 'id');
  assert.equal(normalizeAppLanguage(null), 'id');

  assert.equal(getNextAppLanguage('id'), 'en');
  assert.equal(getNextAppLanguage('en'), 'id');

  assert.equal(translateText('id', 'Pengaturan', 'Settings'), 'Pengaturan');
  assert.equal(translateText('en', 'Pengaturan', 'Settings'), 'Settings');

  assert.equal(getLocalizedRoleLabel('id', 'PEMILIK', 'full'), 'Pemilik (Developer)');
  assert.equal(getLocalizedRoleLabel('en', 'PEMILIK', 'full'), 'Owner (Developer)');
  assert.equal(getLocalizedRoleLabel('en', 'PEMILIK', 'short'), 'Owner');
  assert.equal(getLocalizedRoleLabel('en', 'ADMIN', 'full'), 'Admin');
});

test('online receipt token and server payload sync web store slug and enabled status', () => {
  const customSettings: StoreSettings = {
    ...sampleSettings,
    onlineStoreSlug: 'roastery-kemang',
    onlineStoreEnabled: true,
  };
  const token = encodeOnlineReceiptData(sampleTx, customSettings);
  const decoded = decodeOnlineReceiptData(token);
  assert.ok(decoded !== null);
  assert.equal(decoded.settings.onlineStoreSlug, 'roastery-kemang');
  assert.equal(decoded.settings.onlineStoreEnabled, true);

  const disabledSettings: StoreSettings = {
    ...sampleSettings,
    onlineStoreSlug: 'roastery-kemang',
    onlineStoreEnabled: false,
  };
  const disabledDecoded = decodeOnlineReceiptData(
    encodeOnlineReceiptData(sampleTx, disabledSettings)
  );
  assert.ok(disabledDecoded !== null);
  assert.equal(disabledDecoded.settings.onlineStoreEnabled, false);

  const payload = buildPublicReceiptPayload(sampleTx, customSettings);
  assert.equal(payload.ws, 'roastery-kemang');
  assert.equal(payload.wse, true);
});

test('applyPurchaseOrderItemToProduct updates stock, costPrice, sellPrice and base unit option', () => {
  const baseProduct = createInitialMultiStoreState().storesById['store-1'].products[0];
  assert.ok(baseProduct);

  const updated = applyPurchaseOrderItemToProduct(baseProduct, {
    productId: baseProduct.id,
    productName: baseProduct.name,
    quantity: 12,
    costPrice: 14000,
    sellPrice: 26000,
    subtotal: 168000,
  });

  assert.equal(updated.stock, baseProduct.stock + 12);
  assert.equal(updated.costPrice, 14000);
  assert.equal(updated.sellPrice, 26000);
  assert.equal(updated.units[0].sellPrice, 26000);
  if (baseProduct.units.length > 1) {
    assert.equal(updated.units[1].sellPrice, baseProduct.units[1].sellPrice);
  }

  const legacyPoUpdated = applyPurchaseOrderItemToProduct(baseProduct, {
    productId: baseProduct.id,
    productName: baseProduct.name,
    quantity: 5,
    costPrice: 12500,
    subtotal: 62500,
  });

  assert.equal(legacyPoUpdated.stock, baseProduct.stock + 5);
  assert.equal(legacyPoUpdated.costPrice, 12500);
  assert.equal(legacyPoUpdated.sellPrice, baseProduct.sellPrice);
  assert.equal(legacyPoUpdated.units[0].sellPrice, baseProduct.units[0].sellPrice);
});

test('roomSync sanitizes room codes/emails, compacts oversized base64 images, and merges offline changes cleanly', () => {
  assert.equal(sanitizeRoomCode('  Toko Berkah Jaya!! '), 'toko-berkah-jaya');
  assert.equal(sanitizeRoomCode(''), 'toko-ayspos');
  assert.equal(normalizeSyncEmail('  Kasir.Satu@GMAIL.com '), 'kasir.satu@gmail.com');
  assert.equal(isValidSyncEmail('kasir.satu@gmail.com'), true);
  assert.equal(isValidSyncEmail('bukan-email'), false);

  const rootA = createInitialMultiStoreState();
  const rootB = createInitialMultiStoreState();

  const largePhoto = `data:image/jpeg;base64,${'A'.repeat(60_000)}`;
  const compacted = compactRootStateForCloudSync(
    {
      ...rootA,
      storesById: {
        ...rootA.storesById,
        'store-1': {
          ...rootA.storesById['store-1'],
          products: rootA.storesById['store-1'].products.map((p, idx) =>
            idx === 0 ? { ...p, photoUrl: largePhoto } : p
          ),
        },
      },
    },
    10_000
  );
  assert.equal(compacted.storesById['store-1'].products[0].photoUrl, undefined);
  assert.equal(
    compacted.storesById['store-1'].products.length,
    rootA.storesById['store-1'].products.length
  );

  // Device A records tx-remote, Device B records tx-local concurrently
  const txRemote: Transaction = { ...sampleTx, id: 'tx-remote', invoiceNumber: 'INV-R-001' };
  const txLocal: Transaction = { ...sampleTx, id: 'tx-local', invoiceNumber: 'INV-L-002' };

  const remoteRoot = {
    ...rootA,
    storesById: {
      ...rootA.storesById,
      'store-1': {
        ...rootA.storesById['store-1'],
        transactions: [txRemote],
      },
    },
  };
  const localRoot = {
    ...rootB,
    storesById: {
      ...rootB.storesById,
      'store-1': {
        ...rootB.storesById['store-1'],
        transactions: [txLocal],
      },
    },
  };

  const merged = mergeMultiStoreRootState(remoteRoot, localRoot);
  const mergedTxIds = merged.storesById['store-1'].transactions.map((t) => t.id);
  assert.ok(mergedTxIds.includes('tx-remote'));
  assert.ok(mergedTxIds.includes('tx-local'));
});

