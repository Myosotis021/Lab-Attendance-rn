import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../context/AuthContext';
import {
  checkTransactionStatus,
  createMidtransTransaction,
  getFineById,
} from '../services/paymentService';
import { FineRecord, PaymentStatus } from '../types/models';
import { PaymentStatusModal } from '../components/PaymentStatusModal';
import { theme } from '../theme';
import { MIDTRANS_CONFIG } from '../utils/midtransConfig';

export const PaymentScreen: React.FC = () => {
  const router = useRouter();
  const { profile, user } = useAuth();
  const params = useLocalSearchParams<{
    fineId?: string;
    courseTitle?: string;
    moduleName?: string;
    amount?: string;
    orderId?: string;
    redirectUrl?: string;
  }>();

  const fineId = params.fineId ? String(params.fineId) : '';

  const [fine, setFine] = useState<FineRecord | null>(null);
  const [loadingFine, setLoadingFine] = useState<boolean>(Boolean(fineId));
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(false);

  const [activeOrderId, setActiveOrderId] = useState<string>(
    params.orderId ? String(params.orderId) : ''
  );
  const [activeRedirectUrl, setActiveRedirectUrl] = useState<string>(
    params.redirectUrl ? String(params.redirectUrl) : ''
  );
  const [modalVisible, setModalVisible] = useState<boolean>(false);
  const [modalStatus, setModalStatus] = useState<PaymentStatus>('pending');
  const [modalPaymentType, setModalPaymentType] = useState<string | undefined>(
    undefined
  );

  useEffect(() => {
    let mounted = true;
    async function loadFine() {
      if (!fineId) {
        setLoadingFine(false);
        return;
      }
      try {
        const fetched = await getFineById(fineId);
        if (mounted) {
          setFine(fetched);
        }
      } catch (err) {
        console.warn('Gagal memuat detail denda:', err);
      } finally {
        if (mounted) setLoadingFine(false);
      }
    }
    loadFine();
    return () => {
      mounted = false;
    };
  }, [fineId]);

  const courseTitle =
    fine?.courseTitle ||
    (params.courseTitle ? String(params.courseTitle) : 'Praktikum Laboratorium');
  const moduleName =
    fine?.moduleName ||
    (params.moduleName ? String(params.moduleName) : 'Keterlambatan Presensi');
  const amount =
    fine?.amount ??
    (params.amount ? Number(params.amount) : 0);
  const isAlreadyPaid = fine?.status === 'PAID';

  const handleSyncStatus = async (orderIdToCheck: string) => {
    if (!orderIdToCheck) return;
    setCheckingStatus(true);
    try {
      const result = await checkTransactionStatus(orderIdToCheck);
      setModalStatus(result.status);
      setModalPaymentType(result.paymentType);
      setModalVisible(true);

      if (result.status === 'success' && fineId) {
        const refreshed = await getFineById(fineId);
        if (refreshed) setFine(refreshed);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memeriksa status transaksi.';
      Alert.alert('Sinkronisasi Status Gagal', msg);
    } finally {
      setCheckingStatus(false);
    }
  };

  const handlePayNow = async () => {
    const studentId = profile?.uid || user?.uid;
    if (!studentId) {
      Alert.alert('Sesi Tidak Valid', 'Silakan login kembali terlebih dahulu.');
      return;
    }

    if (!fineId) {
      Alert.alert(
        'Tagihan Tidak Ditemukan',
        'ID tagihan denda tidak tersedia. Buka halaman ini dari Daftar Denda.'
      );
      return;
    }

    if (amount <= 0) {
      Alert.alert('Nominal Tidak Valid', 'Nominal tagihan denda harus lebih dari Rp 0.');
      return;
    }

    if (isAlreadyPaid) {
      Alert.alert('Sudah Lunas', 'Tagihan denda ini sudah berstatus LUNAS.');
      return;
    }

    setSubmitting(true);
    try {
      let targetOrderId = activeOrderId;
      let targetUrl = activeRedirectUrl;

      if (!targetUrl) {
        const tx = await createMidtransTransaction({
          fineId,
          studentId,
          studentName: profile?.name || 'Praktikan',
          studentNim: profile?.nim || profile?.identifier || '-',
          studentEmail: profile?.email || user?.email || undefined,
          courseTitle,
          moduleName,
          amount,
        });
        targetOrderId = tx.orderId;
        targetUrl = tx.redirectUrl;
        setActiveOrderId(targetOrderId);
        setActiveRedirectUrl(targetUrl);
      }

      // Buka halaman Snap Midtrans Sandbox di in-app browser
      await WebBrowser.openBrowserAsync(targetUrl, {
        toolbarColor: theme.colors.primary,
        enableBarCollapsing: true,
        showTitle: true,
      });

      // Setelah pengguna menutup browser / kembali ke aplikasi, sinkronkan status transaksi
      await handleSyncStatus(targetOrderId);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memulai pembayaran Midtrans.';
      Alert.alert('Gagal Memproses Pembayaran', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient
      colors={theme.colors.backgroundGradient}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Feather
              name="arrow-left"
              size={22}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Pembayaran Denda</Text>
            <Text style={styles.headerSubtitle}>Midtrans Sandbox Gateway</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/payment-history' as any)}
            style={styles.historyBtn}
          >
            <Feather
              name="clock"
              size={20}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
        </View>

        {loadingFine ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Memuat rincian tagihan...</Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Card Rincian Denda */}
            <View style={styles.card}>
              <View style={styles.cardTopRow}>
                <View style={styles.badgeSandbox}>
                  <Text style={styles.badgeSandboxText}>SANDBOX MODE</Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    isAlreadyPaid ? styles.statusPaid : styles.statusUnpaid,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      isAlreadyPaid
                        ? styles.statusPaidText
                        : styles.statusUnpaidText,
                    ]}
                  >
                    {isAlreadyPaid ? 'LUNAS' : 'BELUM LUNAS'}
                  </Text>
                </View>
              </View>

              <Text style={styles.amountLabel}>Total Tagihan Denda</Text>
              <Text style={styles.amountValue}>
                Rp {amount.toLocaleString('id-ID')}
              </Text>

              <View style={styles.divider} />

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Mata Praktikum</Text>
                <Text style={styles.infoValue}>{courseTitle}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Sesi / Modul</Text>
                <Text style={styles.infoValue}>{moduleName}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Praktikan</Text>
                <Text style={styles.infoValue}>
                  {fine?.studentName || profile?.name || '-'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>NIM</Text>
                <Text style={styles.infoValue}>
                  {fine?.studentNim || profile?.nim || '-'}
                </Text>
              </View>
              {fineId ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>ID Tagihan</Text>
                  <Text style={styles.infoValueMono}>{fineId}</Text>
                </View>
              ) : null}
              {activeOrderId ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Order ID Aktif</Text>
                  <Text style={styles.infoValueMono}>{activeOrderId}</Text>
                </View>
              ) : null}
            </View>

            {/* Info Keamanan & Alur */}
            <View style={styles.securityBox}>
              <Feather name="shield" size={18} color="#1E40AF" />
              <View style={styles.securityTextCol}>
                <Text style={styles.securityTitle}>
                  Arsitektur Pembayaran Aman
                </Text>
                <Text style={styles.securityDesc}>
                  Transaksi diproses melalui Backend Proxy ({MIDTRANS_CONFIG.backendBaseUrl}) ke Midtrans Sandbox tanpa menyimpan Server Key di perangkat.
                </Text>
              </View>
            </View>

            {/* Tombol Aksi */}
            {!isAlreadyPaid ? (
              <TouchableOpacity
                style={[styles.payButton, submitting && styles.disabledBtn]}
                onPress={handlePayNow}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Feather name="credit-card" size={18} color="#FFFFFF" />
                    <Text style={styles.payButtonText}>
                      {activeRedirectUrl
                        ? 'Lanjutkan Pembayaran Midtrans'
                        : 'Bayar Denda Sekarang'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            ) : null}

            {activeOrderId && !isAlreadyPaid ? (
              <TouchableOpacity
                style={[
                  styles.syncButton,
                  checkingStatus && styles.disabledBtn,
                ]}
                onPress={() => handleSyncStatus(activeOrderId)}
                disabled={checkingStatus}
              >
                <Feather
                  name="refresh-cw"
                  size={16}
                  color={theme.colors.textPrimary}
                />
                <Text style={styles.syncButtonText}>
                  {checkingStatus
                    ? 'Memeriksa Status...'
                    : 'Sinkronkan Status Pembayaran'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        )}

        <PaymentStatusModal
          visible={modalVisible}
          status={modalStatus}
          orderId={activeOrderId}
          amount={amount}
          paymentType={modalPaymentType}
          checking={checkingStatus}
          onCheckAgain={() => handleSyncStatus(activeOrderId)}
          onViewHistory={() => {
            setModalVisible(false);
            router.push('/payment-history' as any);
          }}
          onClose={() => setModalVisible(false)}
        />
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.subtle,
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  historyBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.subtle,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: 20,
    marginBottom: 14,
    ...theme.shadows.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  badgeSandbox: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeSandboxText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#3730A3',
    letterSpacing: 0.5,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPaid: {
    backgroundColor: '#DCFCE7',
    borderColor: '#BBF7D0',
  },
  statusUnpaid: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  statusPaidText: {
    color: '#166534',
  },
  statusUnpaidText: {
    color: '#92400E',
  },
  amountLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  amountValue: {
    fontSize: 30,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginVertical: 16,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 12,
  },
  infoLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    color: theme.colors.textPrimary,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  infoValueMono: {
    fontSize: 12,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
  securityBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: 14,
    marginBottom: 18,
  },
  securityTextCol: {
    flex: 1,
  },
  securityTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E3A8A',
    marginBottom: 3,
  },
  securityDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: '#1E40AF',
  },
  payButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: theme.colors.primary,
    paddingVertical: 16,
    borderRadius: theme.borderRadius.lg,
    marginBottom: 10,
    ...theme.shadows.card,
  },
  payButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 13,
    borderRadius: theme.borderRadius.lg,
  },
  syncButtonText: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.6,
  },
});
