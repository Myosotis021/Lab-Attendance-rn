import {
  collection,
  doc,
  setDoc,
  getDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  AttendancePunctuality,
  AttendanceRecord,
  FineBill,
  LocationSnapshot,
} from '../types/models';
import { getExistingLeaveRequest } from './leaveService';
import {
  computeLateness,
  createFineIfNotExists,
  DEFAULT_FIXED_FINE_AMOUNT,
  DEFAULT_GRACE_PERIOD_MINUTES,
} from './fineService';
import { JAKARTA_TZ } from '../utils/timeUtils';

/**
 * Format timestamp Firestore menjadi teks format waktu WIB (contoh: 13:15:30 WIB)
 */
export function formatAttendanceTime(timestamp?: any): string {
  if (!timestamp) return 'Baru saja';
  try {
    const date =
      typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date();
    const formatted = new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
    return `${formatted.replace(/\./g, ':')} WIB`;
  } catch {
    try {
      const date =
        typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date();
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      const seconds = String(date.getSeconds()).padStart(2, '0');
      return `${hours}:${minutes}:${seconds} WIB`;
    } catch {
      return 'Baru saja';
    }
  }
}

export interface SubmitAttendanceParams {
  sessionId: string;
  classId?: string;
  uid: string;
  studentName: string;
  studentNim: string;
  notes?: string;
  locationSnapshot?: LocationSnapshot;
  attendanceMode?: 'GPS_LAB' | 'GPS_ASSISTANT' | 'ONLINE_QR';
  session?: {
    courseTitle?: string;
    moduleName?: string;
    scheduledAt?: any;
    gracePeriodMinutes?: number;
    fixedFineAmount?: number;
  };
  notifyNewFine?: (fine: FineBill) => Promise<void> | void;
}

/**
 * Menyimpan presensi mahasiswa praktikan (berbasis lokasi GPS atau QR code Online)
 * ID dokumen deterministik: attendance/{sessionId}_{uid} untuk mencegah presensi ganda.
 * Mengevaluasi keterlambatan berdasarkan grace period & memicu tagihan denda idempotent jika terlambat
 * (kecuali praktikan memiliki izin yang sudah disetujui / excused absence).
 */
export async function submitAttendance(
  params: SubmitAttendanceParams
): Promise<AttendanceRecord> {
  const docId = `${params.sessionId}_${params.uid}`;
  const docRef = doc(db, 'attendance', docId);

  // 1. Cek apakah sudah pernah presensi sebelumnya (anti-double submit)
  const existingSnap = await getDoc(docRef);
  if (existingSnap.exists()) {
    throw new Error('Anda sudah melakukan presensi pada sesi ini.');
  }

  // 2. Cek excused absence: jika izin sudah DITERIMA, dilarang mengubah jadi hadir & bebas denda
  let existingLeave = null;
  try {
    existingLeave = await getExistingLeaveRequest(params.sessionId, params.uid);
  } catch (err) {
    console.warn('Gagal memeriksa status izin praktikan:', err);
  }

  if (existingLeave && existingLeave.status === 'DITERIMA') {
    throw new Error(
      'Izin Anda pada sesi ini sudah disetujui (Excused Absence). Anda dibebaskan dari denda dan tidak perlu presensi hadir.'
    );
  }

  // 3. Ambil metadata sesi (scheduledAt, gracePeriodMinutes, fixedFineAmount)
  let sessionMeta = params.session;
  if (!sessionMeta || !sessionMeta.scheduledAt) {
    try {
      const sessionSnap = await getDoc(doc(db, 'sessions', params.sessionId));
      if (sessionSnap.exists()) {
        const sData = sessionSnap.data();
        sessionMeta = {
          courseTitle: sessionMeta?.courseTitle || sData.courseTitle || '',
          moduleName: sessionMeta?.moduleName || sData.moduleName || '',
          scheduledAt: sessionMeta?.scheduledAt || sData.scheduledAt,
          gracePeriodMinutes:
            typeof sessionMeta?.gracePeriodMinutes === 'number'
              ? sessionMeta.gracePeriodMinutes
              : typeof sData.gracePeriodMinutes === 'number'
              ? sData.gracePeriodMinutes
              : DEFAULT_GRACE_PERIOD_MINUTES,
          fixedFineAmount:
            typeof sessionMeta?.fixedFineAmount === 'number'
              ? sessionMeta.fixedFineAmount
              : typeof sData.fixedFineAmount === 'number'
              ? sData.fixedFineAmount
              : DEFAULT_FIXED_FINE_AMOUNT,
        };
      }
    } catch (err) {
      console.warn('Gagal memuat metadata sesi untuk hitung keterlambatan:', err);
    }
  }

  const gracePeriodMinutes =
    typeof sessionMeta?.gracePeriodMinutes === 'number'
      ? sessionMeta.gracePeriodMinutes
      : DEFAULT_GRACE_PERIOD_MINUTES;
  const fixedFineAmount =
    typeof sessionMeta?.fixedFineAmount === 'number'
      ? sessionMeta.fixedFineAmount
      : DEFAULT_FIXED_FINE_AMOUNT;

  // Hitung estimasi awal untuk disimpan saat create (rules attendance melarang update)
  const initialLateness = computeLateness(
    sessionMeta?.scheduledAt,
    new Date(),
    gracePeriodMinutes
  );

  const nowTimestamp = Timestamp.now();
  const payload: any = {
    sessionId: params.sessionId,
    classId: params.classId || '',
    uid: params.uid,
    studentName: params.studentName,
    studentNim: params.studentNim,
    status: 'Hadir' as const,
    punctuality: initialLateness.punctuality,
    latenessMinutes: initialLateness.latenessMinutes,
    notes: (params.notes || '').trim(),
    createdAt: serverTimestamp(),
  };

  if (params.attendanceMode) {
    payload.attendanceMode = params.attendanceMode;
  }

  if (params.locationSnapshot) {
    payload.locationSnapshot = {
      latitude: params.locationSnapshot.latitude,
      longitude: params.locationSnapshot.longitude,
      accuracy: params.locationSnapshot.accuracy,
      distanceToLab: params.locationSnapshot.distanceToLab,
      withinRadius: params.locationSnapshot.withinRadius,
    };
  }

  await setDoc(docRef, payload);

  // 4. Baca ulang dokumen untuk memakai waktu server (serverTimestamp) dalam perhitungan denda
  let serverCreatedAt: Timestamp = nowTimestamp;
  try {
    const savedSnap = await getDoc(docRef);
    if (savedSnap.exists() && savedSnap.data()?.createdAt) {
      serverCreatedAt = savedSnap.data().createdAt as Timestamp;
    }
  } catch {
    // Fallback ke nowTimestamp jika gagal baca ulang
  }

  const authoritativeLateness = computeLateness(
    sessionMeta?.scheduledAt,
    serverCreatedAt,
    gracePeriodMinutes
  );

  // 5. Jika TERLAMBAT dan bukan excused absence, buat tepat 1 tagihan denda secara idempotent
  if (
    authoritativeLateness.isLate &&
    (!existingLeave || existingLeave.status !== 'DITERIMA')
  ) {
    try {
      await createFineIfNotExists(
        {
          studentId: params.uid,
          studentName: params.studentName,
          studentNim: params.studentNim,
          sessionId: params.sessionId,
          sessionTitle: sessionMeta?.moduleName || 'Sesi Praktikum',
          courseTitle: sessionMeta?.courseTitle || 'Praktikum',
          attendanceId: docId,
          attendanceTime: authoritativeLateness.attendanceTimeIso,
          sessionStartTime: authoritativeLateness.sessionStartIso,
          gracePeriodMinutes: authoritativeLateness.gracePeriodMinutes,
          latenessMinutes: authoritativeLateness.latenessMinutes,
          fineAmount: fixedFineAmount,
        },
        {
          notifyNewFine: params.notifyNewFine,
        }
      );
    } catch (fineErr) {
      console.error('Gagal membuat tagihan denda otomatis:', fineErr);
    }
  }

  return {
    id: docId,
    sessionId: params.sessionId,
    classId: params.classId || '',
    uid: params.uid,
    studentName: params.studentName,
    studentNim: params.studentNim,
    status: 'Hadir',
    punctuality: authoritativeLateness.punctuality,
    latenessMinutes: authoritativeLateness.latenessMinutes,
    notes: (params.notes || '').trim(),
    createdAt: serverCreatedAt,
    timestamp: formatAttendanceTime(serverCreatedAt),
    locationSnapshot: params.locationSnapshot,
  };
}

