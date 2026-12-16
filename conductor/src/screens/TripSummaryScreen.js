import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { colors, spacing, fonts } from '../theme';
import { useTrip } from '../context/TripContext';
import { formatMoney } from '../utils/money';

export default function TripSummaryScreen({ navigation }) {
  const { activeTrip, tickets, totalEarnings, endTrip, conductor } = useTrip();
  const [ending, setEnding] = useState(false);
  const [waitingApproval, setWaitingApproval] = useState(false);
  const [pendingTripId, setPendingTripId] = useState('');

  const handleEndTrip = () => {
    if (ending) return;
    Alert.alert('End Trip', 'Request admin approval to finish this trip?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Trip',
        style: 'destructive',
        onPress: async () => {
          setEnding(true);
          setWaitingApproval(false);
          setPendingTripId('');
          try {
            await endTrip({
              onPending: (trip) => {
                setWaitingApproval(true);
                setPendingTripId(trip.id);
              },
            });
            navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
          } catch (err) {
            Alert.alert('Could not end trip', err.message || 'Try again');
          } finally {
            setEnding(false);
            setWaitingApproval(false);
            setPendingTripId('');
          }
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Trip Details</Text>
      <Text style={styles.subtitle}>{activeTrip?.routeName}</Text>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Bus</Text>
        <Text style={styles.cardValue}>{activeTrip?.busPlate}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardLabel}>Conductor</Text>
        <Text style={styles.cardValue}>{conductor?.name}</Text>
      </View>

      <View style={styles.summaryBox}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryValue}>{tickets.length}</Text>
          <Text style={styles.summaryLabel}>Passengers</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryValue}>{formatMoney(totalEarnings)}</Text>
          <Text style={styles.summaryLabel}>Total Earnings</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Ticket Breakdown</Text>
      {tickets.map((t) => (
        <View key={t.id} style={styles.ticketRow}>
          <Text style={styles.ticketRoute}>
            {t.from} → {t.to}
          </Text>
          <Text style={styles.ticketFare}>{formatMoney(t.fare)}</Text>
        </View>
      ))}
      {tickets.length === 0 && <Text style={styles.empty}>No tickets issued yet.</Text>}

      {waitingApproval ? (
        <View style={styles.waitingBox}>
          <ActivityIndicator color={colors.red700} />
          <Text style={styles.waitingTitle}>Waiting for admin approval</Text>
          <Text style={styles.waitingSub}>
            {pendingTripId ? `Request ${pendingTripId}` : 'Your end request was sent to dispatch.'}
          </Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.endBtn, ending && styles.endBtnDisabled]}
        onPress={handleEndTrip}
        disabled={ending}
      >
        {ending ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <Text style={styles.endBtnText}>End Trip</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray50 },
  content: { padding: spacing.lg },
  title: { fontFamily: fonts.header, fontSize: 22, color: colors.red900 },
  subtitle: { fontFamily: fonts.body, color: colors.gray600, marginBottom: spacing.lg },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardLabel: { fontFamily: fonts.body, color: colors.gray600 },
  cardValue: { fontFamily: fonts.header, color: colors.gray800 },
  summaryBox: {
    flexDirection: 'row',
    gap: spacing.md,
    marginVertical: spacing.lg,
  },
  summaryItem: {
    flex: 1,
    backgroundColor: colors.red900,
    borderRadius: 14,
    padding: spacing.lg,
    alignItems: 'center',
  },
  summaryValue: { fontFamily: fonts.headerExtra, color: colors.white, fontSize: 28 },
  summaryLabel: { fontFamily: fonts.bodySemi, color: colors.yellow500, marginTop: 4 },
  sectionTitle: { fontFamily: fonts.header, color: colors.gray800, marginBottom: spacing.sm },
  ticketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    padding: spacing.md,
    borderRadius: 10,
    marginBottom: spacing.sm,
  },
  ticketRoute: { fontFamily: fonts.body, color: colors.gray800 },
  ticketFare: { fontFamily: fonts.bodyBold, color: colors.red700 },
  empty: { fontFamily: fonts.body, color: colors.gray600, marginBottom: spacing.lg },
  waitingBox: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  waitingTitle: { fontFamily: fonts.bodyBold, color: colors.red900 },
  waitingSub: { fontFamily: fonts.body, color: colors.gray600, textAlign: 'center' },
  endBtn: {
    backgroundColor: colors.yellow600,
    padding: spacing.md,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: spacing.lg,
    minHeight: 48,
    justifyContent: 'center',
  },
  endBtnDisabled: { opacity: 0.7 },
  endBtnText: { fontFamily: fonts.bodyBold, color: colors.white, fontSize: 16 },
});
