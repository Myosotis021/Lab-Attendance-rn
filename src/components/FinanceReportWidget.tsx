import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import {
  subscribeAllFines,
  subscribeAllPayments,
} from '../services/paymentService';
import { FineRecord, PaymentTransaction } from '../types/models';
import { theme } from '../theme';

interface FinanceReportWidgetProps {
  /** Judul opsional untuk widget */
  title?: string;
}

/**
 * Widget Ringkasan Keuangan Denda Praktikum.
 * Siap di-import ke Dashboard Aslab (Developer 1) untuk memantau total pemasukan denda PAID.
 */
export const FinanceReportWidget: React.FC<FinanceReportWidgetProps> = ({
  title = 'Laporan Keuangan Denda',
}) => {
  const [fines, setFines] = useState<FineRecord[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let finesLoaded = false;
    let paymentsLoaded = false;

    const markReady = () => {
      if (finesLoaded && paymentsLoaded) {
        setLoading(false);
      }
    };

    const unsubFines = subscribeAllFines(
      (data) => {
        setFines(data);
        finesLoaded = true;
        markReady();
      },
      () => {
        finesLoaded = true;
        markReady();
      }
    );

    const unsubPayments = subscribeAllPayments(
      (data) => {
        setPayments(data);
        paymentsLoaded = true;
        markReady();
      },
      () => {
        paymentsLoaded = true;
        markReady();
      }
    );

    return () => {
      unsubFines();
      unsubPayments();
    };
  }, []);

  const summary = useMemo(() => {
    const paidFines = fines.filter((f) => f.status === 'PAID');
    const unpaidFines = fines.filter((f) => f.status === 'UNPAID');
    const excusedFines = fines.filter((f) => f.status === 'EXCUSED');

    // Akumulasi dana masuk dari denda berstatus PAID (atau fallback dari paymentTransactions success jika fines belum ada)
    const totalPaidFromFines = paidFines.reduce(
      (acc, f) => acc + (f.amount || 0),
      0
    );
    const totalSuccessPayments = payments
      .filter((p) => p.status === 'success')
      .reduce((acc, p) => acc + (p.amount || 0), 0);

    const totalCollected =
      paidFines.length > 0 ? totalPaidFromFines : totalSuccessPayments;
    const totalUnpaid = unpaidFines.reduce(
      (acc, f) => acc + (f.amount || 0),
      0
    );
    const totalBillable = totalCollected + totalUnpaid;
    const collectionRate =
      totalBillable > 0
        ? Math.round((totalCollected / totalBillable) * 100)
        : 0;

    // Ringkasan pemasukan per mata kuliah
    const byCourseMap = new Map<string, number>();
    paidFines.forEach((f) => {
      const key = f.courseTitle || 'Lainnya';
      byCourseMap.set(key, (byCourseMap.get(key) || 0) + (f.amount || 0));
    });
    if (paidFines.length === 0) {
      payments
        .filter((p) => p.status === 'success')
        .forEach((p) => {
          const key = p.courseTitle || 'Lainnya';
          byCourseMap.set(key, (byCourseMap.get(key) || 0) + (p.amount || 0));
        });
    }

    const byCourse = Array.from(byCourseMap.entries())
      .map(([courseTitle, amount]) => ({ courseTitle, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 4);

    return {
      totalCollected,
      totalUnpaid,
      paidCount: paidFines.length,
      unpaidCount: unpaidFines.length,
      excusedCount: excusedFines.length,
      collectionRate,
      byCourse,
    };
  }, [fines, payments]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <View style={styles.iconWrap}>
            <Feather name="trending-up" size={18} color="#064E3B" />
          </View>
          <View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>Akumulasi tagihan denda PAID</Text>
          </View>
        </View>
        <View style={styles.rateBadge}>
          <Text style={styles.rateBadgeText}>{summary.collectionRate}% Lunas</Text>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator
          color={theme.colors.primary}
          style={styles.loader}
        />
      ) : (
        <>
          <View style={styles.metricsRow}>
            <View style={[styles.metricBox, styles.metricBoxPaid]}>
              <Text style={styles.metricLabel}>Dana Masuk (PAID)</Text>
              <Text style={styles.metricValuePaid}>
                Rp {summary.totalCollected.toLocaleString('id-ID')}
              </Text>
              <Text style={styles.metricCount}>
                {summary.paidCount} tagihan lunas
              </Text>
            </View>

            <View style={[styles.metricBox, styles.metricBoxUnpaid]}>
              <Text style={styles.metricLabel}>Belum Lunas</Text>
              <Text style={styles.metricValueUnpaid}>
                Rp {summary.totalUnpaid.toLocaleString('id-ID')}
              </Text>
              <Text style={styles.metricCount}>
                {summary.unpaidCount} tagihan aktif
              </Text>
            </View>
          </View>

          {/* Progress Bar Pelunasan */}
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${summary.collectionRate}%` },
              ]}
            />
          </View>

          {summary.byCourse.length > 0 ? (
            <View style={styles.courseList}>
              <Text style={styles.sectionLabel}>Pemasukan per Praktikum</Text>
              {summary.byCourse.map((row) => (
                <View key={row.courseTitle} style={styles.courseRow}>
                  <Text style={styles.courseName} numberOfLines={1}>
                    {row.courseTitle}
                  </Text>
                  <Text style={styles.courseAmount}>
                    Rp {row.amount.toLocaleString('id-ID')}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyNote}>
              Belum ada pemasukan denda yang tercatat lunas.
            </Text>
          )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: 18,
    ...theme.shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  subtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  rateBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rateBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#166534',
  },
  loader: {
    marginVertical: 20,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  metricBox: {
    flex: 1,
    borderRadius: theme.borderRadius.md,
    padding: 12,
    borderWidth: 1,
  },
  metricBoxPaid: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  metricBoxUnpaid: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  metricValuePaid: {
    fontSize: 16,
    fontWeight: '800',
    color: '#166534',
    marginTop: 4,
  },
  metricValueUnpaid: {
    fontSize: 16,
    fontWeight: '800',
    color: '#92400E',
    marginTop: 4,
  },
  metricCount: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.borderLight,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#16A34A',
    borderRadius: 999,
  },
  courseList: {
    gap: 6,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  courseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight,
  },
  courseName: {
    fontSize: 13,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  courseAmount: {
    fontSize: 13,
    color: '#166534',
    fontWeight: '700',
  },
  emptyNote: {
    fontSize: 12,
    color: theme.colors.textMuted,
    textAlign: 'center',
    paddingVertical: 6,
  },
});
