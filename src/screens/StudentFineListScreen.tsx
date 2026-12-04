import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { FineBill, FineStatus } from '../types/models';
import { formatCurrencyIDR, listenMyFines } from '../services/fineService';
import { syncPendingPaymentsForStudent } from '../services/paymentService';
import { useAuth } from '../hooks/useAuth';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { formatJakartaTime } from '../utils/timeUtils';
import { getErrorMessage } from '../utils/getErrorMessage';
import { theme } from '../theme';

export interface StudentFineListScreenProps {
  onPay?: (fine: FineBill) => void;
  onBack?: () => void;
}

type FineTab = 'ACTIVE' | 'HISTORY';

const STATUS_BADGE: Record<
  FineStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  UNPAID: {
    label: 'Belum Dibayar',
    bg: '#FEE2E2',
    text: '#B91C1C',
    border: '#FECACA',
  },
  PENDING: {
    label: 'Menunggu Pembayaran',
    bg: '#FEF3C7',
    text: '#B45309',
    border: '#FDE68A',
  },
  PAID: {
    label: 'Lunas',
    bg: '#DCFCE7',
    text: '#15803D',
    border: '#BBF7D0',
  },
  EXCUSED: {
    label: 'Dibebaskan (Izin)',
    bg: '#EFF6FF',
    text: '#1D4ED8',
    border: '#BFDBFE',
  },
};

