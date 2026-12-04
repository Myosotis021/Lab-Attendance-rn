# Panduan Tugas Pengembang (Developer 1)
## Modul: Role Aslab, Manajemen Laboratorium, Bulk Insert & Dashboard Keberlangsungan Lab
**Sprint 4: Lab Management, Bulk Distribution & Lab Sustainability Dashboard**

---

### 1. Informasi Fitur & Berkas

- **Penanggung Jawab:** Developer 1
- **Kebutuhan Sprint 4 yang Dicakup:**
  - **Poin 1:** Manajemen Laboratorium oleh Aslab (Role Baru `aslab`, CRUD lab, Bulk/Single insert lab, praktikan, asprak, template download, pemindahan praktikan antar lab, radius, dan batas waktu).
  - **Poin 2:** Dashboard Keberlangsungan Laboratorium (Statistik jumlah lab/praktikan, status kegiatan, jadwal ongoing/upcoming, riwayat kegiatan, dan filter waktu hari/minggu/bulan).
- **Target Branch:** `feat/sprint4-aslab-lab-management`
- **Target Platform:** Android (React Native / Expo)
- **Bergantung pada:** `src/types/models.ts`, `src/services/firebase.ts`, `src/context/AuthContext.tsx`, `src/services/labLocationService.ts`, `src/services/sessionService.ts`

#### Berkas Baru yang Dibuat:
- `src/screens/AslabDashboardScreen.tsx` — Dashboard utama Aslab memantau seluruh laboratorium
- `src/screens/ManageLabsScreen.tsx` — Layar daftar dan konfigurasi detail laboratorium
- `src/screens/BulkInsertScreen.tsx` — Layar bulk insert fleksibel dengan ScrollView preview dan opsi edit
- `src/screens/MoveStudentLabModal.tsx` / `src/components/MoveStudentLabModal.tsx` — Modal pemindahan praktikan antar lab
- `src/components/BulkDataPreviewList.tsx` — Komponen list preview per-baris (accept/deny/edit baris kosong)
- `src/components/LabFormModal.tsx` — Form tambah/edit data lab, radius, dan koordinat
- `src/services/bulkInsertService.ts` — Parser CSV/JSON, validasi template, dan batch Firestore insert
- `src/services/aslabDashboardService.ts` — Agregasi statistik lab, praktikan, dan riwayat kegiatan
- `src/utils/templateDownloader.ts` — Generator & downloader template CSV untuk Lab, Praktikan, dan Asprak
- `src/app/aslab-dashboard.tsx` — Route Expo Router untuk Dashboard Aslab
- `src/app/manage-labs.tsx` — Route Expo Router untuk Kelola Lab
- `src/app/bulk-insert.tsx` — Route Expo Router untuk Bulk Insert Data

#### Berkas yang Dimodifikasi:
- `src/types/models.ts` — Menambahkan role `'aslab'`, ekstensi `LabLocation`, interface `BulkInsertItem`, `LabActivityHistory`
- `src/context/AuthContext.tsx` — Mendukung role `aslab` pada session dan profile
- `src/components/UserHeader.tsx` & `src/components/HamburgerMenu.tsx` — Navigasi dan badge untuk role Aslab
- `src/app/_layout.tsx` — Pendaftaran route baru di Stack Expo Router

---

### 2. Spesifikasi Model & Tipe Data (`src/types/models.ts`)

Tambahkan definisi tipe data berikut pada `src/types/models.ts`:

```typescript
// 1. Perluasan Role Pengguna (tambahkan 'aslab')
export type Role = 'aslab' | 'asisten' | 'praktikan';
export type RoleType = Role;

// 2. Perluasan LabLocation dengan batasan keterlambatan & mata kuliah
export interface LabLocationExtended extends LabLocation {
  courseId?: string;               // Mata kuliah yang dinaungi
  courseTitle?: string;
  maxLateToleranceMinutes: number; // default: 15 menit (konfigurasi per lab)
  assignedAsprakIds?: string[];    // ID asprak yang bertugas di lab ini
  assignedStudentIds?: string[];   // ID praktikan yang terdaftar di lab ini
  status?: 'AKTIF' | 'NONAKTIF' | 'SEDANG_PRAKTIKUM';
}

// 3. Tipe Modul Bulk Insert (Dipisah 3 jenis, tidak digabung)
export type BulkInsertType = 'LAB' | 'PRAKTIKAN' | 'ASPRAK';

export interface BulkParsedRow {
  id: string;
  isValid: boolean;
  isAccepted: boolean;
  errors: string[];
  data: Record<string, any>;
}

// 4. Riwayat Kegiatan Laboratorium untuk Dashboard
export interface LabActivityHistory {
  id: string;
  labId: string;
  labName: string;
  action: 'CREATE_LAB' | 'MOVE_STUDENT' | 'SESSION_START' | 'SESSION_END' | 'BULK_IMPORT';
  description: string;
  actorName: string;
  actorRole: Role;
  timestamp: any;
}
```

