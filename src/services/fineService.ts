import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { AttendancePunctuality, FineBill, FineStatus } from '../types/models';
import { toJakartaDate } from '../utils/timeUtils';

export const FINES_COLLECTION = 'fines';
export const DEFAULT_GRACE_PERIOD_MINUTES = 15;
export const DEFAULT_FIXED_FINE_AMOUNT = 10000;
export const LATENESS_TIMEZONE = 'Asia/Jakarta';

export interface LatenessResult {
  punctuality: AttendancePunctuality;
  isLate: boolean;
  latenessMinutes: number;
  gracePeriodMinutes: number;
  sessionStartIso: string;
  attendanceTimeIso: string;
  deadlineIso: string;
}

/**
 * Helper murni untuk menghitung status ketepatan waktu & keterlambatan dalam menit.
 * Patokan: waktu mulai jadwal sesi (scheduledAt) di zona waktu WIB (Asia/Jakarta).
 * Presensi <= batas toleransi => TEPAT_WAKTU; lewat => TERLAMBAT.
 */
export function computeLateness(
  sessionStart: Timestamp | Date | string | number | null | undefined,
  attendanceTime: Timestamp | Date | string | number | null | undefined,
  graceMinutes: number = DEFAULT_GRACE_PERIOD_MINUTES
): LatenessResult {
  const safeGraceMinutes =
    typeof graceMinutes === 'number' && !isNaN(graceMinutes) && graceMinutes >= 0
      ? Math.floor(graceMinutes)
      : DEFAULT_GRACE_PERIOD_MINUTES;

  const attendanceDate = toJakartaDate(attendanceTime) || new Date();
  const startDate = toJakartaDate(sessionStart);

  if (!startDate) {
    const fallbackIso = attendanceDate.toISOString();
    return {
      punctuality: 'TEPAT_WAKTU',
      isLate: false,
      latenessMinutes: 0,
      gracePeriodMinutes: safeGraceMinutes,
      sessionStartIso: fallbackIso,
      attendanceTimeIso: fallbackIso,
      deadlineIso: fallbackIso,
    };
  }

  const startMs = startDate.getTime();
  const attendanceMs = attendanceDate.getTime();
  const deadlineMs = startMs + safeGraceMinutes * 60 * 1000;
  const deadlineDate = new Date(deadlineMs);

  if (attendanceMs <= deadlineMs) {
    return {
      punctuality: 'TEPAT_WAKTU',
      isLate: false,
      latenessMinutes: 0,
      gracePeriodMinutes: safeGraceMinutes,
      sessionStartIso: startDate.toISOString(),
      attendanceTimeIso: attendanceDate.toISOString(),
      deadlineIso: deadlineDate.toISOString(),
    };
  }

  const latenessMinutes = Math.max(
    1,
    Math.ceil((attendanceMs - startMs) / 60000)
  );

  return {
    punctuality: 'TERLAMBAT',
    isLate: true,
    latenessMinutes,
    gracePeriodMinutes: safeGraceMinutes,
    sessionStartIso: startDate.toISOString(),
    attendanceTimeIso: attendanceDate.toISOString(),
    deadlineIso: deadlineDate.toISOString(),
  };
}

/**
 * Format nominal Rupiah (misal: Rp 10.000)
 */
