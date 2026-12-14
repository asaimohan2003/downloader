import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddPlaylistSheet } from '@/components/AddPlaylistSheet';
import { GlassIconButton } from '@/components/GlassIconButton';
import { GlowBackdrop } from '@/components/GlowBackdrop';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatLens } from '@/components/StatLens';
import { BOTTOM_CHROME, colors, fonts, glass, text } from '@/constants/theme';
import { getMeta, getPlaylists, getStorageStats, removePlaylist, useLive } from '@/db/database';
import { useSync } from '@/hooks/useSync';
import { formatBytes, formatSyncedAt } from '@/lib/format';
import { hideChromeOnScroll } from '@/lib/scrollChrome';
import { useStore } from '@/lib/store';
import { authStore, signOut } from '@/services/authService';
import { syncPlaylists } from '@/services/youtubeService';
import type { Playlist } from '@/types/models';

export default function CrateScreen() {
  const playlists = useLive('playlists', getPlaylists);
  const stats = useLive('stats', getStorageStats);
  const syncedAt = useLive('playlistsSyncedAt', () => getMeta('playlistsSyncedAt'));
  const user = useStore(authStore, (s) => s.user);
  const { refreshing, run } = useSync(syncPlaylists);
  const [addOpen, setAddOpen] = useState(false);
  const size = formatBytes(stats.bytes);

  // First launch after sign-in: nothing cached yet, so fetch without waiting for a pull.
  useEffect(() => {
    if (!syncedAt) void run(true);
  }, [syncedAt, run]);

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Downloaded audio stays on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <View style={styles.root}>
      <GlowBackdrop />
      <SafeAreaView edges={['top']} style={styles.root}>
        <FlashList
          data={playlists}
          keyExtractor={(p) => p.id}
          {...hideChromeOnScroll}
          renderItem={({ item }) => <PlaylistRow playlist={item} />}
          contentContainerStyle={{ paddingBottom: BOTTOM_CHROME }}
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
                title="Crate"
                caption={formatSyncedAt(syncedAt ? Number(syncedAt) : null)}
                right={
                  <View style={styles.actions}>
                    <GlassIconButton icon="add" label="Add playlist by link" onPress={() => setAddOpen(true)} />
                    {user?.photo ? (
                      <Pressable accessibilityLabel="Account" onPress={confirmSignOut} style={styles.avatarWrap}>
                        <Image source={user.photo} style={styles.avatar} cachePolicy="disk" />
                      </Pressable>
                    ) : (
                      <GlassIconButton icon="log-out-outline" label="Sign out" onPress={confirmSignOut} />
                    )}
                  </View>
                }
              />
              <StatLens
                left={{ label: 'Lists', value: String(playlists.length) }}
                center={{ label: 'Offline', value: String(stats.count) }}
                right={{ label: 'Stored', value: size.value, unit: size.unit }}
              />
              <Text style={[text.label, styles.section]}>Playlists</Text>
            </View>
          }
          ListEmptyComponent={
            <Text style={[text.label, styles.empty]}>
              {refreshing ? 'Syncing your playlists…' : 'Pull down to sync, or tap ＋ to add a playlist by link'}
            </Text>
          }
        />
      </SafeAreaView>
      <AddPlaylistSheet visible={addOpen} onClose={() => setAddOpen(false)} />
    </View>
  );
}

function PlaylistRow({ playlist }: { playlist: Playlist }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: playlist.id } })}
      onLongPress={
        playlist.manual
          ? () =>
              Alert.alert('Remove playlist?', 'Downloaded tracks stay in Offline.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => removePlaylist(playlist.id) },
              ])
          : undefined
      }
      style={({ pressed }) => [glass.card, styles.card, pressed && styles.pressed]}>
      {playlist.thumbnail ? (
        <Image source={playlist.thumbnail} recyclingKey={playlist.id} style={styles.thumb} cachePolicy="disk" transition={120} />
      ) : (
        <View style={[styles.thumb, styles.liked]}>
          <Ionicons name="heart" size={22} color={colors.onLime} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={text.title} numberOfLines={1}>
          {playlist.title}
        </Text>
        <Text style={text.label}>
          {playlist.lastSyncedAt ? `${playlist.itemCount} tracks` : 'Tap to load'}
        </Text>
      </View>
      {playlist.offlineCount > 0 ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{playlist.offlineCount}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  section: { paddingHorizontal: 20, marginBottom: 10 },
  empty: { textAlign: 'center', marginTop: 40, paddingHorizontal: 40, lineHeight: 18 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarWrap: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.lime, padding: 2 },
  avatar: { flex: 1, borderRadius: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 10,
    paddingRight: 14,
    borderRadius: 24,
  },
  pressed: { transform: [{ scale: 0.98 }], backgroundColor: colors.glassStrong },
  thumb: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.surface },
  liked: { backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 6 },
  count: {
    minWidth: 28,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.limeMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lime,
  },
  countText: { fontFamily: fonts.monoBold, fontSize: 11, color: colors.lime },
});
