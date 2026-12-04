import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { BulkInsertType, BulkParsedRow, LabLocationExtended } from '../types/models';
import { useAuth } from '../hooks/useAuth';
import { listenLabsExtended } from '../services/labLocationService';
import {
  parseBulkInput,
  validateBulkRow,
  commitBulkInsert,
} from '../services/bulkInsertService';
import {
  downloadOrShareTemplate,
  getTemplateInfo,
} from '../utils/templateDownloader';
import { BulkDataPreviewList } from '../components/BulkDataPreviewList';
import { ErrorState } from '../components/ErrorState';
import { getErrorMessage } from '../utils/getErrorMessage';
import { theme } from '../theme';

const BULK_TABS: { type: BulkInsertType; label: string }[] = [
  { type: 'LAB', label: '1. Lab / MK' },
  { type: 'PRAKTIKAN', label: '2. Praktikan' },
  { type: 'ASPRAK', label: '3. Asprak' },
];

export const BulkInsertScreen: React.FC = () => {
  const router = useRouter();
  const { profile } = useAuth();
  const scrollViewRef = useRef<any>(null);

  const [activeType, setActiveType] = useState<BulkInsertType>('LAB');
  const [courseTitle, setCourseTitle] = useState('');
  const [rawInput, setRawInput] = useState('');
  const [parsedRows, setParsedRows] = useState<BulkParsedRow[]>([]);
  const [labs, setLabs] = useState<LabLocationExtended[]>([]);
  const [saving, setSaving] = useState(false);
  const [keyboardPadding, setKeyboardPadding] = useState<number>(40);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardPadding(Math.max(e.endCoordinates.height + 40, 300));
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardPadding(40);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (profile?.role !== 'aslab') return;
    const unsub = listenLabsExtended((list) => setLabs(list));
    return () => unsub();
  }, [profile?.role]);

  if (profile?.role !== 'aslab') {
    return (
      <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
        <SafeAreaView style={styles.flexOne}>
          <ErrorState
            title="Akses Ditolak"
            message="Fitur Bulk Insert hanya dapat diakses oleh Asisten Laboratorium (Aslab)."
            onRetry={() => router.replace('/')}
            retryText="Kembali ke Beranda"
          />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const availableLabIds = labs.map((l) => l.id);
  const templateInfo = getTemplateInfo(activeType);

  const handleSwitchType = (nextType: BulkInsertType) => {
    setActiveType(nextType);
    setRawInput('');
    setParsedRows([]);
  };

  const handleDownloadTemplate = async () => {
    const res = await downloadOrShareTemplate(activeType);
    if (!res.shared) {
      Alert.alert(
        res.template.filename,
        `Header kolom:\n${res.template.headers.join(', ')}`
      );
    }
  };

  const handleLoadSample = () => {
    setRawInput(templateInfo.sampleCsv);
  };

  const handleParse = () => {
    if (!rawInput.trim()) {
      Alert.alert('Input Kosong', 'Silakan tempel data CSV/JSON atau muat contoh terlebih dahulu.');
      return;
    }

    try {
      const rows = parseBulkInput(rawInput, activeType, availableLabIds);
      if (rows.length === 0) {
        Alert.alert('Tidak Ada Data', 'Tidak ada baris data yang terbaca.');
        return;
      }
      setParsedRows(rows);
    } catch (err: unknown) {
      Alert.alert(
        'Format Tidak Valid',
        err instanceof Error ? err.message : 'Gagal membaca format CSV/JSON.'
      );
    }
  };

  const handleToggleAccept = (rowId: string, accept: boolean) => {
    setParsedRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, isAccepted: accept } : r))
    );
  };

  const handleEditCell = (rowId: string, fieldKey: string, value: string) => {
    setParsedRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const nextData = { ...r.data, [fieldKey]: value };
        const errors = validateBulkRow(nextData, activeType, availableLabIds);
        const isValid = errors.length === 0;
        return {
          ...r,
          data: nextData,
          errors,
          isValid,
        };
      })
    );
  };

  const readyToSaveCount = parsedRows.filter((r) => r.isAccepted && r.isValid).length;

  const handleCommit = async () => {
    if (readyToSaveCount === 0) {
      Alert.alert(
        'Belum Ada Data Valid',
        'Pastikan minimal ada 1 baris berstatus Valid & Accepted sebelum menyimpan.'
      );
      return;
    }

    try {
      setSaving(true);
      const { savedCount } = await commitBulkInsert({
        type: activeType,
        rows: parsedRows,
        actorName: profile.name || 'Aslab',
        actorRole: 'aslab',
        courseTitle,
      });
      Alert.alert(
        'Berhasil Disimpan',
        `${savedCount} baris data ${activeType} berhasil disimpan ke Firestore.`
      );
      setParsedRows([]);
      setRawInput('');
    } catch (err: unknown) {
      Alert.alert('Gagal Menyimpan', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <LinearGradient colors={theme.colors.backgroundGradient} style={styles.flexOne}>
      <SafeAreaView style={styles.flexOne} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />

        {/* Header */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Feather name="arrow-left" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerTitleGroup}>
            <Text style={styles.screenTitle}>Bulk Insert Data</Text>
            <Text style={styles.screenSubtitle}>
              3 Modul Impor Terpisah: Lab, Praktikan & Asprak
            </Text>
          </View>
        </View>

        {/* 3 Separate Mode Tabs */}
        <View style={styles.tabsRow}>
          {BULK_TABS.map((tab) => {
            const active = activeType === tab.type;
            return (
              <TouchableOpacity
                key={tab.type}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => handleSwitchType(tab.type)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: keyboardPadding },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* Template & Info Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Template: {templateInfo.filename}</Text>
            <Text style={styles.cardDesc}>{templateInfo.description}</Text>
            <Text style={styles.headerPreview}>
              Kolom: {templateInfo.headers.join(', ')}
            </Text>

            {activeType !== 'LAB' && labs.length > 0 && (
              <Text style={styles.labIdsHint}>
                ID Lab tersedia: {labs.map((l) => `${l.id} (${l.name})`).join(' • ')}
              </Text>
            )}

            <View style={styles.templateActions}>
              <TouchableOpacity
                style={styles.downloadBtn}
                onPress={handleDownloadTemplate}
              >
                <Feather name="download" size={14} color="#1D4ED8" />
                <Text
                  style={styles.downloadBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Unduh / Bagikan
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sampleBtn}
                onPress={handleLoadSample}
              >
                <Feather name="file-text" size={14} color="#15803D" />
                <Text
                  style={styles.sampleBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Muat Contoh CSV
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Input Card */}
          <View style={styles.card}>
            {activeType === 'LAB' && (
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Mata Kuliah (Opsional)</Text>
                <TextInput
                  style={styles.singleInput}
                  placeholder="Contoh: Pemrograman Perangkat Komputasi"
                  placeholderTextColor={theme.colors.textMuted}
                  value={courseTitle}
                  onChangeText={setCourseTitle}
                  onFocus={() => {
                    setKeyboardPadding((prev) => Math.max(prev, 300));
                    setTimeout(() => {
                      scrollViewRef.current?.scrollTo({ y: 170, animated: true });
                    }, 100);
                  }}
                />
              </View>
            )}

            <Text style={styles.inputLabel}>Data CSV atau JSON *</Text>
            <TextInput
              style={styles.textArea}
              placeholder={`Tempel data CSV (${templateInfo.headers.join(',')}) atau JSON array...`}
              placeholderTextColor={theme.colors.textMuted}
              value={rawInput}
              onChangeText={setRawInput}
              onFocus={() => {
                setKeyboardPadding((prev) => Math.max(prev, 320));
                setTimeout(() => {
                  scrollViewRef.current?.scrollTo({ y: 240, animated: true });
                }, 100);
              }}
              multiline
              numberOfLines={6}
              autoCapitalize="none"
            />

            <TouchableOpacity style={styles.parseBtn} onPress={handleParse}>
              <Feather name="eye" size={16} color="#FFFFFF" />
              <Text style={styles.parseBtnText}>Parse & Preview Data</Text>
            </TouchableOpacity>
          </View>

          {/* Preview ScrollView Section */}
          {parsedRows.length > 0 && (
            <View style={styles.previewSection}>
              <View style={styles.previewHeader}>
                <Text style={styles.previewTitle}>
                  Preview Data ({parsedRows.length} baris)
                </Text>
                <Text style={styles.previewSubtitle}>
                  {readyToSaveCount} siap disimpan
                </Text>
              </View>

              <BulkDataPreviewList
                rows={parsedRows}
                type={activeType}
                onToggleAccept={handleToggleAccept}
                onEditCell={handleEditCell}
              />

              <TouchableOpacity
                style={[
                  styles.saveAllBtn,
                  (saving || readyToSaveCount === 0) && styles.saveAllBtnDisabled,
                ]}
                onPress={handleCommit}
                disabled={saving || readyToSaveCount === 0}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Feather name="check-circle" size={18} color="#FFFFFF" />
                    <Text style={styles.saveAllBtnText}>
                      Simpan Semua yang Valid ({readyToSaveCount})
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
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
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 14,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  cardDesc: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerPreview: {
    fontSize: 11,
    color: '#334155',
    backgroundColor: '#F1F5F9',
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  labIdsHint: {
    fontSize: 11,
    color: '#0369A1',
    backgroundColor: '#E0F2FE',
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  templateActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  downloadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  downloadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
    flexShrink: 1,
  },
  sampleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  sampleBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
    flexShrink: 1,
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    marginBottom: 6,
  },
  singleInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: theme.colors.textPrimary,
  },
  textArea: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    color: theme.colors.textPrimary,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  parseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 12,
  },
  parseBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  previewSection: {
    gap: 12,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  previewSubtitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  saveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#16A34A',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 6,
  },
  saveAllBtnDisabled: {
    opacity: 0.5,
  },
  saveAllBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});

export default BulkInsertScreen;
