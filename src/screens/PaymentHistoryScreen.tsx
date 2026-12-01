import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import {
  checkTransactionStatus,
  subscribeStudentPayments,
} from '../services/paymentService';
import { PaymentStatus, PaymentTransaction } from '../types/models';
import { theme } from '../theme';
import { EmptyState } from '../components/EmptyState';

type FilterTab = 'ALL' | 'success' | 'pending' | 'failed';

function formatTimestamp(ts: any): string {
  if (!ts) return '-';
  const date =
    typeof ts.toDate === 'function'
      ? ts.toDate()
      : typeof ts.seconds === 'number'
      ? new Date(ts.seconds * 1000)
      : new Date(ts);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusBadge(status: PaymentStatus): {
  label: string;
  bg: string;
  text: string;
  border: string;
} {
  switch (status) {
    case 'success':
      return {
        label: 'BERHASIL',
        bg: '#DCFCE7',
        text: '#166534',
        border: '#BBF7D0',
      };
    case 'pending':
      return {
        label: 'MENUNGGU',
        bg: '#FEF3C7',
        text: '#92400E',
        border: '#FDE68A',
      };
    case 'expired':
      return {
        label: 'KADALUARSA',
        bg: '#FEE2E2',
        text: '#991B1B',
        border: '#FECACA',
      };
    default:
      return {
        label: 'GAGAL',
        bg: '#FEE2E2',
        text: '#991B1B',
        border: '#FECACA',
      };
  }
}

export const PaymentHistoryScreen: React.FC = () => {
  const router = useRouter();
  const { profile, user } = useAuth();
  const uid = profile?.uid || user?.uid || '';

  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>('ALL');

  useEffect(() => {
    if (!uid) {
      return;
    }

    const unsub = subscribeStudentPayments(
      uid,
      (items) => {
        setTransactions(items);
        setLoading(false);
        setRefreshing(false);
      },
      (err) => {
        console.warn('Gagal memuat riwayat pembayaran:', err);
        setLoading(false);
        setRefreshing(false);
      }
    );

    return () => unsub();
  }, [uid]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return transactions;
    if (filter === 'failed') {
      return transactions.filter(
        (t) => t.status === 'failed' || t.status === 'expired'
      );
    }
    return transactions.filter((t) => t.status === filter);
  }, [transactions, filter]);

  const totalPaid = useMemo(
    () =>
      transactions
        .filter((t) => t.status === 'success')
        .reduce((acc, t) => acc + (t.amount || 0), 0),
    [transactions]
  );

  const handleSyncPending = async (tx: PaymentTransaction) => {
    setSyncingId(tx.id);
    try {
      const res = await checkTransactionStatus(tx.id);
      Alert.alert(
        'Status Diperbarui',
        `Status transaksi ${tx.id} saat ini: ${res.status.toUpperCase()}.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi status.';
      Alert.alert('Gagal Sinkronisasi', msg);
    } finally {
      setSyncingId(null);
    }
  };

  const renderItem = ({ item }: { item: PaymentTransaction }) => {
    const badge = getStatusBadge(item.status);
    const isPending = item.status === 'pending';

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleCol}>
            <Text style={styles.courseTitle} numberOfLines={1}>
              {item.courseTitle || 'Denda Praktikum'}
            </Text>
            <Text style={styles.orderIdText}>{item.id}</Text>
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

        {item.moduleName ? (
          <Text style={styles.moduleText}>{item.moduleName}</Text>
        ) : null}

        <View style={styles.metaRow}>
          <Text style={styles.amountText}>
            Rp {(item.amount || 0).toLocaleString('id-ID')}
          </Text>
          <Text style={styles.dateText}>
            {item.settlementTime || formatTimestamp(item.createdAt)}
          </Text>
        </View>

        {item.paymentType ? (
          <Text style={styles.methodText}>
            Metode: {item.paymentType.replace(/_/g, ' ').toUpperCase()}
          </Text>
        ) : null}

        {isPending ? (
          <View style={styles.pendingActions}>
            <TouchableOpacity
              style={styles.syncBtn}
              onPress={() => handleSyncPending(item)}
              disabled={syncingId === item.id}
            >
              <Feather
                name="refresh-cw"
                size={14}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.syncBtnText}>
                {syncingId === item.id ? 'Memeriksa...' : 'Cek Status'}
              </Text>
            </TouchableOpacity>

            {item.redirectUrl ? (
              <TouchableOpacity
                style={styles.resumeBtn}
                onPress={() =>
                  router.push({
                    pathname: '/payment',
                    params: {
                      fineId: item.fineId,
                      orderId: item.id,
                      redirectUrl: item.redirectUrl,
                      amount: String(item.amount),
                      courseTitle: item.courseTitle || '',
                      moduleName: item.moduleName || '',
                    },
                  } as any)
                }
              >
                <Text style={styles.resumeBtnText}>Lanjutkan Bayar</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>
    );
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
            <Text style={styles.headerTitle}>Riwayat Pembayaran</Text>
            <Text style={styles.headerSubtitle}>
              Total Lunas: Rp {totalPaid.toLocaleString('id-ID')}
            </Text>
          </View>
          <View style={styles.placeholderBtn} />
        </View>

        {/* Filter Tabs */}
        <View style={styles.filterRow}>
          {(
            [
              { key: 'ALL', label: 'Semua' },
              { key: 'success', label: 'Berhasil' },
              { key: 'pending', label: 'Menunggu' },
              { key: 'failed', label: 'Gagal' },
            ] as { key: FilterTab; label: string }[]
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.filterTab, active && styles.filterTabActive]}
                onPress={() => setFilter(tab.key)}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    active && styles.filterTabTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {uid && loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => setRefreshing(true)}
              />
            }
            ListEmptyComponent={
              <EmptyState
                message="Belum Ada Riwayat Pembayaran"
                description="Transaksi pembayaran denda Anda akan tersimpan secara persisten di sini."
              />
            }
          />
        )}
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
  placeholderBtn: {
    width: 42,
    height: 42,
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
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 10,
    gap: 8,
  },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterTabActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  filterTabTextActive: {
    color: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: 16,
    ...theme.shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 6,
  },
  cardTitleCol: {
    flex: 1,
  },
  courseTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  orderIdText: {
    fontSize: 11,
    color: theme.colors.textMuted,
    fontWeight: '600',
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  moduleText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  amountText: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  dateText: {
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  methodText: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: '600',
    marginTop: 6,
  },
  pendingActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight,
  },
  syncBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  syncBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  resumeBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.primary,
  },
  resumeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
