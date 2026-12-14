import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlowBackdrop } from '@/components/GlowBackdrop';
import { Scrubber } from '@/components/MiniPlayer';
import { ScreenHeader } from '@/components/ScreenHeader';
import { BOTTOM_CHROME, colors, fonts, limeGlowShadow, text } from '@/constants/theme';
import { formatDuration } from '@/lib/format';
import {
  next,
  playIndex,
  previous,
  togglePlay,
  useCurrentTrack,
  useIsLoading,
  useIsPlaying,
  useQueue,
  useQueueIndex,
} from '@/services/audioPlayer';
import type { Track } from '@/types/models';

export default function PlayerScreen() {
  const queue = useQueue();
  const index = useQueueIndex();
  const upNext = queue.slice(index + 1);

  return (
    <View style={styles.root}>
      <GlowBackdrop intensity={1} />
      <SafeAreaView edges={['top']} style={styles.root}>
        <FlashList
          data={upNext}
          keyExtractor={(t) => t.id}
          renderItem={({ item, index: i }) => <QueueRow track={item} onPress={() => playIndex(index + 1 + i)} />}
          contentContainerStyle={{ paddingBottom: BOTTOM_CHROME - 70 }}
          ListHeaderComponent={<NowPlaying hasUpNext={upNext.length > 0} />}
        />
      </SafeAreaView>
    </View>
  );
}

function NowPlaying({ hasUpNext }: { hasUpNext: boolean }) {
  const track = useCurrentTrack();
  const playing = useIsPlaying();
  const loading = useIsLoading();
  const { width } = useWindowDimensions();
  const size = Math.min(width - 72, 340);

  if (!track) {
    return (
      <View>
        <ScreenHeader title="Player" caption="Nothing playing" />
        <View style={styles.emptyWrap}>
          <View style={styles.emptyDisc}>
            <Ionicons name="musical-notes" size={54} color={colors.lime} />
          </View>
          <Text style={[text.label, styles.empty]}>Play any offline track to see it here</Text>
          <Pressable onPress={() => router.navigate('/offline')} style={({ pressed }) => [styles.ghost, pressed && { opacity: 0.7 }]}>
            <Text style={styles.ghostText}>Open offline files</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View>
      <ScreenHeader title="Now playing" caption={loading ? 'Loading…' : playing ? 'Playing' : 'Paused'} />

      <View style={styles.artStage}>
        {/* Shrinks while paused; reanimated runs the CSS transition on the UI thread. */}
        <Animated.View
          style={[
            styles.artFrame,
            { width: size, height: size, borderRadius: size / 2.6 },
            { transform: [{ scale: playing ? 1 : 0.9 }], transitionProperty: 'transform', transitionDuration: 380 },
          ]}>
          <Image source={track.thumbnail} style={styles.art} contentFit="cover" cachePolicy="disk" transition={200} />
        </Animated.View>
      </View>

      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {track.title}
        </Text>
        <Text style={[text.label, { marginTop: 6 }]} numberOfLines={1}>
          {track.artist}
        </Text>
        <View style={styles.pill}>
          <View style={styles.dot} />
          <Text style={styles.pillText}>{track.format ?? 'STREAMING'}</Text>
        </View>
      </View>

      <View style={styles.scrub}>
        <Scrubber />
      </View>

      <View style={styles.controls}>
        <Pressable accessibilityLabel="Previous" onPress={previous} hitSlop={10} style={({ pressed }) => [styles.side, pressed && { opacity: 0.5 }]}>
          <Ionicons name="play-skip-back" size={26} color={colors.textPrimary} />
        </Pressable>
        <Pressable
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          onPress={togglePlay}
          style={({ pressed }) => [styles.play, pressed && { transform: [{ scale: 0.94 }] }]}>
          {loading ? (
            <ActivityIndicator size="large" color={colors.onLime} />
          ) : (
            <Ionicons name={playing ? 'pause' : 'play'} size={34} color={colors.onLime} style={!playing && { marginLeft: 4 }} />
          )}
        </Pressable>
        <Pressable accessibilityLabel="Next" onPress={next} hitSlop={10} style={({ pressed }) => [styles.side, pressed && { opacity: 0.5 }]}>
          <Ionicons name="play-skip-forward" size={26} color={colors.textPrimary} />
        </Pressable>
      </View>

      {hasUpNext ? <Text style={[text.label, styles.section]}>Up next</Text> : null}
    </View>
  );
}

function QueueRow({ track, onPress }: { track: Track; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} android_ripple={{ color: colors.limeMuted }} style={styles.row}>
      <Image source={track.thumbnail} style={styles.thumb} contentFit="cover" cachePolicy="disk" recyclingKey={track.id} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={text.label} numberOfLines={1}>
          {track.artist} · {formatDuration(track.durationSec)}
        </Text>
      </View>
      <Ionicons name="play-circle-outline" size={24} color={colors.lime} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  artStage: { alignItems: 'center', marginTop: 26, marginBottom: 28 },
  artFrame: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.surface,
    boxShadow: '0 0 60px 6px rgba(212,255,42,0.28), 0 24px 50px rgba(0,0,0,0.7)',
  },
  art: { flex: 1 },
  info: { alignItems: 'center', paddingHorizontal: 32 },
  title: { fontFamily: fonts.display, fontSize: 18, lineHeight: 26, color: colors.textPrimary, textAlign: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.limeMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lime,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.lime },
  pillText: { fontFamily: fonts.monoBold, fontSize: 10, color: colors.lime, letterSpacing: 0.8 },
  scrub: { marginTop: 26, paddingHorizontal: 24 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 34, marginTop: 14 },
  side: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
  section: { paddingHorizontal: 20, marginTop: 34, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 10 },
  thumb: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.surface },
  rowTitle: { fontFamily: fonts.displayMedium, fontSize: 12, color: colors.textPrimary },
  emptyWrap: { alignItems: 'center', marginTop: 90, gap: 22, paddingHorizontal: 40 },
  emptyDisc: {
    width: 140,
    height: 140,
    borderRadius: 70,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.limeMuted,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    boxShadow: '0 0 50px 4px rgba(212,255,42,0.2)',
  },
  empty: { textAlign: 'center', lineHeight: 18 },
  ghost: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.lime },
  ghostText: { fontFamily: fonts.displayMedium, fontSize: 11, color: colors.lime },
});
