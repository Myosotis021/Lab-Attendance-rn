import React from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { BulkInsertType, BulkParsedRow } from '../types/models';
import { getTemplateInfo } from '../utils/templateDownloader';
import { theme } from '../theme';

interface BulkDataPreviewListProps {
  rows: BulkParsedRow[];
  type: BulkInsertType;
  onToggleAccept: (rowId: string, accept: boolean) => void;
  onEditCell: (rowId: string, fieldKey: string, value: string) => void;
}

const FIELD_LABELS: Record<string, string> = {
  nama_lab: 'Nama Lab',
  gedung: 'Gedung',
  latitude: 'Latitude',
  longitude: 'Longitude',
  radius_meter: 'Radius (m)',
  toleransi_terlambat_menit: 'Toleransi (mnt)',
  nim: 'NIM (14 digit)',
  nip_nim: 'NIP / NIM',
  nama: 'Nama Lengkap',
  email: 'Email',
  lab_id: 'ID Lab',
};

export const BulkDataPreviewList: React.FC<BulkDataPreviewListProps> = ({
  rows,
  type,
  onToggleAccept,
  onEditCell,
}) => {
  const template = getTemplateInfo(type);

  if (rows.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      {rows.map((row, index) => {
        const statusColor = !row.isAccepted
          ? '#64748B'
          : row.isValid
          ? '#16A34A'
          : '#DC2626';

        const statusLabel = !row.isAccepted
          ? 'Ditolak (Skip)'
          : row.isValid
          ? 'Valid & Diterima'
          : 'Perlu Perbaikan';

        return (
          <View
            key={row.id}
            style={[
              styles.rowCard,
              !row.isAccepted && styles.rowCardDenied,
              row.isAccepted && !row.isValid && styles.rowCardInvalid,
            ]}
          >
            {/* Header Baris */}
            <View style={styles.rowHeader}>
              <View style={styles.rowHeaderLeft}>
                <Text style={styles.rowNumber}>Baris #{index + 1}</Text>
                <View
                  style={[
                    styles.statusBadge,
                    { borderColor: statusColor, backgroundColor: `${statusColor}15` },
                  ]}
                >
                  <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                    {statusLabel}
                  </Text>
                </View>
              </View>

              <View style={styles.actionGroup}>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    row.isAccepted && styles.acceptBtnActive,
                  ]}
                  onPress={() => onToggleAccept(row.id, true)}
                >
                  <Feather
                    name="check"
                    size={14}
                    color={row.isAccepted ? '#FFFFFF' : '#16A34A'}
                  />
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: row.isAccepted ? '#FFFFFF' : '#16A34A' },
                    ]}
                  >
                    Accept
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    !row.isAccepted && styles.denyBtnActive,
                  ]}
                  onPress={() => onToggleAccept(row.id, false)}
                >
                  <Feather
                    name="x"
                    size={14}
                    color={!row.isAccepted ? '#FFFFFF' : '#DC2626'}
                  />
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: !row.isAccepted ? '#FFFFFF' : '#DC2626' },
                    ]}
                  >
                    Deny
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Daftar Error jika ada */}
            {row.errors.length > 0 && (
              <View style={styles.errorBox}>
                {row.errors.map((err, i) => (
                  <Text key={i} style={styles.errorText}>
                    • {err}
                  </Text>
                ))}
              </View>
            )}

            {/* Field Editable Inline */}
            <View style={styles.fieldsGrid}>
              {template.headers.map((key) => {
                const value = String(row.data[key] ?? '');
                const isEmpty = value.trim() === '';
                return (
                  <View key={key} style={styles.fieldItem}>
                    <Text style={styles.fieldLabel}>
                      {FIELD_LABELS[key] || key}
                    </Text>
                    <TextInput
                      style={[
                        styles.fieldInput,
                        isEmpty && styles.fieldInputEmpty,
                      ]}
                      value={value}
                      placeholder={`Isi ${FIELD_LABELS[key] || key}...`}
                      placeholderTextColor="#94A3B8"
                      onChangeText={(txt) => onEditCell(row.id, key, txt)}
                      autoCapitalize="none"
                    />
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  rowCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  rowCardDenied: {
    opacity: 0.65,
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
  },
  rowCardInvalid: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FFFBFB',
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    flexWrap: 'wrap',
    gap: 8,
  },
  rowHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowNumber: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  actionGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#FFFFFF',
  },
  acceptBtnActive: {
    backgroundColor: '#16A34A',
    borderColor: '#16A34A',
  },
  denyBtnActive: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    padding: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    fontSize: 11,
    color: '#DC2626',
    fontWeight: '600',
  },
  fieldsGrid: {
    gap: 8,
  },
  fieldItem: {
    gap: 3,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  fieldInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: theme.colors.textPrimary,
  },
  fieldInputEmpty: {
    borderColor: '#F59E0B',
    backgroundColor: '#FFFBEB',
  },
});

export default BulkDataPreviewList;
