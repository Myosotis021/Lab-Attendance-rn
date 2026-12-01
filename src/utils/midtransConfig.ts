import { Platform } from 'react-native';

/**
 * Konfigurasi Midtrans Sandbox & Backend Proxy.
 *
 * CATATAN KEAMANAN:
 * - Server Key / Secret Key Midtrans TIDAK BOLEH disimpan di aplikasi React Native.
 * - Aplikasi hanya menyimpan Client Key (public) dan URL endpoint backend proxy.
 * - Proses pembuatan Snap Token, verifikasi signature webhook, dan pengecekan status
 *   dilakukan sepenuhnya di backend server (`backend/`).
 */
export const MIDTRANS_CONFIG = {
  /** Client Key Midtrans Sandbox (public, aman di client) */
  clientKey:
    process.env.EXPO_PUBLIC_MIDTRANS_CLIENT_KEY ||
    'SB-Mid-client-REPLACE_WITH_YOUR_CLIENT_KEY',

  /** Mode Sandbox aktif */
  isProduction: false,

  /** URL Snap JS Sandbox (jika dibutuhkan untuk WebView) */
  snapJsUrl: 'https://app.sandbox.midtrans.com/snap/snap.js',

  /**
   * URL Backend Proxy untuk membuat Snap Token & cek status transaksi.
   * Default:
   * - Android Emulator: http://10.0.2.2:3001
   * - iOS Simulator / Web: http://localhost:3001
   * Untuk perangkat fisik (HP asli), isi EXPO_PUBLIC_PAYMENT_API_URL dengan IP LAN PC atau URL ngrok/deploy.
   */
  backendBaseUrl:
    process.env.EXPO_PUBLIC_PAYMENT_API_URL ||
    (Platform.OS === 'android'
      ? 'http://10.0.2.2:3001'
      : 'http://localhost:3001'),

  /** Deep link scheme aplikasi untuk callback redirect setelah selesai bayar */
  appRedirectScheme: 'ppk1://payment-result',
} as const;

/**
 * Mengecek apakah URL backend & Client Key sudah dikonfigurasi dari environment.
 */
export function isMidtransConfigured(): boolean {
  return (
    !MIDTRANS_CONFIG.clientKey.includes('REPLACE_WITH_YOUR_CLIENT_KEY') &&
    Boolean(MIDTRANS_CONFIG.backendBaseUrl)
  );
}
