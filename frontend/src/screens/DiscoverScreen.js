import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import ScreenHeader from '../components/ScreenHeader';
import SectionHeader from '../components/SectionHeader';
import { useAppState } from '../context/AppStateContext';
import { DISCOVER_CAPABILITIES, PROMPT_IDEAS } from '../data/mockData';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

export default function DiscoverScreen() {
  const insets = useSafeAreaInsets();
  const { openScreen, startNewChat, backendStatus } = useAppState();

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="CAPABILITIES"
          title="Discover"
          subtitle="Visual, document, and voice workflows"
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 112, 120) },
        ]}
      >
        <View style={styles.grid}>
          {DISCOVER_CAPABILITIES.map((cap, idx) => {
            const isWarm = idx % 2 === 1;
            return (
              <GlassCard
                key={cap.id}
                accent={!isWarm}
                warm={isWarm}
                onPress={() => openScreen(cap.targetScreen, cap.params)}
                contentStyle={styles.capContent}
              >
                <View style={styles.capTop}>
                  <View
                    style={[
                      styles.capIcon,
                      isWarm ? styles.iconWarm : styles.iconCyan,
                    ]}
                  >
                    <Ionicons
                      name={cap.icon}
                      size={20}
                      color={isWarm ? COLORS.warmBronze : COLORS.accentCyan}
                    />
                  </View>
                  <View style={styles.badge}>
                    <Text
                      style={[
                        styles.badgeText,
                        isWarm && { color: COLORS.warmBronze },
                      ]}
                    >
                      {cap.badge}
                    </Text>
                  </View>
                </View>
                <Text style={styles.capTitle}>{cap.title}</Text>
                <Text style={styles.capSub}>{cap.subtitle}</Text>
              </GlassCard>
            );
          })}
        </View>

        <SectionHeader title="Prompt Starters" />
        <View style={styles.promptList}>
          {PROMPT_IDEAS.map((prompt) => (
            <GlassCard
              key={prompt}
              onPress={() => startNewChat(prompt)}
              contentStyle={styles.promptContent}
            >
              <Ionicons
                name="sparkles-outline"
                size={16}
                color={COLORS.accentCyan}
              />
              <Text style={styles.promptText}>{prompt}</Text>
              <Ionicons
                name="arrow-forward"
                size={15}
                color={COLORS.textMuted}
              />
            </GlassCard>
          ))}
        </View>

        <SectionHeader title="Core Readiness" />
        <GlassCard
          warm
          onPress={() => openScreen('Diagnostics')}
          contentStyle={styles.readinessContent}
        >
          <View style={styles.readinessLeft}>
            <Text style={styles.readinessTitle}>
              Backend Service:{' '}
              {backendStatus === 'connected' ? 'Connected' : 'Preview Mode'}
            </Text>
            <Text style={styles.readinessSub}>
              Tap to inspect FastAPI health, SQLite status, and Gemini SDK
              readiness.
            </Text>
          </View>
          <Ionicons
            name="pulse-outline"
            size={22}
            color={COLORS.warmBronze}
          />
        </GlassCard>
      </ScrollView>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  grid: {
    gap: 12,
  },
  capContent: {
    padding: 17,
  },
  capTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  capIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCyan: {
    backgroundColor: COLORS.accentSoft,
  },
  iconWarm: {
    backgroundColor: COLORS.warmBronzeMuted,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  badgeText: {
    color: COLORS.accentCyan,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  capTitle: {
    color: COLORS.textPrimary,
    fontSize: 16.5,
    fontWeight: '700',
  },
  capSub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  promptList: {
    gap: 10,
  },
  promptContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  promptText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
  readinessContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
  },
  readinessLeft: {
    flex: 1,
  },
  readinessTitle: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  readinessSub: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 3,
  },
});
