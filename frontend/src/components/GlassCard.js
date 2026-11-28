import { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, RADIUS, SHADOWS } from '../theme/tokens';

/**
 * Apple Liquid Glass inspired frosted container with specular top edge and optional press animation.
 */
export default function GlassCard({
  children,
  style,
  contentStyle,
  intensity = 28,
  accent = false,
  warm = false,
  onPress,
  disabled = false,
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    if (!onPress) return;
    Animated.spring(scaleAnim, {
      toValue: 0.985,
      useNativeDriver: true,
      speed: 40,
      bounciness: 0,
    }).start();
  };

  const handlePressOut = () => {
    if (!onPress) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      speed: 28,
      bounciness: 4,
    }).start();
  };

  const borderColor = accent
    ? COLORS.accentBorder
    : warm
    ? COLORS.warmBronzeMuted
    : COLORS.glassBorder;

  const cardInner = (
    <View style={[styles.frame, { borderColor }, SHADOWS.glass, style]}>
      <BlurView
        intensity={intensity}
        tint="dark"
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={
          accent
            ? ['rgba(56, 189, 248, 0.14)', 'rgba(20, 22, 28, 0.72)']
            : warm
            ? ['rgba(196, 154, 108, 0.14)', 'rgba(22, 18, 17, 0.76)']
            : ['rgba(255, 255, 255, 0.07)', 'rgba(18, 16, 19, 0.76)']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.specularRim} pointerEvents="none" />
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );

  if (!onPress) {
    return cardInner;
  }

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
    >
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        {cardInner}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: COLORS.glassFill,
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  content: {
    padding: 16,
  },
});
