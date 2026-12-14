import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { colors, fonts, glass, limeGlowShadow, text } from '@/constants/theme';
import { formatDuration } from '@/lib/format';
import { useIsScrolling } from '@/lib/scrollChrome';
import {
  next,
  previous,
  seekTo,
  togglePlay,
  useCurrentTrack,
  useDuration,
  useIsLoading,
  useIsPlaying,
  usePosition,
} from '@/services/audioPlayer';

export function MiniPlayer({ bottom }: { bottom: number }) {
  const track = useCurrentTrack();
  const playing = useIsPlaying();
  const loading = useIsLoading();
  const scrolling = useIsScrolling();
  if (!track) return null;

  return (
    <Animated.View
      entering={FadeInDown.duration(240)}
      exiting={FadeOutDown.duration(200)}
      pointerEvents={scrolling ? 'none' : 'auto'}
      style={[styles.pos, { bottom }]}>
      {/* Slides away while a list scrolls (CSS transition runs on the UI thread). */}
      <Animated.View
        style={[
          glass.card,
          styles.wrap,
          {
            opacity: scrolling ? 0 : 1,
            transform: [{ translateY: scrolling ? 90 : 0 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: 220,
          },
        ]}>
      <View style={styles.row}>
        <Image source={track.thumbnail} style={styles.art} contentFit="cover" cachePolicy="disk" />
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={text.label} numberOfLines={1}>
            {loading ? 'Loading…' : `${track.artist} · ${track.format ?? 'STREAM'}`}
          </Text>
        </View>
        <Control icon="play-skip-back" label="Previous" onPress={previous} />
        <Pressable
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          onPress={togglePlay}
          style={({ pressed }) => [styles.play, pressed && { transform: [{ scale: 0.92 }] }]}>
          {loading ? (
            <ActivityIndicator color={colors.onLime} />
          ) : (
            <Ionicons name={playing ? 'pause' : 'play'} size={22} color={colors.onLime} style={!playing && { marginLeft: 2 }} />
          )}
        </Pressable>
        <Control icon="play-skip-forward" label="Next" onPress={next} />
      </View>
      <Scrubber />
      </Animated.View>
    </Animated.View>
  );
}

function Control({ icon, label, onPress }: { icon: 'play-skip-back' | 'play-skip-forward'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.ctrl, pressed && { opacity: 0.5 }]}>
      <Ionicons name={icon} size={18} color={colors.textPrimary} />
    </Pressable>
  );
}

/** Isolated so 4Hz position updates only re-render this subtree. */
export function Scrubber() {
  const position = usePosition();
  const duration = useDuration();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);

  const shown = drag ?? position;
  const ratio = duration > 0 ? Math.min(1, shown / duration) : 0;
  const toSeconds = (e: GestureResponderEvent) =>
    width > 0 ? Math.max(0, Math.min(1, e.nativeEvent.locationX / width)) * duration : 0;

  return (
    <View style={styles.scrubRow}>
      <Text style={styles.time}>{formatDuration(shown)}</Text>
      <View
        style={styles.track}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => duration > 0}
        onMoveShouldSetResponder={() => duration > 0}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => setDrag(toSeconds(e))}
        onResponderMove={(e) => setDrag(toSeconds(e))}
        onResponderRelease={(e) => {
          seekTo(toSeconds(e));
          setDrag(null);
        }}
        onResponderTerminate={() => setDrag(null)}>
        <View style={styles.rail} pointerEvents="none">
          <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        </View>
        <View pointerEvents="none" style={[styles.knob, { left: `${ratio * 100}%` }, drag !== null && styles.knobActive]} />
      </View>
      <Text style={styles.time}>{formatDuration(duration)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pos: { position: 'absolute', left: 12, right: 12 },
  wrap: {
    borderRadius: 28,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: 'rgba(18,19,22,0.94)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  art: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface },
  meta: { flex: 1, gap: 3 },
  title: { fontFamily: fonts.displayMedium, fontSize: 12, color: colors.textPrimary },
  ctrl: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
  scrubRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  time: { fontFamily: fonts.mono, fontSize: 9.5, color: colors.textSecondary, fontVariant: ['tabular-nums'], minWidth: 34, textAlign: 'center' },
  track: { flex: 1, height: 24, justifyContent: 'center' },
  rail: { height: 3, borderRadius: 2, backgroundColor: colors.glassStrong, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: colors.lime },
  knob: {
    position: 'absolute',
    width: 10,
    height: 10,
    marginLeft: -5,
    borderRadius: 5,
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
  knobActive: { width: 16, height: 16, marginLeft: -8, borderRadius: 8 },
});
