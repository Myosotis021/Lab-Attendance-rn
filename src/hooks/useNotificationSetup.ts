import { useEffect, useState, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import {
  collection,
  query,
  where,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '../services/firebase';
import useAuth from './useAuth';
import {
  registerForPushNotifications,
  setupNotifications,
  sendLocalNotification,
} from '../services/notificationService';

export function useNotificationSetup() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);

  const notificationListener = useRef<Notifications.EventSubscription | null>(null);
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    let isMounted = true;
    let unsubUserNotif: (() => void) | null = null;
    const mountedAt = Date.now();

    async function init() {
      await setupNotifications();

      const currentUid = user?.uid;
      if (currentUid) {
        const token = await registerForPushNotifications(currentUid);
        if (!token && isMounted) {
          setPermissionDenied(true);
        } else if (isMounted) {
          setPermissionDenied(false);
        }

        // Listener Firestore untuk notifikasi masuk real-time ke akun penerima
        const notifQuery = query(
          collection(db, 'userNotifications'),
          where('recipientUid', '==', currentUid)
        );

        unsubUserNotif = onSnapshot(
          notifQuery,
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const notifData = change.doc.data();
                const createdMs = notifData.createdAt?.toMillis
                  ? notifData.createdAt.toMillis()
                  : Date.now();
                // Hanya picu notifikasi baru yang masuk selama atau sesaat sebelum sesi aktif
                if (createdMs >= mountedAt - 10000) {
                  sendLocalNotification(
                    notifData.title,
                    notifData.body,
                    notifData.data
                  );
                }
              }
            });
          },
          (err) => {
            console.warn('userNotifications listener warning:', err);
          }
        );
      }
    }

    init();

    // Listener saat notifikasi diterima (foreground)
    notificationListener.current =
      Notifications.addNotificationReceivedListener((notification) => {
        // Notifikasi diterima di foreground
        console.log('Notifikasi diterima:', notification.request.content.title);
      });

    // Listener saat pengguna menekan notifikasi (deep link navigasi)
    responseListener.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data;
        if (data?.type === 'SESSION_OPENED' && data?.sessionId) {
          router.push({
            pathname: '/attendance',
            params: { sessionId: String(data.sessionId), id: String(data.sessionId) },
          } as any);
        } else if (data?.type === 'LEAVE_DECISION') {
          router.push('/my-leave-requests' as any);
        } else if (data?.type === 'FINE_ISSUED' && data?.fineId) {
          router.push({
            pathname: '/payment',
            params: { fineId: String(data.fineId) },
          } as any);
        } else if (
          data?.type === 'PAYMENT_SUCCESS' ||
          data?.type === 'PAYMENT_FAILED'
        ) {
          router.push('/payment-history' as any);
        }
      });

    return () => {
      isMounted = false;
      if (unsubUserNotif) {
        unsubUserNotif();
      }
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
    };
  }, [user?.uid, profile?.uid, router]);

  return {
    permissionDenied: permissionDenied && !dismissed,
    dismissBanner: () => setDismissed(true),
  };
}

export default useNotificationSetup;

