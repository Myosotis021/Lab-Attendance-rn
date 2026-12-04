import {
  collection,
  query,
  orderBy,
  limit,
  where,
  onSnapshot,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  LabActivityHistory,
  LabLocationExtended,
  SessionItem,
} from '../types/models';

export type DashboardTimeFilter = 'HARI_INI' | 'MINGGU_INI' | 'BULAN_INI';

export interface DashboardMetrics {
  totalLabs: number;
  totalStudents: number;
  ongoingLabsCount: number;
  idleLabsCount: number;
}

export interface PaidFinesSummary {
  totalPaidAmount: number;
  paidCount: number;
}

/**
 * Menghitung metrik utama keberlangsungan laboratorium
 */
export function computeDashboardMetrics(
  labs: LabLocationExtended[],
  sessions: SessionItem[],
  registeredStudentIds: string[] = []
): DashboardMetrics {
  const totalLabs = labs.length;

  // Hitung total praktikan unik (gabungan praktikan terdaftar di koleksi users + yang sudah di-assign ke lab)
  const uniqueStudentIds = new Set<string>(registeredStudentIds);
  labs.forEach((lab) => {
    (lab.assignedStudentIds || []).forEach((id) => uniqueStudentIds.add(id));
  });

  // Lab dianggap sedang berlangsung jika ada sesi BERJALAN pada roomName yang cocok atau status lab SEDANG_PRAKTIKUM
  const ongoingRoomNames = new Set(
    sessions
      .filter((s) => s.status === 'BERJALAN')
      .map((s) => s.roomName.trim().toLowerCase())
  );

  let ongoingLabsCount = 0;
  labs.forEach((lab) => {
    const isRunningSession = ongoingRoomNames.has(lab.name.trim().toLowerCase());
    if (isRunningSession || lab.status === 'SEDANG_PRAKTIKUM') {
      ongoingLabsCount += 1;
    }
  });

  const idleLabsCount = Math.max(0, totalLabs - ongoingLabsCount);

  return {
    totalLabs,
    totalStudents: uniqueStudentIds.size,
    ongoingLabsCount,
    idleLabsCount,
  };
}

/**
 * Filter sesi berdasarkan periode waktu (Hari Ini, Minggu Ini, Bulan Ini)
 */
export function filterSessionsByTime(
  sessions: SessionItem[],
  filter: DashboardTimeFilter
): SessionItem[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

  // Awal & akhir minggu ini (Senin - Minggu)
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfToday.getDate() + diffToMonday);
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  endOfWeek.setHours(23, 59, 59, 999);

  // Awal & akhir bulan ini
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  return sessions.filter((s) => {
    // Sesi yang sedang BERJALAN selalu relevan ditampilkan di semua filter
    if (s.status === 'BERJALAN') return true;

    const rawDate = s.scheduledAt?.toDate
      ? s.scheduledAt.toDate()
      : s.createdAt?.toDate
      ? s.createdAt.toDate()
      : null;

    if (!rawDate) {
      return filter !== 'HARI_INI';
    }

    if (filter === 'HARI_INI') {
      return rawDate >= startOfToday && rawDate <= endOfToday;
    }
    if (filter === 'MINGGU_INI') {
      return rawDate >= startOfWeek && rawDate <= endOfWeek;
    }
    return rawDate >= startOfMonth && rawDate <= endOfMonth;
  });
}

/**
 * Real-time listener riwayat kegiatan laboratorium (labActivities)
 */
export function listenLabActivities(
  onUpdate: (activities: LabActivityHistory[]) => void,
  onError?: (err: any) => void
): () => void {
  const q = query(
    collection(db, 'labActivities'),
    orderBy('timestamp', 'desc'),
    limit(40)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: LabActivityHistory[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          labId: data.labId || '',
          labName: data.labName || '',
          action: data.action || 'CREATE_LAB',
          description: data.description || '',
          actorName: data.actorName || 'Aslab',
          actorRole: data.actorRole || 'aslab',
          timestamp: data.timestamp || Timestamp.now(),
        };
      });
      onUpdate(items);
    },
    (err) => {
      console.error('Error listenLabActivities:', err);
      onError?.(err);
    }
  );
}

/**
 * Real-time listener ringkasan keuangan denda berstatus PAID (integrasi Dev 3)
 */
export function listenPaidFinesSummary(
  onUpdate: (summary: PaidFinesSummary) => void,
  onError?: (err: any) => void
): () => void {
  const q = query(collection(db, 'fines'), where('status', '==', 'PAID'));

  return onSnapshot(
    q,
    (snapshot) => {
      let totalPaidAmount = 0;
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const amount = Number(data.fineAmount ?? data.amount) || 0;
        totalPaidAmount += amount;
      });
      onUpdate({
        totalPaidAmount,
        paidCount: snapshot.size,
      });
    },
    (err) => {
      console.warn('listenPaidFinesSummary warning:', err);
      onUpdate({ totalPaidAmount: 0, paidCount: 0 });
      onError?.(err);
    }
  );
}

/**
 * Real-time listener daftar UID akun praktikan yang terdaftar di koleksi `users`
 */
export function listenRegisteredStudentIds(
  onUpdate: (studentIds: string[]) => void,
  onError?: (err: any) => void
): () => void {
  return onSnapshot(
    collection(db, 'users'),
    (snapshot) => {
      const ids: string[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const roles = Array.isArray(data.roles) ? data.roles : [];
        if (data.role === 'praktikan' || roles.includes('praktikan')) {
          ids.push(d.id);
        }
      });
      onUpdate(ids);
    },
    (err) => {
      console.warn('listenRegisteredStudentIds warning:', err);
      onUpdate([]);
      onError?.(err);
    }
  );
}