export function formatCurrencyIDR(amount: number): string {
  const safe = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function getDeterministicFineId(attendanceId: string): string {
  return `fine_${attendanceId}`;
}

function mapFineDoc(id: string, data: Record<string, any>): FineBill {
  return {
    id,
    studentId: data.studentId || '',
    studentName: data.studentName || '',
    studentNim: data.studentNim || '',
    sessionId: data.sessionId || '',
    sessionTitle: data.sessionTitle || data.moduleName || '',
    courseTitle: data.courseTitle || '',
    attendanceId: data.attendanceId || '',
    attendanceTime: data.attendanceTime || '',
    sessionStartTime: data.sessionStartTime || '',
    gracePeriodMinutes:
      typeof data.gracePeriodMinutes === 'number'
        ? data.gracePeriodMinutes
        : DEFAULT_GRACE_PERIOD_MINUTES,
    latenessMinutes:
      typeof data.latenessMinutes === 'number' ? data.latenessMinutes : 0,
    fineAmount:
      typeof data.fineAmount === 'number'
        ? data.fineAmount
        : typeof data.amount === 'number'
          ? data.amount
          : DEFAULT_FIXED_FINE_AMOUNT,
    status: (data.status as FineStatus) || 'UNPAID',
    createdAt: data.createdAt || Timestamp.now(),
    paidAt: data.paidAt,
    paymentMethod: data.paymentMethod,
    paymentTransactionId: data.paymentTransactionId,
  };
}

export interface CreateFineParams {
  studentId: string;
  studentName: string;
  studentNim: string;
  sessionId: string;
  sessionTitle: string;
  courseTitle: string;
  attendanceId: string;
  attendanceTime: string;
  sessionStartTime: string;
  gracePeriodMinutes: number;
  latenessMinutes: number;
  fineAmount?: number;
}

export interface CreateFineOptions {
  notifyNewFine?: (fine: FineBill) => Promise<void> | void;
}

/**
 * Membuat tagihan denda secara idempotent dengan ID deterministik `fine_${attendanceId}`
 * di dalam Firestore Transaction agar 1 kejadian terlambat hanya menghasilkan tepat 1 tagihan.
 */
export async function createFineIfNotExists(
  params: CreateFineParams,
  options?: CreateFineOptions
): Promise<{ fine: FineBill; created: boolean }> {
  const fineId = getDeterministicFineId(params.attendanceId);
  const fineRef = doc(db, FINES_COLLECTION, fineId);
  const resolvedAmount =
    typeof params.fineAmount === 'number' && params.fineAmount >= 0
      ? params.fineAmount
      : DEFAULT_FIXED_FINE_AMOUNT;

  let created = false;
  let resultFine: FineBill | null = null;

  await runTransaction(db, async (tx) => {
    const existingSnap = await tx.get(fineRef);
    if (existingSnap.exists()) {
      resultFine = mapFineDoc(existingSnap.id, existingSnap.data());
      created = false;
      return;
    }

    const nowTs = Timestamp.now();
    const payload = {
      studentId: params.studentId,
      studentName: params.studentName,
      studentNim: params.studentNim,
      sessionId: params.sessionId,
      sessionTitle: params.sessionTitle,
      courseTitle: params.courseTitle,
      attendanceId: params.attendanceId,
      attendanceTime: params.attendanceTime,
      sessionStartTime: params.sessionStartTime,
      gracePeriodMinutes: params.gracePeriodMinutes,
      latenessMinutes: params.latenessMinutes,
      fineAmount: resolvedAmount,
      status: 'UNPAID' as FineStatus,
      createdAt: serverTimestamp(),
    };

    tx.set(fineRef, payload);
    resultFine = {
      id: fineId,
      ...payload,
      createdAt: nowTs,
    };
    created = true;
  });

  if (created && resultFine && options?.notifyNewFine) {
    try {
      await options.notifyNewFine(resultFine);
    } catch (err) {
      console.warn('notifyNewFine callback failed (ignored):', err);
    }
  }

  return {
    fine: resultFine!,
    created,
  };
}

/**
 * Mengambil satu tagihan denda berdasarkan attendanceId
 */
export async function getFineByAttendanceId(
  attendanceId: string
): Promise<FineBill | null> {
  const fineId = getDeterministicFineId(attendanceId);
  const snap = await getDoc(doc(db, FINES_COLLECTION, fineId));
  if (!snap.exists()) return null;
  return mapFineDoc(snap.id, snap.data());
}

/**
 * Real-time listener daftar tagihan denda milik seorang praktikan (sesuai rules studentId == uid).
 * Diurutkan di sisi klien (terbaru di atas) tanpa memerlukan composite index.
 */
export function listenMyFines(
  studentId: string,
  onUpdate: (fines: FineBill[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, FINES_COLLECTION),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const fines = snapshot.docs.map((d) => mapFineDoc(d.id, d.data()));
      fines.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });
      onUpdate(fines);
    },
    (err) => {
      console.error('Error listenMyFines:', err);
      onError?.(err);
    }
  );
}

/**
 * Real-time listener tagihan denda milik praktikan pada satu sesi tertentu.
 * Query tetap memakai where('studentId', '==', studentId) agar cocok dengan rules
 * dan aman saat dokumen belum ada.
 */
export function listenMyFineForSession(
  sessionId: string,
  studentId: string,
  onUpdate: (fine: FineBill | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, FINES_COLLECTION),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const matched = snapshot.docs
        .map((d) => mapFineDoc(d.id, d.data()))
        .find((f) => f.sessionId === sessionId);
      onUpdate(matched || null);
    },
    (err) => {
      console.error('Error listenMyFineForSession:', err);
      onError?.(err);
    }
  );
}

/**
 * Real-time listener tagihan denda pada suatu sesi (untuk pantauan asisten)
 */
export function listenFinesBySession(
  sessionId: string,
  onUpdate: (fines: FineBill[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, FINES_COLLECTION),
    where('sessionId', '==', sessionId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const fines = snapshot.docs.map((d) => mapFineDoc(d.id, d.data()));
      fines.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });
      onUpdate(fines);
    },
    (err) => {
      console.error('Error listenFinesBySession:', err);
      onError?.(err);
    }
  );
}
