import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { LabLocationExtended, LabStatus } from '../types/models';
import {
  listenLabsExtended,
  createLab,
  updateLab,
  deleteLab,
} from '../services/labLocationService';
import { useAuth } from '../hooks/useAuth';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { LabFormModal } from '../components/LabFormModal';
import { MoveStudentLabModal } from '../components/MoveStudentLabModal';
import { getLabStatusLabel } from '../utils/labelUtils';
import { getErrorMessage } from '../utils/getErrorMessage';
import { theme } from '../theme';

export const ManageLabsScreen: React.FC = () => {
  const router = useRouter();
  const { profile } = useAuth();

  const [labs, setLabs] = useState<LabLocationExtended[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formVisible, setFormVisible] = useState(false);
  const [editingLab, setEditingLab] = useState<LabLocationExtended | null>(null);

  const [moveModalVisible, setMoveModalVisible] = useState(false);

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [labToDelete, setLabToDelete] = useState<LabLocationExtended | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (profile?.role !== 'aslab') return;

    const unsub = listenLabsExtended(
      (data) => {
        setLabs(data);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(getErrorMessage(err));
        setLoading(false);
      }
    );

    return () => unsub();
  }, [profile?.role]);

  if (profile?.role !== 'aslab') {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.flexOne}>
          <ErrorState
            title="Akses Ditolak"
            message="Halaman Kelola Laboratorium hanya dapat diakses oleh Asisten Laboratorium (Aslab)."
            onRetry={() => router.replace('/')}
            retryText="Kembali ke Beranda"
          />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const handleOpenCreate = () => {
    setEditingLab(null);
    setFormVisible(true);
  };

  const handleOpenEdit = (lab: LabLocationExtended) => {
    setEditingLab(lab);
    setFormVisible(true);
  };

  const handleSubmitLab = async (data: {
    name: string;
    building: string;
    courseTitle: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    maxLateToleranceMinutes: number;
    description: string;
    status: LabStatus;
  }) => {
    if (editingLab) {
      await updateLab(editingLab.id, data);
      Alert.alert('Berhasil', `Data ${data.name} berhasil diperbarui.`);
    } else {
      await createLab(data, profile.name || 'Aslab', 'aslab');
      Alert.alert('Berhasil', `Laboratorium ${data.name} berhasil ditambahkan.`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!labToDelete) return;
    try {
      setDeleting(true);
      await deleteLab(labToDelete.id);
      setDeleteModalVisible(false);
      setLabToDelete(null);
    } catch (err: unknown) {
      setDeleteModalVisible(false);
      Alert.alert('Gagal Menghapus', getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const renderLabItem = ({ item }: { item: LabLocationExtended }) => {
    const statusColor =
      item.status === 'SEDANG_PRAKTIKUM'
        ? '#16A34A'
        : item.status === 'NONAKTIF'
        ? '#64748B'
        : '#2563EB';

    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <View style={styles.cardTitleGroup}>
            <Text style={styles.labName}>{item.name}</Text>
            <Text style={styles.labBuilding}>{item.building}</Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              { borderColor: statusColor, backgroundColor: `${statusColor}15` },
            ]}
          >
            <Text style={[styles.statusText, { color: statusColor }]}>
              {getLabStatusLabel(item.status)}
            </Text>
          </View>
        </View>

        {item.courseTitle ? (
          <Text style={styles.courseLabel}>MK: {item.courseTitle}</Text>
        ) : null}

        <View style={styles.metaGrid}>
          <View style={styles.metaChip}>
            <Feather name="target" size={12} color={theme.colors.primary} />
            <Text style={styles.metaChipText}>Radius: {item.radiusMeters} m</Text>
          </View>
          <View style={styles.metaChip}>
            <Feather name="clock" size={12} color="#D97706" />
            <Text style={styles.metaChipText}>
              Toleransi: {item.maxLateToleranceMinutes} mnt
            </Text>
          </View>
          <View style={styles.metaChip}>
            <Feather name="users" size={12} color="#16A34A" />
            <Text style={styles.metaChipText}>
              {item.assignedStudentIds?.length || 0} Praktikan •{' '}
              {item.assignedAsprakIds?.length || 0} Asprak
            </Text>
          </View>
        </View>

        <Text style={styles.coordsText}>
          Koordinat: {item.latitude.toFixed(6)}, {item.longitude.toFixed(6)}
        </Text>

        <View style={styles.cardActions}>
          <TouchableOpacity
            style={styles.editBtn}
            onPress={() => handleOpenEdit(item)}
          >
            <Feather name="edit-2" size={13} color={theme.colors.textPrimary} />
            <Text style={styles.editBtnText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => {
              setLabToDelete(item);
              setDeleteModalVisible(true);
            }}
          >
            <Feather name="trash-2" size={13} color="#DC2626" />
            <Text style={styles.deleteBtnText}>Hapus</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
      <SafeAreaView style={styles.flexOne} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />

        {/* Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
          >
            <Feather name="arrow-left" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerTitleGroup}>
            <Text style={styles.screenTitle}>Kelola Laboratorium</Text>
            <Text style={styles.screenSubtitle}>
              CRUD Lab, Radius, Batas Telat & Pemindahan Anggota
            </Text>
          </View>
        </View>

        {/* Action Toolbar */}
        <View style={styles.toolbar}>
          <TouchableOpacity
            style={styles.toolbarBtnPrimary}
            onPress={handleOpenCreate}
          >
            <Feather name="plus" size={15} color="#FFFFFF" />
            <Text style={styles.toolbarBtnPrimaryText}>Tambah Lab</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolbarBtnSecondary}
            onPress={() => setMoveModalVisible(true)}
          >
            <Feather name="repeat" size={14} color={theme.colors.primary} />
            <Text style={styles.toolbarBtnSecondaryText}>Pindah Anggota</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolbarBtnSecondary}
            onPress={() => router.push('/bulk-insert' as any)}
          >
            <Feather name="upload" size={14} color="#16A34A" />
            <Text style={[styles.toolbarBtnSecondaryText, { color: '#16A34A' }]}>
              Bulk Insert
            </Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <LoadingState message="Memuat daftar laboratorium..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setError(null)} />
        ) : labs.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyState
              message="Belum Ada Laboratorium"
              description="Tambahkan laboratorium secara manual atau gunakan fitur Bulk Insert."
            />
          </View>
        ) : (
          <FlatList
            data={labs}
            keyExtractor={(item) => item.id}
            renderItem={renderLabItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />
        )}

        <LabFormModal
          visible={formVisible}
          initialData={editingLab}
          onClose={() => setFormVisible(false)}
          onSubmit={handleSubmitLab}
        />

        <MoveStudentLabModal
          visible={moveModalVisible}
          labs={labs}
          actorName={profile.name || 'Aslab'}
          onClose={() => setMoveModalVisible(false)}
        />

        <ConfirmModal
          visible={deleteModalVisible}
          title="Hapus Laboratorium?"
          message={`Apakah Anda yakin ingin menghapus "${labToDelete?.name}"?`}
          confirmText={deleting ? 'Menghapus...' : 'Ya, Hapus'}
          cancelText="Batal"
          confirmVariant="danger"
          onConfirm={handleConfirmDelete}
          onCancel={() => {
            if (!deleting) {
              setDeleteModalVisible(false);
              setLabToDelete(null);
            }
          }}
        />
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTitleGroup: { flex: 1 },
  screenTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  screenSubtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 1,
  },
  toolbar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toolbarBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  toolbarBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  toolbarBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  toolbarBtnSecondaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 12,
  },
  emptyWrap: {
    flex: 1,
    padding: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  cardTitleGroup: { flex: 1, marginRight: 8 },
  labName: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  labBuilding: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  courseLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primary,
    marginBottom: 8,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  coordsText: {
    fontSize: 11,
    color: theme.colors.textMuted,
    marginBottom: 10,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  editBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
});

export default ManageLabsScreen;
