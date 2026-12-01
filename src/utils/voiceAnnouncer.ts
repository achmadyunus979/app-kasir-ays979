import type { AttendanceRecord, OnlineOrder, Product, Shift, StoreSettings, Transaction } from '../types/pos';
import { getTransactionDebtInfo, PAYMENT_LABELS } from './receiptExport';

export interface VoiceAnnounceResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

export function buildSaleAnnouncementText(tx: Transaction): string {
  const payLabel = PAYMENT_LABELS[tx.paymentMethod] || tx.paymentMethod;
  const cashier = tx.cashierName || 'Kasir';
  const buyer = tx.customerName || 'Pelanggan Umum';
  const itemCount = tx.items.reduce((sum, it) => sum + it.quantity, 0);
  const totalFormatted = tx.totalAmount.toLocaleString('id-ID');
  const paidFormatted = tx.paidAmount.toLocaleString('id-ID');

  const itemSummary = itemCount > 0 ? ` untuk ${itemCount} item` : '';
  const discountPart =
    tx.discountAmount > 0
      ? ` dengan diskon ${tx.discountAmount.toLocaleString('id-ID')} rupiah`
      : '';

  if (tx.paymentMethod === 'TUNAI') {
    const changePart =
      tx.changeAmount > 0
        ? `, kembalian ${tx.changeAmount.toLocaleString('id-ID')} rupiah`
        : ', uang pas';
    return `Transaksi berhasil oleh kasir ${cashier}, pembeli ${buyer}${itemSummary}. Total ${totalFormatted} rupiah${discountPart}. Pembayaran ${paidFormatted} rupiah via Tunai${changePart}. Terima kasih.`;
  }

  if (tx.paymentMethod === 'PIUTANG') {
    const remainingDebt = Math.max(0, tx.totalAmount - tx.paidAmount);
    const dpPart =
      tx.paidAmount > 0 ? `uang muka ${paidFormatted} rupiah, ` : '';
    return `Transaksi tempo berhasil oleh kasir ${cashier}, pembeli ${buyer}${itemSummary}. Total ${totalFormatted} rupiah${discountPart} via Piutang, ${dpPart}sisa piutang ${remainingDebt.toLocaleString('id-ID')} rupiah.`;
  }

  return `Transaksi berhasil oleh kasir ${cashier}, pembeli ${buyer}${itemSummary}. Nominal pembayaran ${totalFormatted} rupiah${discountPart} via ${payLabel}. Terima kasih.`;
}

export function buildShiftAnnouncementText(action: 'OPEN' | 'CLOSE', shift: Shift): string {
  if (action === 'OPEN') {
    return `Shift kasir dibuka oleh ${shift.userName} dengan modal awal ${shift.openingCash.toLocaleString('id-ID')} rupiah.`;
  }
  return `Shift kasir ditutup oleh ${shift.userName}. Ekspektasi kas ${shift.expectedCash.toLocaleString('id-ID')} rupiah.`;
}

export function buildDebtAnnouncementText(
  invoiceNumber: string,
  amount: number,
  settled: boolean
): string {
  if (settled) {
    return `Pembayaran piutang sebesar ${amount.toLocaleString('id-ID')} rupiah diterima. Nota ${invoiceNumber} telah lunas.`;
  }
  return `Cicilan piutang sebesar ${amount.toLocaleString('id-ID')} rupiah untuk nota ${invoiceNumber} berhasil dicatat.`;
}

export function buildAttendanceAnnouncementText(
  action: 'CLOCK_IN' | 'CLOCK_OUT' | 'LEAVE',
  userName: string,
  status: AttendanceRecord['status'],
  lateMinutes = 0
): string {
  if (action === 'CLOCK_IN') {
    if (status === 'TERLAMBAT' && lateMinutes > 0) {
      return `Absen masuk tercatat untuk ${userName}, terlambat ${lateMinutes} menit. Selamat bekerja.`;
    }
    return `Absen masuk berhasil untuk ${userName}. Selamat bekerja.`;
  }
  if (action === 'CLOCK_OUT') {
    return `Absen pulang berhasil untuk ${userName}. Terima kasih atas kerja hari ini.`;
  }
  const label =
    status === 'SAKIT' ? 'sakit' : status === 'CUTI' ? 'cuti' : 'izin';
  return `Pengajuan ${label} untuk ${userName} telah disimpan.`;
}

