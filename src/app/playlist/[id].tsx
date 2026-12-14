import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassIconButton } from '@/components/GlassIconButton';
import { GlowBackdrop } from '@/components/GlowBackdrop';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatLens } from '@/components/StatLens';
import { TrackItem } from '@/components/TrackItem';
import { BOTTOM_CHROME, colors, text } from '@/constants/theme';
import { getPlaylist, getPlaylistTracks, useLive } from '@/db/database';
import { useSync } from '@/hooks/useSync';
import { formatDuration, formatSyncedAt } from '@/lib/format';
import { showToast } from '@/components/Toast';
import { hideChromeOnScroll } from '@/lib/scrollChrome';
import { errorMessage } from '@/lib/store';
import { playFromList } from '@/services/audioPlayer';
import { downloadAllFromServer } from '@/services/offlineStorage';
import { syncPlaylistTracks } from '@/services/youtubeService';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlist = useLive(`playlist:${id}`, () => getPlaylist(id));
  const tracks = useLive(`tracks:${id}`, () => getPlaylistTracks(id));
  const job = useCallback(() => syncPlaylistTracks(id), [id]);
  const { refreshing, run } = useSync(job);
  const neverSynced = !playlist?.lastSyncedAt;
  const seconds = tracks.reduce((sum, t) => sum + t.durationSec, 0);

  const downloadAll = () => {
    showToast('Downloading playlist…');
    downloadAllFromServer(tracks)
      .then((failed) => showToast(failed ? `${failed} track(s) failed` : 'Playlist saved offline', failed ? 'error' : undefined))
      .catch((e: unknown) => showToast(errorMessage(e), 'error'));
  };

  useEffect(() => {
    if (neverSynced) void run(true);
  }, [neverSynced, run]);

  return (
    <View style={styles.root}>
      <GlowBackdrop intensity={0.9} />
      <SafeAreaView edges={['top']} style={styles.root}>
        <FlashList
          data={tracks}
          keyExtractor={(t) => t.id}
          {...hideChromeOnScroll}
          renderItem={({ item }) => <TrackItem track={item} onPlay={(trackId) => playFromList(tracks, trackId)} />}
          contentContainerStyle={{ paddingBottom: BOTTOM_CHROME - 50 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void run()}
              tintColor={colors.lime}
              colors={[colors.onLime]}
              progressBackgroundColor={colors.lime}
            />
          }
          ListHeaderComponent={
            <View>
              <ScreenHeader
                title={playlist?.title ?? 'Playlist'}
                caption={formatSyncedAt(playlist?.lastSyncedAt ?? null)}
                left={<GlassIconButton icon="chevron-back" label="Back" onPress={() => router.back()} />}
                right={<GlassIconButton icon="cloud-download-outline" label="Download all" onPress={downloadAll} disabled={tracks.length === 0} />}
              />
              <StatLens
                left={{ label: 'Offline', value: String(playlist?.offlineCount ?? 0) }}
                center={{ label: 'Tracks', value: String(tracks.length) }}
                right={{ label: 'Time', value: formatDuration(seconds) }}
              />
              <Text style={[text.label, styles.section]}>Tap to play · ↓ to save · long-press for options</Text>
            </View>
          }
          ListEmptyComponent={
            <Text style={[text.label, styles.empty]}>
              {refreshing || neverSynced ? 'Loading tracks…' : 'This playlist is empty'}
            </Text>
          }
        />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  section: { paddingHorizontal: 20, marginBottom: 6 },
  empty: { textAlign: 'center', marginTop: 40, paddingHorizontal: 40 },
});
