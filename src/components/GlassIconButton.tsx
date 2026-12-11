import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { colors, glass, limeGlowShadow } from '@/constants/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

interface Props {
  icon: IconName;
  onPress: () => void;
  size?: number;
  active?: boolean;
  label: string;
  disabled?: boolean;
}

export function GlassIconButton({ icon, onPress, size = 44, active = false, label, disabled }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [
        glass.card,
        styles.base,
        { width: size, height: size, borderRadius: size / 2 },
        active && styles.active,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <Ionicons name={icon} size={size * 0.44} color={active ? colors.onLime : colors.textPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: colors.lime, borderColor: colors.lime, boxShadow: limeGlowShadow },
  pressed: { transform: [{ scale: 0.92 }], opacity: 0.85 },
  disabled: { opacity: 0.35 },
});