export function formatWhatsappForSpeech(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) {
    return rawPhone.trim() || 'tidak dicantumkan';
  }
  const groups: string[] = [];
  for (let i = 0; i < digits.length; i += 4) {
    groups.push(digits.slice(i, i + 4).split('').join(' '));
  }
  return groups.join(', ');
}

export function buildOnlineOrderAnnouncementText(order: OnlineOrder): string {
  const customerName = order.customerName?.trim() || 'Pelanggan';
  const address = (order.customerAddress?.trim() || 'Ambil di lokasi toko').slice(0, 120);
  const spokenPhone = formatWhatsappForSpeech(order.customerWhatsapp || '');
  const totalFormatted = Math.max(0, Math.round(order.totalAmount || 0)).toLocaleString('id-ID');

  return `Hallo tuan atau nona, pesanan online masuk, silahkan cek di menu pesanan online. Nama pemesan ${customerName}, alamat ${address}, nomor WhatsApp ${spokenPhone}, total ${totalFormatted} rupiah.`;
}

export interface DebtDueAlertItem {
  tx: Transaction;
  remaining: number;
  daysUntilDue: number;
  urgencyLabel: string;
}

export function evaluateDebtDueAlert(
  tx: Transaction,
  nowMs = Date.now()
): DebtDueAlertItem | null {
  if (typeof tx.dueDate !== 'number' || !Number.isFinite(tx.dueDate)) return null;
  const info = getTransactionDebtInfo(tx);
  if (!info.isDebt || info.isSettled || info.remaining <= 0) return null;

  const nowDate = new Date(nowMs);
  const dueDateObj = new Date(tx.dueDate);
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const startOfDue = new Date(
    dueDateObj.getFullYear(),
    dueDateObj.getMonth(),
    dueDateObj.getDate()
  ).getTime();
  const daysUntilDue = Math.round((startOfDue - startOfToday) / 86400_000);

  if (daysUntilDue > 2) return null;

  const urgencyLabel =
    daysUntilDue < 0
      ? `Terlambat ${Math.abs(daysUntilDue)} hari`
      : daysUntilDue === 0
      ? 'Jatuh Tempo Hari Ini'
      : daysUntilDue === 1
      ? 'Jatuh Tempo Besok (H-1)'
      : 'Jatuh Tempo H-2';

  return {
    tx,
    remaining: info.remaining,
    daysUntilDue,
    urgencyLabel,
  };
}

export function buildLowStockAnnouncementText(lowStockProducts: Product[]): string {
  if (lowStockProducts.length === 0) return '';
  if (lowStockProducts.length === 1) {
    const p = lowStockProducts[0];
    return `Peringatan stok menipis. Produk ${p.name} tersisa ${p.stock} ${p.baseUnit}, di bawah batas minimal ${p.minStock} ${p.baseUnit}. Segera lakukan pengisian stok.`;
  }
  const topNames = lowStockProducts
    .slice(0, 3)
    .map((p) => `${p.name} sisa ${p.stock} ${p.baseUnit}`)
    .join(', ');
  const extraCount = lowStockProducts.length - Math.min(3, lowStockProducts.length);
  const extraPart = extraCount > 0 ? `, dan ${extraCount} produk lainnya` : '';
  return `Perhatian, terdapat ${lowStockProducts.length} produk dengan stok menipis, antara lain ${topNames}${extraPart}. Silakan cek menu Gudang dan Stok.`;
}

export function buildDebtDueAnnouncementText(alerts: DebtDueAlertItem[]): string {
  if (alerts.length === 0) return '';
  const sorted = [...alerts].sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  const lead = sorted[0];
  const dayPhrase =
    lead.daysUntilDue < 0
      ? `sudah terlambat ${Math.abs(lead.daysUntilDue)} hari`
      : lead.daysUntilDue === 0
      ? 'jatuh tempo hari ini'
      : lead.daysUntilDue === 1
      ? 'jatuh tempo besok, H minus 1'
      : 'jatuh tempo H minus 2';

  if (sorted.length === 1) {
    return `Pengingat piutang jatuh tempo. Pelanggan ${lead.tx.customerName} pada nota ${lead.tx.invoiceNumber} ${dayPhrase}, sisa tagihan ${lead.remaining.toLocaleString('id-ID')} rupiah.`;
  }
  const totalRemaining = sorted.reduce((sum, item) => sum + item.remaining, 0);
  return `Pengingat piutang jatuh tempo. Terdapat ${sorted.length} nota pelanggan mendekati atau melewati jatuh tempo dengan total sisa ${totalRemaining.toLocaleString('id-ID')} rupiah. Yang terdekat atas nama ${lead.tx.customerName} ${dayPhrase}. Silakan cek menu Piutang di Kasir.`;
}

