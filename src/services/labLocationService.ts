import {
  collection,
  doc,
  addDoc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  LabLocation,
  LabLocationExtended,
  LabStatus,
  Role,
  UserProfile,
} from '../types/models';
import {
  PREDEFINED_LABS,
  DEFAULT_ATTENDANCE_RADIUS_METERS,
} from '../data/labLocations';

const LABS_COLLECTION = 'labLocations';

/**
 * Mendapatkan semua lokasi laboratorium dari Firestore (sekali fetch)
 */
export async function getAllLabLocations(): Promise<LabLocation[]> {
  const querySnapshot = await getDocs(collection(db, LABS_COLLECTION));
  return querySnapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    return {
      id: docSnap.id,
      name: data.name || '',
      building: data.building || '',
      latitude: Number(data.latitude) || 0,
      longitude: Number(data.longitude) || 0,
      radiusMeters: Number(data.radiusMeters) || DEFAULT_ATTENDANCE_RADIUS_METERS,
      description: data.description || '',
      createdBy: data.createdBy || '',
      updatedAt: data.updatedAt || null,
    };
  });
}

/**
 * Mendapatkan satu data laboratorium berdasarkan ID
 */
export async function getLabLocationById(
  labId: string
): Promise<LabLocation | null> {
  const docRef = doc(db, LABS_COLLECTION, labId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    return null;
  }
  const data = snap.data();
  return {
    id: snap.id,
    name: data.name || '',
    building: data.building || '',
    latitude: Number(data.latitude) || 0,
    longitude: Number(data.longitude) || 0,
    radiusMeters: Number(data.radiusMeters) || DEFAULT_ATTENDANCE_RADIUS_METERS,
    description: data.description || '',
    createdBy: data.createdBy || '',
    updatedAt: data.updatedAt || null,
  };
}

/**
 * Real-time listener untuk semua lokasi laboratorium
 */
export function listenLabLocations(
  onUpdate: (labs: LabLocation[]) => void,
  onError?: (err: any) => void
): () => void {
  const collRef = collection(db, LABS_COLLECTION);
  return onSnapshot(
    collRef,
    (snapshot) => {
      const labs: LabLocation[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          name: data.name || '',
          building: data.building || '',
          latitude: Number(data.latitude) || 0,
          longitude: Number(data.longitude) || 0,
          radiusMeters: Number(data.radiusMeters) || DEFAULT_ATTENDANCE_RADIUS_METERS,
          description: data.description || '',
          createdBy: data.createdBy || '',
          updatedAt: data.updatedAt || null,
        };
      });

      // Urutkan berdasarkan nama
      labs.sort((a, b) => a.name.localeCompare(b.name));
      onUpdate(labs);
    },
    (err) => {
      console.error('Error listenLabLocations:', err);
      onError?.(err);
    }
  );
}

/**
 * Asisten: update koordinat, radius, dan deskripsi laboratorium
 */
export async function updateLabLocation(
  labId: string,
  data: {
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
    description?: string;
    name?: string;
    building?: string;
  }
): Promise<void> {
  const labRef = doc(db, LABS_COLLECTION, labId);
  const snap = await getDoc(labRef);

  const payload: any = {
    updatedAt: serverTimestamp(),
  };

  if (typeof data.latitude === 'number') payload.latitude = data.latitude;
  if (typeof data.longitude === 'number') payload.longitude = data.longitude;
  if (typeof data.radiusMeters === 'number')
    payload.radiusMeters = data.radiusMeters;
  if (data.description !== undefined) payload.description = data.description;
  if (data.name) payload.name = data.name;
  if (data.building) payload.building = data.building;

  if (snap.exists()) {
    await updateDoc(labRef, payload);
  } else {
    // Jika belum ada dokumen, buat baru dengan data resmi jika cocok
    const seed = PREDEFINED_LABS.find((s) => s.id === labId);
    await setDoc(labRef, {
      id: labId,
      name: data.name || seed?.name || labId,
      building: data.building || seed?.building || '',
      latitude: data.latitude ?? seed?.latitude ?? 0,
      longitude: data.longitude ?? seed?.longitude ?? 0,
      radiusMeters:
        data.radiusMeters ??
        seed?.radiusMeters ??
        DEFAULT_ATTENDANCE_RADIUS_METERS,
      description: data.description ?? seed?.description ?? '',
      createdBy: 'asisten',
      updatedAt: serverTimestamp(),
    });
  }
}

