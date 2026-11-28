import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../theme/tokens';

/**
 * Deep obsidian, warm umber, and subtle cyan atmospheric background for Liquid Glass contrast.
 */
export default function AmbientBackdrop({ children, style }) {
  return (
    <View style={[styles.root, style]}>
      <LinearGradient
        colors={[COLORS.bgDeep, COLORS.bgCharcoal, '#0A0809']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(56, 189, 248, 0.11)', 'rgba(56, 189, 248, 0.0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.8, y: 0.7 }}
        style={styles.cyanAura}
        pointerEvents="none"
      />
      <LinearGradient
        colors={['rgba(196, 154, 108, 0.14)', 'rgba(35, 26, 22, 0.0)']}
        start={{ x: 1, y: 0.1 }}
        end={{ x: 0.1, y: 0.8 }}
        style={styles.bronzeAura}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgDeep,
  },
  cyanAura: {
    position: 'absolute',
    top: -40,
    left: -60,
    width: 280,
    height: 280,
    borderRadius: 140,
  },
  bronzeAura: {
    position: 'absolute',
    top: 90,
    right: -70,
    width: 300,
    height: 300,
    borderRadius: 150,
  },
});
