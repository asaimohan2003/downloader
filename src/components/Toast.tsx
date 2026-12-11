import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/constants/theme';
import { createStore, useStore } from '@/lib/store';

type Toast = { id: number; message: string; tone: 'info' | 'error' } | null;

const toastStore = createStore<Toast>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string, tone: 'info' | 'error' = 'info'): void {
  clearTimeout(timer);
  toastStore.set({ id: Date.now(), message, tone });
  timer = setTimeout(() => toastStore.set(null), 3200);
}

export function ToastHost() {
  const toast = useStore(toastStore, (t) => t);
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <Animated.View
      key={toast.id}
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      pointerEvents="none"
      style={[styles.toast, { top: insets.top + 10 }, toast.tone === 'error' && styles.error]}>
      <Text style={styles.text}>{toast.message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '88%',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.lime,
    boxShadow: '0 0 20px rgba(212,255,42,0.45)',
  },
  error: { backgroundColor: colors.danger, boxShadow: '0 0 20px rgba(255,77,77,0.45)' },
  text: { fontFamily: fonts.monoBold, fontSize: 12, color: colors.onLime, textAlign: 'center' },
});
