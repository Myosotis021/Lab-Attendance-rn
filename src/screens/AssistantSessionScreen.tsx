import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { SessionItem, SessionStatus } from '../types/models';
import { ConfirmModal } from '../components/ConfirmModal';
import { AttendanceRecapList } from '../components/AttendanceRecapList';
import { QRCodeDisplay } from '../components/QRCodeDisplay';
import {
  listenSession,
  getSessionById,
  setSessionStatus,
  generateSessionQrToken,
  regenerateSessionQrToken,
  updateSessionAssistantLocation,
  isSessionAssignedToAsprak,
} from '../services/sessionService';
import {
  DEFAULT_FIXED_FINE_AMOUNT,
  DEFAULT_GRACE_PERIOD_MINUTES,
  formatCurrencyIDR,
} from '../services/fineService';
import { GracePeriodConfigModal } from '../components/GracePeriodConfigModal';
import {
  getCurrentPosition,
  calculateDistance,
} from '../services/locationService';
import {
  DEFAULT_ATTENDANCE_RADIUS_METERS,
  findPredefinedLabByName,
  isOnlineRoom,
} from '../data/labLocations';
import { useAttendanceBySession } from '../hooks/useAttendanceBySession';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { useAuth } from '../hooks/useAuth';
import { getErrorMessage } from '../utils/getErrorMessage';
import { getSessionStatusLabel } from '../utils/labelUtils';
import { theme } from '../theme';
import { EditLabLocationModal } from '../components/EditLabLocationModal';
import { useLabLocations } from '../hooks/useLabLocations';

export interface AssistantSessionScreenProps {
  session?: SessionItem;
  onBack?: () => void;
}