export const StudentFineListScreen: React.FC<StudentFineListScreenProps> = ({
  onPay,
  onBack,
}) => {
  const router = useRouter();
  const { profile } = useAuth();
  const uid = profile?.uid;

  const [fines, setFines] = useState<FineBill[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FineTab>('ACTIVE');
  const [retryKey, setRetryKey] = useState<number>(0);

  useEffect(() => {
    if (!uid) {
      return;
    }

    const unsubscribe = listenMyFines(
      uid,
      (items) => {
        setFines(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(getErrorMessage(err));
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [uid, retryKey]);

  // Sinkronkan transaksi pending dengan Midtrans setiap kali halaman Tagihan Denda dibuka/fokus
  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      void syncPendingPaymentsForStudent(uid);
    }, [uid])
  );

  const activeFines = useMemo(
    () => fines.filter((f) => f.status === 'UNPAID' || f.status === 'PENDING'),
    [fines]
  );

  const historyFines = useMemo(
    () => fines.filter((f) => f.status === 'PAID' || f.status === 'EXCUSED'),
    [fines]
  );

  const totalActiveAmount = useMemo(
    () => activeFines.reduce((sum, f) => sum + (f.fineAmount || 0), 0),
    [activeFines]
  );

  const displayedFines = activeTab === 'ACTIVE' ? activeFines : historyFines;

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handlePayPress = (fine: FineBill) => {
    if (onPay) {
      onPay(fine);
      return;
    }
    router.push({
      pathname: '/payment',
      params: {
        fineId: fine.id,
        courseTitle: fine.courseTitle,
        moduleName: fine.sessionTitle || 'Keterlambatan Presensi',
        amount: String(fine.fineAmount || 0),
      },
    } as any);
  };

  const renderFineItem = ({ item }: { item: FineBill }) => {
    const badge = STATUS_BADGE[item.status] || STATUS_BADGE.UNPAID;
    const isPayable = item.status === 'UNPAID' || item.status === 'PENDING';

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.titleCol}>
            <Text style={styles.courseTitle}>{item.courseTitle}</Text>
            <Text style={styles.sessionTitle}>{item.sessionTitle}</Text>
          </View>
          <View
            style={[
              styles.badge,
              { backgroundColor: badge.bg, borderColor: badge.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: badge.text }]}>
              {badge.label}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.metaGrid}>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Tanggal Sesi</Text>
            <Text style={styles.metaValue}>
              {formatJakartaTime(item.sessionStartTime)}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Waktu Presensi</Text>
            <Text style={styles.metaValue}>
              {formatJakartaTime(item.attendanceTime)}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Keterlambatan</Text>
            <Text style={[styles.metaValue, { color: '#DC2626' }]}>
              {item.latenessMinutes} menit (Toleransi {item.gracePeriodMinutes} mnt)
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Nominal Denda</Text>
            <Text style={styles.nominalValue}>
              {formatCurrencyIDR(item.fineAmount)}
            </Text>
          </View>
        </View>

        {item.status === 'PAID' && (
          <View style={styles.paidNoteBox}>
            <Feather name="info" size={13} color="#166534" />
            <Text style={styles.paidNoteText}>
              Tagihan lunas. Status kehadiran pada sesi ini tetap tercatat Terlambat.
            </Text>
          </View>
        )}

        {isPayable && (
          <TouchableOpacity
            style={styles.payButton}
            onPress={() => handlePayPress(item)}
            activeOpacity={0.85}
          >
            <Feather name="credit-card" size={16} color="#FFFFFF" />
            <Text style={styles.payButtonText}>Bayar Sekarang</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <LinearGradient
      colors={theme.colors.backgroundGradient}
      style={styles.flexOne}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />

        {/* Header */}
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleBack}
            activeOpacity={0.7}
          >
            <Feather
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
          <View style={styles.headerTitleGroup}>
            <Text style={styles.screenTitle}>Tagihan Denda</Text>
            <Text style={styles.screenSubtitle}>
              Rincian denda keterlambatan praktikum
            </Text>
          </View>
        </View>

        {/* Summary Card */}
        <View style={styles.summaryCard}>
          <View>
            <Text style={styles.summaryLabel}>Total Tagihan Aktif</Text>
            <Text style={styles.summaryAmount}>
              {formatCurrencyIDR(totalActiveAmount)}
            </Text>
          </View>
          <View style={styles.summaryCountBox}>
            <Text style={styles.summaryCount}>{activeFines.length}</Text>
            <Text style={styles.summaryCountLabel}>Tagihan</Text>
          </View>
        </View>

        {/* Tabs */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'ACTIVE' && styles.tabBtnActive]}
            onPress={() => setActiveTab('ACTIVE')}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'ACTIVE' && styles.tabTextActive,
              ]}
            >
              Tagihan Aktif ({activeFines.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === 'HISTORY' && styles.tabBtnActive,
            ]}
            onPress={() => setActiveTab('HISTORY')}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'HISTORY' && styles.tabTextActive,
              ]}
            >
              Riwayat Lunas ({historyFines.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Content */}
        {loading ? (
          <LoadingState message="Memuat daftar tagihan denda..." />
        ) : error ? (
          <ErrorState
            message={error}
            onRetry={() => {
              setLoading(true);
              setError(null);
              setRetryKey((k) => k + 1);
            }}
            retryText="Muat Ulang"
          />
        ) : displayedFines.length === 0 ? (
          <View style={styles.emptyWrapper}>
            <EmptyState
              message={
                activeTab === 'ACTIVE'
                  ? 'Tidak Ada Tagihan Aktif'
                  : 'Belum Ada Riwayat Denda Lunas'
              }
              description={
                activeTab === 'ACTIVE'
                  ? 'Anda tidak memiliki denda keterlambatan yang belum dibayar.'
                  : 'Riwayat tagihan denda yang telah dibayar atau dibebaskan akan muncul di sini.'
              }
            />
          </View>
        ) : (
          <FlatList
            data={displayedFines}
            keyExtractor={(item) => item.id}
            renderItem={renderFineItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />
        )}
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    ...theme.shadows.subtle,
  },
  headerTitleGroup: {
    flex: 1,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
  },
  screenSubtitle: {
    fontSize: 12,
    color: theme.colors.textMuted,
    marginTop: 1,
  },
  summaryCard: {
    backgroundColor: theme.colors.textPrimary,
    borderRadius: theme.borderRadius.xl,
    padding: 18,
    marginHorizontal: 16,
    marginBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    ...theme.shadows.card,
  },
  summaryLabel: {
    fontSize: 12,
    color: '#D1D5DB',
    fontWeight: '600',
  },
  summaryAmount: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  summaryCountBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  summaryCount: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  summaryCountLabel: {
    fontSize: 10,
    color: '#E5E7EB',
    fontWeight: '600',
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: theme.colors.textPrimary,
    borderColor: theme.colors.textPrimary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  emptyWrapper: {
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: 16,
    marginBottom: 12,
    ...theme.shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  titleCol: {
    flex: 1,
  },
  courseTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  sessionTitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginVertical: 12,
  },
  metaGrid: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  metaValue: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  nominalValue: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  paidNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    padding: 10,
    borderRadius: 8,
    marginTop: 12,
  },
  paidNoteText: {
    fontSize: 11,
    color: '#166534',
    fontWeight: '600',
    flex: 1,
  },
  payButton: {
    marginTop: 14,
    backgroundColor: '#2563EB',
    borderRadius: theme.borderRadius.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  payButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});

export default StudentFineListScreen;
