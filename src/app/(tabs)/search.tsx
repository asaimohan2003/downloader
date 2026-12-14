import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlowBackdrop } from '@/components/GlowBackdrop';
import { ScreenHeader } from '@/components/ScreenHeader';
import { TrackItem } from '@/components/TrackItem';
import { BOTTOM_CHROME, colors, fonts, limeGlowShadow, text } from '@/constants/theme';
import { getTracksByIds, useLive } from '@/db/database';
import { hideChromeOnScroll } from '@/lib/scrollChrome';
import { errorMessage } from '@/lib/store';
import { playFromList } from '@/services/audioPlayer';
import { searchYoutube } from '@/services/offlineStorage';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [ids, setIds] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Live so a finished download flips its row to "offline" without re-searching.
  const tracks = useLive(`search:${ids?.join(',') ?? ''}`, () => getTracksByIds(ids ?? []));

  const submit = async () => {
    const q = query.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      setIds(await searchYoutube(q));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <GlowBackdrop intensity={0.9} />
      <SafeAreaView edges={['top']} style={styles.root}>
        <FlashList
          data={tracks}
          keyExtractor={(t) => t.id}
          keyboardShouldPersistTaps="handled"
          {...hideChromeOnScroll}
          renderItem={({ item }) => <TrackItem track={item} onPlay={(id) => playFromList(tracks, id)} />}
          contentContainerStyle={{ paddingBottom: BOTTOM_CHROME - 50 }}
          ListHeaderComponent={
            <View>
              <ScreenHeader title="Search" caption="All of YouTube" />
              <View style={styles.bar}>
                <Ionicons name="search" size={18} color={colors.textSecondary} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={submit}
                  placeholder="Song, artist or album"
                  placeholderTextColor={colors.textSecondary}
                  returnKeyType="search"
                  autoCorrect={false}
                  style={styles.input}
                />
                {query ? (
                  <Pressable accessibilityLabel="Clear" hitSlop={10} onPress={() => setQuery('')}>
                    <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityLabel="Search"
                  onPress={submit}
                  disabled={!query.trim() || loading}
                  style={({ pressed }) => [styles.go, (!query.trim() || loading) && { opacity: 0.4 }, pressed && { opacity: 0.8 }]}>
                  {loading ? <ActivityIndicator size="small" color={colors.onLime} /> : <Ionicons name="arrow-forward" size={18} color={colors.onLime} />}
                </Pressable>
              </View>
              {tracks.length > 0 ? <Text style={[text.label, styles.section]}>Tap to play · ↓ to download</Text> : null}
            </View>
          }
          ListEmptyComponent={
            <Text style={[text.label, styles.empty, error ? { color: colors.danger } : null]}>
              {error ?? (loading ? 'Searching…' : ids ? 'No results' : 'Search any song on YouTube, then download it to your phone')}
            </Text>
          }
        />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 54,
    marginHorizontal: 16,
    marginTop: 22,
    marginBottom: 18,
    paddingLeft: 18,
    paddingRight: 6,
    borderRadius: 27,
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 10px 30px rgba(0,0,0,0.45)',
  },
  input: { flex: 1, height: 54, fontFamily: fonts.mono, fontSize: 13, color: colors.textPrimary },
  go: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
  section: { paddingHorizontal: 20, marginBottom: 6 },
  empty: { textAlign: 'center', marginTop: 50, paddingHorizontal: 40, lineHeight: 18 },
});