---

### 3. Rincian Fitur yang Harus Diimplementasikan

#### 3.1 Manajemen Laboratorium oleh Aslab
1. **Pemisahan Kewenangan Role:**
   - Role `aslab` adalah penanggung jawab mata kuliah & alokasi lab.
   - Hanya `aslab` yang memiliki akses ke menu *Kelola Lab*, *Bulk Insert*, dan *Pindah Praktikan*. Asprak biasa tidak memiliki hak ini.
2. **Form Single & Bulk Insert Lab:**
   - Single insert: Tambah 1 lab lengkap dengan nama, gedung, latitude, longitude, radius validasi (default 100m), dan toleransi waktu keterlambatan.
   - Bulk insert lab: Mengunggah data CSV/JSON beberapa laboratorium sekaligus untuk suatu mata kuliah.
3. **Downloadable Template File:**
   - Sediakan tombol unduh/salin template terpisah:
     - `template_laboratorium.csv` (Kolom: `nama_lab,gedung,latitude,longitude,radius_meter,toleransi_terlambat_menit`)
     - `template_praktikan.csv` (Kolom: `nim,nama,email,lab_id`)
     - `template_asprak.csv` (Kolom: `nip_nim,nama,email,lab_id`)
4. **List Preview Data Fleksibel (ScrollView):**
   - Setelah file dipilih/di-parse, tampilkan setiap baris dalam ScrollView interaktif.
   - Aslab dapat:
     - Menekan tombol **Accept** atau **Deny** per baris.
     - Mengedit data yang typo atau mengisi kolom yang kosong langsung di UI sebelum disimpan.
     - Menekan tombol **"Simpan Semua yang Valid"**.
5. **Pemindahan Praktikan & Aslab antar Lab:**
   - Modal/layar untuk memilih praktikan dan memindahkannya dari Lab A ke Lab B.
   - Tidak perlu memindahkan jadwal sesi praktikum; cukup update `assignedStudentIds` / field lab pada praktikan.

#### 3.2 Dashboard Keberlangsungan Laboratorium
1. **Kartu Metrik Utama:**
   - Total Lab yang dikelola.
   - Total Praktikan terdaftar.
   - Status Lab real-time (berapa yang sedang berlangsung praktikum, berapa yang kosong/siap).
2. **Filter Waktu Interaktif:**
   - Tab Filter: **Hari Ini**, **Minggu Ini**, **Bulan Ini**.
   - Menampilkan sesi yang sedang berlangsung dan jadwal sesi mendatang sesuai filter.
3. **Riwayat Kegiatan Laboratorium:**
   - Timeline log aktivitas: pembukaan sesi, penutupan sesi, perpindahan mahasiswa, dan impor data.
4. **Widget Ringkasan Keuangan Denda (Integrasi dengan Dev 3):**
   - Menampilkan total akumulasi denda yang terkumpul berdasarkan data transaksi pembayaran yang statusnya `PAID`.

---

### 4. Checklist Pengujian Developer 1
- [ ] Role `aslab` dapat login dan diarahkan ke Dashboard Aslab.
- [ ] Fitur tambah, edit, dan hapus laboratorium berjalan dan tersimpan di Firestore.
- [ ] Download/copy 3 file template terpisah (Lab, Praktikan, Asprak) berfungsi.
- [ ] Bulk import berhasil menampilkan ScrollView preview dengan aksi accept/deny/edit per baris.
- [ ] Perpindahan praktikan antar lab terverifikasi di database tanpa mengacaukan jadwal sesi.
- [ ] Filter Hari/Minggu/Bulan pada Dashboard mengubah data ringkasan secara reaktif.
- [ ] Jalankan `npx tsc --noEmit` dan `npx eslint .` dengan 0 error sebelum membuat Pull Request.
