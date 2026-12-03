import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AttendanceRecord, FineBill, SessionItem } from '../types/models';
import {
  DEFAULT_FIXED_FINE_AMOUNT,
  DEFAULT_GRACE_PERIOD_MINUTES,
  computeLateness,
  formatCurrencyIDR,
} from '../services/fineService';
import { JAKARTA_TZ, toJakartaDate } from '../utils/timeUtils';

export interface FineSummaryCardProps {
  session: SessionItem;
  attendanceRecord?: AttendanceRecord | null;
  fine?: FineBill | null;
  isExcusedAbsence?: boolean;
  onPressViewFines?: () => void;
}

function formatDeadlineWIB(isoString: string): string {
  const d = toJakartaDate(isoString);
  if (!d) return '-';
  try {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
    return `${formatted.replace(/\./g, ':')} WIB`;
  } catch {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} WIB`;
  }
}

function getFineStatusText(status?: FineBill['status']): string {
  switch (status) {
    case 'PAID':
      return 'Lunas';
    case 'PENDING':
      return 'Menunggu Pembayaran';
    case 'EXCUSED':
      return 'Dibebaskan (Izin)';
    case 'UNPAID':
    default:
      return 'Belum Dibayar';
  }
}

export const FineSummaryCard: React.FC<FineSummaryCardProps> = ({
  session,
  attendanceRecord,
  fine,
  isExcusedAbsence = false,
  onPressViewFines,
}) => {
  const graceMinutes =
    typeof session.gracePeriodMinutes === 'number'
      ? session.gracePeriodMinutes
      : DEFAULT_GRACE_PERIOD_MINUTES;
  const fixedFineAmount =
    typeof session.fixedFineAmount === 'number'
      ? session.fixedFineAmount
      : DEFAULT_FIXED_FINE_AMOUNT;

  const currentCheck = computeLateness(
    session.scheduledAt,
    new Date(),
    graceMinutes
  );

  // 1. Excused Absence (Izin sudah diterima)
  if (isExcusedAbsence) {
    return (
      <View style={[styles.card, styles.cardExcused]}>
        <View style={styles.headerRow}>
          <View style={[styles.iconBox, styles.iconBoxExcused]}>
            <Feather name="file-text" size={18} color="#1D4ED8" />
          </View>
          <View style={styles.headerTextCol}>
            <Text style={[styles.title, { color: '#1E3A8A' }]}>
              Izin Resmi (Excused Absence)
            </Text>
            <Text style={styles.subtitle}>
              Izin Anda disetujui • Bebas Denda Keterlambatan
            </Text>
          </View>
        </View>
        <Text style={[styles.bodyText, { color: '#1E40AF' }]}>
          Status Anda tercatat tidak hadir dengan izin resmi. Tidak ada tagihan
          denda yang dibuat dan catatan kehadiran tidak diubah menjadi hadir.
        </Text>
      </View>
    );
  }

  // 2. Sudah presensi & tercatat TERLAMBAT atau memiliki tagihan denda
  const isLate =
    attendanceRecord?.punctuality === 'TERLAMBAT' || Boolean(fine);

  if (attendanceRecord && isLate) {
    const latenessMinutes =
      fine?.latenessMinutes ?? attendanceRecord.latenessMinutes ?? 1;
    const fineNominal = fine?.fineAmount ?? fixedFineAmount;
    const fineStatus = fine?.status || 'UNPAID';
    const isPaid = fineStatus === 'PAID';

    return (
      <View
        style={[
          styles.card,
          isPaid ? styles.cardPaidFine : styles.cardLate,
        ]}
      >
        <View style={styles.headerRow}>
          <View
            style={[
              styles.iconBox,
              isPaid ? styles.iconBoxPaid : styles.iconBoxLate,
            ]}
          >
            <Feather
              name={isPaid ? 'check-circle' : 'alert-triangle'}
              size={18}
              color={isPaid ? '#15803D' : '#B91C1C'}
            />
          </View>
          <View style={styles.headerTextCol}>
            <Text
              style={[
                styles.title,
                { color: isPaid ? '#166534' : '#991B1B' },
              ]}
            >
              Status: TERLAMBAT ({latenessMinutes} menit)
            </Text>
            <Text style={styles.subtitle}>
              Toleransi: {graceMinutes} mnt • Denda: {formatCurrencyIDR(fineNominal)}
            </Text>
          </View>
          <View
            style={[
              styles.statusPill,
              isPaid ? styles.pillPaid : styles.pillUnpaid,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                { color: isPaid ? '#15803D' : '#B91C1C' },
              ]}
            >
              {getFineStatusText(fineStatus)}
            </Text>
          </View>
        </View>

        <Text style={styles.bodyText}>
          Presensi melewati batas toleransi ({graceMinutes} menit). Pembayaran
          denda hanya melunasi tagihan dan tidak mengubah status kehadiran
          (tetap tercatat Terlambat).
        </Text>

        {onPressViewFines ? (
          <TouchableOpacity
            style={styles.viewFinesBtn}
            onPress={onPressViewFines}
            activeOpacity={0.8}
          >
            <Feather name="credit-card" size={14} color="#FFFFFF" />
            <Text style={styles.viewFinesBtnText}>
              {isPaid ? 'Lihat Riwayat Denda' : 'Lihat & Bayar Tagihan Denda'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // 3. Sudah presensi & TEPAT WAKTU
  if (attendanceRecord) {
    return (
      <View style={[styles.card, styles.cardOnTime]}>
        <View style={styles.headerRow}>
          <View style={[styles.iconBox, styles.iconBoxOnTime]}>
            <Feather name="clock" size={18} color="#15803D" />
          </View>
          <View style={styles.headerTextCol}>
            <Text style={[styles.title, { color: '#166534' }]}>
              Tepat Waktu • Bebas Denda
            </Text>
            <Text style={styles.subtitle}>
              Presensi berada dalam batas toleransi {graceMinutes} menit.
            </Text>
          </View>
        </View>
      </View>
    );
  }

  // 4. Belum presensi: Tampilkan informasi grace period & tarif denda sesi
  const pastGraceNow = Boolean(session.scheduledAt) && currentCheck.isLate;
  return (
    <View
      style={[
        styles.card,
        pastGraceNow ? styles.cardWarning : styles.cardNeutral,
      ]}
    >
      <View style={styles.headerRow}>
        <View
          style={[
            styles.iconBox,
            pastGraceNow ? styles.iconBoxWarning : styles.iconBoxNeutral,
          ]}
        >
          <Feather
            name="clock"
            size={18}
            color={pastGraceNow ? '#B45309' : '#374151'}
          />
        </View>
        <View style={styles.headerTextCol}>
          <Text
            style={[
              styles.title,
              { color: pastGraceNow ? '#92400E' : '#111827' },
            ]}
          >
            {pastGraceNow
              ? `Melewati Grace Period (${currentCheck.latenessMinutes} mnt)`
              : `Grace Period: ${graceMinutes} Menit`}
          </Text>
          <Text style={styles.subtitle}>
            {session.scheduledAt
              ? `Batas tepat waktu: ${formatDeadlineWIB(currentCheck.deadlineIso)} • Denda terlambat: ${formatCurrencyIDR(fixedFineAmount)}`
              : `Denda keterlambatan: ${formatCurrencyIDR(fixedFineAmount)}`}
          </Text>
        </View>
      </View>
      <Text style={styles.bodyText}>
        {pastGraceNow
          ? `Presensi saat ini akan tercatat TERLAMBAT dan otomatis membuat 1 tagihan denda ${formatCurrencyIDR(fixedFineAmount)}.`
          : `Presensi maksimal pada batas toleransi berstatus TEPAT WAKTU dan bebas denda.`}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1.2,
    padding: 14,
    marginVertical: 8,
  },
  cardNeutral: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
  },
  cardWarning: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  cardOnTime: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  cardLate: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  cardPaidFine: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  cardExcused: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxNeutral: {
    backgroundColor: '#E5E7EB',
  },
  iconBoxWarning: {
    backgroundColor: '#FEF3C7',
  },
  iconBoxOnTime: {
    backgroundColor: '#DCFCE7',
  },
  iconBoxLate: {
    backgroundColor: '#FEE2E2',
  },
  iconBoxPaid: {
    backgroundColor: '#DCFCE7',
  },
  iconBoxExcused: {
    backgroundColor: '#DBEAFE',
  },
  headerTextCol: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  pillUnpaid: {
    backgroundColor: '#FEE2E2',
  },
  pillPaid: {
    backgroundColor: '#DCFCE7',
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  bodyText: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 8,
    lineHeight: 17,
  },
  viewFinesBtn: {
    marginTop: 10,
    backgroundColor: '#111827',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  viewFinesBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});

export default FineSummaryCard;
