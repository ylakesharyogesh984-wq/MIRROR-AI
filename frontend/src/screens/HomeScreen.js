import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import SectionHeader from '../components/SectionHeader';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const {
    preferences,
    backendStatus,
    scans,
    conversations,
    savedItems,
    openScreen,
    navigateTab,
    startNewChat,
    openConversation,
    toggleSaveScan,
  } = useAppState();

  const [askText, setAskText] = useState('');

  const handleAskSubmit = () => {
    if (!askText.trim()) {
      navigateTab('Assistant');
      return;
    }
    const query = askText;
    setAskText('');
    startNewChat(query);
  };

  return (
    <AmbientBackdrop>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 12, 24),
            paddingBottom: Math.max(insets.bottom + 112, 120),
          },
        ]}
      >
        {/* Top Greeting & Status Row */}
        <View style={styles.headerRow}>
          <View style={styles.greetingCol}>
            <Text style={styles.eyebrow}>MIRROR AI WORKSPACE</Text>
            <Text style={styles.greeting}>
              {getGreeting()}, {preferences.displayName}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => openScreen('Diagnostics')}
              style={({ pressed }) => [
                styles.statusChip,
                pressed && { opacity: 0.75 },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  backendStatus === 'connected'
                    ? styles.dotOk
                    : backendStatus === 'checking'
                    ? styles.dotWarn
                    : styles.dotOff,
                ]}
              />
              <Text style={styles.statusChipText}>
                {backendStatus === 'connected'
                  ? 'API Live'
                  : backendStatus === 'checking'
                  ? 'Syncing'
                  : 'Local'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => openScreen('SavedItems')}
              style={({ pressed }) => [
                styles.vaultBtn,
                pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons
                name="bookmark-outline"
                size={18}
                color={COLORS.warmBronze}
              />
              <Text style={styles.vaultCount}>{savedItems.length}</Text>
            </Pressable>
          </View>
        </View>

        {/* Primary Hero Action: Scan Anything */}
        <GlassCard
          accent
          onPress={() => openScreen('Scanner', { initialMode: 'Object' })}
          style={styles.heroCard}
          contentStyle={styles.heroInner}
        >
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <Ionicons
                name="scan-outline"
                size={13}
                color={COLORS.accentCyan}
              />
              <Text style={styles.heroBadgeText}>VISUAL INTELLIGENCE</Text>
            </View>
            <Ionicons
              name="arrow-forward"
              size={18}
              color={COLORS.accentCyan}
            />
          </View>

          <Text style={styles.heroTitle}>Scan Anything</Text>
          <Text style={styles.heroDesc}>
            Capture objects, dense text, circuit boards, or real-world scenes
            with instant AI breakdown.
          </Text>

          <View style={styles.heroFooter}>
            <LinearGradient
              colors={[COLORS.accentCyan, COLORS.accentBlue]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.heroCta}
            >
              <Ionicons name="aperture" size={16} color={COLORS.bgDeep} />
              <Text style={styles.heroCtaText}>Launch AI Vision</Text>
            </LinearGradient>
            <Text style={styles.heroHint}>Object • Text • Code</Text>
          </View>
        </GlassCard>

        {/* Ask AI Bar + Voice Shortcut */}
        <GlassCard style={styles.askCard} contentStyle={styles.askInner}>
          <Ionicons
            name="sparkles-outline"
            size={18}
            color={COLORS.accentCyan}
          />
          <TextInput
            style={styles.askInput}
            value={askText}
            onChangeText={setAskText}
            onSubmitEditing={handleAskSubmit}
            returnKeyType="send"
            placeholder="Ask MIRROR AI anything..."
            placeholderTextColor={COLORS.textMuted}
          />
          <Pressable
            onPress={() => openScreen('Voice')}
            style={({ pressed }) => [
              styles.voiceShortcutBtn,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="mic-outline" size={18} color={COLORS.warmBronze} />
          </Pressable>
          <Pressable
            onPress={handleAskSubmit}
            style={({ pressed }) => [
              styles.sendBtn,
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="arrow-up" size={16} color={COLORS.bgDeep} />
          </Pressable>
        </GlassCard>

        {/* Quick Action Cards */}
        <SectionHeader title="Quick Actions" />
        <View style={styles.quickGrid}>
          <QuickActionTile
            icon="mic-outline"
            title="Voice Assistant"
            subtitle="Hands-free talk"
            tone="bronze"
            onPress={() => openScreen('Voice')}
          />
          <QuickActionTile
            icon="document-text-outline"
            title="Document Intel"
            subtitle="PDF & brief Q&A"
            tone="cyan"
            onPress={() => openScreen('Document')}
          />
          <QuickActionTile
            icon="bookmarks-outline"
            title="Saved Vault"
            subtitle={`${savedItems.length} pinned notes`}
            tone="bronze"
            onPress={() => openScreen('SavedItems')}
          />
          <QuickActionTile
            icon="compass-outline"
            title="Discover Modes"
            subtitle="Prompts & tools"
            tone="cyan"
            onPress={() => navigateTab('Discover')}
          />
        </View>

        {/* Recent Scans */}
        <SectionHeader
          title="Recent Scans"
          actionLabel="All history"
          onAction={() => navigateTab('History')}
        />
        <View style={styles.stackList}>
          {scans.slice(0, 2).map((scan) => (
            <GlassCard
              key={scan.id}
              onPress={() => navigateTab('History')}
              contentStyle={styles.itemContent}
            >
              <View style={styles.itemHeader}>
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryPillText}>{scan.category}</Text>
                </View>
                <View style={styles.itemMetaRight}>
                  <Text style={styles.timestamp}>{scan.timestamp}</Text>
                  <Pressable
                    onPress={() => toggleSaveScan(scan.id)}
                    hitSlop={10}
                  >
                    <Ionicons
                      name={scan.saved ? 'bookmark' : 'bookmark-outline'}
                      size={17}
                      color={
                        scan.saved ? COLORS.warmBronze : COLORS.textSecondary
                      }
                    />
                  </Pressable>
                </View>
              </View>
              <Text style={styles.itemTitle}>{scan.title}</Text>
              <Text style={styles.itemSummary} numberOfLines={2}>
                {scan.summary}
              </Text>
            </GlassCard>
          ))}
        </View>

        {/* Recent Conversations */}
        <SectionHeader
          title="Recent Conversations"
          actionLabel="Open chat"
          onAction={() => navigateTab('Assistant')}
        />
        <View style={styles.stackList}>
          {conversations.slice(0, 2).map((conv) => (
            <GlassCard
              key={conv.id}
              warm
              onPress={() => openConversation(conv.id)}
              contentStyle={styles.convContent}
            >
              <View style={styles.convIcon}>
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={18}
                  color={COLORS.warmBronze}
                />
              </View>
              <View style={styles.convBody}>
                <View style={styles.convTop}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {conv.title}
                  </Text>
                  <Text style={styles.timestamp}>{conv.updatedAt}</Text>
                </View>
                <Text style={styles.itemSummary} numberOfLines={1}>
                  {conv.preview}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={COLORS.textMuted}
              />
            </GlassCard>
          ))}
        </View>
      </ScrollView>
    </AmbientBackdrop>
  );
}

function QuickActionTile({ icon, title, subtitle, tone, onPress }) {
  const isBronze = tone === 'bronze';
  return (
    <View style={styles.quickCell}>
      <GlassCard
        warm={isBronze}
        accent={!isBronze}
        onPress={onPress}
        contentStyle={styles.quickContent}
      >
        <View
          style={[
            styles.quickIcon,
            isBronze ? styles.quickIconBronze : styles.quickIconCyan,
          ]}
        >
          <Ionicons
            name={icon}
            size={19}
            color={isBronze ? COLORS.warmBronze : COLORS.accentCyan}
          />
        </View>
        <Text style={styles.quickTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.quickSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </GlassCard>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    gap: 10,
  },
  greetingCol: {
    flex: 1,
  },
  eyebrow: {
    color: COLORS.warmBronze,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: 3,
  },
  greeting: {
    color: COLORS.textPrimary,
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotOk: { backgroundColor: COLORS.success },
  dotWarn: { backgroundColor: COLORS.warning },
  dotOff: { backgroundColor: COLORS.warmBronze },
  statusChipText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  vaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.34)',
  },
  vaultCount: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  heroCard: {
    marginBottom: 14,
  },
  heroInner: {
    padding: 20,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  heroBadgeText: {
    color: COLORS.accentCyan,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  heroTitle: {
    color: COLORS.textPrimary,
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  heroDesc: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 18,
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
  },
  heroCtaText: {
    color: COLORS.bgDeep,
    fontSize: 13.5,
    fontWeight: '700',
  },
  heroHint: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  askCard: {
    borderRadius: RADIUS.xl,
  },
  askInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 10,
  },
  askInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14.5,
    paddingVertical: 4,
  },
  voiceShortcutBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.warmBronzeMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.accentCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -5,
  },
  quickCell: {
    width: '50%',
    padding: 5,
  },
  quickContent: {
    padding: 14,
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  quickIconBronze: {
    backgroundColor: COLORS.warmBronzeMuted,
  },
  quickIconCyan: {
    backgroundColor: COLORS.accentSoft,
  },
  quickTitle: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  quickSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  stackList: {
    gap: 10,
  },
  itemContent: {
    padding: 15,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  categoryPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
  },
  categoryPillText: {
    color: COLORS.accentCyan,
    fontSize: 11,
    fontWeight: '700',
  },
  itemMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timestamp: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    fontWeight: '500',
  },
  itemTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  itemSummary: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  convContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  convIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.warmBronzeMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  convBody: {
    flex: 1,
  },
  convTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
