import { Pressable, StyleSheet, Text } from 'react-native';

import { color, font, radius } from '@/lib/theme';

export function Button({
  label,
  onPress,
  big,
  kind = 'primary',
  disabled,
}: {
  label: string;
  onPress: () => void;
  big?: boolean;
  kind?: 'primary' | 'ghost' | 'dark';
  disabled?: boolean;
}) {
  const fg = kind === 'dark' ? color.paper : color.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        big && styles.big,
        kind === 'primary' && styles.primary,
        kind === 'dark' && styles.dark,
        kind === 'ghost' && styles.ghost,
        disabled && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <Text style={[styles.text, big && styles.bigText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 44, paddingHorizontal: 18, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  big: { height: 56, marginTop: 12 },
  primary: { backgroundColor: color.brand, borderWidth: 1.5, borderColor: color.ink },
  dark: { backgroundColor: color.ink },
  ghost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: color.ink },
  text: { ...font.semi, fontSize: 15 },
  bigText: { ...font.displayBold, fontSize: 19 },
});