/**
 * Helper: Memastikan 4 lab resmi (Lab B, Lab C, Lab D, Lab AP) tersedia & sinkron di Firestore
 * dengan koordinat resmi & radius 100m.
 */
export async function seedLabLocationsIfEmpty(): Promise<void> {
  try {
    const existing = await getAllLabLocations();
    const existingMap = new Map(existing.map((l) => [l.id, l]));
    for (const item of PREDEFINED_LABS) {
      const current = existingMap.get(item.id);
      const needsSync =
        !current ||
        current.latitude !== item.latitude ||
        current.longitude !== item.longitude ||
        current.radiusMeters !== item.radiusMeters;

      if (needsSync) {
        const labRef = doc(db, LABS_COLLECTION, item.id);
        await setDoc(labRef, {
          name: item.name,
          building: item.building,
          latitude: item.latitude,
          longitude: item.longitude,
          radiusMeters: item.radiusMeters,
          description: item.description,
          createdBy: current?.createdBy || 'system_seed',
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    console.warn('seedLabLocationsIfEmpty skipped or failed:', err);
  }
}

function mapDocToExtendedLab(id: string, data: Record<string, any>): LabLocationExtended {
  return {
    id,
    name: data.name || '',
    building: data.building || '',
    latitude: Number(data.latitude) || 0,
    longitude: Number(data.longitude) || 0,
    radiusMeters: Number(data.radiusMeters) || DEFAULT_ATTENDANCE_RADIUS_METERS,
    description: data.description || '',
    createdBy: data.createdBy || '',
    updatedAt: data.updatedAt || null,
    courseId: data.courseId || undefined,
    courseTitle: data.courseTitle || '',
    maxLateToleranceMinutes:
      typeof data.maxLateToleranceMinutes === 'number'
        ? data.maxLateToleranceMinutes
        : 15,
    assignedAsprakIds: Array.isArray(data.assignedAsprakIds)
      ? data.assignedAsprakIds
      : [],
    assignedStudentIds: Array.isArray(data.assignedStudentIds)
      ? data.assignedStudentIds
      : [],
    status: (data.status as LabStatus) || 'AKTIF',
  };
}

/**
 * Real-time listener untuk semua laboratorium beserta metadata Aslab
 */
export function listenLabsExtended(
  onUpdate: (labs: LabLocationExtended[]) => void,
  onError?: (err: any) => void
): () => void {
  const collRef = collection(db, LABS_COLLECTION);
  return onSnapshot(
    collRef,
    (snapshot) => {
      const labs = snapshot.docs.map((d) => mapDocToExtendedLab(d.id, d.data()));
      labs.sort((a, b) => a.name.localeCompare(b.name));
      onUpdate(labs);
    },
    (err) => {
      console.error('Error listenLabsExtended:', err);
      onError?.(err);
    }
  );
}

/**
 * Aslab: membuat data laboratorium baru dan mencatat riwayat aktivitas
 */
export async function createLab(
  data: {
    name: string;
    building: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    maxLateToleranceMinutes: number;
    courseTitle?: string;
    description?: string;
    status?: LabStatus;
  },
  actorName: string,
  actorRole: Role = 'aslab'
): Promise<string> {
  const slug = data.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const labId = slug ? `${slug}-${Date.now().toString(36)}` : `lab-${Date.now().toString(36)}`;
  const labRef = doc(db, LABS_COLLECTION, labId);

  await setDoc(labRef, {
    id: labId,
    name: data.name.trim(),
    building: data.building.trim(),
    latitude: data.latitude,
    longitude: data.longitude,
    radiusMeters: data.radiusMeters || DEFAULT_ATTENDANCE_RADIUS_METERS,
    maxLateToleranceMinutes:
      typeof data.maxLateToleranceMinutes === 'number'
        ? data.maxLateToleranceMinutes
        : 15,
    courseTitle: data.courseTitle?.trim() || '',
    description: data.description?.trim() || '',
    status: data.status || 'AKTIF',
    assignedAsprakIds: [],
    assignedStudentIds: [],
    createdBy: actorName,
    updatedAt: serverTimestamp(),
  });

  try {
    await addDoc(collection(db, 'labActivities'), {
      labId,
      labName: data.name.trim(),
      action: 'CREATE_LAB',
      description: `Laboratorium baru "${data.name.trim()}" (${data.building.trim()}) ditambahkan`,
      actorName,
      actorRole,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Gagal mencatat aktivitas CREATE_LAB:', err);
  }

  return labId;
}

/**
 * Aslab: memperbarui konfigurasi laboratorium
 */
export async function updateLab(
  labId: string,
  data: {
    name?: string;
    building?: string;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
    maxLateToleranceMinutes?: number;
    courseTitle?: string;
    description?: string;
    status?: LabStatus;
  }
): Promise<void> {
  const labRef = doc(db, LABS_COLLECTION, labId);
  const payload: Record<string, any> = {
    updatedAt: serverTimestamp(),
  };

  if (data.name !== undefined) payload.name = data.name.trim();
  if (data.building !== undefined) payload.building = data.building.trim();
  if (typeof data.latitude === 'number') payload.latitude = data.latitude;
  if (typeof data.longitude === 'number') payload.longitude = data.longitude;
  if (typeof data.radiusMeters === 'number') payload.radiusMeters = data.radiusMeters;
  if (typeof data.maxLateToleranceMinutes === 'number') {
    payload.maxLateToleranceMinutes = data.maxLateToleranceMinutes;
  }
  if (data.courseTitle !== undefined) payload.courseTitle = data.courseTitle.trim();
  if (data.description !== undefined) payload.description = data.description.trim();
  if (data.status !== undefined) payload.status = data.status;

  await updateDoc(labRef, payload);
}

/**
 * Aslab: menghapus laboratorium
 */
export async function deleteLab(labId: string): Promise<void> {
  await deleteDoc(doc(db, LABS_COLLECTION, labId));
}

/**
 * Mengambil daftar pengguna dari Firestore untuk keperluan pemindahan praktikan/asprak antar lab
 */
export async function getAllUsersForLabAssignment(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs.map((d) => {
      const data = d.data();
      const roles: Role[] =
        Array.isArray(data.roles) && data.roles.length > 0
          ? (data.roles as Role[])
          : [data.role as Role];
      return {
        uid: d.id,
        name: data.name || '',
        email: data.email || '',
        role: (data.role as Role) || 'praktikan',
        roles,
        nim: data.nim ?? null,
        identifier: data.identifier,
        labId: data.labId || undefined,
      };
    });
  } catch (err) {
    console.warn('Gagal mengambil daftar users:', err);
    return [];
  }
}

/**
 * Aslab: memindahkan praktikan atau asprak dari Lab A ke Lab B tanpa mengubah jadwal sesi
 */
export async function moveMemberBetweenLabs(params: {
  memberId: string;
  memberName: string;
  memberType: 'PRAKTIKAN' | 'ASPRAK';
  fromLabId?: string | null;
  toLabId: string;
  toLabName: string;
  fromLabName?: string;
  actorName: string;
  actorRole?: Role;
}): Promise<void> {
  const {
    memberId,
    memberName,
    memberType,
    fromLabId,
    toLabId,
    toLabName,
    fromLabName,
    actorName,
    actorRole = 'aslab',
  } = params;

  if (fromLabId && fromLabId === toLabId) {
    throw new Error('Laboratorium tujuan harus berbeda dari laboratorium asal.');
  }

  const fieldName =
    memberType === 'PRAKTIKAN' ? 'assignedStudentIds' : 'assignedAsprakIds';

  const batch = writeBatch(db);

  if (fromLabId) {
    batch.update(doc(db, LABS_COLLECTION, fromLabId), {
      [fieldName]: arrayRemove(memberId),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, LABS_COLLECTION, toLabId), {
    [fieldName]: arrayUnion(memberId),
    updatedAt: serverTimestamp(),
  });

  // Update labId pada dokumen users/{uid} jika dokumennya ada
  const userRef = doc(db, 'users', memberId);
  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    batch.update(userRef, { labId: toLabId });
  }

  await batch.commit();

  const labelRole = memberType === 'PRAKTIKAN' ? 'Praktikan' : 'Asprak';
  const desc = fromLabName
    ? `${labelRole} ${memberName} dipindahkan dari ${fromLabName} ke ${toLabName}`
    : `${labelRole} ${memberName} ditugaskan ke ${toLabName}`;

  try {
    await addDoc(collection(db, 'labActivities'), {
      labId: toLabId,
      labName: toLabName,
      action: 'MOVE_STUDENT',
      description: desc,
      actorName,
      actorRole,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Gagal mencatat aktivitas MOVE_STUDENT:', err);
  }
}
