import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PaymentStatus } from '../types/models';
import { theme } from '../theme';

interface PaymentStatusModalProps {
  visible: boolean;
  status: PaymentStatus;
  orderId?: string;
  amount?: number;
  paymentType?: string;
  onCheckAgain?: () => void;
  onViewHistory?: () => void;
  onClose: () => void;
  checking?: boolean;
}

const STATUS_META: Record<
  PaymentStatus,
  {
    title: string;
    description: string;
    icon: React.ComponentProps<typeof Feather>['name'];
    iconColor: string;
    bgColor: string;
    borderColor: string;
  }
> = {
  success: {
    title: 'Pembayaran Berhasil',
    description:
      'Tagihan denda keterlambatan Anda telah lunas. Status tagihan diperbarui secara otomatis.',
    icon: 'check-circle',
    iconColor: '#166534',
    bgColor: '#DCFCE7',
    borderColor: '#BBF7D0',
  },
  pending: {
    title: 'Menunggu Pembayaran',
    description:
      'Transaksi Anda masih menunggu penyelesaian di Midtrans. Tekan "Cek Status" setelah menyelesaikan simulasi pembayaran.',
    icon: 'clock',
    iconColor: '#92400E',
    bgColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  failed: {
    title: 'Pembayaran Gagal',
    description:
      'Transaksi ditolak atau dibatalkan. Silakan coba lakukan pembayaran ulang.',
    icon: 'x-circle',
    iconColor: '#991B1B',
    bgColor: '#FEE2E2',
    borderColor: '#FECACA',
  },
  expired: {
    title: 'Transaksi Kadaluarsa',
    description:
      'Batas waktu pembayaran untuk transaksi ini telah habis. Silakan buat transaksi baru.',
    icon: 'alert-circle',
    iconColor: '#991B1B',
    bgColor: '#FEE2E2',
    borderColor: '#FECACA',
  },
};

export const PaymentStatusModal: React.FC<PaymentStatusModalProps> = ({
  visible,
  status,
  orderId,
  amount,
  paymentType,
  onCheckAgain,
  onViewHistory,
  onClose,
  checking = false,
}) => {
  const meta = STATUS_META[status] || STATUS_META.pending;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: meta.bgColor, borderColor: meta.borderColor },
            ]}
          >
            <Feather name={meta.icon} size={36} color={meta.iconColor} />
          </View>

          <Text style={styles.title}>{meta.title}</Text>
          <Text style={styles.description}>{meta.description}</Text>

          <View style={styles.detailBox}>
            {orderId ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Order ID</Text>
                <Text style={styles.detailValue}>{orderId}</Text>
              </View>
            ) : null}
            {typeof amount === 'number' && amount > 0 ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Nominal</Text>
                <Text style={styles.detailValue}>
                  Rp {amount.toLocaleString('id-ID')}
                </Text>
              </View>
            ) : null}
            {paymentType ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Metode</Text>
                <Text style={styles.detailValue}>
                  {paymentType.replace(/_/g, ' ').toUpperCase()}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.actions}>
            {status === 'pending' && onCheckAgain ? (
              <TouchableOpacity
                style={[styles.primaryBtn, checking && styles.disabledBtn]}
                onPress={onCheckAgain}
                disabled={checking}
              >
                <Feather name="refresh-cw" size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  {checking ? 'Memeriksa...' : 'Cek Status'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {onViewHistory ? (
              <TouchableOpacity
                style={
                  status === 'pending' ? styles.secondaryBtn : styles.primaryBtn
                }
                onPress={onViewHistory}
              >
                <Text
                  style={
                    status === 'pending'
                      ? styles.secondaryBtnText
                      : styles.primaryBtnText
                  }
                >
                  Lihat Riwayat Pembayaran
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity style={styles.ghostBtn} onPress={onClose}>
              <Text style={styles.ghostBtnText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(20, 20, 43, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: 24,
    alignItems: 'center',
    ...theme.shadows.card,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  detailBox: {
    width: '100%',
    backgroundColor: theme.colors.surfaceSubtle,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    marginBottom: 18,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 12,
    color: theme.colors.textPrimary,
    fontWeight: '700',
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 13,
    borderRadius: theme.borderRadius.md,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 12,
    borderRadius: theme.borderRadius.md,
  },
  secondaryBtnText: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  ghostBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  ghostBtnText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
});
