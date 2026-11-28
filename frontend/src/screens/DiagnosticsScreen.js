import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import ScreenHeader from '../components/ScreenHeader';
import { useAppState } from '../context/AppStateContext';
import ConnectionCheckScreen from './ConnectionCheckScreen';

/**
 * Preserves Phase 1's ConnectionCheckScreen inside the Phase 2 navigation flow.
 */
export default function DiagnosticsScreen() {
  const insets = useSafeAreaInsets();
  const { goBack } = useAppState();

  return (
    <AmbientBackdrop>
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 4, 16) }]}>
        <ScreenHeader
          eyebrow="PHASE 1 CORE"
          title="API Diagnostics"
          subtitle="Live FastAPI & SQLite check"
          onBack={goBack}
        />
      </View>
      <View style={styles.body}>
        <ConnectionCheckScreen />
      </View>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: '#0B1120',
  },
  body: {
    flex: 1,
  },
});
