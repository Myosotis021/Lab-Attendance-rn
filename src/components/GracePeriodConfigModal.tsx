import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SessionItem } from '../types/models';
import {
  DEFAULT_FIXED_FINE_AMOUNT,
  DEFAULT_GRACE_PERIOD_MINUTES,
} from '../services/fineService';
import { updateSessionGraceConfig } from '../services/sessionService';
import { theme } from '../theme';

export interface GracePeriodConfigModalProps {
  visible: boolean;
  session: SessionItem | null;
  onClose: () => void;
  onSaved?: (config: {
    gracePeriodMinutes: number;
    fixedFineAmount: number;
  }) => void;
}

const PRESET_MINUTES = [5, 10, 15, 30];

export const GracePeriodConfigModal: React.FC<GracePeriodConfigModalProps> = ({
  visible,
  session,
  onClose,
  onSaved,
}) => {
  const [prevSessionKey, setPrevSessionKey] = useState<string>('');
  const [graceInput, setGraceInput] = useState<string>(
    String(DEFAULT_GRACE_PERIOD_MINUTES)
  );
  const [fineInput, setFineInput] = useState<string>(
    String(DEFAULT_FIXED_FINE_AMOUNT)
  );
  const [saving, setSaving] = useState<boolean>(false);

  // Sinkronisasi state saat sesi atau modal berubah tanpa useEffect setState
  const currentKey = `${visible ? '1' : '0'}_${session?.id || ''}`;
  if (visible && session && currentKey !== prevSessionKey) {
    setPrevSessionKey(currentKey);
    setGraceInput(
      String(
        typeof session.gracePeriodMinutes === 'number'
          ? session.gracePeriodMinutes
          : DEFAULT_GRACE_PERIOD_MINUTES
      )
    );
    setFineInput(
      String(
        typeof session.fixedFineAmount === 'number'
          ? session.fixedFineAmount
          : DEFAULT_FIXED_FINE_AMOUNT
      )
    );
  } else if (!visible && prevSessionKey !== '') {
    setPrevSessionKey('');
  }

  const handleSave = async () => {
    if (!session) return;

    const graceNum = parseInt(graceInput.trim(), 10);
    const fineNum = parseInt(fineInput.trim(), 10);

    if (isNaN(graceNum) || graceNum < 0 || graceNum > 120) {
      Alert.alert(
        'Input Tidak Valid',
        'Durasi toleransi (grace period) harus antara 0 sampai 120 menit.'
      );
      return;
    }

    if (isNaN(fineNum) || fineNum < 0) {
      Alert.alert(
        'Input Tidak Valid',
        'Tarif denda keterlambatan tidak boleh negatif.'
      );
      return;
    }

    try {
      setSaving(true);
      await updateSessionGraceConfig(session.id, {
        gracePeriodMinutes: graceNum,
        fixedFineAmount: fineNum,
      });
      onSaved?.({
        gracePeriodMinutes: graceNum,
        fixedFineAmount: fineNum,
      });
      Alert.alert(
        'Konfigurasi Disimpan',
        `Grace period sesi diatur menjadi ${graceNum} menit dengan denda Rp ${fineNum.toLocaleString('id-ID')}.`
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi grace period.';
      Alert.alert('Gagal Menyimpan', msg);
    } finally {
      setSaving(false);
    }
  };

  if (!session) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <Pressable
        style={styles.overlay}
        onPress={() => {
          if (!saving) onClose();
        }}
      >
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <View style={styles.headerRow}>
            <View style={styles.headerTextCol}>
              <Text style={styles.title}>Atur Toleransi Keterlambatan</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {session.courseTitle} • {session.moduleName}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              disabled={saving}
              style={styles.closeBtn}
            >
              <Feather name="x" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Durasi Grace Period (Menit)</Text>
          <View style={styles.presetRow}>
            {PRESET_MINUTES.map((mins) => {
              const active = graceInput === String(mins);
              return (
                <TouchableOpacity
                  key={mins}
                  style={[styles.presetChip, active && styles.presetChipActive]}
                  onPress={() => setGraceInput(String(mins))}
                  disabled={saving}
                >
                  <Text
                    style={[
                      styles.presetChipText,
                      active && styles.presetChipTextActive,
                    ]}
                  >
                    {mins} mnt
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextInput
            style={styles.input}
            value={graceInput}
            onChangeText={setGraceInput}
            keyboardType="number-pad"
            placeholder="Contoh: 15"
            editable={!saving}
          />
          <Text style={styles.helperText}>
            Presensi ≤ batas toleransi tercatat TEPAT WAKTU; melewati batas akan
            tercatat TERLAMBAT dan memicu tagihan denda.
          </Text>

          <Text style={styles.label}>Tarif Denda Tetap (Rupiah)</Text>
          <TextInput
            style={styles.input}
            value={fineInput}
            onChangeText={setFineInput}
            keyboardType="number-pad"
            placeholder="Contoh: 10000"
            editable={!saving}
          />

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={saving}
            >
              <Text style={styles.cancelBtnText}>Batal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Simpan</Text>
              )}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xxl,
    padding: 20,
    ...theme.shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  headerTextCol: {
    flex: 1,
    marginRight: 8,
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
    padding: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: 6,
    marginTop: 6,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSubtle,
    alignItems: 'center',
  },
  presetChipActive: {
    borderColor: theme.colors.textPrimary,
    backgroundColor: theme.colors.textPrimary,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  presetChipTextActive: {
    color: '#FFFFFF',
  },
  input: {
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.textPrimary,
    marginBottom: 6,
  },
  helperText: {
    fontSize: 11,
    color: theme.colors.textMuted,
    lineHeight: 16,
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSubtle,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  saveBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.textPrimary,
    alignItems: 'center',
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});

export default GracePeriodConfigModal;
