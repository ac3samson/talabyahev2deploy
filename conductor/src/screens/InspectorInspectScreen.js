import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, fonts } from '../theme';
import { api } from '../api';
import { useTrip } from '../context/TripContext';
import { formatMoney } from '../utils/money';
import {
  getSavedPrinter,
  isPrinterBuildAvailable,
  listBondedPrinters,
  printInspectorReport,
  savePrinter,
} from '../printer/bluetoothPrinter';
import PrinterPickerModal from '../components/PrinterPickerModal';

function defaultFilterStop(stops = []) {
  if (!stops.length) return '';
  const cubao = stops.find((stop) => /0\s*km|cubao/i.test(String(stop)));
  return cubao || stops[0];
}

function ticketsStillOnBoard(tickets, stops, filterStop) {
  if (!stops.length) return [];
  const activeStop = filterStop && stops.includes(filterStop) ? filterStop : defaultFilterStop(stops);
  const filterIndex = stops.indexOf(activeStop);
  if (filterIndex < 0) return [];
  return tickets.filter((ticket) => {
    const fromIndex = stops.indexOf(ticket.from);
    const destIndex = stops.indexOf(ticket.to);
    if (fromIndex < 0 || destIndex < 0) return false;
    return fromIndex <= filterIndex && destIndex > filterIndex;
  });
}

