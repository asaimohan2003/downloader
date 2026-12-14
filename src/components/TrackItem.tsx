import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { openTrackActions } from '@/components/TrackActions';
import { colors, fonts, limeGlowShadow, text } from '@/constants/theme';
import { formatDuration } from '@/lib/format';
import { useIsCurrent, useIsLoading, useIsPlaying } from '@/services/audioPlayer';
import { useDownloadState } from '@/services/offlineStorage';
import type { Track } from '@/types/models';

interface Props {
  track: Track;
  onPlay: (trackId: string) => void;
}

export function TrackItem({ track, onPlay }: Props) {
  const isCurrent = useIsCurrent(track.id);
  const isPlaying = useIsPlaying() && isCurrent;
  const loading = useIsLoading() && isCurrent;
  const download = useDownloadState(track.id);
  const offline = track.localUri !== null;

  return (
    <Pressable
      onPress={() => onPlay(track.id)}
      onLongPress={() => openTrackActions(track)}
      delayLongPress={300}
      android_ripple={{ color: colors.limeMuted }}
      style={[styles.row, isCurrent && styles.current]}>
      <View>
        <Image
          source={track.thumbnail}
          recyclingKey={track.id}
          style={styles.thumb}
          contentFit="cover"
          cachePolicy="disk"
          transition={120}
        />
        {isCurrent ? (
          <View style={styles.thumbOverlay}>
            {loading ? (
              <ActivityIndicator size="small" color={colors.lime} />
            ) : (
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color={colors.lime} />
            )}
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={[styles.title, isCurrent && { color: colors.lime }]} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={text.label} numberOfLines={1}>
          {track.artist} · {formatDuration(track.durationSec)}
        </Text>
        {download.status === 'downloading' ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(download.progress * 100)}%` }]} />
          </View>
        ) : null}
      </View>

      {offline ? (
        <View style={styles.pill}>
          <View style={styles.dot} />
          <Text style={styles.pillText}>{track.format}</Text>
        </View>
      ) : download.status === 'downloading' ? (
        <Text style={styles.percent}>{Math.round(download.progress * 100)}%</Text>
      ) : (
        <Pressable
          accessibilityLabel="Save offline"
          hitSlop={10}
          onPress={() => openTrackActions(track)}
          style={styles.saveBtn}>
          <Ionicons
            name={download.status === 'error' ? 'alert-circle-outline' : 'arrow-down-circle-outline'}
            size={26}
            color={download.status === 'error' ? colors.danger : colors.lime}
          />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  current: { backgroundColor: 'rgba(212,255,42,0.05)' },
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surface },
  thumbOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  body: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.displayMedium, fontSize: 12.5, color: colors.textPrimary },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.onLime },
  pillText: { fontFamily: fonts.monoBold, fontSize: 10, color: colors.onLime, letterSpacing: 0.8 },
  saveBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  percent: { fontFamily: fonts.monoBold, fontSize: 12, color: colors.lime, fontVariant: ['tabular-nums'], width: 44, textAlign: 'right' },
  progressTrack: { height: 3, borderRadius: 2, backgroundColor: colors.glassStrong, marginTop: 4, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: colors.lime, boxShadow: limeGlowShadow },
});
