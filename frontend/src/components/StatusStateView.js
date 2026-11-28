import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassCard from './GlassCard';
import { COLORS, RADIUS } from '../theme/tokens';

/**
 * Reusable loading, empty, and error state surface.
 */
export default function StatusStateView({
  mode = 'empty', // 'loading' | 'empty' | 'error'
  icon = 'sparkles-outline',
  title,
  message,
  actionLabel,
  onAction,
}) {
  const isError = mode === 'error';
  const isLoading = mode === 'loading';

  return (
    <GlassCard
      style={styles.card}
      contentStyle={styles.content}
      warm={!isError && !isLoading}
    >
      <View
        style={[
          styles.iconRing,
          isError && styles.iconRingError,
          isLoading && styles.iconRingLoading,
        ]}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={COLORS.accentCyan} />
        ) : (
          <Ionicons
            name={isError ? 'alert-circle-outline' : icon}
            size={24}
            color={isError ? COLORS.danger : COLORS.warmBronze}
          />
        )}
      </View>
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.btn,
            isError && styles.btnError,
            pressed && styles.btnPressed,
          ]}
        >
          <Text style={[styles.btnText, isError && styles.btnTextError]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
  },
  content: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  iconRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  iconRingLoading: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  iconRingError: {
    backgroundColor: COLORS.dangerSoft,
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 290,
  },
  btn: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  btnError: {
    backgroundColor: COLORS.dangerSoft,
    borderColor: 'rgba(248, 113, 113, 0.4)',
  },
  btnPressed: {
    opacity: 0.78,
  },
  btnText: {
    color: COLORS.accentCyan,
    fontSize: 13,
    fontWeight: '700',
  },
  btnTextError: {
    color: COLORS.danger,
  },
});