function StopFilter({ stops, value, onChange }) {
  const [open, setOpen] = useState(false);
  const selected = stops.find((stop) => stop === value);

  return (
    <View style={styles.filterBlock}>
      <Text style={styles.label}>Filter by stop</Text>
      <TouchableOpacity style={styles.select} onPress={() => setOpen(true)} disabled={!stops.length}>
        <Text style={styles.selectText} numberOfLines={1}>
          {selected || 'Select stop'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.gray600} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <View style={styles.menu}>
            <Text style={styles.menuTitle}>Stop</Text>
            <FlatList
              data={stops}
              keyExtractor={(item) => item}
              renderItem={({ item }) => {
                const active = item === value;
                return (
                  <TouchableOpacity
                    style={[styles.menuItem, active && styles.menuItemActive]}
                    onPress={() => {
                      onChange(item);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.menuItemText, active && styles.menuItemTextActive]}>{item}</Text>
                    {active ? <Ionicons name="checkmark" size={18} color={colors.red700} /> : null}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function InspectorInspectScreen({ navigation }) {
  const { inspector, conductor, leaveInspectorMode } = useTrip();
  const [trip, setTrip] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterStop, setFilterStop] = useState('');
  const [printing, setPrinting] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const hasLoadedRef = useRef(false);
  const inFlightRef = useRef(false);

  const stops = Array.isArray(trip?.stops) ? trip.stops : [];

  const load = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const isInitial = !hasLoadedRef.current;
    if (isInitial) setLoading(true);
    try {
      const data = await api.inspector.activeTrip();
      setTrip(data?.trip || null);
      setTickets(Array.isArray(data?.tickets) ? data.tickets : []);
      setError('');
      hasLoadedRef.current = true;
    } catch (err) {
      if (isInitial) {
        setTrip(null);
        setTickets([]);
        setError(err.message || 'Could not load active trip');
        hasLoadedRef.current = true;
      }
    } finally {
      if (isInitial) setLoading(false);
      inFlightRef.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const id = setInterval(load, 5000);
      return () => clearInterval(id);
    }, [load]),
  );

  useEffect(() => {
    if (!stops.length) {
      setFilterStop('');
      return;
    }
    if (!filterStop || !stops.includes(filterStop)) {
      setFilterStop(defaultFilterStop(stops));
    }
  }, [stops, filterStop]);

  const filteredTickets = useMemo(
    () => ticketsStillOnBoard(tickets, stops, filterStop),
    [tickets, stops, filterStop],
  );

  const handleLeave = () => {
    Alert.alert('Leave Inspector Mode', 'Return to the conductor account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          await leaveInspectorMode();
          if (conductor?.id) {
            navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
          } else {
            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          }
        },
      },
    ]);
  };

  const openPrinterPicker = async () => {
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

  const runPrint = async (printer) => {
    setPrinting(true);
    try {
      await printInspectorReport(
        {
          stop: filterStop,
          ticketCount: filteredTickets.length,
          inspectorName: inspector?.name,
          inspectorId: inspector?.id,
          generatedAt: new Date().toISOString(),
        },
        printer,
      );
      await savePrinter(printer);
      Alert.alert('Report Sent', 'Report successfully printed.');
    } catch {
      Alert.alert('Print Error', 'Please select an appropriate printer and try again.', [
        { text: 'Select Printer', onPress: () => openPrinterPicker() },
        { text: 'OK', style: 'cancel' },
      ]);
    } finally {
      setPrinting(false);
    }
  };

  const handlePrintReport = async () => {
    if (!filterStop) {
      Alert.alert('Select a stop', 'Choose a stop filter before printing the report.');
      return;
    }
    if (!isPrinterBuildAvailable()) {
      Alert.alert(
        'Custom build required',
        'Bluetooth printing does not work in Expo Go. Use the TalaByahe development APK.',
      );
      return;
    }
    try {
      const saved = await getSavedPrinter();
      if (saved?.address) {
        Alert.alert('Print report', `Use ${saved.name || saved.address}?`, [
          { text: 'Change printer', onPress: () => openPrinterPicker() },
          { text: 'Cancel', style: 'cancel' },
          { text: 'Print', onPress: () => runPrint(saved) },
        ]);
        return;
      }
      await openPrinterPicker();
    } catch {
      Alert.alert('Print Error', 'Please select an appropriate printer and try again.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <Text style={styles.greeting}>Hello, {inspector?.name || 'Inspector'}</Text>
        <Text style={styles.inspectorId}>{inspector?.id || 'INS-XXX'}</Text>
        <Text style={styles.subtitle}>
          {trip ? `${trip.routeName} · Bus ${trip.busId}` : error || 'No active trip right now'}
        </Text>
        <StopFilter stops={stops} value={filterStop} onChange={setFilterStop} />
        <Text style={styles.countLabel}>
          {loading ? 'Loading…' : `${filteredTickets.length} ticket(s) on board at this stop`}
        </Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.red700} />
        </View>
      ) : (
        <FlatList
          data={filteredTickets}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {!trip
                ? error || 'No active trip right now.'
                : 'No tickets match this stop filter.'}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.ticketRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ticketId}>{item.id}</Text>
                <Text style={styles.ticketRoute}>
                  {item.from} → {item.to}
                </Text>
              </View>
              <Text style={styles.ticketFare}>{formatMoney(item.fare)}</Text>
            </View>
          )}
        />
      )}

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.printBtn, (printing || !filterStop || !trip) && styles.btnDisabled]}
          onPress={handlePrintReport}
          disabled={printing || !filterStop || !trip}
        >
          {printing ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.printBtnText}>Print Report</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.leaveBtn} onPress={handleLeave}>
          <Text style={styles.leaveBtnText}>Leave Inspector Mode</Text>
        </TouchableOpacity>
      </View>

      <PrinterPickerModal
        visible={pickerOpen}
        loading={loadingPrinters}
        printers={printers}
        error={pickerError}
        onRefresh={openPrinterPicker}
        onSelect={async (printer) => {
          setPickerOpen(false);
          await runPrint(printer);
        }}
        onClose={() => {
          setPickerOpen(false);
          setLoadingPrinters(false);
          setPickerError('');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray50 },
  top: { padding: spacing.lg, paddingBottom: spacing.sm },
  greeting: { fontFamily: fonts.header, fontSize: 24, color: colors.red900 },
  inspectorId: { fontFamily: fonts.body, color: colors.gray600, marginTop: 4 },
  subtitle: { fontFamily: fonts.bodySemi, color: colors.gray800, marginTop: spacing.sm, marginBottom: spacing.md },
  filterBlock: { marginBottom: spacing.sm },
  label: { fontFamily: fonts.header, color: colors.gray800, marginBottom: spacing.sm },
  select: {
    backgroundColor: colors.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.gray200,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: { flex: 1, fontFamily: fonts.bodyMedium, color: colors.gray800, marginRight: spacing.sm },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  menu: {
    backgroundColor: colors.white,
    borderRadius: 14,
    maxHeight: '70%',
    overflow: 'hidden',
  },
  menuTitle: {
    fontFamily: fonts.header,
    color: colors.red900,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  menuItem: {
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuItemActive: { backgroundColor: '#FFF8E1' },
  menuItemText: { fontFamily: fonts.bodyMedium, color: colors.gray800, flex: 1 },
  menuItemTextActive: { fontFamily: fonts.bodyBold, color: colors.red900 },
  countLabel: { fontFamily: fonts.bodySemi, color: colors.gray800, marginTop: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  empty: { fontFamily: fonts.body, color: colors.gray600, marginTop: spacing.md },
  ticketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  ticketId: { fontFamily: fonts.bodyBold, color: colors.red900 },
  ticketRoute: { fontFamily: fonts.body, color: colors.gray800, marginTop: 2 },
  ticketFare: { fontFamily: fonts.bodyBold, color: colors.red700 },
  footer: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
    backgroundColor: colors.white,
    gap: spacing.sm,
  },
  printBtn: {
    backgroundColor: colors.red700,
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  printBtnText: { fontFamily: fonts.bodyBold, color: colors.white, fontSize: 16 },
  btnDisabled: { opacity: 0.6 },
  leaveBtn: { padding: spacing.md, alignItems: 'center' },
  leaveBtnText: { fontFamily: fonts.bodyBold, color: colors.red700 },
});
