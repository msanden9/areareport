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
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.base,
        big && styles.big,
        kind === 'primary' && styles.primary,
        kind === 'dark' && styles.dark,
        kind === 'ghost' && styles.ghost,
        (pressed || disabled) && { opacity: 0.7 },
      ]}
    >
      <Text style={[styles.text, big && styles.bigText, kind === 'ghost' && { color: color.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 44, paddingHorizontal: 18, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  big: { height: 56, marginTop: 12 },
  primary: { backgroundColor: color.brand },
  dark: { backgroundColor: color.ink },
  ghost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: color.line },
  text: { ...font.label, color: color.brandInk, fontSize: 15 },
  bigText: { fontSize: 18, fontWeight: '800' },
});
