# Panduan Tugas Pengembang (Developer 3)
## Modul: Integrasi Payment Gateway (Midtrans Sandbox), Webhook, Notifikasi & Riwayat Pembayaran
**Sprint 4: Midtrans Payment Gateway, Webhook Verification, Notifications & Transaction History**

---

### 1. Informasi Fitur & Berkas

- **Penanggung Jawab:** Developer 3
- **Kebutuhan Sprint 4 yang Dicakup:**
  - **Poin 5:** Integrasi Payment Gateway (Midtrans Sandbox, arsitektur aman client-server-gateway, redirect Snap/Web, penanganan status `pending`, `success`, `failed`, verifikasi webhook).
  - **Poin 6:** Notifikasi dan Riwayat Pembayaran (notifikasi tagihan denda baru, notifikasi pembayaran berhasil, notifikasi pembayaran gagal, halaman riwayat transaksi persisten, dan penyediaan data riwayat keuangan untuk dashboard).
- **Target Branch:** `feat/sprint4-midtrans-payment-notification`
- **Target Platform:** Android (React Native / Expo)
- **Bergantung pada:** `src/types/models.ts`, `src/services/fineService.ts` (Dev 2), `src/services/notificationService.ts`, `src/services/firebase.ts`

#### Berkas Baru yang Dibuat:
- `src/services/paymentService.ts` — Layanan komunikasi transaksi pembayaran, request token Snap, dan pengecekan status
- `src/screens/PaymentScreen.tsx` — Halaman checkout/pembayaran (menampilkan rincian denda & tombol aksi bayar)
- `src/screens/PaymentHistoryScreen.tsx` — Halaman riwayat pembayaran praktikan (persisten dari Firestore)
- `src/components/PaymentStatusModal.tsx` — Modal status hasil transaksi (`success`, `pending`, `failed`)
- `src/components/FinanceReportWidget.tsx` — Komponen ringkasan keuangan hasil denda (untuk di-embed ke Dashboard Aslab oleh Dev 1)
- `src/utils/midtransConfig.ts` — Konfigurasi Client Key Midtrans Sandbox & endpoint backend/cloud function
- `src/app/payment.tsx` — Route Expo Router untuk Halaman Pembayaran
- `src/app/payment-history.tsx` — Route Expo Router untuk Riwayat Pembayaran Mahasiswa

#### Berkas yang Dimodifikasi:
- `src/types/models.ts` — Menambahkan interface `PaymentTransaction`, `MidtransSnapResponse`, `PaymentNotificationPayload`
- `src/services/notificationService.ts` — Tambahkan fungsi spesifik: `notifyNewFine`, `notifyPaymentSuccess`, `notifyPaymentFailed`
- `src/screens/StudentFineListScreen.tsx` — Hubungkan tombol "Bayar Sekarang" ke alur pembayaran
- `src/app/_layout.tsx` — Daftarkan route baru `payment` dan `payment-history`

---

### 2. Spesifikasi Model & Tipe Data (`src/types/models.ts`)

Tambahkan definisi tipe data berikut pada `src/types/models.ts`:

```typescript
// 1. Tipe Transaksi Pembayaran (Koleksi: paymentTransactions/{transactionId})
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'expired';

export interface PaymentTransaction {
  id: string;                      // orderId (misal: "FINE-20261129-XYZ")
  fineId: string;
  studentId: string;
  studentName: string;
  studentNim: string;
  amount: number;                  // Nominal pembayaran denda (Rp)
  paymentType?: string;            // 'gopay' | 'qris' | 'bank_transfer' | 'echannel'
  status: PaymentStatus;
  snapToken?: string;
  redirectUrl?: string;
  rawResponse?: any;
  createdAt: any;                  // Firestore Timestamp
  updatedAt: any;
  settlementTime?: string;
}

// 2. Format Respon Pembuatan Transaksi
export interface CreateTransactionResult {
  orderId: string;
  token: string;
  redirectUrl: string;
}
```

---

### 3. Rincian Fitur yang Harus Diimplementasikan

#### 3.1 Integrasi Payment Gateway Midtrans Sandbox (Poin 5)
1. **Keamanan Kunci Rahasia (*Secret Key*):**
   - **PERATURAN MUTLAK:** *Server Key* / *Secret Key* Midtrans **TIDAK BOLEH** disimpan di dalam kode React Native!
   - Di aplikasi React Native hanya boleh ada **Client Key** (untuk inisialisasi frontend).
   - Pembuatan `Snap Token` dilakukan melalui endpoint backend (Firebase Cloud Function / mock backend server / backend proxy) yang memanggil API Midtrans Sandbox:
     `POST https://app.sandbox.midtrans.com/snap/v1/transactions`
