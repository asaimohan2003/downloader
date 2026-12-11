import { FlashList } from '@shopify/flash-list';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlowBackdrop } from '@/components/GlowBackdrop';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatLens } from '@/components/StatLens';
import { TrackItem } from '@/components/TrackItem';
import { BOTTOM_CHROME, text } from '@/constants/theme';
import { getOfflineTracks, useLive } from '@/db/database';
import { formatBytes, formatDuration } from '@/lib/format';
import { playFromList } from '@/services/audioPlayer';

export default function OfflineScreen() {
  const tracks = useLive('offline', getOfflineTracks);
  const bytes = tracks.reduce((sum, t) => sum + (t.sizeBytes ?? 0), 0);
  const seconds = tracks.reduce((sum, t) => sum + t.durationSec, 0);
  const size = formatBytes(bytes);
  const lossless = tracks.filter((t) => t.format === 'FLAC' || t.format === 'WAV' || t.format === 'AIFF').length;

  return (
    <View style={styles.root}>
      <GlowBackdrop intensity={0.8} />
      <SafeAreaView edges={['top']} style={styles.root}>
        <FlashList
          data={tracks}
          keyExtractor={(t) => t.id}
          renderItem={({ item }) => <TrackItem track={item} onPlay={(id) => playFromList(tracks, id)} />}
          contentContainerStyle={{ paddingBottom: BOTTOM_CHROME }}
          ListHeaderComponent={
            <View>
              <ScreenHeader title="Offline" caption="All files on this phone" />
              <StatLens
                left={{ label: 'Lossless', value: String(lossless) }}
                center={{ label: 'Tracks', value: String(tracks.length) }}
                right={{ label: size.unit, value: size.value }}
              />
              <Text style={[text.label, styles.section]}>Total {formatDuration(seconds)} of music</Text>
            </View>
          }
          ListEmptyComponent={
            <Text style={[text.label, styles.empty]}>
              Nothing saved yet. Open a playlist and tap the download icon on a track.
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
  empty: { textAlign: 'center', marginTop: 40, paddingHorizontal: 40, lineHeight: 18 },
});
