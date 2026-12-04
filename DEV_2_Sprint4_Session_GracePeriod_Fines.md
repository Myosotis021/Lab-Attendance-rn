# Panduan Tugas Pengembang (Developer 2)
## Modul: Pengelolaan Sesi Asprak, Logika Grace Period & Mesin Tagihan Denda
**Sprint 4: Session Control, Grace Period Lateness & Fine Management**

---

### 1. Informasi Fitur & Berkas

- **Penanggung Jawab:** Developer 2
- **Kebutuhan Sprint 4 yang Dicakup:**
  - **Poin 3:** Pengelolaan Sesi oleh Asprak (daftar kelas/sesi yang menjadi tanggung jawabnya, buka sesi, pantau presensi real-time, tutup sesi, batasan hak akses tanpa mengubah konfigurasi lab).
  - **Poin 4:** Perhitungan Keterlambatan dan Pengelolaan Denda (mekanisme *grace period*, nominal tetap per kejadian keterlambatan, satu kejadian satu tagihan, integrasi excused absence bebas denda, status kehadiran tidak berubah setelah bayar).
- **Target Branch:** `feat/sprint4-session-grace-period-fines`
- **Target Platform:** Android (React Native / Expo)
- **Bergantung pada:** `src/types/models.ts`, `src/services/sessionService.ts`, `src/services/attendanceService.ts`, `src/services/leaveService.ts`

#### Berkas Baru yang Dibuat:
- `src/services/fineService.ts` — Logika perhitungan denda, pembuatan tagihan keterlambatan, dan pencarian tagihan
- `src/screens/StudentFineListScreen.tsx` — Halaman daftar tagihan denda praktikan dan rincian nominalnya
- `src/components/FineSummaryCard.tsx` — Kartu status denda dan informasi grace period pada layar presensi
- `src/components/GracePeriodConfigModal.tsx` — Modal konfigurasi durasi toleransi keterlambatan pada sesi
- `src/app/student-fines.tsx` — Route Expo Router untuk Halaman Daftar Denda Mahasiswa

#### Berkas yang Dimodifikasi:
- `src/types/models.ts` — Menambahkan tipe `FineBill`, `AttendanceStatusExtended`, field `gracePeriodMinutes`, `fineAmount`
- `src/screens/AssistantSessionScreen.tsx` — Penyesuaian hak akses asprak (buka/tutup sesi, pantau presensi real-time)
- `src/screens/AttendanceScreen.tsx` — Menampilkan status keterlambatan & tagihan denda jika presensi melewati grace period
- `src/services/attendanceService.ts` — Validasi waktu presensi terhadap waktu mulai + toleransi, trigger pembuatan denda
- `src/services/sessionService.ts` — Filter sesi hanya untuk asprak yang ditugaskan (assigned asprak)
- `src/app/_layout.tsx` — Daftarkan route `student-fines`

---

### 2. Spesifikasi Model & Tipe Data (`src/types/models.ts`)

Tambahkan definisi tipe data berikut pada `src/types/models.ts`:

```typescript
// 1. Ekstensi Status Presensi
export type AttendancePunctuality = 'TEPAT_WAKTU' | 'TERLAMBAT' | 'IZIN_RESMI';

// 2. Definisi Dokumen Tagihan Denda (Koleksi: fines/{fineId})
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
  status: 'UNPAID' | 'PENDING' | 'PAID' | 'EXCUSED';
  createdAt: any;              // Firestore Timestamp
  paidAt?: any;
  paymentMethod?: string;
  paymentTransactionId?: string;
}

// 3. Tambahan pada SessionItem
// gracePeriodMinutes: durasi toleransi dalam menit (default 15)
// fixedFineAmount: tarif denda per keterlambatan (default Rp 10.000)
```

---

### 3. Rincian Fitur yang Harus Diimplementasikan

