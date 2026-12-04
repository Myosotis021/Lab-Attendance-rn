# Sprint 4 — Pembagian Tugas Pengembang (Project Manager Overview)

> **Proyek:** Lab Attendance React Native  
> **Sprint:** 4 — Manajemen Laboratorium Aslab, Pengelolaan Sesi Asprak, Grace Period & Denda, Payment Gateway Midtrans Sandbox, dan Notifikasi Pembayaran  
> **Role PM:** Rizky Saefirdaus  
> **Branch Base:** `main` (hasil stabilisasi Sprint 3)

---

## Matriks Pembagian Tugas Pengembang

| Pengembang | Role Teknis | Fokus Modul | Target Branch | Panduan Lengkap |
|---|---|---|---|---|
| **Developer 1** | *Lead Aslab & Management* | Role Baru Aslab, CRUD Lab, 3 Bulk Insert (Lab/Praktikan/Asprak) + ScrollView Preview, Downloadable Template, Pemindahan Mahasiswa, dan Dashboard Keberlangsungan Lab | `feat/sprint4-aslab-lab-management` | [`DEV_1_Sprint4_Aslab_Lab_Management.md`](./DEV_1_Sprint4_Aslab_Lab_Management.md) |
| **Developer 2** | *Session & Fine Engine* | Pembatasan Hak Sesi Asprak, Logika Keterlambatan, Grace Period, Pengecualian Excused Absence, Pembuatan Tagihan Denda Otomatis (Idempotent), dan UI Daftar Tagihan Mahasiswa | `feat/sprint4-session-grace-period-fines` | [`DEV_2_Sprint4_Session_GracePeriod_Fines.md`](./DEV_2_Sprint4_Session_GracePeriod_Fines.md) |
| **Developer 3** | *Payment & Notification* | Payment Gateway Midtrans Sandbox (Client-Server Flow aman), Webhook / Callback Handler, Notifikasi Pembayaran (FCM), Halaman Riwayat Transaksi Persisten, dan Widget Laporan Keuangan | `feat/sprint4-midtrans-payment-notification` | [`DEV_3_Sprint4_Payment_Notification.md`](./DEV_3_Sprint4_Payment_Notification.md) |

---

## Rincian Per Programmer

### 1. Developer 1 — Role Aslab & Manajemen Lab
- **Kebutuhan Sprint 4:** Poin 1 & Poin 2
- **Tanggung Jawab Utama:**
  1. Penambahan Role `aslab` pada UserProfile, auth context, dan routing guard.
  2. CRUD data laboratorium (nama, lokasi, koordinat, radius validasi, batas keterlambatan).
  3. Tiga bulk/single insert terpisah (bukan single bulk gabungan):
     - Bulk Lab per Mata Kuliah.
     - Bulk Praktikan ke Lab tertentu.
     - Bulk Asprak ke Lab tertentu.
  4. Penyediaan downloadable template CSV untuk opsi bulk insert.
  5. List data preview fleksibel dalam bentuk ScrollView (accept, deny, edit baris kosong).
  6. Pemindahan praktikan dan aslab antar lab tanpa mengubah jadwal sesi.
  7. Dashboard pemantauan lab: statistik lab/praktikan, status kegiatan, jadwal ongoing/upcoming, riwayat aktivitas, dan filter waktu (hari/minggu/bulan).

---

### 2. Developer 2 — Pengelolaan Sesi Asprak, Grace Period & Mesin Denda
- **Kebutuhan Sprint 4:** Poin 3 & Poin 4
- **Tanggung Jawab Utama:**
  1. Penyesuaian hak akses sesi: Asprak hanya mengelola kelas/sesi yang ditugaskan kepadanya.
  2. Asprak membuka sesi, memantau presensi real-time, dan menutup sesi.
  3. Mekanisme toleransi keterlambatan (*grace period* yang dapat dikonfigurasi).
  4. Penentuan status keterlambatan: presensi <= grace period (Tepat Waktu), presensi > grace period (Terlambat).
  5. Pembuatan tagihan denda nominal tetap: tepat satu tagihan per kejadian keterlambatan (idempotent).
  6. Hubungan tagihan dengan identitas praktikan, sesi, dan catatan presensi.
  7. Excused absence: Izin yang disetujui membebaskan praktikan dari tagihan denda keterlambatan (tidak mengubah status kehadiran jadi hadir).
  8. Pembayaran denda tidak mengubah status kehadiran praktikan (tetap terlambat di arsip presensi).
  9. Layar antarmuka daftar tagihan denda bagi praktikan beserta rincian nominalnya.

---

### 3. Developer 3 — Payment Gateway Midtrans Sandbox & Notifikasi Pembayaran
- **Kebutuhan Sprint 4:** Poin 5 & Poin 6
- **Tanggung Jawab Utama:**
  1. Integrasi Midtrans Sandbox untuk pembayaran denda praktikum (lingkungan simulasi tanpa uang asli).
  2. Arsitektur aman client-server-payment gateway: secret key/server key TIDAK disimpan di React Native.
  3. Request Snap Token & penanganan redirect pembayaran ke halaman Midtrans.
  4. Penanganan callback dan webhook dari Midtrans: verifikasi signature dan pembaruan status tagihan (`pending`, `success`, `failed`).
  5. Sistem notifikasi pembayaran (terhubung ke modul notifikasi Sprint 3):
     - Notifikasi saat tagihan denda baru dibuat.
     - Notifikasi saat pembayaran berhasil.
     - Notifikasi saat pembayaran gagal atau butuh penyelesaian.
  6. Halaman riwayat pembayaran praktikan yang persisten di Firestore.
  7. Penyediaan data/widget riwayat keuangan hasil denda praktikum untuk disematkan di Dashboard Aslab.

---

## SOP Kerja Kolaborasi Git (Panduan PM)

1. **Sinkronisasi Awal:** Seluruh developer **wajib** melakukan checkout ke `main` dan `git pull origin main` sebelum membuat branch baru.
2. **Branch Naming:**
   - Dev 1: `git checkout -b feat/sprint4-aslab-lab-management`
   - Dev 2: `git checkout -b feat/sprint4-session-grace-period-fines`
   - Dev 3: `git checkout -b feat/sprint4-midtrans-payment-notification`
3. **Penyatuan Kode (Integration):**
   - Dev 2 dan Dev 3 berkoordinasi pada antarmuka tagihan denda (`fines`) dan tombol checkout pembayaran.
   - Dev 1 dan Dev 3 berkoordinasi pada penyematan data riwayat keuangan di Dashboard Aslab.
   - Setiap sebelum submit Pull Request, wajib menjalankan verifikasi:
     ```bash
     npx tsc --noEmit
     npx eslint .
     ```
