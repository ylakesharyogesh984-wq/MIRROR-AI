import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AmbientBackdrop from '../components/AmbientBackdrop';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADIUS, SHADOWS } from '../theme/tokens';

export default function SplashScreen() {
  const { setPhase, backendStatus } = useAppState();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 550,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        speed: 14,
        bounciness: 5,
        useNativeDriver: true,
      }),
    ]).start();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.07,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    const timer = setTimeout(() => {
      setPhase('onboarding');
    }, 1700);

    return () => {
      loop.stop();
      clearTimeout(timer);
    };
  }, [fadeAnim, scaleAnim, pulseAnim, setPhase]);

  const statusText =
    backendStatus === 'connected'
      ? 'FastAPI Backend Connected'
      : backendStatus === 'checking'
      ? 'Connecting to Local Core...'
      : 'Offline Preview Mode Ready';

  return (
    <AmbientBackdrop style={styles.container}>
      <Animated.View
        style={[
          styles.centerBox,
          { opacity: fadeAnim, transform: [{ scale: scaleAnim }] },
        ]}
      >
        <Animated.View
          style={[
            styles.halo,
            { transform: [{ scale: pulseAnim }] },
          ]}
        />
        <LinearGradient
          colors={['rgba(56, 189, 248, 0.28)', 'rgba(196, 154, 108, 0.22)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.emblem, SHADOWS.cyanGlow]}
        >
          <Ionicons name="aperture-outline" size={42} color={COLORS.textPrimary} />
        </LinearGradient>

        <Text style={styles.brand}>MIRROR AI</Text>
        <Text style={styles.tagline}>Visual Intelligence • Personal Assistant</Text>

        <View style={styles.statusPill}>
          <View
            style={[
              styles.dot,
              backendStatus === 'connected'
                ? styles.dotOk
                : backendStatus === 'checking'
                ? styles.dotChecking
                : styles.dotOffline,
            ]}
          />
          <Text style={styles.statusText}>{statusText}</Text>
        </View>
      </Animated.View>

      <Pressable
        onPress={() => setPhase('onboarding')}
        style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.skipText}>Tap to continue</Text>
      </Pressable>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  centerBox: {
    alignItems: 'center',
  },
  halo: {
    position: 'absolute',
    top: -18,
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: 'rgba(56, 189, 248, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.22)',
  },
  emblem: {
    width: 96,
    height: 96,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  brand: {
    color: COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 3.2,
  },
  tagline: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 8,
    letterSpacing: 0.4,
  },
  statusPill: {
    marginTop: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotOk: { backgroundColor: COLORS.success },
  dotChecking: { backgroundColor: COLORS.warning },
  dotOffline: { backgroundColor: COLORS.warmBronze },
  statusText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  skipBtn: {
    position: 'absolute',
    bottom: 46,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  skipText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
});
