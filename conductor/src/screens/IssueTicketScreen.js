import { useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  FlatList,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, fonts } from '../theme';
import { useTrip } from '../context/TripContext';
import { api } from '../api';
import { roundMoney } from '../utils/money';

const DISCOUNT_OPTIONS = [
  { value: 'none', label: 'No discount' },
  { value: 'Senior', label: 'Senior' },
  { value: 'PWD', label: 'PWD' },
  { value: 'Student', label: 'Student' },
];

const BAGGAGE_OPTIONS = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Yes' },
];

function SelectField({ label, value, options, onChange, placeholder = 'Select…' }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={styles.select} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <Text style={[styles.selectText, !selected && styles.selectPlaceholder]} numberOfLines={1}>
          {selected?.label || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.gray600} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={styles.menu} onPress={(e) => e.stopPropagation?.()}>
            <Text style={styles.menuTitle}>{label}</Text>
            <FlatList
              data={options}
              keyExtractor={(item) => String(item.value)}
              keyboardShouldPersistTaps="handled"
              style={styles.menuList}
              renderItem={({ item }) => {
                const active = item.value === value;
                return (
                  <TouchableOpacity
                    style={[styles.menuItem, active && styles.menuItemActive]}
                    onPress={() => {
                      onChange(item.value);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.menuItemText, active && styles.menuItemTextActive]}>
                      {item.label}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={18} color={colors.red700} /> : null}
                  </TouchableOpacity>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function IssueTicketScreen({ navigation }) {
  const {
    activeTrip,
    issueTicket,
    isOffline,
    pendingSyncCount,
    syncingQueue,
    rememberFareLookup,
    loadFareCache,
    lookupCachedFare,
  } = useTrip();
  const stops = activeTrip?.stops ?? [];
  const [from, setFrom] = useState(stops[0]);
  const [to, setTo] = useState(stops[1]);
  const [discountType, setDiscountType] = useState('none');
  const [hasBaggage, setHasBaggage] = useState('no');
  const [baggageAmount, setBaggageAmount] = useState('');
  const [baseFare, setBaseFare] = useState(null);
  const [discountedFare, setDiscountedFare] = useState(null);
  const [fareLoading, setFareLoading] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const discountApplied = discountType !== 'none';
  const baggageEnabled = hasBaggage === 'yes';

  const originOptions = useMemo(
    () =>
      stops
        .slice(0, Math.max(0, stops.length - 1))
        .map((stop) => ({ value: stop, label: stop })),
    [stops],
  );

  const destinationOptions = useMemo(() => {
    const fromIndex = stops.indexOf(from);
    if (fromIndex < 0) return [];
    return stops.slice(fromIndex + 1).map((stop) => ({ value: stop, label: stop }));
  }, [stops, from]);

  useEffect(() => {
    setFrom(stops[0]);
    setTo(stops[1]);
  }, [activeTrip?.id]);

  useEffect(() => {
    if (!destinationOptions.length) {
      if (to) setTo('');
      return;
    }
    if (!destinationOptions.some((option) => option.value === to)) {
      setTo(destinationOptions[0].value);
    }
  }, [destinationOptions, to]);

  useEffect(() => {
    let cancelled = false;
    if (!activeTrip?.routeId || !from || !to || from === to) {
      setBaseFare(null);
      setDiscountedFare(null);
      return undefined;
    }
    setFareLoading(true);

    const applyCached = async () => {
      const cache = await loadFareCache(activeTrip.routeId);
      const cached = lookupCachedFare(cache, from, to, discountType);
      if (cancelled) return false;
      if (!cached) {
        setBaseFare(null);
        setDiscountedFare(null);
        return false;
      }
      setBaseFare(cached.baseFare);
      setDiscountedFare(discountType === 'none' ? null : cached.passengerFare);
      return true;
    };

    if (isOffline) {
      applyCached().finally(() => {
        if (!cancelled) setFareLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const regularPromise = api.fares.lookup(activeTrip.routeId, from, to);
    const discountedPromise =
      discountType !== 'none'
        ? api.fares.lookupDiscounted(activeTrip.routeId, from, to, discountType)
        : Promise.resolve(null);

    Promise.all([regularPromise, discountedPromise])
      .then(async ([regular, discounted]) => {
        if (cancelled) return;
        const nextBase = regular?.fare ?? null;
        const nextDiscounted = discounted?.fare ?? null;
        setBaseFare(nextBase);
        setDiscountedFare(nextDiscounted);
        if (nextBase != null) {
          await rememberFareLookup(
            activeTrip.routeId,
            from,
            to,
            discountType,
            nextBase,
            discountType === 'none' ? nextBase : nextDiscounted,
          );
        }
      })
      .catch(async () => {
        const usedCache = await applyCached();
        if (!usedCache && !cancelled) {
          setBaseFare(null);
          setDiscountedFare(null);
        }
      })
      .finally(() => {
        if (!cancelled) setFareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTrip?.routeId,
    from,
    to,
    discountType,
    isOffline,
    loadFareCache,
    lookupCachedFare,
    rememberFareLookup,
  ]);

  const passengerFare = useMemo(() => {
    if (!discountApplied) return baseFare == null ? null : roundMoney(baseFare);
    return discountedFare == null ? null : roundMoney(discountedFare);
  }, [baseFare, discountedFare, discountApplied]);

  const baggageFee = useMemo(() => {
    if (!baggageEnabled) return 0;
    const parsed = Number(String(baggageAmount).replace(/,/g, ''));
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return roundMoney(parsed);
  }, [baggageEnabled, baggageAmount]);

  const finalFare = useMemo(() => {
    if (passengerFare == null) return null;
    if (!baggageEnabled) return roundMoney(passengerFare);
    if (baggageFee == null) return null;
    return roundMoney(Number(passengerFare) + Number(baggageFee));
  }, [passengerFare, baggageEnabled, baggageFee]);

  const discountPercent = useMemo(() => {
    if (!discountApplied || baseFare == null || discountedFare == null || baseFare <= 0) return 0;
    return Math.round((1 - discountedFare / baseFare) * 100);
  }, [baseFare, discountedFare, discountApplied]);

  const handleIssue = async () => {
    if (finalFare == null || passengerFare == null) return;
    if (baggageEnabled && baggageFee == null) {
      Alert.alert('Baggage amount required', 'Enter the baggage fee before generating the ticket.');
      return;
    }
    setIssuing(true);
    try {
      const ticket = await issueTicket({
        from,
        to,
        fare: finalFare,
        baseFare,
        discountApplied,
        discountType: discountApplied ? discountType : null,
        discountPercent: discountApplied ? discountPercent : 0,
        baggageFee: baggageEnabled ? baggageFee : 0,
      });
      navigation.replace('Receipt', { ticket });
    } catch (err) {
      Alert.alert('Could not issue ticket', err.message || 'Try again');
    } finally {
      setIssuing(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Ticket Details</Text>
      {isOffline || pendingSyncCount > 0 || syncingQueue ? (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>
            {syncingQueue
              ? `Syncing ${pendingSyncCount} offline ticket(s)…`
              : isOffline
                ? 'You are offline — connect to the internet to sync to the server'
                : `${pendingSyncCount} ticket(s) waiting to sync`}
          </Text>
        </View>
      ) : null}

      <SelectField
        label="Origin"
        value={from}
        options={originOptions}
        onChange={setFrom}
        placeholder="Select origin"
      />

      <SelectField
        label="Destination"
        value={to}
        options={destinationOptions}
        onChange={setTo}
        placeholder="Select destination"
      />

      <SelectField
        label="Discount"
        value={discountType}
        options={DISCOUNT_OPTIONS}
        onChange={setDiscountType}
        placeholder="Select discount"
      />

      <SelectField
        label="Baggage"
        value={hasBaggage}
        options={BAGGAGE_OPTIONS}
        onChange={(value) => {
          setHasBaggage(value);
          if (value !== 'yes') setBaggageAmount('');
        }}
        placeholder="Select"
      />

      {baggageEnabled ? (
        <View style={styles.field}>
          <Text style={styles.label}>Baggage amount</Text>
          <TextInput
            style={styles.amountInput}
            value={baggageAmount}
            onChangeText={setBaggageAmount}
            placeholder="0.00"
            placeholderTextColor={colors.gray600}
            keyboardType="decimal-pad"
            editable={!issuing}
          />
        </View>
      ) : null}

      <View style={styles.fareBox}>
        <Text style={styles.fareLabel}>{discountApplied ? 'Fare after discount' : 'Computed Fare'}</Text>
        {fareLoading ? (
          <ActivityIndicator color={colors.yellow500} style={{ marginTop: 8 }} />
        ) : (
          <Text style={styles.fareValue}>
            {finalFare != null ? `₱${Number(finalFare).toFixed(2)}` : '—'}
          </Text>
        )}
        {discountApplied && baseFare != null && (
          <Text style={styles.baseFare}>Regular fare: ₱{Number(baseFare).toFixed(2)}</Text>
        )}
        {baggageEnabled && passengerFare != null && baggageFee != null && (
          <Text style={styles.baggageBreakdown}>
            Fare ₱{Number(passengerFare).toFixed(2)} + Baggage ₱{Number(baggageFee).toFixed(2)}
          </Text>
        )}
        {from === to && <Text style={styles.error}>Origin and destination must differ</Text>}
        {from !== to && !fareLoading && !discountApplied && baseFare == null && (
          <Text style={styles.error}>No fare found for this segment</Text>
        )}
        {from !== to && !fareLoading && discountApplied && discountedFare == null && (
          <Text style={styles.error}>No discounted fare found for this segment</Text>
        )}
        {baggageEnabled && baggageAmount !== '' && baggageFee == null && (
          <Text style={styles.error}>Enter a valid baggage amount</Text>
        )}
      </View>

      <TouchableOpacity
        style={[styles.button, (finalFare == null || issuing) && styles.buttonDisabled]}
        onPress={handleIssue}
        disabled={finalFare == null || issuing}
      >
        {issuing ? (
          <ActivityIndicator color={colors.red900} />
        ) : (
          <Text style={styles.buttonText}>Generate Ticket</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray50 },
  content: { padding: spacing.lg },
  title: { fontFamily: fonts.header, fontSize: 22, color: colors.red900, marginBottom: spacing.lg },
  statusBanner: {
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: colors.yellow500,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  statusText: { fontFamily: fonts.bodyMedium, color: colors.red900, fontSize: 13 },
  field: { marginBottom: spacing.md },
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
    gap: spacing.sm,
  },
  selectText: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    color: colors.gray800,
    fontSize: 15,
  },
  selectPlaceholder: { color: colors.gray600 },
  amountInput: {
    backgroundColor: colors.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.gray200,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontFamily: fonts.bodyMedium,
    color: colors.gray800,
    fontSize: 15,
  },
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
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  menuList: { paddingBottom: spacing.sm },
  menuItem: {
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
  },
  menuItemActive: { backgroundColor: '#FFF8E1' },
  menuItemText: { flex: 1, fontFamily: fonts.bodyMedium, color: colors.gray800, fontSize: 15 },
  menuItemTextActive: { fontFamily: fonts.bodyBold, color: colors.red900 },
  fareBox: {
    backgroundColor: colors.red900,
    borderRadius: 16,
    padding: spacing.lg,
    alignItems: 'center',
    marginVertical: spacing.lg,
  },
  fareLabel: { fontFamily: fonts.bodySemi, color: colors.yellow500 },
  fareValue: { fontFamily: fonts.header, color: colors.white, fontSize: 40, marginTop: 4 },
  baseFare: {
    fontFamily: fonts.body,
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    marginTop: 6,
    textDecorationLine: 'line-through',
  },
  baggageBreakdown: {
    fontFamily: fonts.body,
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    marginTop: 6,
  },
  error: { fontFamily: fonts.body, color: '#FFB4A2', fontSize: 13, marginTop: 8 },
  button: {
    backgroundColor: colors.yellow500,
    padding: spacing.md,
    borderRadius: 12,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { fontFamily: fonts.bodyBold, color: colors.red900, fontSize: 16 },
});
