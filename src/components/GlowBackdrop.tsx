import { StyleSheet, View } from 'react-native';

/** Lime light-leaks at the top and bottom edges; pure gradients, no blur cost. */
export function GlowBackdrop({ intensity = 1 }: { intensity?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: intensity }]}>
      <View style={[styles.blob, styles.top]} />
      <View style={[styles.blob, styles.bottom]} />
    </View>
  );
}

const GRADIENT =
  'radial-gradient(closest-side, rgba(212,255,42,0.55) 0%, rgba(212,255,42,0.18) 45%, rgba(212,255,42,0) 100%)';

const styles = StyleSheet.create({
  blob: { position: 'absolute', backgroundImage: GRADIENT },
  top: { width: 520, height: 360, top: -190, left: -140 },
  bottom: { width: 480, height: 320, bottom: -200, right: -170, opacity: 0.7 },
});
