import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  CreateTransactionResult,
  FineRecord,
  PaymentStatus,
  PaymentTransaction,
} from '../types/models';
import { MIDTRANS_CONFIG } from '../utils/midtransConfig';
import {
  notifyPaymentFailed,
  notifyPaymentSuccess,
} from './notificationService';

const PAYMENT_COLLECTION = 'paymentTransactions';
const FINES_COLLECTION = 'fines';

export interface CreatePaymentParams {
  fineId: string;
  studentId: string;
  studentName: string;
  studentNim: string;
  studentEmail?: string;
  courseTitle: string;
  moduleName: string;
  amount: number;
}

export interface TransactionStatusSyncResult {
  orderId: string;
  status: PaymentStatus;
  paymentType?: string;
  settlementTime?: string;
  rawResponse?: any;
}

function getMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function normalizeFineRecord(id: string, raw: Record<string, any>): FineRecord {
  const resolvedAmount =
    typeof raw.amount === 'number'
      ? raw.amount
      : typeof raw.fineAmount === 'number'
        ? raw.fineAmount
        : 0;
  return {
    ...(raw as Omit<FineRecord, 'id'>),
    id,
    moduleName: raw.moduleName || raw.sessionTitle || 'Keterlambatan Presensi',
    amount: resolvedAmount,
  };
}

export async function getFineById(fineId: string): Promise<FineRecord | null> {
  if (!fineId) return null;
  const snap = await getDoc(doc(db, FINES_COLLECTION, fineId));
  if (!snap.exists()) return null;
  return normalizeFineRecord(snap.id, snap.data() as Record<string, any>);
}

/**
 * Meminta Snap Token & Redirect URL dari Backend Proxy (Client -> Server -> Midtrans Sandbox).
 * Menyimpan catatan transaksi awal berstatus 'pending' ke Firestore.
 */
export async function createMidtransTransaction(
  params: CreatePaymentParams
): Promise<CreateTransactionResult> {
  const endpoint = `${MIDTRANS_CONFIG.backendBaseUrl}/api/payments/create-snap-token`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      fineId: params.fineId,
      studentId: params.studentId,
      studentName: params.studentName,
      studentNim: params.studentNim,
      studentEmail: params.studentEmail,
      courseTitle: params.courseTitle,
      moduleName: params.moduleName,
      amount: Math.round(params.amount),
      finishRedirectUrl: MIDTRANS_CONFIG.appRedirectScheme,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      data?.message ||
      data?.error ||
      `Gagal membuat transaksi pembayaran (HTTP ${response.status}).`;
    throw new Error(message);
  }

  const orderId: string = data.orderId;
  const token: string = data.token;
  const redirectUrl: string = data.redirectUrl;

  if (!orderId || !token || !redirectUrl) {
    throw new Error('Respon server pembayaran tidak lengkap (token/redirectUrl kosong).');
  }

  // Simpan transaksi ke Firestore agar riwayat langsung persisten
  await setDoc(
    doc(db, PAYMENT_COLLECTION, orderId),
    {
      id: orderId,
      fineId: params.fineId,
      studentId: params.studentId,
      studentName: params.studentName,
      studentNim: params.studentNim,
      courseTitle: params.courseTitle,
      moduleName: params.moduleName,
      amount: Math.round(params.amount),
      status: 'pending' as PaymentStatus,
      snapToken: token,
      redirectUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { orderId, token, redirectUrl };
}

/**
 * Fallback sinkronisasi status transaksi via Backend Proxy -> Midtrans Status API.
 * Mengupdate Firestore (`paymentTransactions` & `fines`) dan mengirim notifikasi jika status final.
 */
export async function checkTransactionStatus(
  orderId: string
): Promise<TransactionStatusSyncResult> {
  if (!orderId) {
    throw new Error('Order ID tidak valid.');
  }

  const endpoint = `${MIDTRANS_CONFIG.backendBaseUrl}/api/payments/status/${encodeURIComponent(
    orderId
  )}`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      data?.message ||
      data?.error ||
      `Gagal memeriksa status transaksi (HTTP ${response.status}).`;
    throw new Error(message);
  }

  const status: PaymentStatus = data.status || 'pending';
  const paymentType: string | undefined = data.paymentType;
  const settlementTime: string | undefined = data.settlementTime;
  const rawResponse = data.rawResponse ?? data;

  const txRef = doc(db, PAYMENT_COLLECTION, orderId);
  const txSnap = await getDoc(txRef);
  const prevTx = txSnap.exists()
    ? (txSnap.data() as PaymentTransaction)
    : undefined;

  await setDoc(
    txRef,
    {
      status,
      ...(paymentType ? { paymentType } : {}),
      ...(settlementTime ? { settlementTime } : {}),
      rawResponse,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (prevTx) {
    const statusChanged = prevTx.status !== status;

    if (status === 'success') {
      if (prevTx.fineId) {
        const fineRef = doc(db, FINES_COLLECTION, prevTx.fineId);
        const fineSnap = await getDoc(fineRef);
        if (fineSnap.exists() && fineSnap.data()?.status !== 'PAID') {
          await updateDoc(fineRef, {
            status: 'PAID',
            paidAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (statusChanged && prevTx.studentId) {
        await notifyPaymentSuccess(
          prevTx.studentId,
          prevTx.courseTitle || 'Praktikum',
          prevTx.amount,
          orderId
        );
      }
    } else if ((status === 'failed' || status === 'expired') && statusChanged) {
      if (prevTx.studentId) {
        await notifyPaymentFailed(prevTx.studentId, orderId, prevTx.fineId);
      }
    }
  }

  return {
    orderId,
    status,
    paymentType,
    settlementTime,
    rawResponse,
  };
}

/**
 * Menyinkronkan semua transaksi berstatus 'pending' milik praktikan dengan Midtrans Status API.
 * Berguna saat aplikasi dibuka kembali setelah redirect browser / simulator eksternal.
 */
export async function syncPendingPaymentsForStudent(
  studentId: string
): Promise<void> {
  if (!studentId) return;
  try {
    const q = query(
      collection(db, PAYMENT_COLLECTION),
      where('studentId', '==', studentId),
      where('status', '==', 'pending')
    );
    const snap = await getDocs(q);
    if (snap.empty) return;

    await Promise.allSettled(
      snap.docs.map((d) => checkTransactionStatus(d.id))
    );
  } catch (err) {
    console.warn('syncPendingPaymentsForStudent warning:', err);
  }
}

/**
 * Listener real-time riwayat transaksi pembayaran milik praktikan.
 */
export function subscribeStudentPayments(
  studentId: string,
  onData: (transactions: PaymentTransaction[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, PAYMENT_COLLECTION),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PaymentTransaction[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PaymentTransaction, 'id'>),
      }));
      items.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Listener real-time semua data denda (`fines`) untuk Widget Laporan Keuangan Aslab.
 */
export function subscribeAllFines(
  onData: (fines: FineRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FINES_COLLECTION),
    (snapshot) => {
      const items: FineRecord[] = snapshot.docs.map((d) =>
        normalizeFineRecord(d.id, d.data() as Record<string, any>)
      );
      items.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Listener real-time semua transaksi pembayaran untuk Widget Laporan Keuangan Aslab.
 */
export function subscribeAllPayments(
  onData: (transactions: PaymentTransaction[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, PAYMENT_COLLECTION),
    (snapshot) => {
      const items: PaymentTransaction[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PaymentTransaction, 'id'>),
      }));
      items.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}