// Alias untuk menjaga backward-compatibility
export const saveAttendance = submitAttendance;

function mapAttendanceDoc(id: string, data: Record<string, any>): AttendanceRecord {
  const createdAt = data.createdAt;
  return {
    id,
    sessionId: data.sessionId,
    classId: data.classId,
    uid: data.uid,
    studentName: data.studentName,
    studentNim: data.studentNim,
    status: data.status || 'Hadir',
    notes: data.notes || '',
    createdAt: createdAt || Timestamp.now(),
    timestamp: formatAttendanceTime(createdAt),
    locationSnapshot: data.locationSnapshot,
    punctuality: data.punctuality as AttendancePunctuality | undefined,
    latenessMinutes:
      typeof data.latenessMinutes === 'number' ? data.latenessMinutes : undefined,
  };
}

/**
 * Mendengarkan data presensi satu praktikan pada sesi tertentu
 */
export function listenMyAttendanceForSession(
  sessionId: string,
  uid: string,
  onUpdate: (record: AttendanceRecord | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const docId = `${sessionId}_${uid}`;
  const docRef = doc(db, 'attendance', docId);

  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapAttendanceDoc(snap.id, snap.data()));
    },
    (err) => {
      console.error('Error listenMyAttendanceForSession:', err);
      onError?.(err);
    }
  );
}

/**
 * Mendengarkan semua presensi pada suatu sesi (digunakan oleh Asisten)
 * Diurutkan di sisi klien berdasarkan createdAt
 */
export function listenAttendanceBySession(
  sessionId: string,
  onUpdate: (records: AttendanceRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'attendance'),
    where('sessionId', '==', sessionId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records: AttendanceRecord[] = snapshot.docs.map((d) =>
        mapAttendanceDoc(d.id, d.data())
      );

      records.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeA - timeB;
      });

      onUpdate(records);
    },
    (err) => {
      console.error('Error listenAttendanceBySession:', err);
      onError?.(err);
    }
  );
}

/**
 * Mendengarkan semua riwayat presensi milik seorang praktikan
 */
export function listenMyAttendance(
  uid: string,
  onUpdate: (records: AttendanceRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'attendance'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: AttendanceRecord[] = snapshot.docs.map((d) =>
        mapAttendanceDoc(d.id, d.data())
      );

      records.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });

      onUpdate(records);
    },
    (err) => {
      console.error('Error listenMyAttendance:', err);
      onError?.(err);
    }
  );
}
