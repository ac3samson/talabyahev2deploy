import { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { colors, spacing, fonts } from '../theme';
import { api } from '../api';
import { useTrip } from '../context/TripContext';

export default function InspectorLoginScreen({ navigation }) {
  const { adoptInspector, conductor } = useTrip();
  const [employeeId, setEmployeeId] = useState('INS-');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canSubmit = Boolean(employeeId.trim() && password);

  const handleLogin = async () => {
    if (!conductor?.id) {
      setError('Sign in as a conductor first to use Inspector Mode');
      Alert.alert('Conductor required', 'Sign in as a conductor first to use Inspector Mode.');
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      return;
    }

    const id = employeeId.trim().toUpperCase();
    if (!id || !password) {
      setError('Enter your inspector ID and password');
      Alert.alert('Sign in required', 'Enter your inspector ID and password to continue.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await api.inspectorLogin({ employeeId: id, password });
      if (!result?.ok || !result?.inspector?.id) {
        throw new Error('Invalid employee ID or password');
      }
      await adoptInspector(result.inspector);
      navigation.reset({ index: 0, routes: [{ name: 'InspectorInspect' }] });
    } catch (err) {
      setError(err.message || 'Invalid employee ID or password');
      Alert.alert('Sign in failed', err.message || 'Invalid employee ID or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.card}>
        <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.title}>TalaByahe</Text>
        <Text style={styles.subtitle}>Inspector Mode</Text>
        <Text style={styles.label}>Inspector ID</Text>
        <TextInput
          style={styles.input}
          value={employeeId}
          onChangeText={setEmployeeId}
          placeholder="INS-001"
          placeholderTextColor={colors.gray600}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
        />
        <Text style={styles.label}>Password</Text>
        <View style={styles.passwordRow}>
          <TextInput
            style={[styles.input, styles.passwordInput]}
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            placeholderTextColor={colors.gray600}
            secureTextEntry={!showPassword}
          />
          <TouchableOpacity
            style={styles.eyeBtn}
            onPress={() => setShowPassword((prev) => !prev)}
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <Text style={styles.eyeText}>{showPassword ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <TouchableOpacity
          style={[styles.button, (!canSubmit || loading) && styles.buttonDisabled]}
          onPress={handleLogin}
          disabled={!canSubmit || loading}
        >
          {loading ? (
            <ActivityIndicator color={colors.red900} />
          ) : (
            <Text style={styles.buttonText}>Sign in as Inspector</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.red900,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: spacing.lg,
  },
  logo: { width: 72, height: 72, alignSelf: 'center', marginBottom: spacing.sm },
  title: { fontFamily: fonts.headerExtra, fontSize: 28, color: colors.red900, textAlign: 'center' },
  subtitle: { fontFamily: fonts.body, color: colors.gray600, textAlign: 'center', marginBottom: spacing.lg },
  label: { fontFamily: fonts.bodySemi, color: colors.gray800, marginBottom: 6, marginTop: spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.gray200,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontFamily: fonts.body,
    color: colors.gray800,
    backgroundColor: colors.gray50,
  },
  passwordRow: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 72,
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  eyeText: {
    fontFamily: fonts.bodySemi,
    color: colors.red700,
    fontSize: 13,
  },
  error: { fontFamily: fonts.body, color: colors.red700, marginTop: spacing.sm },
  button: {
    marginTop: spacing.lg,
    backgroundColor: colors.yellow500,
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { fontFamily: fonts.bodyBold, color: colors.red900, fontSize: 16 },
});