#### 3.1 Pengelolaan Sesi oleh Asprak (Poin 3)
1. **Scope & Batasan Hak Akses:**
   - Asprak hanya dapat melihat dan mengelola kelas dan jadwal yang **menjadi tanggung jawabnya** (sesuai ID asprak yang login).
   - Asprak **TIDAK** memiliki tombol/fitur untuk mengubah konfigurasi lab atau memindahkan mahasiswa (kewenangan ini milik Aslab).
2. **Siklus Hidup Sesi Real-Time:**
   - **Buka Sesi:** Mengubah status dari `BELUM_DIBUKA` ke `BERJALAN` dan mencatat `actualStartTime`. Praktikan langsung dapat melihat sesi terbuka secara real-time.
   - **Tutup Sesi:** Mengubah status ke `SELESAI`. QR Code dan presensi langsung terkunci.
   - **Pemantauan Presensi:** Daftar mahasiswa hadir/terlambat ter-update otomatis (*onSnapshot*).

#### 3.2 Perhitungan Keterlambatan & Grace Period (Poin 4)
1. **Mekanisme Grace Period:**
   - Misal: Sesi mulai jam `08:00 WIB`, toleransi `15 menit` -> Batas toleransi = `08:15 WIB`.
   - Praktikan presensi jam `08:14 WIB` -> **TEPAT WAKTU** (bebas denda).
   - Praktikan presensi jam `08:16 WIB` -> **TERLAMBAT** (kena denda).
2. **Pembuatan Tagihan Denda Otomatis (Idempotent):**
   - Ketika presensi terdeteksi TERLAMBAT, fungsi di `src/services/fineService.ts` membuat 1 record di koleksi `fines`.
   - **Aturan Ketat:** Satu kejadian keterlambatan hanya boleh menghasilkan tepat **satu tagihan denda**. Cek `where('attendanceId', '==', attendanceId)` sebelum membuat dokumen baru untuk mencegah tagihan ganda.
3. **Pengecualian Izin (Excused Absence):**
   - Jika praktikan memiliki izin yang disetujui oleh Asprak/Aslab:
     - Catatan kehadiran dicatat sebagai **tidak hadir dengan izin (excused absence)**.
     - Praktikan **dibebaskan dari denda keterlambatan** (tidak dibuatkan tagihan denda).
     - Keputusan izin **TIDAK BOLEH** mengubah catatan kehadiran menjadi hadir.
4. **Ketentuan Pasca Pembayaran:**
   - Pembayaran denda nantinya (oleh Dev 3) hanya mengubah status tagihan menjadi `PAID`.
   - Pembayaran denda **TIDAK MENGUBAH** status kehadiran praktikan (status tetap tercatat TERLAMBAT dalam arsip akademik).

#### 3.3 Halaman Daftar Tagihan Denda Praktikan
1. Menampilkan tagihan aktif (`UNPAID` / `PENDING`) dan riwayat tagihan lunas (`PAID`).
2. Menampilkan rincian: Nama Mata Kuliah, Tanggal Sesi, Menit Keterlambatan, dan Nominal Denda (Rp 10.000).
3. Tombol **"Bayar Sekarang"** yang akan memanggil alur Payment Gateway (disiapkan untuk dihubungkan dengan modul Developer 3).

---

### 4. Checklist Pengujian Developer 2
- [ ] Asprak hanya dapat melihat dan membuka sesi yang ditugaskan kepadanya.
- [ ] Presensi di dalam masa toleransi (*grace period*) tidak menghasilkan tagihan denda.
- [ ] Presensi setelah batas toleransi menghasilkan status TERLAMBAT dan tepat 1 tagihan denda di Firestore.
- [ ] Mahasiswa dengan izin yang disetujui (*excused*) tidak dikenakan tagihan denda.
- [ ] Tagihan denda muncul di halaman `StudentFineListScreen` dengan detail nominal yang benar.
- [ ] Jalankan `npx tsc --noEmit` dan `npx eslint .` dengan 0 error sebelum membuat Pull Request.
