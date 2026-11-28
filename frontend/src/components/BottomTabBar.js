import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SHADOWS } from '../theme/tokens';

const TABS = [
  { key: 'Home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  {
    key: 'Discover',
    label: 'Discover',
    icon: 'compass-outline',
    activeIcon: 'compass',
  },
  {
    key: 'Assistant',
    label: 'Assistant',
    icon: 'sparkles-outline',
    activeIcon: 'sparkles',
  },
  {
    key: 'History',
    label: 'History',
    icon: 'time-outline',
    activeIcon: 'time',
  },
  {
    key: 'Profile',
    label: 'Profile',
    icon: 'person-outline',
    activeIcon: 'person',
  },
];

/**
 * Floating Apple Liquid Glass bottom navigation dock for the 5 primary tabs.
 */
export default function BottomTabBar({ activeTab, onSelectTab }) {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 10);

  return (
    <View style={[styles.container, { paddingBottom: bottomOffset }]}>
      <View style={[styles.dock, SHADOWS.glass]}>
        <BlurView intensity={42} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.dockTint} pointerEvents="none" />
        <View style={styles.dockTopHighlight} pointerEvents="none" />
        <View style={styles.row}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => onSelectTab(tab.key)}
                style={({ pressed }) => [
                  styles.tabItem,
                  isActive && styles.tabItemActive,
                  pressed && styles.tabPressed,
                ]}
              >
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={20}
                  color={isActive ? COLORS.accentCyan : COLORS.textSecondary}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    isActive && styles.tabLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 0,
  },
  dock: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
    backgroundColor: COLORS.glassFillStrong,
  },
  dockTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 16, 19, 0.65)',
  },
  dockTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingVertical: 7,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: RADIUS.lg,
    gap: 3,
  },
  tabItemActive: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.24)',
  },
  tabPressed: {
    opacity: 0.78,
  },
  tabLabel: {
    color: COLORS.textSecondary,
    fontSize: 10.5,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
});
