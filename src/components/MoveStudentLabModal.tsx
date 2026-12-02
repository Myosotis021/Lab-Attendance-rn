import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LabLocationExtended, UserProfile } from '../types/models';
import {
  getAllUsersForLabAssignment,
  moveMemberBetweenLabs,
} from '../services/labLocationService';
import { theme } from '../theme';

interface MoveStudentLabModalProps {
  visible: boolean;
  labs: LabLocationExtended[];
  actorName: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const MoveStudentLabModal: React.FC<MoveStudentLabModalProps> = ({
  visible,
  labs,
  actorName,
  onClose,
  onSuccess,
}) => {
  const [memberType, setMemberType] = useState<'PRAKTIKAN' | 'ASPRAK'>('PRAKTIKAN');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [toLabId, setToLabId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    getAllUsersForLabAssignment()
      .then((list) => {
        if (isMounted) {
          setUsers(list);
          setSelectedUserId('');
          setToLabId('');
          setLoadingUsers(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setLoadingUsers(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [visible]);

  const filteredUsers = users.filter((u) => {
    const roles = u.roles || [u.role];
    if (memberType === 'PRAKTIKAN') {
      return roles.includes('praktikan') || u.role === 'praktikan';
    }
    return roles.includes('asisten') || u.role === 'asisten';
  });

  const selectedUser = filteredUsers.find((u) => u.uid === selectedUserId) || null;

  // Temukan lab asal dari user yang dipilih
  const currentLab = selectedUser
    ? labs.find((l) =>
        memberType === 'PRAKTIKAN'
          ? (l.assignedStudentIds || []).includes(selectedUser.uid) ||
            selectedUser.labId === l.id
          : (l.assignedAsprakIds || []).includes(selectedUser.uid) ||
            selectedUser.labId === l.id
      ) || null
    : null;

  const handleConfirmMove = async () => {
    if (!selectedUser) {
      Alert.alert('Pilih Anggota', 'Silakan pilih praktikan/asprak terlebih dahulu.');
      return;
    }
    if (!toLabId) {
      Alert.alert('Pilih Lab Tujuan', 'Silakan pilih laboratorium tujuan.');
      return;
    }
    if (currentLab && currentLab.id === toLabId) {
      Alert.alert('Lab Sama', 'Anggota tersebut sudah berada di laboratorium ini.');
      return;
    }

    const destLab = labs.find((l) => l.id === toLabId);
    if (!destLab) return;

    try {
      setSubmitting(true);
      await moveMemberBetweenLabs({
        memberId: selectedUser.uid,
        memberName: selectedUser.name || selectedUser.email || selectedUser.uid,
        memberType,
        fromLabId: currentLab?.id || null,
        fromLabName: currentLab?.name,
        toLabId: destLab.id,
        toLabName: destLab.name,
        actorName,
      });

      Alert.alert(
        'Pemindahan Berhasil',
        `${selectedUser.name} berhasil dipindahkan ke ${destLab.name} tanpa mengubah jadwal sesi.`
      );
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memindahkan anggota.';
      Alert.alert('Gagal', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Pindah Anggota Antar Lab</Text>
              <Text style={styles.subtitle}>
                Memindahkan praktikan/asprak tanpa mengubah jadwal sesi
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Toggle Praktikan / Asprak */}
          <View style={styles.typeRow}>
            <TouchableOpacity
              style={[
                styles.typePill,
                memberType === 'PRAKTIKAN' && styles.typePillActive,
              ]}
              onPress={() => {
                setMemberType('PRAKTIKAN');
                setSelectedUserId('');
              }}
            >
              <Text
                style={[
                  styles.typePillText,
                  memberType === 'PRAKTIKAN' && styles.typePillTextActive,
                ]}
              >
                Praktikan
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.typePill,
                memberType === 'ASPRAK' && styles.typePillActive,
              ]}
              onPress={() => {
                setMemberType('ASPRAK');
                setSelectedUserId('');
              }}
            >
              <Text
                style={[
                  styles.typePillText,
                  memberType === 'ASPRAK' && styles.typePillTextActive,
                ]}
              >
                Asprak
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.sectionLabel}>
              1. Pilih {memberType === 'PRAKTIKAN' ? 'Praktikan' : 'Asprak'}
            </Text>

            {loadingUsers ? (
              <ActivityIndicator
                color={theme.colors.primary}
                style={{ marginVertical: 16 }}
              />
            ) : filteredUsers.length === 0 ? (
              <Text style={styles.emptyText}>
                Belum ada data {memberType === 'PRAKTIKAN' ? 'praktikan' : 'asprak'}.
              </Text>
            ) : (
              <View style={styles.listBox}>
                {filteredUsers.map((u) => {
                  const isSelected = u.uid === selectedUserId;
                  const labOrigin = labs.find((l) =>
                    memberType === 'PRAKTIKAN'
                      ? (l.assignedStudentIds || []).includes(u.uid) || u.labId === l.id
                      : (l.assignedAsprakIds || []).includes(u.uid) || u.labId === l.id
                  );

                  return (
                    <TouchableOpacity
                      key={u.uid}
                      style={[
                        styles.selectableRow,
                        isSelected && styles.selectableRowActive,
                      ]}
                      onPress={() => setSelectedUserId(u.uid)}
                    >
                      <View style={styles.rowInfo}>
                        <Text style={styles.rowTitle}>{u.name || u.email}</Text>
                        <Text style={styles.rowSub}>
                          {u.nim ? `NIM: ${u.nim}` : u.identifier ? `ID: ${u.identifier}` : u.email}
                          {labOrigin ? ` • Lab saat ini: ${labOrigin.name}` : ' • Belum ada lab'}
                        </Text>
                      </View>
                      {isSelected && (
                        <Feather name="check-circle" size={18} color="#2563EB" />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <Text style={[styles.sectionLabel, { marginTop: 14 }]}>
              2. Pilih Laboratorium Tujuan
            </Text>

            <View style={styles.listBox}>
              {labs.map((lab) => {
                const isDest = toLabId === lab.id;
                const isSameAsOrigin = currentLab?.id === lab.id;

                return (
                  <TouchableOpacity
                    key={lab.id}
                    style={[
                      styles.selectableRow,
                      isDest && styles.selectableRowActive,
                      isSameAsOrigin && styles.selectableRowDisabled,
                    ]}
                    disabled={isSameAsOrigin}
                    onPress={() => setToLabId(lab.id)}
                  >
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowTitle}>
                        {lab.name} {isSameAsOrigin ? '(Lab Asal)' : ''}
                      </Text>
                      <Text style={styles.rowSub}>{lab.building}</Text>
                    </View>
                    {isDest && (
                      <Feather name="check-circle" size={18} color="#16A34A" />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.footerButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onClose}
                disabled={submitting}
              >
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleConfirmMove}
                disabled={submitting || !selectedUser || !toLabId}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Pindahkan Sekarang</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '88%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceSubtle,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  typePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  typePillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  typePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  typePillTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.textSecondary,
    marginBottom: 8,
  },
  listBox: {
    gap: 8,
  },
  selectableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#FFFFFF',
  },
  selectableRowActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  selectableRowDisabled: {
    backgroundColor: '#F1F5F9',
    opacity: 0.6,
  },
  rowInfo: {
    flex: 1,
    marginRight: 8,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  rowSub: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  emptyText: {
    fontSize: 13,
    color: theme.colors.textMuted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  footerButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    marginBottom: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  submitBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});

export default MoveStudentLabModal;
