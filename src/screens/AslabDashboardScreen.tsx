import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import {
  LabActivityHistory,
  LabLocationExtended,
  SessionItem,
} from '../types/models';
import { useAuth } from '../hooks/useAuth';
import { listenLabsExtended } from '../services/labLocationService';
import {
  autoCloseExpiredSessions,
  listenSessions,
} from '../services/sessionService';
import {
  DashboardTimeFilter,
  PaidFinesSummary,
  computeDashboardMetrics,
  filterSessionsByTime,
  listenLabActivities,
  listenPaidFinesSummary,
  listenRegisteredStudentIds,
} from '../services/aslabDashboardService';
import { UserHeader } from '../components/UserHeader';
import { HamburgerMenu } from '../components/HamburgerMenu';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getSessionStatusLabel } from '../utils/labelUtils';
import { theme } from '../theme';

const TIME_FILTERS: { key: DashboardTimeFilter; label: string }[] = [
  { key: 'HARI_INI', label: 'Hari Ini' },
  { key: 'MINGGU_INI', label: 'Minggu Ini' },
  { key: 'BULAN_INI', label: 'Bulan Ini' },
];

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function formatActivityTime(ts: any): string {
  if (!ts) return '';
  try {
    const date = ts?.toDate ? ts.toDate() : new Date(ts);
    return date.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const AslabDashboardScreen: React.FC = () => {
  const router = useRouter();
  const { profile, switchRole, logout } = useAuth();

  const [menuVisible, setMenuVisible] = useState(false);
  const [labs, setLabs] = useState<LabLocationExtended[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [registeredStudentIds, setRegisteredStudentIds] = useState<string[]>([]);
  const [activities, setActivities] = useState<LabActivityHistory[]>([]);
  const [finesSummary, setFinesSummary] = useState<PaidFinesSummary>({
    totalPaidAmount: 0,
    paidCount: 0,
  });
  const [timeFilter, setTimeFilter] = useState<DashboardTimeFilter>('HARI_INI');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (profile?.role !== 'aslab') return;

    void autoCloseExpiredSessions();
    const expireInterval = setInterval(() => {
      void autoCloseExpiredSessions();
    }, 30000);

    const unsubLabs = listenLabsExtended((list) => {
      setLabs(list);
      setLoading(false);
    });
    const unsubSessions = listenSessions((list) => {
      setSessions(list);
    });
    const unsubStudents = listenRegisteredStudentIds((ids) => {
      setRegisteredStudentIds(ids);
    });
    const unsubActivities = listenLabActivities((list) => {
      setActivities(list);
    });
    const unsubFines = listenPaidFinesSummary((summary) => {
      setFinesSummary(summary);
    });

    return () => {
      clearInterval(expireInterval);
      unsubLabs();
      unsubSessions();
      unsubStudents();
      unsubActivities();
      unsubFines();
    };
  }, [profile?.role]);

  const metrics = useMemo(
    () => computeDashboardMetrics(labs, sessions, registeredStudentIds),
    [labs, sessions, registeredStudentIds]
  );

  const filteredSessions = useMemo(
    () => filterSessionsByTime(sessions, timeFilter),
    [sessions, timeFilter]
  );

  const activeAndUpcomingSessions = useMemo(
    () =>
      filteredSessions.filter(
        (s) => s.status === 'BERJALAN' || s.status === 'BELUM_DIBUKA'
      ),
    [filteredSessions]
  );

  if (profile?.role !== 'aslab') {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.flexOne}>
          <ErrorState
            title="Akses Ditolak"
            message="Dashboard Aslab hanya dapat diakses oleh Asisten Laboratorium (Aslab)."
            onRetry={() => router.replace('/')}
            retryText="Kembali ke Beranda"
          />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
      <SafeAreaView style={styles.flexOne} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />

        <UserHeader
          profile={profile}
          onSwitchRole={(nextRole) => switchRole(nextRole)}
          onLogout={logout}
          onPressMenu={() => setMenuVisible(true)}
        />

        <HamburgerMenu
          visible={menuVisible}
          onClose={() => setMenuVisible(false)}
        />

        {loading ? (
          <LoadingState message="Memuat dashboard keberlangsungan lab..." />
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Title Section */}
            <View style={styles.sectionHeader}>
              <Text style={styles.pageTitle}>Dashboard Aslab</Text>
              <Text style={styles.pageSubtitle}>
                Pemantauan Keberlangsungan Laboratorium & Operasional
              </Text>
            </View>

            {/* Quick Action Buttons */}
            <View style={styles.quickActionsRow}>
              <TouchableOpacity
                style={styles.quickActionCard}
                onPress={() => router.push('/manage-labs' as any)}
              >
                <View style={[styles.quickIconCircle, { backgroundColor: '#EFF6FF' }]}>
                  <Feather name="layers" size={18} color="#2563EB" />
                </View>
                <Text style={styles.quickActionText}>Kelola Lab</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.quickActionCard}
                onPress={() => router.push('/bulk-insert' as any)}
              >
                <View style={[styles.quickIconCircle, { backgroundColor: '#F0FDF4' }]}>
                  <Feather name="upload" size={18} color="#16A34A" />
                </View>
                <Text style={styles.quickActionText}>Bulk Insert</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.quickActionCard}
                onPress={() => router.push('/lab-map' as any)}
              >
                <View style={[styles.quickIconCircle, { backgroundColor: '#FEF3C7' }]}>
                  <Feather name="map-pin" size={18} color="#D97706" />
                </View>
                <Text style={styles.quickActionText}>Peta Lab</Text>
              </TouchableOpacity>
            </View>

            {/* Kartu Metrik Utama */}
            <View style={styles.metricsGrid}>
              <View style={styles.metricBox}>
                <Text style={styles.metricValue}>{metrics.totalLabs}</Text>
                <Text style={styles.metricLabel}>Total Lab</Text>
              </View>
              <View style={styles.metricBox}>
                <Text style={styles.metricValue}>{metrics.totalStudents}</Text>
                <Text style={styles.metricLabel}>Total Praktikan</Text>
              </View>
              <View style={[styles.metricBox, styles.metricBoxGreen]}>
                <Text style={[styles.metricValue, { color: '#15803D' }]}>
                  {metrics.ongoingLabsCount}
                </Text>
                <Text style={styles.metricLabel}>Lab Berlangsung</Text>
              </View>
              <View style={styles.metricBox}>
                <Text style={[styles.metricValue, { color: '#2563EB' }]}>
                  {metrics.idleLabsCount}
                </Text>
                <Text style={styles.metricLabel}>Lab Siap/Kosong</Text>
              </View>
            </View>

            {/* Widget Ringkasan Keuangan Denda (Integrasi Dev 3) */}
            <View style={styles.financeCard}>
              <View style={styles.financeHeader}>
                <View style={styles.financeIconWrap}>
                  <Feather name="credit-card" size={18} color="#0F766E" />
                </View>
                <View style={styles.financeInfo}>
                  <Text style={styles.financeTitle}>Ringkasan Keuangan Denda</Text>
                  <Text style={styles.financeSub}>
                    Akumulasi pembayaran berstatus Lunas (PAID)
                  </Text>
                </View>
              </View>
              <View style={styles.financeAmountRow}>
                <Text style={styles.financeAmount}>
                  {formatRupiah(finesSummary.totalPaidAmount)}
                </Text>
                <View style={styles.financeBadge}>
                  <Text style={styles.financeBadgeText}>
                    {finesSummary.paidCount} Transaksi Lunas
                  </Text>
                </View>
              </View>
            </View>

            {/* Filter Waktu Interaktif */}
            <View style={styles.card}>
              <Text style={styles.cardSectionTitle}>Jadwal & Sesi Praktikum</Text>
              <View style={styles.filterTabs}>
                {TIME_FILTERS.map((f) => {
                  const active = timeFilter === f.key;
                  return (
                    <TouchableOpacity
                      key={f.key}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                      onPress={() => setTimeFilter(f.key)}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          active && styles.filterPillTextActive,
                        ]}
                      >
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {activeAndUpcomingSessions.length === 0 ? (
                <Text style={styles.emptySectionText}>
                  Tidak ada sesi berlangsung atau mendatang pada rentang waktu ini.
                </Text>
              ) : (
                <View style={styles.sessionList}>
                  {activeAndUpcomingSessions.slice(0, 8).map((sess) => {
                    const isRunning = sess.status === 'BERJALAN';
                    return (
                      <View key={sess.id} style={styles.sessionRow}>
                        <View style={styles.sessionInfo}>
                          <Text style={styles.sessionCourse} numberOfLines={1}>
                            {sess.courseTitle} — {sess.moduleName}
                          </Text>
                          <Text style={styles.sessionMeta}>
                            {sess.roomName} • {sess.timeSlot}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.sessionBadge,
                            isRunning
                              ? styles.sessionBadgeRunning
                              : styles.sessionBadgePending,
                          ]}
                        >
                          <Text
                            style={[
                              styles.sessionBadgeText,
                              { color: isRunning ? '#15803D' : '#1D4ED8' },
                            ]}
                          >
                            {getSessionStatusLabel(sess.status)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Riwayat Kegiatan Laboratorium */}
            <View style={styles.card}>
              <Text style={styles.cardSectionTitle}>Riwayat Kegiatan Lab</Text>
              {activities.length === 0 ? (
                <Text style={styles.emptySectionText}>
                  Belum ada riwayat aktivitas laboratorium tercatat.
                </Text>
              ) : (
                <View style={styles.timelineList}>
                  {activities.slice(0, 15).map((act) => (
                    <View key={act.id} style={styles.timelineRow}>
                      <View style={styles.timelineDot} />
                      <View style={styles.timelineContent}>
                        <Text style={styles.timelineDesc}>{act.description}</Text>
                        <Text style={styles.timelineMeta}>
                          {act.actorName} • {formatActivityTime(act.timestamp)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 14,
  },
  sectionHeader: {
    marginTop: 4,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  pageSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickActionCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  quickIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricBox: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  metricBoxGreen: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  metricValue: {
    fontSize: 24,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  financeCard: {
    backgroundColor: '#F0FDFA',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  financeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  financeIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  financeInfo: { flex: 1 },
  financeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F766E',
  },
  financeSub: {
    fontSize: 11,
    color: '#115E59',
  },
  financeAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  financeAmount: {
    fontSize: 22,
    fontWeight: '800',
    color: '#134E4A',
  },
  financeBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  financeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  cardSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginBottom: 10,
  },
  filterTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  filterPillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  emptySectionText: {
    fontSize: 12,
    color: theme.colors.textMuted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  sessionList: {
    gap: 10,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sessionInfo: {
    flex: 1,
    marginRight: 8,
  },
  sessionCourse: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  sessionMeta: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  sessionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  sessionBadgeRunning: {
    backgroundColor: '#DCFCE7',
  },
  sessionBadgePending: {
    backgroundColor: '#DBEAFE',
  },
  sessionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  timelineList: {
    gap: 12,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary,
    marginTop: 5,
  },
  timelineContent: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 8,
  },
  timelineDesc: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    lineHeight: 17,
  },
  timelineMeta: {
    fontSize: 11,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
});

export default AslabDashboardScreen;
