import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, fonts } from '../theme';
import { api } from '../api';
import { useTrip } from '../context/TripContext';

function formatMoney(value) {
  return `₱${Number(value || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatClock(value) {
  if (!value) return '—';
  return new Date(value)
    .toLocaleTimeString('en-PH', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Manila',
    })
    .replace(/[\u00A0\u202F\u2009\u2007]/g, ' ');
}

export default function RemittanceScreen({ navigation }) {
  const {
    cashier,
    conductor,
    activeTrip,
    leaveCashierMode,
    refreshDayLock,
  } = useTrip();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [daySummary, setDaySummary] = useState({
    totalTrips: 0,
    totalTickets: 0,
    totalEarnings: 0,
  });
  const [pastTrips, setPastTrips] = useState([]);
  const [alreadyLocked, setAlreadyLocked] = useState(false);
  const [remittance, setRemittance] = useState(null);

  const loadOverview = useCallback(async () => {
    if (!conductor?.id) return;
    setLoading(true);
    try {
      const [dayData, lockStatus] = await Promise.all([
        api.trips.conductorDay(conductor.id),
        api.remittances.dayStatus(conductor.id),
      ]);
      setDaySummary(
        dayData?.summary || {
          totalTrips: 0,
          totalTickets: 0,
          totalEarnings: 0,
        },
      );
      setPastTrips(Array.isArray(dayData?.pastTrips) ? dayData.pastTrips : []);
      setAlreadyLocked(!!lockStatus?.locked);
      setRemittance(lockStatus?.remittance || null);
    } catch (err) {
      Alert.alert('Could not load remittance', err.message || 'Try again');
    } finally {
      setLoading(false);
    }
  }, [conductor?.id]);

  useFocusEffect(
    useCallback(() => {
      loadOverview();
    }, [loadOverview]),
  );

  const handleLeave = () => {
    Alert.alert('Leave Remittance Mode', 'Return to the conductor account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        onPress: async () => {
          await leaveCashierMode();
          navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
        },
      },
    ]);
  };

  const handleConfirm = () => {
    if (!conductor?.id || !cashier?.id || confirming) return;
    if (activeTrip) {
      Alert.alert(
        'Open trip found',
        'End the conductor active trip before confirming remittance.',
      );
      return;
    }
    if (alreadyLocked) {
      Alert.alert('Already remitted', 'This conductor is already locked for today.');
      return;
    }

    Alert.alert(
      'Confirm Remittance',
      `Lock ${conductor.name} for today and record ${formatMoney(daySummary.totalEarnings)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm & Lock',
          style: 'destructive',
          onPress: async () => {
            setConfirming(true);
            try {
              const result = await api.remittances.confirm({
                conductorId: conductor.id,
                cashierId: cashier.id,
              });
              await refreshDayLock(conductor.id);
              setAlreadyLocked(true);
              setRemittance(result?.remittance || null);
              Alert.alert(
                'Remittance complete',
                'Day locked for this conductor.',
                [
                  {
                    text: 'OK',
                    onPress: async () => {
                      await leaveCashierMode();
                      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
                    },
                  },
                ],
              );
            } catch (err) {
              Alert.alert('Could not remit', err.message || 'Try again');
            } finally {
              setConfirming(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.greeting}>Hello, {cashier?.name || 'Cashier'}</Text>
        <Text style={styles.sub}>Remitting for {conductor?.name || 'Conductor'} · {conductor?.id || '—'}</Text>

        {alreadyLocked ? (
          <View style={styles.lockedBanner}>
            <Text style={styles.lockedTitle}>Already remitted today</Text>
            <Text style={styles.lockedText}>
              Locked by {remittance?.cashierName || 'cashier'}
              {remittance?.remittedAt ? ` · ${formatClock(remittance.remittedAt)}` : ''}
            </Text>
          </View>
        ) : null}

        {activeTrip ? (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>Open trip still active</Text>
            <Text style={styles.warningText}>
              End {activeTrip.routeName} before confirming remittance.
            </Text>
          </View>
        ) : null}

        <View style={styles.tripCard}>
          <Text style={[styles.tripLabel, styles.daySummaryLabel]}>Today's Summary</Text>
          {loading ? (
            <ActivityIndicator color={colors.yellow500} style={{ marginTop: spacing.md }} />
          ) : (
            <View style={styles.dayStatsWrap}>
              <View style={[styles.stat, styles.dayStatFull]}>
                <Text style={[styles.statValue, styles.dayStatValue]} numberOfLines={1}>
                  {formatMoney(daySummary.totalEarnings)}
                </Text>
                <Text style={[styles.statLabel, styles.dayStatLabel]}>Total Earnings</Text>
              </View>
              <View style={styles.statsRow}>
                <View style={[styles.stat, styles.dayStat]}>
                  <Text style={[styles.statValue, styles.dayStatValue]}>{daySummary.totalTrips}</Text>
                  <Text style={[styles.statLabel, styles.dayStatLabel]}>Total Trips</Text>
                </View>
                <View style={[styles.stat, styles.dayStat]}>
                  <Text style={[styles.statValue, styles.dayStatValue]}>{daySummary.totalTickets}</Text>
                  <Text style={[styles.statLabel, styles.dayStatLabel]}>Total Tickets</Text>
                </View>
              </View>
            </View>
          )}
        </View>

        <Text style={styles.sectionTitle}>Past Trips</Text>
        {loading ? (
          <ActivityIndicator color={colors.red700} />
        ) : pastTrips.length === 0 ? (
          <View style={styles.pastEmpty}>
            <Text style={styles.pastEmptyText}>No completed trips yet today.</Text>
          </View>
        ) : (
          pastTrips.map((trip) => (
            <View key={trip.id} style={styles.pastCard}>
              <Text style={styles.pastRoute}>{trip.routeName}</Text>
              <Text style={styles.pastBus}>Bus {trip.busPlate}</Text>
              <View style={styles.pastStatsRow}>
                <View style={styles.pastStat}>
                  <Text style={styles.pastStatValue}>{trip.ticketCount}</Text>
                  <Text style={styles.pastStatLabel}>Tickets</Text>
                </View>
                <View style={styles.pastStat}>
                  <Text style={styles.pastStatValue}>{formatMoney(trip.earnings)}</Text>
                  <Text style={styles.pastStatLabel}>Earnings</Text>
                </View>
              </View>
              <Text style={styles.pastTime}>
                {formatClock(trip.startedAt)} – {formatClock(trip.endedAt)}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <TouchableOpacity
          style={[
            styles.confirmBtn,
            (confirming || loading || alreadyLocked || !!activeTrip) && styles.btnDisabled,
          ]}
          onPress={handleConfirm}
          disabled={confirming || loading || alreadyLocked || !!activeTrip}
        >
          {confirming ? (
            <ActivityIndicator color={colors.red900} />
          ) : (
            <Text style={styles.confirmBtnText}>
              {alreadyLocked ? 'Already Remitted' : 'Confirm Remittance & Lock'}
            </Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.leaveBtn} onPress={handleLeave} disabled={confirming}>
          <Text style={styles.leaveBtnText}>Leave Remittance Mode</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.gray50 },
  container: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  greeting: { fontFamily: fonts.header, fontSize: 24, color: colors.red900 },
  sub: { fontFamily: fonts.body, color: colors.gray600, marginBottom: spacing.lg },
  lockedBanner: {
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  lockedTitle: { fontFamily: fonts.header, color: '#1B5E20', fontSize: 16 },
  lockedText: { fontFamily: fonts.body, color: '#2E7D32', marginTop: 4 },
  warningCard: {
    backgroundColor: '#FFF8E1',
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.yellow500,
  },
  warningTitle: { fontFamily: fonts.header, color: colors.red900, fontSize: 16 },
  warningText: { fontFamily: fonts.body, color: colors.gray800, marginTop: 4 },
  tripCard: {
    backgroundColor: colors.red900,
    borderRadius: 16,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  tripLabel: { fontFamily: fonts.bodySemi, color: colors.yellow500, fontSize: 13 },
  daySummaryLabel: { fontFamily: fonts.header, fontSize: 18 },
  dayStatsWrap: { marginTop: spacing.md, gap: spacing.md },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  dayStatFull: { width: '100%' },
  stat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 10, padding: spacing.md },
  dayStat: { paddingHorizontal: spacing.sm, paddingVertical: spacing.md },
  statValue: { fontFamily: fonts.header, color: colors.white, fontSize: 22 },
  dayStatValue: { fontSize: 22 },
  dayStatLabel: { fontSize: 13, marginTop: 4 },
  statLabel: { fontFamily: fonts.body, color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  sectionTitle: {
    fontFamily: fonts.header,
    fontSize: 18,
    color: colors.red900,
    marginBottom: spacing.sm,
  },
  pastEmpty: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.gray200,
    padding: spacing.md,
  },
  pastEmptyText: {
    fontFamily: fonts.body,
    color: colors.gray600,
    textAlign: 'center',
  },
  pastCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.gray200,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  pastRoute: {
    fontFamily: fonts.header,
    fontSize: 16,
    color: colors.gray800,
  },
  pastBus: {
    fontFamily: fonts.body,
    color: colors.gray600,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  pastStatsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  pastStat: {
    flex: 1,
    backgroundColor: colors.gray50,
    borderRadius: 10,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  pastStatValue: {
    fontFamily: fonts.header,
    fontSize: 16,
    color: colors.red900,
  },
  pastStatLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.gray600,
    marginTop: 2,
  },
  pastTime: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.gray800,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.gray50,
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
    gap: spacing.sm,
  },
  confirmBtn: {
    backgroundColor: colors.yellow500,
    padding: spacing.md,
    borderRadius: 12,
    alignItems: 'center',
    minHeight: 52,
    justifyContent: 'center',
  },
  confirmBtnText: { fontFamily: fonts.bodyBold, color: colors.red900, fontSize: 16 },
  leaveBtn: { padding: spacing.md, alignItems: 'center' },
  leaveBtnText: { fontFamily: fonts.bodyBold, color: colors.red700 },
  btnDisabled: { opacity: 0.5 },
});
