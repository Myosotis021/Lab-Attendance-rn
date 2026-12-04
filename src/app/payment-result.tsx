import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { checkTransactionStatus } from '../services/paymentService';
import { theme } from '../theme';

/**
 * Menangani deep link redirect `ppk1://payment-result?order_id=...` dari Midtrans Snap.
 * Langsung menyinkronkan status transaksi ke Firestore dan mengarahkan ke Daftar Tagihan Denda.
 */
export default function PaymentResultRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ order_id?: string; orderId?: string }>();
  const orderId = params.order_id
    ? String(params.order_id)
    : params.orderId
    ? String(params.orderId)
    : '';

  useEffect(() => {
    let active = true;
    async function finalize() {
      if (orderId) {
        try {
          await checkTransactionStatus(orderId);
        } catch (err) {
          console.warn('Gagal sinkronisasi di payment-result:', err);
        }
      }
      if (active) {
        router.replace('/student-fines' as any);
      }
    }
    void finalize();
    return () => {
      active = false;
    };
  }, [orderId, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={theme.colors.primary} />
      <Text style={styles.text}>Memverifikasi status pembayaran Midtrans...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    gap: 12,
    padding: 24,
  },
  text: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
});
