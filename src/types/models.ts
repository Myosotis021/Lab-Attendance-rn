import { Timestamp } from 'firebase/firestore';

export type Role = 'aslab' | 'asisten' | 'praktikan';
export type RoleType = Role;
export type SessionStatus = 'BELUM_DIBUKA' | 'BERJALAN' | 'SELESAI';
/** 'OFFLINE' = presensi berbasis lokasi GPS, 'ONLINE' = presensi via QR code */
export type SessionType = 'OFFLINE' | 'ONLINE';
export type AttendanceStatus = 'Hadir' | 'Izin' | 'Sakit';
export type LeaveStatus = 'MENUNGGU' | 'DITERIMA' | 'DITOLAK';
export type SentimentLabel = 'negatif' | 'netral' | 'positif';

/** Pilihan lab yang tersedia di picker asprak */
export interface PredefinedLab {
  id: string;
  name: string;
  building: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  description?: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  email?: string;
  role: RoleType;
  roles: Role[];
  nim?: string | null;
  identifier?: string;
  classId?: string;
  labId?: string;
  createdAt?: Timestamp;
}

export interface ClassItem {
  id: string;
  courseTitle: string;
  classGroup: string;
  roomName: string;
  participantIds: string[];
  createdBy: string;
  createdAt: Timestamp;
}

export interface SessionItem {
  id: string;
  classId: string;
  courseTitle: string;
  moduleName: string;
  classGroup: string;
  /** 'Lab B & C' | 'Lab D' | 'Lab AP' | 'Online' | custom */
  roomName: string;
  timeSlot: string;
  scheduledAt?: Timestamp;
  scheduledEndAt?: Timestamp;
  status: SessionStatus;
  /** 'OFFLINE' (default, berbasis lokasi) atau 'ONLINE' (berbasis QR code) */
  sessionType?: SessionType;
  /**
   * Token QR yang di-generate asprak saat sesi Online dibuka.
   * Praktikan scan QR ini untuk presensi.
   */
  qrToken?: string;
  /**
   * Koordinat asprak saat membuka sesi (untuk OFFLINE tanpa lab terdaftar).
   * Jika lab terdaftar, gunakan koordinat lab. PM rule: radius 150 m.
   */
  assistantLat?: number;
  assistantLng?: number;
  participantIds: string[];
  createdBy: string;
  createdAt: Timestamp;
  usesDateTimePicker?: boolean;
  gracePeriodMinutes?: number;
  fixedFineAmount?: number;
}

export interface SessionDoc {
  id: string;
  classId: string;
  courseTitle: string;
  moduleName: string;
  roomName: string;
  timeSlot: string;
  scheduledAt?: Timestamp;
  scheduledEndAt?: Timestamp;
  status: SessionStatus;
  sessionType?: SessionType;
  qrToken?: string;
  assistantLat?: number;
  assistantLng?: number;
  participantIds?: string[];
  openedAt?: any;
  closedAt?: any;
  usesDateTimePicker?: boolean;
}

export interface SentimentResult {
  label: SentimentLabel | null;
  status: 'predicted' | 'unknown_vocabulary' | 'empty_input' | 'error';
  experimental: boolean;
}

// Disimpan pada AttendanceRecord (extend existing)
export interface LocationSnapshot {
  latitude: number;
  longitude: number;
  accuracy: number | null; // meter
  distanceToLab: number;   // jarak ke pusat lab dalam meter
  withinRadius: boolean;
}

// Dokumen: attendance/{sessionId}_{uid}
export interface AttendanceRecord {
  id: string;
  sessionId: string;
  classId: string;
  uid: string;
  studentName: string;
  studentNim: string;
  status: AttendanceStatus;
  notes: string;
  createdAt: Timestamp;
  timestamp?: string;
  locationSnapshot?: LocationSnapshot;
  punctuality?: AttendancePunctuality;
  latenessMinutes?: number;
}

// Dokumen: leaveRequests/{sessionId}_{uid}
export interface LeaveRequest {
  id: string;
  sessionId: string;
  classId: string;
  uid: string;
  studentName: string;
  studentNim: string;
  courseTitle: string;
  moduleName: string;
  reason: string;
  sentiment: SentimentResult;
  status: LeaveStatus;
  decidedBy: string | null;
  decidedAt: Timestamp | null;
  assistantNote: string;
  createdAt: Timestamp;
}

export interface FcmTokenDoc {
  uid: string;
  token: string;
  platform: 'android' | 'ios';
  updatedAt: any;
}

// Dokumen: labLocations/{labId}
export interface LabLocation {
  id: string;
  name: string;        // "Lab Komputer 1"
  building: string;    // "Gedung Informatika Lt.2"
  latitude: number;    // koordinat WGS-84
  longitude: number;
  radiusMeters: number; // radius presensi — default 150m (PM Sprint 3)
  description?: string;
  createdBy: string;
  updatedAt: any;      // Firestore Timestamp
}

// Digunakan pada MapScreen untuk info aktivitas lab
export interface LabScheduleInfo {
  labId: string;
  currentSession: SessionItem | null; // sesi BERJALAN saat ini
  nextSession: SessionItem | null;    // sesi BELUM_DIBUKA terdekat
}

// Perluasan LabLocation dengan batasan keterlambatan & mata kuliah (Sprint 4 - Aslab)
export type LabStatus = 'AKTIF' | 'NONAKTIF' | 'SEDANG_PRAKTIKUM';

export interface LabLocationExtended extends LabLocation {
  courseId?: string;
  courseTitle?: string;
  maxLateToleranceMinutes: number; // default: 15 menit
  assignedAsprakIds?: string[];
  assignedStudentIds?: string[];
  status?: LabStatus;
}

// Tipe Modul Bulk Insert (Dipisah 3 jenis, tidak digabung)
export type BulkInsertType = 'LAB' | 'PRAKTIKAN' | 'ASPRAK';

export interface BulkParsedRow {
  id: string;
  isValid: boolean;
  isAccepted: boolean;
  errors: string[];
  data: Record<string, any>;
}

// Riwayat Kegiatan Laboratorium untuk Dashboard Aslab
export type LabActivityAction =
  | 'CREATE_LAB'
  | 'MOVE_STUDENT'
  | 'SESSION_START'
  | 'SESSION_END'
  | 'BULK_IMPORT';

export interface LabActivityHistory {
  id: string;
  labId: string;
  labName: string;
  action: LabActivityAction;
  description: string;
  actorName: string;
  actorRole: Role;
  timestamp: any;
// ============================================================================
// Sprint 4 (Dev 2): Grace Period, Punctuality & Fine Management
// ============================================================================

export type AttendancePunctuality = 'TEPAT_WAKTU' | 'TERLAMBAT' | 'IZIN_RESMI';
export type AttendanceStatusExtended = AttendancePunctuality;
export type FineStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'EXCUSED';

// Dokumen: fines/{fineId}
export interface FineBill {
  id: string;
  studentId: string;
  studentName: string;
  studentNim: string;
  sessionId: string;
  sessionTitle: string;
  courseTitle: string;
  attendanceId: string;
  attendanceTime: string;      // ISO String waktu submit presensi
  sessionStartTime: string;    // ISO String waktu mulai sesi
  gracePeriodMinutes: number;  // Durasi toleransi yang berlaku saat itu
  latenessMinutes: number;     // Selisih menit keterlambatan
  fineAmount: number;          // Nominal tetap (misal: 10000)
  status: FineStatus;
  createdAt: any;              // Firestore Timestamp
  paidAt?: any;
  paymentMethod?: string;
  paymentTransactionId?: string;
}
