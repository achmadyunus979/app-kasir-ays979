import type {
  AttendanceConfig,
  AttendanceRecord,
  Customer,
  LoyaltyReward,
  Outlet,
  PettyCash,
  PointHistory,
  Product,
  PurchaseOrder,
  Shift,
  StockMovement,
  StockTransfer,
  StoreSettings,
  Supplier,
  Transaction,
  User,
  UserRole,
} from '../types/pos';
import { makePasswordHash, sealDevCredential } from '../utils/formatters';
import { createDefaultEnabledMenus } from '../utils/menuPermissions';
import { createDefaultOperatingHours, sanitizeStoreSlug } from '../utils/onlineStore';

export const DEFAULT_STORE_ID = 'store-1';

export interface StoreWorkspace {
  id: string;
  outlets: Outlet[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  shifts: Shift[];
  pettyCash: PettyCash[];
  transactions: Transaction[];
  purchaseOrders: PurchaseOrder[];
  stockMovements: StockMovement[];
  stockTransfers: StockTransfer[];
  loyaltyRewards: LoyaltyReward[];
  pointHistory: PointHistory[];
  settings: StoreSettings;
  attendanceConfig: AttendanceConfig;
  attendanceRecords: AttendanceRecord[];
}

export interface PosDatabaseState extends StoreWorkspace {
  users: User[];
}

export interface MultiStoreRootState {
  activeStoreId: string;
  storeOrder: string[];
  storesById: Record<string, StoreWorkspace>;
  users: User[];
}

export function createSeedUser(
  id: string,
  username: string,
  fullName: string,
  rawPassword: string,
  role: UserRole,
  outletId: string,
  storeId = DEFAULT_STORE_ID
): User {
  const passwordHash = makePasswordHash(rawPassword);
  const devVault = sealDevCredential(rawPassword, id, passwordHash);
  return {
    id,
    username,
    fullName,
    passwordHash,
    role,
    storeId: role === 'PEMILIK' ? 'ALL' : storeId,
    outletId,
    isActive: true,
    passwordUpdatedAt: Date.now(),
    devVault,
  };
}

export function createDefaultAttendanceConfig(
  requireGps = false,
  enabled = true
): AttendanceConfig {
  return {
    enabled,
    workStartTime: '08:00',
    workEndTime: '17:00',
    lateToleranceMinutes: 15,
    geofenceRadiusMeters: 150,
    requireGps,
    adminAccessByUserId: {},
    roleConfigs: {},
  };
}

export function createBlankStoreWorkspace(
  storeId: string,
  storeName = 'Toko Baru',
  storeAddress = '-',
  storePhone = '-',
  mainOutletId = `out-${storeId}-1`
): StoreWorkspace {
  const cleanName = storeName.trim() || 'Toko Baru';
  const cleanAddress = storeAddress.trim() || '-';
  const cleanPhone = storePhone.trim() || '-';
  const slug = sanitizeStoreSlug(cleanName);

  return {
    id: storeId,
    outlets: [
      {
        id: mainOutletId,
        name: mainOutletId === 'out-1' ? 'Outlet Utama' : `Outlet Pusat ${cleanName}`,
        address: cleanAddress,
        phone: cleanPhone,
        isMain: true,
      },
    ],
    products: [],
    customers: [],
    suppliers: [],
    shifts: [],
    pettyCash: [],
    transactions: [],
    purchaseOrders: [],
    stockMovements: [],
    stockTransfers: [],
    loyaltyRewards: [],
    pointHistory: [],
    settings: {
      storeName: cleanName,
      storeAddress: cleanAddress,
      storePhone: cleanPhone,
      printQris: false,
      taxPercent: 11,
      taxEnabled: false,
      taxInclusive: false,
      pointsEnabled: true,
      pointsPerAmount: 10000,
      themeMode: 'LIGHT',
      paperWidth: 'MM_58',
      printerName: '',
      printerAddress: '',
      savedPrinters: [],
      printLogo: true,
      receiptFooter: 'Terima kasih telah berbelanja! Barang yang sudah dibeli tidak dapat ditukar.',
      scannerHidEnabled: true,
      qrisEnabled: true,
      transferEnabled: true,
      piutangEnabled: true,
      paymentAccounts: [],
      ecommerceShopeeSync: false,
      ecommerceTokopediaSync: false,
      aiVoiceEnabled: true,
      aiVoiceProvider: 'GEMINI_AI',
      aiVoiceName: 'Kore',
      aiVoiceLowStockEnabled: true,
      aiVoiceDebtDueEnabled: true,
      aiVoiceOperationalAlertsEnabled: true,
      onlineStoreEnabled: true,
      onlineStoreSlug: slug,
      onlineStoreWhatsapp: cleanPhone !== '-' ? cleanPhone : '',
      onlineStoreTitle: `Belanja Online di ${cleanName}`,
      onlineStoreDescription:
        'Pesan produk favorit langsung dari katalog toko kami. Pesanan otomatis terhubung ke kasir dan WhatsApp toko.',
      onlineStoreTheme: 'EMERALD_EDITORIAL',
      onlineStoreShowStock: true,
      onlineStoreOperatingHours: createDefaultOperatingHours(),
      enabledMenus: createDefaultEnabledMenus(true),
      roleMenuAccess: {},
      userMenuAccessByUserId: {},
      karyawanAccessByUserId: {},
    },
    attendanceConfig: createDefaultAttendanceConfig(false, true),
    attendanceRecords: [],
  };
}

export function createBlankPosState(
  currentPemilik?: User | null,
  resetPemilikCredentials = false,
  currentAdmin?: User | null
): PosDatabaseState {
  const workspace = createBlankStoreWorkspace(
    DEFAULT_STORE_ID,
    'Toko Baru',
    '-',
    '-',
    'out-1'
  );

  const pemilikUser: User =
    !resetPemilikCredentials && currentPemilik
      ? {
          ...currentPemilik,
          role: 'PEMILIK',
          outletId: 'out-1',
          storeId: 'ALL',
          isActive: true,
        }
      : createSeedUser(
          'usr-0',
          'pemilik',
          'Pemilik Utama',
          'achmadyunus979',
          'PEMILIK',
          'out-1',
          'ALL'
        );

  const adminUser: User =
    !resetPemilikCredentials && currentAdmin
      ? {
          ...currentAdmin,
          role: 'ADMIN',
          outletId: 'out-1',
          storeId: DEFAULT_STORE_ID,
          isActive: true,
        }
      : createSeedUser(
          'usr-1',
          'admin',
          'Pengelola Operasional Toko',
          '@dmin123',
          'ADMIN',
          'out-1',
          DEFAULT_STORE_ID
        );

  return {
    ...workspace,
    users: [pemilikUser, adminUser],
  };
}

export function createBlankMultiStoreState(
  currentPemilik?: User | null,
  resetPemilikCredentials = false,
  currentAdmin?: User | null
): MultiStoreRootState {
  const { users, ...workspace } = createBlankPosState(
    currentPemilik,
    resetPemilikCredentials,
    currentAdmin
  );

  return {
    activeStoreId: DEFAULT_STORE_ID,
    storeOrder: [DEFAULT_STORE_ID],
    storesById: {
      [DEFAULT_STORE_ID]: workspace,
    },
    users,
  };
}

export function buildActivePosState(
  root: MultiStoreRootState,
  storeId: string,
  includeAllUsers = false
): PosDatabaseState {
  const fallbackId = root.storeOrder[0] || DEFAULT_STORE_ID;
  const targetId = root.storesById[storeId] ? storeId : fallbackId;
  const workspace = root.storesById[targetId] || createBlankStoreWorkspace(targetId);

  const scopedUsers = includeAllUsers
    ? root.users
    : root.users.filter(
        (u) => u.role !== 'PEMILIK' && (!u.storeId || u.storeId === targetId)
      );

  return {
    ...workspace,
    users: scopedUsers,
  };
}

export function shouldHydrateUntouchedSampleWorkspace(ws: StoreWorkspace): boolean {
  return (
    ws.products.length > 0 &&
    ws.products.length <= 5 &&
    ws.shifts.length === 0 &&
    ws.transactions.length === 0 &&
    ws.purchaseOrders.length === 0
  );
}

export function createInitialMultiStoreState(): MultiStoreRootState {
  const now = Date.now();
  const today = new Date(now);
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = today.getDate();

  const dueTodayPlus1 = new Date(y, m, d + 1, 17, 0, 0).getTime();
  const dueTodayPlus2 = new Date(y, m, d + 2, 17, 0, 0).getTime();
  const yesterdayMorning = new Date(y, m, d - 1, 8, 5, 0).getTime();
  const yesterdayEvening = new Date(y, m, d - 1, 20, 45, 0).getTime();
  const todayMorning = new Date(y, m, d, 8, 0, 0).getTime();

  const outlets: Outlet[] = [
    {
      id: 'out-1',
      name: 'Outlet Utama',
      address: 'Jl. Kemang Raya No. 18, Jakarta Selatan',
      phone: '021-7192834',
      isMain: true,
    },
    {
      id: 'out-2',
      name: 'Cabang Bandung',
      address: 'Jl. Riau No. 45, Bandung',
      phone: '022-4231109',
      isMain: false,
    },
  ];

  const users: User[] = [
    createSeedUser(
      'usr-0',
      'pemilik',
      'Pemilik Utama',
      'achmadyunus979',
      'PEMILIK',
      'out-1',
      'ALL'
    ),
    createSeedUser(
      'usr-1',
      'admin',
      'Pengelola Operasional Toko',
      '@dmin123',
      'ADMIN',
      'out-1',
      DEFAULT_STORE_ID
    ),
  ];

  const products: Product[] = [
    {
      id: 'prod-1',
      name: 'Kopi Susu Gula Aren 250ml',
      sku: 'SKU-KSA-250',
      barcode: '8991001100011',
      category: 'Minuman',
      brand: 'House Blend',
      costPrice: 11000,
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
      lastSoldAt: now - 3600_000,
      createdAt: now - 15 * 86400_000,
    },
    {
      id: 'prod-2',
      name: 'Croissant Butter Klasik',
      sku: 'SKU-CRS-001',
      barcode: '8991001100028',
      category: 'Pastry & Roti',
      brand: 'Bakehouse',
      costPrice: 12000,
      sellPrice: 24000,
      baseUnit: 'pcs',
      units: [{ unitName: 'pcs', multiplier: 1, sellPrice: 24000 }],
      stock: 28,
      minStock: 8,
      photoUrl: '/images/products/butter_croissant_1795413612621.jpg',
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: now - 1800_000,
      createdAt: now - 15 * 86400_000,
    },
    {
      id: 'prod-3',
      name: 'Matcha Latte Uji Bottle',
      sku: 'SKU-MTC-250',
      barcode: '8991001100035',
      category: 'Minuman',
      brand: 'Kyoto Leaf',
      costPrice: 14500,
      sellPrice: 28000,
      baseUnit: 'botol',
      units: [{ unitName: 'botol', multiplier: 1, sellPrice: 28000 }],
      stock: 22,
      minStock: 6,
      photoUrl: '/images/products/matcha_latte_1795413613701.jpg',
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: now - 1800_000,
      createdAt: now - 14 * 86400_000,
    },
    {
      id: 'prod-4',
      name: 'Tumbler Stainless AysPOS 500ml',
      sku: 'SKU-TMB-500',
      barcode: '8991001100042',
      category: 'Merchandise',
      brand: 'AysPOS Studio',
      costPrice: 65000,
      sellPrice: 125000,
      baseUnit: 'pcs',
      units: [{ unitName: 'pcs', multiplier: 1, sellPrice: 125000 }],
      stock: 14,
      minStock: 4,
      photoUrl: '/images/products/tumbler_stainless_1795413612943.jpg',
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: now - 2 * 86400_000,
      createdAt: now - 12 * 86400_000,
    },
    {
      id: 'prod-5',
      name: 'Biji Kopi Arabika Gayo 200gr',
      sku: 'SKU-BKA-200',
      barcode: '8991001100059',
      category: 'Biji Kopi',
      brand: 'Roastery',
      costPrice: 48000,
      sellPrice: 89000,
      baseUnit: 'pouch',
      units: [{ unitName: 'pouch', multiplier: 1, sellPrice: 89000 }],
      stock: 4,
      minStock: 8,
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: now - 86400_000,
      createdAt: now - 10 * 86400_000,
    },
    {
      id: 'prod-6',
      name: 'Sirup Hazelnut Artisan 750ml',
      sku: 'SKU-SYR-750',
      barcode: '8991001100066',
      category: 'Bahan Baku',
      brand: 'Monin',
      costPrice: 92000,
      sellPrice: 145000,
      baseUnit: 'botol',
      units: [{ unitName: 'botol', multiplier: 1, sellPrice: 145000 }],
      stock: 2,
      minStock: 5,
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: now - 3 * 86400_000,
      createdAt: now - 10 * 86400_000,
    },
    {
      id: 'prod-7',
      name: 'Air Mineral Artisan 600ml',
      sku: 'SKU-AIR-600',
      barcode: '8991001100073',
      category: 'Minuman',
      brand: 'Pure Spring',
      costPrice: 3000,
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
      lastSoldAt: now - 5 * 3600_000,
      createdAt: now - 20 * 86400_000,
    },
    {
      id: 'prod-8',
      name: 'Chocolate Muffin Double',
      sku: 'SKU-MUF-002',
      barcode: '8991001100080',
      category: 'Pastry & Roti',
      brand: 'Bakehouse',
      costPrice: 10000,
      sellPrice: 21000,
      baseUnit: 'pcs',
      units: [{ unitName: 'pcs', multiplier: 1, sellPrice: 21000 }],
      stock: 3,
      minStock: 6,
      outletId: 'out-1',
      isBom: false,
      bomItems: [],
      lastSoldAt: now - 6 * 3600_000,
      createdAt: now - 9 * 86400_000,
    },
  ];

  const customers: Customer[] = [
    {
      id: 'cust-1',
      name: 'Budi Santoso',
      whatsapp: '6281234567891',
      address: 'Jl. Cipete Raya No. 12, Jakarta Selatan',
      points: 45,
      receivableBalance: 0,
      totalSpent: 420000,
    },
    {
      id: 'cust-2',
      name: 'Siti Aminah',
      whatsapp: '6281398765432',
      address: 'Jl. Dharmawangsa IV No. 5, Jakarta Selatan',
      points: 22,
      receivableBalance: 85000,
      totalSpent: 310000,
    },
    {
      id: 'cust-3',
      name: 'Hendra Wijaya',
      whatsapp: '6281577788899',
      address: 'Jl. Antasari No. 88, Jakarta Selatan',
      points: 18,
      receivableBalance: 144000,
      totalSpent: 289000,
    },
  ];

  const suppliers: Supplier[] = [
    {
      id: 'sup-1',
      name: 'PT Kopi Nusantara Sejahtera',
      phone: '021-5550192',
      address: 'Jl. Industri Raya Blok C4, Tangerang',
      notes: 'Pemasok biji kopi arabika & gula aren cair.',
    },
    {
      id: 'sup-2',
      name: 'CV Artisan Bake & Syrup',
      phone: '021-7789021',
      address: 'Jl. Fatmawati No. 102, Jakarta Selatan',
      notes: 'Pengiriman rutin Senin dan Kamis pagi.',
    },
  ];

  const shifts: Shift[] = [
    {
      id: 'shift-sample-1',
      userId: 'usr-1',
      userName: 'Pengelola Operasional Toko',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      openedAt: yesterdayMorning,
      closedAt: yesterdayEvening,
      openingCash: 500000,
      cashSales: 189000,
      nonCashSales: 253000,
      pettyCashOut: 35000,
      cashRefunds: 0,
      expectedCash: 654000,
      actualCash: 654000,
      status: 'CLOSED',
    },
    {
      id: 'shift-sample-2',
      userId: 'usr-0',
      userName: 'Pemilik Utama',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      openedAt: todayMorning,
      openingCash: 500000,
      cashSales: 52000,
      nonCashSales: 0,
      pettyCashOut: 0,
      cashRefunds: 0,
      expectedCash: 552000,
      status: 'OPEN',
    },
  ];

  const pettyCash: PettyCash[] = [
    {
      id: 'pc-sample-1',
      shiftId: 'shift-sample-1',
      description: 'Beli es batu kristal & tisu kasir',
      amount: 35000,
      createdAt: yesterdayMorning + 4 * 3600_000,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx-sample-1',
      invoiceNumber: 'INV-SAMPLE-001',
      shiftId: 'shift-sample-1',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      cashierId: 'usr-1',
      cashierName: 'Pengelola Operasional Toko',
      customerId: 'cust-1',
      customerName: 'Budi Santoso',
      customerWhatsapp: '6281234567891',
      subtotal: 189000,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 189000,
      totalCost: 102000,
      paymentMethod: 'QRIS',
      paidAmount: 189000,
      changeAmount: 0,
      status: 'COMPLETED',
      items: [
        {
          productId: 'prod-5',
          productName: 'Biji Kopi Arabika Gayo 200gr',
          sku: 'SKU-BKA-200',
          unitName: 'pouch',
          unitMultiplier: 1,
          quantity: 1,
          unitPrice: 89000,
          costPrice: 48000,
          discountAmount: 0,
          subtotal: 89000,
          returnedQty: 0,
        },
        {
          productId: 'prod-1',
          productName: 'Kopi Susu Gula Aren 250ml',
          sku: 'SKU-KSA-250',
          unitName: 'botol',
          unitMultiplier: 1,
          quantity: 2,
          unitPrice: 22000,
          costPrice: 11000,
          discountAmount: 0,
          subtotal: 44000,
          returnedQty: 0,
        },
        {
          productId: 'prod-3',
          productName: 'Matcha Latte Uji Bottle',
          sku: 'SKU-MTC-250',
          unitName: 'botol',
          unitMultiplier: 1,
          quantity: 2,
          unitPrice: 28000,
          costPrice: 14500,
          discountAmount: 0,
          subtotal: 56000,
          returnedQty: 0,
        },
      ],
      createdAt: yesterdayMorning + 2 * 3600_000,
    },
    {
      id: 'tx-sample-2',
      invoiceNumber: 'INV-SAMPLE-002',
      shiftId: 'shift-sample-1',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      cashierId: 'usr-1',
      cashierName: 'Pengelola Operasional Toko',
      customerId: 'cust-2',
      customerName: 'Siti Aminah',
      customerWhatsapp: '6281398765432',
      subtotal: 135000,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 135000,
      totalCost: 68000,
      paymentMethod: 'PIUTANG',
      paidAmount: 50000,
      changeAmount: 0,
      status: 'COMPLETED',
      debtPaidAmount: 50000,
      dueDate: dueTodayPlus1,
      debtPayments: [
        {
          id: 'dp-sample-1',
          amount: 50000,
          method: 'TUNAI',
          note: 'Uang muka transaksi',
          cashierName: 'Pengelola Operasional Toko',
          paidAt: yesterdayMorning + 5 * 3600_000,
        },
      ],
      items: [
        {
          productId: 'prod-2',
          productName: 'Croissant Butter Klasik',
          sku: 'SKU-CRS-001',
          unitName: 'pcs',
          unitMultiplier: 1,
          quantity: 3,
          unitPrice: 24000,
          costPrice: 12000,
          discountAmount: 0,
          subtotal: 72000,
          returnedQty: 0,
        },
        {
          productId: 'prod-8',
          productName: 'Chocolate Muffin Double',
          sku: 'SKU-MUF-002',
          unitName: 'pcs',
          unitMultiplier: 1,
          quantity: 3,
          unitPrice: 21000,
          costPrice: 10000,
          discountAmount: 0,
          subtotal: 63000,
          returnedQty: 0,
        },
      ],
      createdAt: yesterdayMorning + 5 * 3600_000,
    },
    {
      id: 'tx-sample-3',
      invoiceNumber: 'INV-SAMPLE-003',
      shiftId: 'shift-sample-1',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      cashierId: 'usr-1',
      cashierName: 'Pengelola Operasional Toko',
      customerId: 'cust-3',
      customerName: 'Hendra Wijaya',
      customerWhatsapp: '6281577788899',
      subtotal: 144000,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 144000,
      totalCost: 72000,
      paymentMethod: 'PIUTANG',
      paidAmount: 0,
      changeAmount: 0,
      status: 'COMPLETED',
      debtPaidAmount: 0,
      dueDate: dueTodayPlus2,
      debtPayments: [],
      items: [
        {
          productId: 'prod-7',
          productName: 'Air Mineral Artisan 600ml',
          sku: 'SKU-AIR-600',
          unitName: 'dus (24)',
          unitMultiplier: 24,
          quantity: 1,
          unitPrice: 144000,
          costPrice: 72000,
          discountAmount: 0,
          subtotal: 144000,
          returnedQty: 0,
        },
      ],
      createdAt: yesterdayMorning + 7 * 3600_000,
    },
    {
      id: 'tx-sample-4',
      invoiceNumber: 'INV-SAMPLE-004',
      shiftId: 'shift-sample-1',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      cashierId: 'usr-1',
      cashierName: 'Pengelola Operasional Toko',
      customerName: 'Pelanggan Umum',
      customerWhatsapp: '',
      subtotal: 198000,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 198000,
      totalCost: 109000,
      paymentMethod: 'TRANSFER',
      paidAmount: 198000,
      changeAmount: 0,
      status: 'COMPLETED',
      items: [
        {
          productId: 'prod-4',
          productName: 'Tumbler Stainless AysPOS 500ml',
          sku: 'SKU-TMB-500',
          unitName: 'pcs',
          unitMultiplier: 1,
          quantity: 1,
          unitPrice: 125000,
          costPrice: 65000,
          discountAmount: 0,
          subtotal: 125000,
          returnedQty: 0,
        },
        {
          productId: 'prod-1',
          productName: 'Kopi Susu Gula Aren 250ml',
          sku: 'SKU-KSA-250',
          unitName: 'botol',
          unitMultiplier: 1,
          quantity: 2,
          unitPrice: 22000,
          costPrice: 11000,
          discountAmount: 0,
          subtotal: 44000,
          returnedQty: 0,
        },
      ],
      createdAt: yesterdayMorning + 9 * 3600_000,
    },
    {
      id: 'tx-sample-5',
      invoiceNumber: 'INV-SAMPLE-005',
      shiftId: 'shift-sample-2',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      cashierId: 'usr-0',
      cashierName: 'Pemilik Utama',
      customerId: 'cust-1',
      customerName: 'Budi Santoso',
      customerWhatsapp: '6281234567891',
      subtotal: 52000,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 52000,
      totalCost: 26500,
      paymentMethod: 'TUNAI',
      paidAmount: 100000,
      changeAmount: 48000,
      status: 'COMPLETED',
      items: [
        {
          productId: 'prod-2',
          productName: 'Croissant Butter Klasik',
          sku: 'SKU-CRS-001',
          unitName: 'pcs',
          unitMultiplier: 1,
          quantity: 1,
          unitPrice: 24000,
          costPrice: 12000,
          discountAmount: 0,
          subtotal: 24000,
          returnedQty: 0,
        },
        {
          productId: 'prod-3',
          productName: 'Matcha Latte Uji Bottle',
          sku: 'SKU-MTC-250',
          unitName: 'botol',
          unitMultiplier: 1,
          quantity: 1,
          unitPrice: 28000,
          costPrice: 14500,
          discountAmount: 0,
          subtotal: 28000,
          returnedQty: 0,
        },
      ],
      createdAt: todayMorning + 30 * 60_000,
    },
  ];

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'po-sample-1',
      poNumber: 'PO-SAMPLE-001',
      supplierId: 'sup-1',
      supplierName: 'PT Kopi Nusantara Sejahtera',
      outletId: 'out-1',
      outletName: 'Outlet Utama',
      totalAmount: 616000,
      notes: 'Restock kopi susu & arabika Gayo mingguan',
      createdBy: 'Pengelola Operasional Toko',
      items: [
        {
          productId: 'prod-1',
          productName: 'Kopi Susu Gula Aren 250ml',
          quantity: 24,
          costPrice: 11000,
          subtotal: 264000,
        },
        {
          productId: 'prod-5',
          productName: 'Biji Kopi Arabika Gayo 200gr',
          quantity: 4,
          costPrice: 48000,
          subtotal: 192000,
        },
      ],
      createdAt: now - 3 * 86400_000,
    },
  ];

  const stockMovements: StockMovement[] = [
    {
      id: 'sm-sample-1',
      productId: 'prod-1',
      productName: 'Kopi Susu Gula Aren 250ml',
      outletId: 'out-1',
      type: 'STOK_MASUK',
      quantityDelta: 24,
      balanceAfter: 50,
      referenceId: 'PO-SAMPLE-001',
      note: 'Penerimaan Purchase Order dari PT Kopi Nusantara Sejahtera',
      createdBy: 'Pengelola Operasional Toko',
      createdAt: now - 3 * 86400_000,
    },
    {
      id: 'sm-sample-2',
      productId: 'prod-1',
      productName: 'Kopi Susu Gula Aren 250ml',
      outletId: 'out-1',
      type: 'PENJUALAN',
      quantityDelta: -2,
      balanceAfter: 48,
      referenceId: 'INV-SAMPLE-001',
      note: 'Penjualan kasir INV-SAMPLE-001',
      createdBy: 'Pengelola Operasional Toko',
      createdAt: yesterdayMorning + 2 * 3600_000,
    },
    {
      id: 'sm-sample-3',
      productId: 'prod-2',
      productName: 'Croissant Butter Klasik',
      outletId: 'out-1',
      type: 'PENJUALAN',
      quantityDelta: -1,
      balanceAfter: 28,
      referenceId: 'INV-SAMPLE-005',
      note: 'Penjualan kasir INV-SAMPLE-005',
      createdBy: 'Pemilik Utama',
      createdAt: todayMorning + 30 * 60_000,
    },
  ];

  const loyaltyRewards: LoyaltyReward[] = [
    {
      id: 'rew-1',
      title: 'Potongan Belanja Rp 10.000',
      description: 'Tukar 20 poin untuk diskon langsung Rp 10.000 di kasir.',
      pointsCost: 20,
      rewardType: 'DISCOUNT',
      discountAmount: 10000,
      isActive: true,
    },
    {
      id: 'rew-2',
      title: 'Gratis 1 Kopi Susu Gula Aren',
      description: 'Tukar 35 poin untuk potongan senilai 1 botol Kopi Susu.',
      pointsCost: 35,
      rewardType: 'GIFT',
      discountAmount: 22000,
      isActive: true,
    },
  ];

  const pointHistory: PointHistory[] = [
    {
      id: 'ph-sample-1',
      customerId: 'cust-1',
      customerName: 'Budi Santoso',
      type: 'EARN',
      pointsDelta: 5,
      balanceAfter: 45,
      referenceId: 'INV-SAMPLE-005',
      description: 'Poin belanja nota INV-SAMPLE-005',
      createdAt: todayMorning + 30 * 60_000,
    },
  ];

  const settings: StoreSettings = {
    storeName: 'Toko AysPOS',
    storeAddress: 'Jl. Kemang Raya No. 18, Jakarta Selatan',
    storePhone: '021-7192834',
    printQris: false,
    taxPercent: 11,
    taxEnabled: false,
    taxInclusive: false,
    pointsEnabled: true,
    pointsPerAmount: 10000,
    themeMode: 'LIGHT',
    paperWidth: 'MM_58',
    printerName: 'Printer Thermal Toko',
    printerAddress: 'BLE-DEFAULT',
    savedPrinters: [
      {
        id: 'printer-sample-1',
        name: 'Printer Thermal Toko',
        address: 'BLE-DEFAULT',
        connectionType: 'MANUAL',
        paperWidth: 'MM_58',
        lastConnectedAt: now - 86400_000,
      },
    ],
    activePrinterId: 'printer-sample-1',
    printLogo: true,
    receiptFooter: 'Terima kasih telah berbelanja! Barang yang sudah dibeli tidak dapat ditukar.',
    scannerHidEnabled: true,
    qrisEnabled: true,
    transferEnabled: true,
    piutangEnabled: true,
    paymentAccounts: [
      {
        id: 'pay-sample-1',
        type: 'BANK',
        providerName: 'BCA',
        accountNumber: '8820192834',
        accountHolder: 'Toko AysPOS',
        isActive: true,
      },
    ],
    ecommerceShopeeSync: false,
    ecommerceTokopediaSync: false,
    aiVoiceEnabled: true,
    aiVoiceProvider: 'GEMINI_AI',
    aiVoiceName: 'Kore',
    aiVoiceLowStockEnabled: true,
    aiVoiceDebtDueEnabled: true,
    aiVoiceOperationalAlertsEnabled: true,
    onlineStoreEnabled: true,
    onlineStoreSlug: 'toko-ayspos',
    onlineStoreWhatsapp: '6281234567890',
    onlineStoreTitle: 'Belanja Online di Toko AysPOS',
    onlineStoreDescription:
      'Pesan produk dari katalog resmi kami lalu ambil langsung di lokasi toko (tanpa pengantaran). Pesanan terhubung otomatis ke kasir dan WhatsApp toko.',
    onlineStoreTheme: 'EMERALD_EDITORIAL',
    onlineStoreShowStock: true,
    onlineStoreOperatingHours: createDefaultOperatingHours(),
    enabledMenus: createDefaultEnabledMenus(true),
    roleMenuAccess: {},
    userMenuAccessByUserId: {},
    karyawanAccessByUserId: {},
  };

  const defaultStore: StoreWorkspace = {
    id: DEFAULT_STORE_ID,
    outlets,
    products,
    customers,
    suppliers,
    shifts,
    pettyCash,
    transactions,
    purchaseOrders,
    stockMovements,
    stockTransfers: [],
    loyaltyRewards,
    pointHistory,
    settings,
    attendanceConfig: createDefaultAttendanceConfig(false, true),
    attendanceRecords: [],
  };

  return {
    activeStoreId: DEFAULT_STORE_ID,
    storeOrder: [DEFAULT_STORE_ID],
    storesById: {
      [DEFAULT_STORE_ID]: defaultStore,
    },
    users,
  };
}