2. **Alur Transaksi (Client -> Server -> Midtrans):**
   - Praktikan menekan tombol **"Bayar Denda"** di aplikasi.
   - Aplikasi memanggil endpoint backend dengan menyertakan `fineId`, `studentId`, dan `amount`.
   - Backend memvalidasi tagihan di Firestore, lalu meminta *Snap Token* & *Redirect URL* ke Midtrans Sandbox.
   - Aplikasi menerima `redirectUrl` / token, lalu membuka halaman pembayaran (menggunakan browser in-app / `expo-web-browser` / deep link).
3. **Penanganan Status Pembayaran & Webhook:**
   - Setelah praktikan menyelesaikan simulasi pembayaran di Midtrans Sandbox (misal pakai Simulator QRIS / GoPay / VA Midtrans):
     - Midtrans mengirimkan HTTP Webhook / Notification ke endpoint backend.
     - Backend memverifikasi `signature_key` Midtrans.
     - Backend mengupdate status dokumen `fines/{fineId}` menjadi `PAID` dan `paymentTransactions/{id}` menjadi `success`.
     - Sebagai fallback saat pengujian lokal: sediakan fungsi sinkronisasi status (`checkTransactionStatus`) yang memanggil Midtrans Status API.

#### 3.2 Sistem Notifikasi Pembayaran (Poin 6)
Integrasikan dengan `notificationService.ts` yang telah dibuat pada Sprint 3:
1. **Notifikasi Tagihan Denda Baru:**
   - Dikirim ke praktikan segera setelah tagihan denda dibuat karena keterlambatan presensi.
   - Judul: *"Tagihan Denda Keterlambatan"*
   - Pesan: *"Anda terlambat pada sesi [Mata Kuliah]. Tagihan sebesar Rp [Nominal] telah diterbitkan."*
2. **Notifikasi Pembayaran Berhasil:**
   - Dikirim ke praktikan saat transaksi berstatus `success` / settlement.
   - Judul: *"Pembayaran Denda Berhasil"*
   - Pesan: *"Pembayaran denda untuk sesi [Mata Kuliah] sebesar Rp [Nominal] telah lunas. Terima kasih."*
3. **Notifikasi Pembayaran Gagal / Menunggu:**
   - Dikirim jika transaksi kadaluarsa (*expired*), dibatalkan (*cancel*), atau ditolak (*deny*).
   - Judul: *"Pembayaran Denda Belum Selesai"*
   - Pesan: *"Transaksi pembayaran denda Anda gagal atau membutuhkan penyelesaian."*

#### 3.3 Halaman Riwayat Pembayaran & Laporan Keuangan
1. **Halaman Riwayat Praktikan (`PaymentHistoryScreen`):**
   - Menampilkan list semua riwayat pembayaran mahasiswa: tanggal tagihan, nama sesi/mata kuliah, nominal, waktu pembayaran, dan badge status (`success`, `pending`, `failed`).
   - Data diambil secara real-time dari Firestore koleksi `paymentTransactions` dan **tetap persisten** meskipun aplikasi ditutup dan dibuka kembali.
2. **Komponen Widget Laporan Keuangan untuk Aslab (`FinanceReportWidget`):**
   - Menghitung total dana masuk dari tagihan yang statusnya `PAID`.
   - Menampilkan grafik atau list ringkasan pemasukan denda.
   - Komponen ini siap di-import oleh Developer 1 pada Dashboard Aslab.

---

### 4. Checklist Pengujian Developer 3
- [ ] Server Key Midtrans tidak tersimpan di React Native (menggunakan arsitektur proxy/backend aman).
- [ ] Transaksi berhasil dibuat di Midtrans Sandbox dan mengembalikan token Snap / Redirect URL.
- [ ] Pengguna dapat menyelesaikan simulasi pembayaran di Sandbox (status berubah jadi `success`).
- [ ] Status tagihan di Firestore ter-update otomatis saat pembayaran berhasil.
- [ ] Notifikasi masuk ke perangkat praktikan saat: tagihan baru terbit, bayar berhasil, dan bayar gagal.
- [ ] Halaman Riwayat Pembayaran menampilkan data secara persisten setelah aplikasi di-restart.
- [ ] Komponen widget keuangan menghasilkan akumulasi nominal yang akurat untuk Dashboard Aslab.
- [ ] Jalankan `npx tsc --noEmit` dan `npx eslint .` dengan 0 error sebelum membuat Pull Request.
