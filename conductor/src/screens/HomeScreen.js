import { useEffect, useLayoutEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Pressable,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome6 } from '@expo/vector-icons';
import { colors, spacing, fonts } from '../theme';
import { useTrip } from '../context/TripContext';
import { api } from '../api';
import HomeSidebar from '../components/HomeSidebar';
import PrinterPickerModal from '../components/PrinterPickerModal';
import {
  isPrinterBuildAvailable,
  listBondedPrinters,
} from '../printer/bluetoothPrinter';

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

export default function HomeScreen({ navigation, route }) {
  const {
    conductor,
    setConductor,
    activeTrip,
    tickets,
    totalEarnings,
    logout,
    dayLocked,
    refreshDayLock,
    isOffline,
    pendingSyncCount,
    syncingQueue,
    flushTicketQueue,
  } = useTrip();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const [daySummary, setDaySummary] = useState({
    totalTrips: 0,
    totalTickets: 0,
    totalEarnings: 0,
  });
  const [pastTrips, setPastTrips] = useState([]);
  const [dayLoading, setDayLoading] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (route.params?.conductor) {
      setConductor(route.params.conductor);
    }
  }, [route.params, setConductor]);

  const loadDayOverview = useCallback(async () => {
    if (!conductor?.id) {
      setDaySummary({ totalTrips: 0, totalTickets: 0, totalEarnings: 0 });
      setPastTrips([]);
      return;
    }
    setDayLoading(true);
    try {
      const [data] = await Promise.all([
        api.trips.conductorDay(conductor.id),
        refreshDayLock(conductor.id),
      ]);
      setDaySummary(
        data?.summary || {
          totalTrips: 0,
          totalTickets: 0,
          totalEarnings: 0,
        },
      );
      setPastTrips(Array.isArray(data?.pastTrips) ? data.pastTrips : []);
    } catch {
      setDaySummary({ totalTrips: 0, totalTickets: 0, totalEarnings: 0 });
      setPastTrips([]);
    } finally {
      setDayLoading(false);
    }
  }, [conductor?.id, refreshDayLock]);

  const handleLogout = useCallback(async () => {
    if (activeTrip) {
      Alert.alert(
        'Cannot Sign Out',
        'You cannot sign out while on an active trip. End the trip first.',
      );
      return;
    }
    try {
      await logout();
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (err) {
      Alert.alert('Cannot Sign Out', err.message || 'End the trip before signing out.');
    }
  }, [activeTrip, logout, navigation]);

  const openPrinterSetup = async () => {
    if (!isPrinterBuildAvailable()) {
      Alert.alert(
        'Custom build required',
        'Bluetooth printing does not work in Expo Go. Use the TalaByahe development APK.',
      );
      return;
    }

    setPickerOpen(true);
    setPickerError('');
    setLoadingPrinters(true);
    try {
      const devices = await listBondedPrinters();
      setPrinters(devices);
      if (!devices.length) {
        setPickerError(
          'No paired printers found. Pair your thermal printer in phone Bluetooth settings, then tap Refresh.',
        );
      }
    } catch {
      setPrinters([]);
      setPickerError('Could not load printers. Turn on Bluetooth, then tap Refresh.');
    } finally {
      setLoadingPrinters(false);
    }
  };

  const closePrinterSetup = () => {
    setPickerOpen(false);
    setLoadingPrinters(false);
    setPickerError('');
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerBackVisible: false,
      gestureEnabled: false,
      headerLeft: () => null,
      headerRightContainerStyle: { paddingRight: 4 },
      headerRight: () => (
        <Pressable
          onPress={() => setSidebarOpen(true)}
          style={({ pressed }) => [styles.menuBtn, pressed && styles.menuBtnPressed]}
          hitSlop={8}
        >
          <Text style={styles.menuBtnText}>☰</Text>
        </Pressable>
      ),
    });
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      loadDayOverview();
      if (!isOffline && pendingSyncCount > 0) {
        flushTicketQueue();
      }
      return () => sub.remove();
    }, [loadDayOverview, isOffline, pendingSyncCount, flushTicketQueue]),
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, activeTrip && styles.contentWithFooter]}
      >
        <Text style={styles.greeting}>Hello, {conductor?.name ?? 'Conductor'}!</Text>
        <Text style={styles.sub}>{conductor?.id ?? 'EMP-001'}</Text>

        {isOffline || pendingSyncCount > 0 || syncingQueue ? (
          <View style={styles.syncBanner}>
            <Text style={styles.syncBannerText}>
              {syncingQueue
                ? `Syncing ${pendingSyncCount} offline ticket(s)…`
                : isOffline
                  ? 'You are offline — connect to the internet to sync to the server'
                  : `${pendingSyncCount} offline ticket(s) waiting to sync`}
            </Text>
            {!isOffline && pendingSyncCount > 0 && !syncingQueue ? (
              <TouchableOpacity onPress={() => flushTicketQueue()} hitSlop={8}>
                <Text style={styles.syncAction}>Sync now</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {activeTrip ? (
          <View style={styles.tripCard}>
            <Text style={styles.tripLabel}>Active Trip</Text>
            <Text style={styles.tripName}>{activeTrip.routeName}</Text>
            <Text style={styles.tripDetail}>Bus {activeTrip.busPlate}</Text>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{tickets.length}</Text>
                <Text style={styles.statLabel}>Passengers</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>₱{totalEarnings}</Text>
                <Text style={styles.statLabel}>Earnings</Text>
              </View>
            </View>
          </View>
        ) : dayLocked ? (
          <View style={styles.lockedCard}>
            <View style={styles.lockedIcon}>
              <FontAwesome6 name="lock" size={28} color={colors.red900} solid />
            </View>
            <Text style={styles.lockedTitle}>Day Locked</Text>
            <Text style={styles.lockedText}>
              Remitted to cashier. App is locked until tomorrow.
            </Text>
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No active trip</Text>
            <Text style={styles.emptyText}>Start a trip to begin issuing digital tickets</Text>
          </View>
        )}

        {!activeTrip ? (
          <>
            <View style={styles.tripCard}>
              <Text style={[styles.tripLabel, styles.daySummaryLabel]}>Today's Summary</Text>
              {dayLoading ? (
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

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Past Trips</Text>
              {dayLoading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color={colors.red700} />
                </View>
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
            </View>
          </>
        ) : null}

        {activeTrip && (
          <>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.navigate('PassengerList')}>
              <Text style={styles.secondaryBtnText}>View Passengers ({tickets.length})</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.summaryBtn} onPress={() => navigation.navigate('TripSummary')}>
              <Text style={styles.summaryBtnText}>End Trip</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      {activeTrip ? (
        <TouchableOpacity
          style={styles.setupLinkWrap}
          onPress={openPrinterSetup}
          disabled={loadingPrinters}
          hitSlop={8}
        >
          <View style={styles.setupLinkInner}>
            <Text style={styles.setupLink}>PRINTER SETUP</Text>
            <View style={styles.setupLinkLine} />
          </View>
        </TouchableOpacity>
      ) : null}

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <TouchableOpacity
          style={[styles.primaryBtn, !activeTrip && dayLocked && styles.primaryBtnDisabled]}
          onPress={() => {
            if (activeTrip) {
              navigation.navigate('IssueTicket');
              return;
            }
            if (dayLocked) {
              Alert.alert('Day locked', 'This day has been remitted. App unlocks tomorrow.');
              return;
            }
            navigation.navigate('StartTrip');
          }}
          disabled={!activeTrip && dayLocked}
        >
          <Text style={styles.primaryBtnText}>
            {activeTrip ? 'Issue Ticket' : dayLocked ? 'Day Locked' : 'Start Trip'}
          </Text>
        </TouchableOpacity>
      </View>

      <HomeSidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conductor={conductor}
        activeTrip={activeTrip}
        ticketCount={tickets.length}
        navigation={navigation}
        onLogout={handleLogout}
      />

      <PrinterPickerModal
        visible={pickerOpen}
        loading={loadingPrinters}
        printers={printers}
        error={pickerError}
        title="Paired Devices"
        closeLabel="Back"
        selectable={false}
        onRefresh={openPrinterSetup}
        onClose={closePrinterSetup}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  menuBtn: {
    marginRight: 0,
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  menuBtnPressed: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  menuBtnText: {
    fontFamily: fonts.bodyBold,
    color: colors.white,
    fontSize: 20,
  },
  screen: { flex: 1, backgroundColor: colors.gray50 },
  container: { flex: 1 },
  content: { padding: spacing.lg, flexGrow: 1, paddingBottom: spacing.xl },
  contentWithFooter: { paddingBottom: spacing.sm },
  greeting: { fontFamily: fonts.header, fontSize: 24, color: colors.red900 },
  sub: { fontFamily: fonts.body, color: colors.gray600, marginBottom: spacing.lg },
  syncBanner: {
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: colors.yellow500,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  syncBannerText: { flex: 1, fontFamily: fonts.bodyMedium, color: colors.red900, fontSize: 13 },
  syncAction: { fontFamily: fonts.bodyBold, color: colors.red700, fontSize: 13 },
  tripCard: {
    backgroundColor: colors.red900,
    borderRadius: 16,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  tripLabel: { fontFamily: fonts.bodySemi, color: colors.yellow500, fontSize: 13 },
  daySummaryLabel: { fontFamily: fonts.header, fontSize: 18 },
  tripName: { fontFamily: fonts.header, color: colors.white, fontSize: 20, marginTop: 4 },
  tripDetail: { fontFamily: fonts.body, color: 'rgba(255,255,255,0.8)', marginTop: 4, marginBottom: spacing.md },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  dayStatsWrap: { marginTop: spacing.md, gap: spacing.md },
  dayStatFull: { width: '100%' },
  stat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 10, padding: spacing.md },
  dayStat: { paddingHorizontal: spacing.sm, paddingVertical: spacing.md },
  statValue: { fontFamily: fonts.header, color: colors.white, fontSize: 22 },
  dayStatValue: { fontSize: 22 },
  dayStatLabel: { fontSize: 13, marginTop: 4 },
  statLabel: { fontFamily: fonts.body, color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: spacing.xl,
    alignItems: 'center',
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  emptyTitle: { fontFamily: fonts.header, fontSize: 18, color: colors.red900 },
  emptyText: { fontFamily: fonts.body, color: colors.gray600, textAlign: 'center', marginTop: 8 },
  lockedCard: {
    backgroundColor: '#FFF8E1',
    borderRadius: 12,
    padding: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.lg,
    borderWidth: 2,
    borderColor: colors.red700,
  },
  lockedIcon: { marginBottom: spacing.sm },
  lockedTitle: { fontFamily: fonts.header, fontSize: 18, color: colors.red900 },
  lockedText: {
    fontFamily: fonts.body,
    color: colors.gray800,
    textAlign: 'center',
    marginTop: 8,
  },
  section: { marginBottom: spacing.lg },
  sectionTitle: {
    fontFamily: fonts.header,
    fontSize: 18,
    color: colors.red900,
    marginBottom: spacing.sm,
  },
  loadingBox: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.gray200,
    paddingVertical: spacing.lg,
    alignItems: 'center',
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
  setupLinkWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    backgroundColor: colors.gray50,
  },
  setupLinkInner: {
    alignItems: 'center',
  },
  setupLink: {
    fontFamily: fonts.body,
    color: colors.gray600,
    textAlign: 'center',
  },
  setupLinkLine: {
    marginTop: 0,
    height: 1,
    alignSelf: 'stretch',
    backgroundColor: colors.gray600,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.gray50,
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
  },
  primaryBtn: {
    backgroundColor: colors.red700,
    padding: spacing.md,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnDisabled: { opacity: 0.55 },
  primaryBtnText: { fontFamily: fonts.bodyBold, color: colors.white, fontSize: 16 },
  secondaryBtn: {
    backgroundColor: colors.white,
    padding: spacing.md,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.red700,
    marginBottom: spacing.sm,
  },
  secondaryBtnText: { fontFamily: fonts.bodyBold, color: colors.red700, fontSize: 16 },
  summaryBtn: {
    backgroundColor: colors.yellow500,
    padding: spacing.md,
    borderRadius: 12,
    alignItems: 'center',
  },
  summaryBtnText: { fontFamily: fonts.bodyBold, color: colors.red900, fontSize: 16 },
});
