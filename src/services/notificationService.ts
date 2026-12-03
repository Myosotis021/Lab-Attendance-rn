import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  collection,
  addDoc,
  serverTimestamp,
  writeBatch,
  doc,
} from 'firebase/firestore';
import { db } from './firebase';
import { getFcmToken, getFcmTokensForUsers, saveFcmToken } from './fcmTokenService';

// Konfigurasi handler notifikasi ketika aplikasi sedang di foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Setup channel notifikasi awal untuk Android
 */
export async function setupNotifications(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Pemberitahuan Presensi Lab',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#2563EB',
    });
  }
}

/**
 * Minta izin dan dapatkan push token pengguna, lalu simpan ke Firestore
 */
export async function registerForPushNotifications(
  uid: string
): Promise<string | null> {
  await setupNotifications();

  let token: string | null = null;

  if (Device.isDevice || Platform.OS === 'android' || Platform.OS === 'ios') {
    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('Izin push notification ditolak oleh pengguna.');
      return null;
    }

    try {
      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ??
        Constants?.easConfig?.projectId ??
        '9d2597d5-6571-4624-97a7-a1a8ded7da33';

      const pushTokenData = await Notifications.getExpoPushTokenAsync({
        projectId,
      });
      token = pushTokenData.data;
      if (token && uid) {
        await saveFcmToken(uid, token);
      }
    } catch (error) {
      console.warn('Gagal mendapatkan Expo Push Token:', error);
    }
  }

  return token;
}

/**
 * Kirim notifikasi lokal ke perangkat ini (berguna untuk demo real-time langsung)
 */
export async function sendLocalNotification(
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: data || {},
        sound: true,
      },
      trigger: null, // Segera tampilkan
    });
  } catch (error) {
    console.warn('Gagal mengirim local notification:', error);
  }
}

/**
 * Kirim push notification ke pengguna tertentu via Firestore (real-time) & Expo Push API
 */
export async function sendPushToUser(
  recipientUid: string,
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<void> {
  if (!recipientUid) return;

  // 1. Simpan dokumen notifikasi di Firestore agar client praktikan langsung menerima popup notifikasi secara real-time
  try {
    await addDoc(collection(db, 'userNotifications'), {
      recipientUid,
      title,
      body,
      data: data || {},
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Gagal menyimpan userNotification di Firestore:', err);
  }

  // 2. Kirim via Expo Push API ke token push penerima untuk notifikasi background
  const token = await getFcmToken(recipientUid);
  if (!token) {
    return;
  }

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        sound: 'default',
        title,
        body,
        data: data || {},
      }),
    });
  } catch (error) {
    console.warn('Gagal mengirim push notification ke user:', recipientUid, error);
  }
}

/**
 * Kirim push notification ke banyak pengguna (batch)
 */
export async function sendPushToUsers(
  recipientUids: string[],
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<void> {
  if (!recipientUids || recipientUids.length === 0) return;

  // 1. Simpan notifikasi ke Firestore untuk setiap penerima agar mereka menerima real-time notification
  try {
    const batch = writeBatch(db);
    recipientUids.forEach((uid) => {
      const newDocRef = doc(collection(db, 'userNotifications'));
      batch.set(newDocRef, {
        recipientUid: uid,
        title,
        body,
        data: data || {},
        createdAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    console.warn('Gagal menyimpan batch userNotifications:', err);
  }

  // 2. Kirim ke token Expo Push jika ada (background delivery)
  const tokens = await getFcmTokensForUsers(recipientUids);
  if (tokens.length === 0) return;

  const messages = tokens.map((token) => ({
    to: token,
    sound: 'default',
    title,
    body,
    data: data || {},
  }));

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
  } catch (error) {
    console.warn('Gagal mengirim batch push notifications:', error);
  }
}

function formatNominalId(amount: number): string {
  return Number(amount || 0).toLocaleString('id-ID');
}

/**
 * Notifikasi Tagihan Denda Baru ke praktikan
 */
export async function notifyNewFine(
  recipientUid: string,
  courseTitle: string,
  amount: number,
  fineId?: string
): Promise<void> {
  const title = 'Tagihan Denda Keterlambatan';
  const body = `Anda terlambat pada sesi ${courseTitle}. Tagihan sebesar Rp ${formatNominalId(
    amount
  )} telah diterbitkan.`;

  await sendPushToUser(recipientUid, title, body, {
    type: 'FINE_ISSUED',
    ...(fineId ? { fineId } : {}),
  });
}

/**
 * Notifikasi Pembayaran Denda Berhasil ke praktikan
 */
export async function notifyPaymentSuccess(
  recipientUid: string,
  courseTitle: string,
  amount: number,
  orderId?: string
): Promise<void> {
  const title = 'Pembayaran Denda Berhasil';
  const body = `Pembayaran denda untuk sesi ${courseTitle} sebesar Rp ${formatNominalId(
    amount
  )} telah lunas. Terima kasih.`;

  await sendPushToUser(recipientUid, title, body, {
    type: 'PAYMENT_SUCCESS',
    ...(orderId ? { orderId } : {}),
  });
}

/**
 * Notifikasi Pembayaran Denda Gagal / Membutuhkan Penyelesaian ke praktikan
 */
export async function notifyPaymentFailed(
  recipientUid: string,
  orderId?: string,
  fineId?: string
): Promise<void> {
  const title = 'Pembayaran Denda Belum Selesai';
  const body =
    'Transaksi pembayaran denda Anda gagal atau membutuhkan penyelesaian.';

  await sendPushToUser(recipientUid, title, body, {
    type: 'PAYMENT_FAILED',
    ...(orderId ? { orderId } : {}),
    ...(fineId ? { fineId } : {}),
  });
}
