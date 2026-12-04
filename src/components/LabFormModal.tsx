import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LabLocationExtended, LabStatus } from '../types/models';
import { theme } from '../theme';

interface LabFormModalProps {
  visible: boolean;
  initialData?: LabLocationExtended | null;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    building: string;
    courseTitle: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    maxLateToleranceMinutes: number;
    description: string;
    status: LabStatus;
  }) => Promise<void>;
}

const STATUS_OPTIONS: { value: LabStatus; label: string }[] = [
  { value: 'AKTIF', label: 'Aktif' },
  { value: 'SEDANG_PRAKTIKUM', label: 'Praktikum' },
  { value: 'NONAKTIF', label: 'Nonaktif' },
];

export const LabFormModal: React.FC<LabFormModalProps> = ({
  visible,
  initialData,
  onClose,
  onSubmit,
}) => {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable
        style={[
          styles.backdrop,
          keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
        ]}
        onPress={onClose}
      >
        <Pressable
          style={[
            styles.sheet,
            keyboardHeight > 0 ? { maxHeight: '94%' } : null,
          ]}
          onPress={() => {}}
        >
          <LabFormContent
            key={initialData?.id || 'new'}
            initialData={initialData}
            onClose={onClose}
            onSubmit={onSubmit}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const LabFormContent: React.FC<{
  initialData?: LabLocationExtended | null;
  onClose: () => void;
  onSubmit: LabFormModalProps['onSubmit'];
}> = ({ initialData, onClose, onSubmit }) => {
  const scrollViewRef = useRef<any>(null);
  const [name, setName] = useState(initialData?.name || '');
  const [building, setBuilding] = useState(initialData?.building || '');
  const [courseTitle, setCourseTitle] = useState(initialData?.courseTitle || '');
  const [latitude, setLatitude] = useState(
    String(initialData?.latitude ?? -7.048291)
  );
  const [longitude, setLongitude] = useState(
    String(initialData?.longitude ?? 110.440731)
  );
  const [radiusMeters, setRadiusMeters] = useState(
    String(initialData?.radiusMeters ?? 100)
  );
  const [toleranceMinutes, setToleranceMinutes] = useState(
    String(initialData?.maxLateToleranceMinutes ?? 15)
  );
  const [description, setDescription] = useState(initialData?.description || '');
  const [status, setStatus] = useState<LabStatus>(initialData?.status || 'AKTIF');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    const cleanName = name.trim();
    const cleanBuilding = building.trim();
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    const radNum = Number(radiusMeters);
    const tolNum = Number(toleranceMinutes);

    if (!cleanName) {
      setErrorMsg('Nama laboratorium wajib diisi.');
      return;
    }
    if (!cleanBuilding) {
      setErrorMsg('Nama gedung/lokasi wajib diisi.');
      return;
    }
    if (Number.isNaN(latNum) || latNum < -90 || latNum > 90) {
      setErrorMsg('Latitude harus berupa angka antara -90 hingga 90.');
      return;
    }
    if (Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      setErrorMsg('Longitude harus berupa angka antara -180 hingga 180.');
      return;
    }
    if (Number.isNaN(radNum) || radNum < 5 || radNum > 5000) {
      setErrorMsg('Radius validasi harus antara 5 hingga 5000 meter.');
      return;
    }
    if (Number.isNaN(tolNum) || tolNum < 0 || tolNum > 120) {
      setErrorMsg('Toleransi keterlambatan harus antara 0 hingga 120 menit.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      await onSubmit({
        name: cleanName,
        building: cleanBuilding,
        courseTitle: courseTitle.trim(),
        latitude: latNum,
        longitude: lngNum,
        radiusMeters: radNum,
        maxLateToleranceMinutes: tolNum,
        description: description.trim(),
        status,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data lab.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <View style={styles.headerRow}>
            <Text style={styles.title}>
              {initialData ? 'Edit Laboratorium' : 'Tambah Laboratorium Baru'}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scrollViewRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.scrollBody}
          >
            {errorMsg ? (
              <View style={styles.errorBanner}>
                <Feather name="alert-circle" size={16} color="#DC2626" />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Nama Laboratorium *</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Lab Komputer 1 / Lab B"
              placeholderTextColor={theme.colors.textMuted}
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.label}>Gedung / Lokasi *</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Gedung IF Lt. 2"
              placeholderTextColor={theme.colors.textMuted}
              value={building}
              onChangeText={setBuilding}
            />

            <Text style={styles.label}>Mata Kuliah (Opsional)</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Pemrograman Perangkat Komputasi"
              placeholderTextColor={theme.colors.textMuted}
              value={courseTitle}
              onChangeText={setCourseTitle}
            />

            <View style={styles.twoColRow}>
              <View style={styles.halfCol}>
                <Text style={styles.label}>Latitude *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="-7.048291"
                  placeholderTextColor={theme.colors.textMuted}
                  value={latitude}
                  onChangeText={setLatitude}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <View style={styles.halfCol}>
                <Text style={styles.label}>Longitude *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="110.440731"
                  placeholderTextColor={theme.colors.textMuted}
                  value={longitude}
                  onChangeText={setLongitude}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
            </View>

            <View style={styles.twoColRow}>
              <View style={styles.halfCol}>
                <Text style={styles.label}>Radius Presensi (m) *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="100"
                  placeholderTextColor={theme.colors.textMuted}
                  value={radiusMeters}
                  onChangeText={setRadiusMeters}
                  keyboardType="number-pad"
                />
              </View>
              <View style={styles.halfCol}>
                <Text style={styles.label}>Batas Telat (menit) *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="15"
                  placeholderTextColor={theme.colors.textMuted}
                  value={toleranceMinutes}
                  onChangeText={setToleranceMinutes}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            <Text style={styles.label}>Status Laboratorium</Text>
            <View style={styles.statusRow}>
              {STATUS_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.statusPill,
                    status === opt.value && styles.statusPillActive,
                  ]}
                  onPress={() => setStatus(opt.value)}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      status === opt.value && styles.statusPillTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Deskripsi</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Catatan tambahan mengenai lab..."
              placeholderTextColor={theme.colors.textMuted}
              value={description}
              onChangeText={setDescription}
              onFocus={() => {
                setTimeout(() => {
                  scrollViewRef.current?.scrollToEnd({ animated: true });
                }, 100);
              }}
              multiline
              numberOfLines={3}
            />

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
                onPress={handleSave}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Simpan Lab</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
    </>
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
  scrollBody: {
    paddingBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceSubtle,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.textPrimary,
  },
  textArea: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
  },
  statusRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  statusPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  statusPillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  statusPillTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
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

export default LabFormModal;
