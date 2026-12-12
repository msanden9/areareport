// Pull-up sheet with three snap points. Dragging works on the header (handle + chips),
// the body scrolls on its own. Plain RN Animated + PanResponder: no extra native deps.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, radius } from '@/lib/theme';

export type Snap = 'peek' | 'half' | 'full';
export interface SheetRef {
  snapTo(s: Snap): void;
}

interface Props {
  header: ReactNode;
  children: ReactNode;
  peek: number; // minimum visible height at the lowest snap (DESIGN.md: peek 30%, half 58%)
  onSnap?: (s: Snap) => void;
}

export const Sheet = forwardRef<SheetRef, Props>(function Sheet({ header, children, peek, onSnap }, ref) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Full stops below the top-left wordmark button (DESIGN.md's 92% would cover it on a notched phone).
  const full = height - insets.top - 60;
  const snaps = useMemo(
    () => ({ peek: full - Math.max(peek, height * 0.3), half: full - height * 0.58, full: 0 }),
    [full, peek, height],
  );
  const reduceMotion = useRef(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reduceMotion.current = v));
    return () => sub.remove();
  }, []);
  const y = useRef(new Animated.Value(snaps.peek)).current;
  const current = useRef<Snap>('peek');
  const [snap, setSnap] = useState<Snap>('peek');
  const startY = useRef(0);

  const snapTo = (s: Snap) => {
    current.current = s;
    setSnap(s);
    onSnap?.(s);
    // 180 ms ease-out (DESIGN.md motion); instant with Reduce Motion on.
    Animated.timing(y, {
      toValue: snaps[s],
      duration: reduceMotion.current ? 0 : 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };
  useImperativeHandle(ref, () => ({ snapTo }));

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderGrant: () => {
          y.stopAnimation((v) => (startY.current = v));
        },
        onPanResponderMove: (_e, g) => {
          y.setValue(Math.max(0, Math.min(snaps.peek + 40, startY.current + g.dy)));
        },
        onPanResponderRelease: (_e, g) => {
          const projected = startY.current + g.dy + g.vy * 120;
          const order: Snap[] = ['full', 'half', 'peek'];
          let best: Snap = 'peek';
          let d = Infinity;
          for (const s of order) {
            const dd = Math.abs(snaps[s] - projected);
            if (dd < d) {
              d = dd;
              best = s;
            }
          }
          snapTo(best);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snaps],
  );

  return (
    <Animated.View
      style={[styles.sheet, { height: full, transform: [{ translateY: y }] }]}
      accessibilityRole="adjustable"
      accessibilityLabel="Report sheet"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const order: Snap[] = ['peek', 'half', 'full'];
        const i = order.indexOf(current.current);
        snapTo(order[Math.max(0, Math.min(2, i + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))]);
      }}
    >
      <View {...pan.panHandlers}>
        <View style={styles.handleHit}>
          <View style={styles.handle} />
        </View>
        {header}
      </View>
      {/* The off-screen part of the sheet is padded away so the body can scroll to its end at every snap. */}
      <View style={{ flex: 1, paddingBottom: insets.bottom + snaps[snap] }}>{children}</View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.paper,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
  },
  handleHit: { alignItems: 'center', paddingTop: 8, paddingBottom: 6 },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: color.rule },
});
