import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getDefaultApiUrl } from '../config/api';
import { fetchBackendHealth } from '../services/healthService';

export default function ConnectionCheckScreen() {
  const [apiUrl, setApiUrl] = useState(getDefaultApiUrl);
  const [status, setStatus] = useState('checking');
  const [healthData, setHealthData] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const checkConnection = useCallback(async (targetUrl = apiUrl) => {
    setStatus('checking');
    setErrorMessage('');

    try {
      const data = await fetchBackendHealth(targetUrl);
      setHealthData(data);
      setStatus('connected');
    } catch (err) {
      setHealthData(null);
      setErrorMessage(err?.message || 'Unable to reach backend API.');
      setStatus('error');
    }
  }, [apiUrl]);

  useEffect(() => {
    checkConnection(apiUrl);
  }, []);

  const isConnected = status === 'connected';
  const isChecking = status === 'checking';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={styles.badge}>FOUNDATION • STEP 1</Text>
        <Text style={styles.title}>MIRROR AI</Text>
        <Text style={styles.subtitle}>
          Visual Intelligence & Personal AI Assistant
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.dot,
              isChecking
                ? styles.dotChecking
                : isConnected
                ? styles.dotConnected
                : styles.dotError,
            ]}
          />
          <Text style={styles.statusLabel}>
            {isChecking
              ? 'Checking Backend Connectivity...'
              : isConnected
              ? 'Backend Connected'
              : 'Backend Unreachable'}
          </Text>
        </View>

        <Text style={styles.fieldLabel}>Backend URL ({Platform.OS})</Text>
        <TextInput
          style={styles.input}
          value={apiUrl}
          onChangeText={setApiUrl}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="http://localhost:8000"
          placeholderTextColor="#64748B"
        />

        <Pressable
          style={({ pressed }) => [
            styles.button,
            pressed && styles.buttonPressed,
            isChecking && styles.buttonDisabled,
          ]}
          onPress={() => checkConnection(apiUrl)}
          disabled={isChecking}
        >
          {isChecking ? (
            <ActivityIndicator color="#0B1120" />
          ) : (
            <Text style={styles.buttonText}>Test Backend Connection</Text>
          )}
        </Pressable>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {healthData ? (
          <View style={styles.detailsBox}>
            <DetailRow label="Service" value={healthData.service} />
            <DetailRow label="Version" value={healthData.version} />
            <DetailRow
              label="Database"
              value={`${healthData.database?.engine} (${healthData.database?.status}, v${healthData.database?.sqlite_version})`}
            />
            <DetailRow
              label="Gemini SDK"
              value={`${healthData.gemini?.sdk} (${healthData.gemini?.model})`}
            />
            <DetailRow
              label="Gemini Key"
              value={
                healthData.gemini?.api_key_configured
                  ? 'Configured'
                  : 'Not configured yet'
              }
            />
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

function DetailRow({ label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#0B1120',
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 32,
    justifyContent: 'center',
  },
  header: {
    marginBottom: 24,
  },
  badge: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 15,
    marginTop: 6,
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 20,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  dotChecking: {
    backgroundColor: '#F59E0B',
  },
  dotConnected: {
    backgroundColor: '#22C55E',
  },
  dotError: {
    backgroundColor: '#EF4444',
  },
  statusLabel: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '600',
  },
  fieldLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    color: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 14,
  },
  button: {
    backgroundColor: '#38BDF8',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#0B1120',
    fontSize: 15,
    fontWeight: '700',
  },
  errorBox: {
    marginTop: 14,
    backgroundColor: '#450A0A',
    borderColor: '#7F1D1D',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  detailsBox: {
    marginTop: 18,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 14,
    gap: 10,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '500',
  },
  detailValue: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
});
