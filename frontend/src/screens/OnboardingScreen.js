import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import { useAppState } from '../context/AppStateContext';
import { ONBOARDING_SLIDES } from '../data/mockData';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { setPhase } = useAppState();
  const [stepIndex, setStepIndex] = useState(0);

  const slide = ONBOARDING_SLIDES[stepIndex];
  const isLast = stepIndex === ONBOARDING_SLIDES.length - 1;

  const handleNext = () => {
    if (isLast) {
      setPhase('main');
    } else {
      setStepIndex((prev) => prev + 1);
    }
  };

  return (
    <AmbientBackdrop
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top + 12, 28),
          paddingBottom: Math.max(insets.bottom + 20, 32),
        },
      ]}
    >
      <View style={styles.topBar}>
        <Text style={styles.logoText}>MIRROR AI</Text>
        <Pressable
          onPress={() => setPhase('main')}
          hitSlop={10}
          style={({ pressed }) => [
            styles.skipPill,
            pressed && { opacity: 0.7 },
          ]}
        >
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <View style={styles.centerContent}>
        <GlassCard
          accent={slide.accent === 'cyan'}
          warm={slide.accent === 'bronze'}
          style={styles.heroCard}
          contentStyle={styles.heroContent}
        >
          <View
            style={[
              styles.iconContainer,
              slide.accent === 'bronze' && styles.iconContainerBronze,
            ]}
          >
            <Ionicons
              name={slide.icon}
              size={38}
              color={
                slide.accent === 'bronze'
                  ? COLORS.warmBronze
                  : COLORS.accentCyan
              }
            />
          </View>
          <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
          <Text style={styles.title}>{slide.title}</Text>
          <Text style={styles.description}>{slide.description}</Text>
        </GlassCard>

        <View style={styles.dotsRow}>
          {ONBOARDING_SLIDES.map((item, idx) => {
            const active = idx === stepIndex;
            return (
              <Pressable
                key={item.id}
                onPress={() => setStepIndex(idx)}
                style={[styles.dot, active && styles.dotActive]}
              />
            );
          })}
        </View>
      </View>

      <View style={styles.footerRow}>
        {stepIndex > 0 ? (
          <Pressable
            onPress={() => setStepIndex((prev) => prev - 1)}
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons
              name="arrow-back"
              size={18}
              color={COLORS.textPrimary}
            />
            <Text style={styles.secondaryText}>Back</Text>
          </Pressable>
        ) : (
          <View />
        )}

        <Pressable
          onPress={handleNext}
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] },
          ]}
        >
          <Text style={styles.primaryText}>
            {isLast ? 'Enter MIRROR AI' : 'Continue'}
          </Text>
          <Ionicons name="arrow-forward" size={18} color={COLORS.bgDeep} />
        </Pressable>
      </View>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
  },
  skipPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  skipText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  centerContent: {
    gap: 24,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
  },
  heroContent: {
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'flex-start',
  },
  iconContainer: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  iconContainerBronze: {
    backgroundColor: COLORS.warmBronzeMuted,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  eyebrow: {
    color: COLORS.accentCyan,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 12,
  },
  description: {
    color: COLORS.textSecondary,
    fontSize: 15,
    lineHeight: 23,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  dotActive: {
    width: 26,
    backgroundColor: COLORS.accentCyan,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  secondaryText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  primaryText: {
    color: COLORS.bgDeep,
    fontSize: 15,
    fontWeight: '700',
  },
});