export const AssistantSessionScreen: React.FC<AssistantSessionScreenProps> = ({
  session: propSession,
  onBack,
}) => {
  const router = useRouter();
  const { profile } = useAuth();
  const searchParams = useLocalSearchParams<{
    id?: string;
    courseTitle?: string;
    moduleName?: string;
    classGroup?: string;
    roomName?: string;
    timeSlot?: string;
    status?: SessionStatus;
  }>();

  const sessionId = propSession?.id || searchParams.id || '';

  const [session, setSession] = useState<SessionItem | null>(() => {
    if (propSession) return propSession;
    if (searchParams.id) {
      return {
        id: searchParams.id,
        classId: '',
        courseTitle: searchParams.courseTitle || '',
        moduleName: searchParams.moduleName || '',
        classGroup: searchParams.classGroup || '',
        roomName: searchParams.roomName || '',
        timeSlot: searchParams.timeSlot || '',
        status: (searchParams.status as SessionStatus) || 'BELUM_DIBUKA',
        participantIds: [],
        createdBy: '',
        createdAt: null as any,
      };
    }
    return null;
  });

  const [sessionLoading, setSessionLoading] = useState(Boolean(sessionId));
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Status updating state to prevent double-clicks
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [updatingAction, setUpdatingAction] = useState(false);

  // Modal confirmation state
  const [modalVisible, setModalVisible] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<'OPEN' | 'CLOSE' | null>(null);

  const {
    attendanceList,
    loading: attendanceLoading,
    error: attendanceError,
  } = useAttendanceBySession(sessionId);

  useEffect(() => {
    if (!sessionId) {
      return;
    }

    const unsubscribe = listenSession(
      sessionId,
      (updatedSession) => {
        if (updatedSession) {
          setSession(updatedSession);
        }
        setSessionLoading(false);
        setSessionError(null);
      },
      (err) => {
        setSessionError(getErrorMessage(err));
        setSessionLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [sessionId]);

  const handleRefresh = useCallback(async () => {
    if (!sessionId) return;
    setRefreshing(true);
    try {
      const latest = await getSessionById(sessionId);
      if (latest) {
        setSession(latest);
      }
    } finally {
      setRefreshing(false);
    }
  }, [sessionId]);

  const { labs } = useLabLocations();
  const [editLabModalVisible, setEditLabModalVisible] = useState<boolean>(false);
  const [graceModalVisible, setGraceModalVisible] = useState<boolean>(false);

  const assignedLabForSession = React.useMemo(() => {
    const sLabId = (session as (SessionItem & { labId?: string }) | null)?.labId;
    if (!sLabId) return null;
    return labs.find((l) => l.id === sLabId) || null;
  }, [labs, session]);

  const isAssignedToCurrentAsprak = session
    ? isSessionAssignedToAsprak(session, assignedLabForSession, profile?.uid)
    : true;

  const matchedLab = React.useMemo(() => {
    if (labs.length === 0) return null;
    const room = (session?.roomName || '').toLowerCase();
    return (
      labs.find(
        (l) =>
          l.name.toLowerCase() === room ||
          l.id.toLowerCase() === room
      ) || labs[0]
    );
  }, [labs, session?.roomName]);

  const isOnlineSession = isOnlineRoom(session?.roomName, session?.sessionType);
  const predefinedLab = findPredefinedLabByName(session?.roomName);
  const normalizedRoom = (session?.roomName || '').trim().toLowerCase();
  const activeRegisteredLab = React.useMemo(() => {
    const fromFirestore = labs.find(
      (l) =>
        l.name.trim().toLowerCase() === normalizedRoom ||
        l.id.trim().toLowerCase() === normalizedRoom
    );
    if (fromFirestore) return fromFirestore;
    if (predefinedLab) {
      return {
        ...predefinedLab,
        createdBy: 'official_seed',
        updatedAt: null,
      };
    }
    return null;
  }, [labs, normalizedRoom, predefinedLab]);

  const activeRadiusMeters =
    activeRegisteredLab?.radiusMeters ?? DEFAULT_ATTENDANCE_RADIUS_METERS;

  const getStatusBadgeConfig = (status: SessionStatus) => {
    switch (status) {
      case 'BELUM_DIBUKA':
        return {
          label: getSessionStatusLabel('BELUM_DIBUKA'),
          containerStyle: styles.badgeBelumDibuka,
          textStyle: styles.badgeTextBelumDibuka,
        };
      case 'BERJALAN':
        return {
          label: getSessionStatusLabel('BERJALAN'),
          containerStyle: styles.badgeBerjalan,
          textStyle: styles.badgeTextBerjalan,
        };
      case 'SELESAI':
        return {
          label: getSessionStatusLabel('SELESAI'),
          containerStyle: styles.badgeSelesai,
          textStyle: styles.badgeTextSelesai,
        };
      default:
        return {
          label: getSessionStatusLabel(status),
          containerStyle: styles.badgeBelumDibuka,
          textStyle: styles.badgeTextBelumDibuka,
        };
    }
  };

  const handleOpenSessionPress = () => {
    setPendingAction('OPEN');
    setModalVisible(true);
  };

  const handleCloseSessionPress = () => {
    setPendingAction('CLOSE');
    setModalVisible(true);
  };

  const handleConfirmStatusChange = async () => {
    if (!session || !pendingAction) return;

    const newStatus: SessionStatus =
      pendingAction === 'OPEN' ? 'BERJALAN' : 'SELESAI';

    try {
      setIsUpdatingStatus(true);
      setModalVisible(false);

      if (newStatus === 'BERJALAN') {
        if (isOnlineSession) {
          // Sesi Online: TIDAK melacak lokasi asprak/praktikan, langsung generate QR Code
          const qrToken = generateSessionQrToken(session.id);
          await setSessionStatus(session.id, 'BERJALAN', {
            sessionType: 'ONLINE',
            qrToken,
          });
        } else {
          // Sesi Offline: Wajib ambil posisi GPS Asprak
          const pos = await getCurrentPosition();
          if (!pos.coords) {
            Alert.alert(
              'Lokasi Diperlukan',
              pos.errorMessage ||
                'Aktifkan GPS & izin lokasi perangkat Asisten untuk memulai sesi.'
            );
            return;
          }

          if (activeRegisteredLab) {
            const distanceMeters = Math.round(
              calculateDistance(
                pos.coords.latitude,
                pos.coords.longitude,
                activeRegisteredLab.latitude,
                activeRegisteredLab.longitude
              )
            );

            if (distanceMeters > activeRadiusMeters) {
              Alert.alert(
                'Di Luar Radius Laboratorium',
                `Anda berada ${distanceMeters} meter dari ${activeRegisteredLab.name}. Asisten harus berada dalam radius maksimal ${activeRadiusMeters} meter dari koordinat ${activeRegisteredLab.name} saat memulai sesi.`
              );
              return;
            }
          }

          await setSessionStatus(session.id, 'BERJALAN', {
            sessionType: 'OFFLINE',
            assistantLat: pos.coords.latitude,
            assistantLng: pos.coords.longitude,
          });
        }
      } else {
        await setSessionStatus(session.id, 'SELESAI');
      }

      setPendingAction(null);
    } catch (err: unknown) {
      const errorMsg = getErrorMessage(err);
      Alert.alert('Gagal Mengubah Status', errorMsg);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleRegenerateQr = async () => {
    if (!session) return;
    try {
      setUpdatingAction(true);
      await regenerateSessionQrToken(session.id);
      Alert.alert('QR Diperbarui', 'QR Code presensi online telah diperbarui.');
    } catch (err: unknown) {
      Alert.alert('Gagal Memperbarui QR', getErrorMessage(err));
    } finally {
      setUpdatingAction(false);
    }
  };

  const handleUpdateAssistantLocation = async () => {
    if (!session) return;
    try {
      setUpdatingAction(true);
      const pos = await getCurrentPosition();
      if (!pos.coords) {
        Alert.alert(
          'Lokasi Tidak Tersedia',
          pos.errorMessage || 'Pastikan GPS perangkat Anda aktif.'
        );
        return;
      }
      await updateSessionAssistantLocation(
        session.id,
        pos.coords.latitude,
        pos.coords.longitude
      );
      Alert.alert(
        'Lokasi Diperbarui',
        `Titik lokasi device Asisten diperbarui (${pos.coords.latitude.toFixed(
          5
        )}, ${pos.coords.longitude.toFixed(5)}). Radius presensi: 100 m.`
      );
    } catch (err: unknown) {
      Alert.alert('Gagal Memperbarui Lokasi', getErrorMessage(err));
    } finally {
      setUpdatingAction(false);
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  if (profile?.role !== 'asisten') {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.safeArea}>
          <ErrorState
            title="Akses Ditolak"
            message="Halaman ini khusus untuk Asisten Laboratorium untuk mengelola sesi praktikum."
            onRetry={handleBack}
            retryText="Kembali"
          />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  if (session && !isAssignedToCurrentAsprak) {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.safeArea}>
          <ErrorState
            title="Akses Ditolak"
            message="Anda tidak ditugaskan sebagai asprak pada sesi/laboratorium ini."
            onRetry={handleBack}
            retryText="Kembali"
          />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  if (sessionLoading && !session) {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.safeArea}>
          <LoadingState message="Memuat informasi sesi praktikum..." />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  if (sessionError && !session) {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.safeArea}>
          <ErrorState message={sessionError} onRetry={handleBack} retryText="Kembali" />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const currentStatus = session?.status || 'BELUM_DIBUKA';
  const badgeConfig = getStatusBadgeConfig(currentStatus);

  return (
    <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
        >
          {/* Top Bar */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleBack}
              activeOpacity={0.7}
            >
              <Feather name="arrow-left" size={20} color={theme.colors.textPrimary} />
            </TouchableOpacity>

            <View style={styles.headerTitleGroup}>
              <Text style={styles.screenTitle}>Kelola Sesi Praktikum</Text>
              <Text style={styles.screenSubtitle}>Panel Kontrol Asisten</Text>
            </View>
          </View>

          {/* Session Overview Card */}
          <View style={styles.sessionCard}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.titleWrapper}>
                <Text style={styles.courseTitle}>{session?.courseTitle}</Text>
                <Text style={styles.moduleName}>{session?.moduleName}</Text>
              </View>
              <View style={[styles.badge, badgeConfig.containerStyle]}>
                <Text style={[styles.badgeText, badgeConfig.textStyle]}>
                  {badgeConfig.label}
                </Text>
              </View>
            </View>

            <View style={styles.metaDivider} />

            <View style={styles.metaGrid}>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Kelas & Tempat:</Text>
                <Text style={styles.metaValue}>
                  {session?.classGroup} • {isOnlineSession ? 'Online (QR)' : session?.roomName}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Waktu:</Text>
                <Text style={styles.metaValue}>{session?.timeSlot}</Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Mode Presensi:</Text>
                <Text style={styles.metaValue}>
                  {isOnlineSession
                    ? 'Online (Scan QR, tanpa GPS)'
                    : activeRegisteredLab
                    ? `Lab Terdaftar (${activeRegisteredLab.name}, ${activeRadiusMeters} m)`
                    : `Device Asprak (Radius ${activeRadiusMeters} m)`}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Toleransi & Denda:</Text>
                <Text style={styles.metaValue}>
                  {session?.gracePeriodMinutes ?? DEFAULT_GRACE_PERIOD_MINUTES} mnt •{' '}
                  {formatCurrencyIDR(
                    session?.fixedFineAmount ?? DEFAULT_FIXED_FINE_AMOUNT
                  )}
                </Text>
              </View>
            </View>

            {/* Action Buttons based on Session Status */}
            <View style={styles.statusActionSection}>
              {currentStatus !== 'SELESAI' && session && (
                <TouchableOpacity
                  style={styles.graceConfigBtn}
                  onPress={() => setGraceModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Feather name="sliders" size={14} color={theme.colors.textPrimary} />
                  <Text style={styles.graceConfigBtnText}>
                    Atur Grace Period & Tarif Denda
                  </Text>
                </TouchableOpacity>
              )}
              {currentStatus === 'BELUM_DIBUKA' && (
                <TouchableOpacity
                  style={styles.openSessionBtn}
                  onPress={handleOpenSessionPress}
                  disabled={isUpdatingStatus}
                  activeOpacity={0.85}
                >
                  {isUpdatingStatus ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Feather name="play-circle" size={17} color="#FFFFFF" style={styles.btnIcon} />
                      <Text style={styles.openSessionBtnText}>
                        Buka Sesi Praktikum
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {currentStatus === 'BERJALAN' && (
                <View style={styles.runningActionGroup}>
                  <View style={styles.liveIndicatorBox}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveText}>
                      {isOnlineSession
                        ? 'Sesi Online berjalan. Bagikan QR Code di bawah ke praktikan.'
                        : `Sesi sedang berjalan. Praktikan dapat presensi dalam radius ${activeRadiusMeters} m.`}
                    </Text>
                  </View>

                  {isOnlineSession && (
                    <View style={styles.qrCard}>
                      <Text style={styles.qrTitle}>QR Code Presensi Online</Text>
                      <Text style={styles.qrSubtitle}>
                        Praktikan dapat memindai QR Code ini untuk absensi jarak jauh (lokasi tidak dilacak).
                      </Text>

                      <View style={styles.qrCenter}>
                        {session?.qrToken ? (
                          <QRCodeDisplay value={session.qrToken} size={200} />
                        ) : (
                          <Text style={styles.qrMissingText}>
                            QR Code belum dibuat. Tekan tombol di bawah untuk membuat QR.
                          </Text>
                        )}
                      </View>

                      <TouchableOpacity
                        style={styles.regenQrBtn}
                        onPress={handleRegenerateQr}
                        disabled={updatingAction}
                        activeOpacity={0.8}
                      >
                        {updatingAction ? (
                          <ActivityIndicator size="small" color="#1D4ED8" />
                        ) : (
                          <>
                            <Feather name="refresh-cw" size={14} color="#1D4ED8" />
                            <Text style={styles.regenQrBtnText}>
                              {session?.qrToken ? 'Perbarui QR Code' : 'Generate QR Code'}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}

                  {!isOnlineSession && !activeRegisteredLab && (
                    <TouchableOpacity
                      style={styles.updateLocBtn}
                      onPress={handleUpdateAssistantLocation}
                      disabled={updatingAction}
                      activeOpacity={0.8}
                    >
                      {updatingAction ? (
                        <ActivityIndicator size="small" color="#92400E" />
                      ) : (
                        <>
                          <Feather name="crosshair" size={14} color="#92400E" />
                          <Text style={styles.updateLocBtnText}>
                            Perbarui Posisi Device Asprak (100 m)
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.closeSessionBtn}
                    onPress={handleCloseSessionPress}
                    disabled={isUpdatingStatus}
                    activeOpacity={0.85}
                  >
                    {isUpdatingStatus ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <>
                        <Feather name="check-circle" size={16} color="#FFFFFF" style={styles.btnIcon} />
                        <Text style={styles.closeSessionBtnText}>
                          Tutup & Selesaikan Sesi
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {currentStatus === 'SELESAI' && (
                <View style={styles.endedNoticeBox}>
                  <Feather name="check-circle" size={16} color="#991B1B" style={styles.btnIcon} />
                  <Text style={styles.endedNoticeText}>
                    Sesi praktikum telah ditutup secara permanen.
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* Real-time Attendance Recap List */}
          {attendanceLoading ? (
            <LoadingState message="Memuat rekapitulasi kehadiran..." />
          ) : attendanceError ? (
            <ErrorState message={attendanceError} />
          ) : (
            <AttendanceRecapList attendees={attendanceList} />
          )}
        </ScrollView>

        {/* Status Confirmation Modal */}
        <ConfirmModal
          visible={modalVisible}
          title={
            pendingAction === 'OPEN'
              ? 'Buka Sesi Praktikum?'
              : 'Tutup Sesi Praktikum?'
          }
          message={
            pendingAction === 'OPEN'
              ? isOnlineSession
                ? 'Sesi Online akan dibuka dengan QR Code untuk presensi jarak jauh (lokasi tidak dilacak).'
                : activeRegisteredLab
                ? `Membuka sesi di ${activeRegisteredLab.name} memvalidasi posisi Anda berada dalam radius ${activeRadiusMeters} meter dari koordinat lab.`
                : `Membuka sesi di tempat lainnya akan merekam posisi device Anda sebagai acuan radius ${activeRadiusMeters} meter.`
              : 'Menutup sesi akan mengakhiri pengisian presensi. Praktikan tidak akan dapat mengisi presensi lagi.'
          }
          confirmText={
            pendingAction === 'OPEN' ? 'Ya, Buka Sesi' : 'Ya, Tutup Sesi'
          }
          confirmVariant={pendingAction === 'OPEN' ? 'primary' : 'danger'}
          onConfirm={handleConfirmStatusChange}
          onCancel={() => setModalVisible(false)}
        />

        {/* Edit Lab Location Modal */}
        <EditLabLocationModal
          visible={editLabModalVisible}
          lab={matchedLab}
          onClose={() => setEditLabModalVisible(false)}
        />

        {/* Grace Period & Fine Configuration Modal (Sprint 4 Dev 2) */}
        <GracePeriodConfigModal
          visible={graceModalVisible}
          session={session}
          onClose={() => setGraceModalVisible(false)}
        />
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    marginBottom: 6,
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
    ...theme.shadows.subtle,
  },
  headerTitleGroup: {
    marginLeft: 14,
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
  sessionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xxl,
    padding: 20,
    marginBottom: 16,
    ...theme.shadows.card,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  titleWrapper: {
    flex: 1,
    marginRight: 10,
  },
  courseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  moduleName: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  badgeBelumDibuka: {
    backgroundColor: theme.colors.status.belumDibuka.bg,
    borderColor: theme.colors.status.belumDibuka.border,
  },
  badgeTextBelumDibuka: {
    color: theme.colors.status.belumDibuka.text,
  },
  badgeBerjalan: {
    backgroundColor: theme.colors.status.berjalan.bg,
    borderColor: theme.colors.status.berjalan.border,
  },
  badgeTextBerjalan: {
    color: theme.colors.status.berjalan.text,
  },
  badgeSelesai: {
    backgroundColor: theme.colors.status.selesai.bg,
    borderColor: theme.colors.status.selesai.border,
  },
  badgeTextSelesai: {
    color: theme.colors.status.selesai.text,
  },
  metaDivider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginVertical: 14,
  },
  metaGrid: {
    gap: 8,
    marginBottom: 16,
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
  statusActionSection: {
    marginTop: 4,
  },
  openSessionBtn: {
    backgroundColor: theme.colors.textPrimary,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.subtle,
  },
  openSessionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  runningActionGroup: {
    gap: 10,
  },
  liveIndicatorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    padding: 10,
    borderRadius: theme.borderRadius.md,
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#166534',
  },
  liveText: {
    fontSize: 11,
    color: '#166534',
    fontWeight: '600',
    flex: 1,
  },
  qrCard: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  qrTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E3A8A',
  },
  qrSubtitle: {
    fontSize: 12,
    color: '#1D4ED8',
    textAlign: 'center',
    lineHeight: 17,
  },
  qrCenter: {
    marginVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrMissingText: {
    fontSize: 12,
    color: '#DC2626',
    textAlign: 'center',
  },
  regenQrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  regenQrBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  updateLocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: theme.borderRadius.md,
    paddingVertical: 10,
  },
  updateLocBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  closeSessionBtn: {
    backgroundColor: '#DC2626',
    borderRadius: theme.borderRadius.md,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeSessionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  endedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    padding: 12,
    borderRadius: theme.borderRadius.md,
    gap: 6,
  },
  endedNoticeText: {
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '600',
  },
  btnIcon: {
    marginRight: 6,
  },
  graceConfigBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 10,
    marginBottom: 10,
  },
  graceConfigBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
});

export default AssistantSessionScreen;