export function buildVoidOrReturnAnnouncementText(
  invoiceNumber: string,
  isFullVoid: boolean,
  amount: number,
  customerName?: string
): string {
  const buyerPart = customerName ? ` atas nama ${customerName}` : '';
  if (isFullVoid) {
    return `Transaksi nota ${invoiceNumber}${buyerPart} senilai ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')} rupiah telah di-void dan stok dikembalikan.`;
  }
  return `Retur penjualan nota ${invoiceNumber}${buyerPart} senilai ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')} rupiah berhasil diproses.`;
}

export function buildPurchaseOrderAnnouncementText(
  poNumber: string,
  supplierName: string,
  itemCount: number,
  totalAmount: number
): string {
  return `Barang masuk dari pemasok ${supplierName} dengan nomor PO ${poNumber} untuk ${itemCount} item senilai ${Math.max(0, Math.round(totalAmount)).toLocaleString('id-ID')} rupiah telah ditambahkan ke stok gudang.`;
}

export function buildStockTransferReceivedAnnouncementText(
  transferNumber: string,
  productName: string,
  quantity: number,
  fromOutletName: string
): string {
  return `Transfer stok ${transferNumber} untuk ${productName} sebanyak ${quantity} unit dari ${fromOutletName} telah diterima di outlet tujuan.`;
}

export function buildStockOpnameAnnouncementText(
  productName: string,
  physicalQty: number,
  baseUnit: string
): string {
  return `Stok opname ${productName} selesai dicatat dengan jumlah fisik ${physicalQty} ${baseUnit}.`;
}

export function buildPettyCashAnnouncementText(description: string, amount: number): string {
  return `Pengeluaran kas kecil untuk ${description} sebesar ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')} rupiah telah dicatat.`;
}

let audioQueue: Promise<void> = Promise.resolve();

function playAudioDataUri(dataUri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof Audio === 'undefined') {
      resolve();
      return;
    }
    const audio = new Audio(dataUri);
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error('Gagal memutar file audio'));
    audio.play().catch((err) => reject(err instanceof Error ? err : new Error(String(err))));
  });
}

function speakWithBrowserSpeech(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'id-ID';
      utter.rate = 1.02;
      utter.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
      if (idVoice) utter.voice = idVoice;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

export function announcePosVoice(
  text: string,
  settings: StoreSettings,
  onError?: (errMsg: string) => void,
  options?: { fallbackToBrowser?: boolean }
): Promise<VoiceAnnounceResult> {
  if (settings.aiVoiceEnabled === false || !text.trim()) {
    return Promise.resolve({ ok: true, skipped: true });
  }

  const provider = settings.aiVoiceProvider || 'GEMINI_AI';
  const voiceName = settings.aiVoiceName || 'Kore';

  const task = audioQueue.then(async (): Promise<VoiceAnnounceResult> => {
    if (provider === 'BROWSER') {
      await speakWithBrowserSpeech(text);
      return { ok: true };
    }

    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName,
          style: 'Indonesian retail cashier announcement, warm, crisp, friendly, clear',
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        mimeType?: string;
        audioBase64?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.audioBase64) {
        const errMsg = json.error || 'Gagal menghasilkan suara AI';
        if (options?.fallbackToBrowser) {
          await speakWithBrowserSpeech(text);
          return { ok: true };
        }
        onError?.(errMsg);
        return { ok: false, error: errMsg };
      }

      const mime = json.mimeType || 'audio/wav';
      await playAudioDataUri(`data:${mime};base64,${json.audioBase64}`);
      return { ok: true };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Koneksi suara AI terputus';
      if (options?.fallbackToBrowser) {
        await speakWithBrowserSpeech(text);
        return { ok: true };
      }
      onError?.(errMsg);
      return { ok: false, error: errMsg };
    }
  });

  audioQueue = task.then(
    () => undefined,
    () => undefined
  );

  return task;
}
