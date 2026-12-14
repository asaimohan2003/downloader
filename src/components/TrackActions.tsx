import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/Toast';
import { colors, fonts, glass, limeGlowShadow, text } from '@/constants/theme';
import { formatBytes } from '@/lib/format';
import { createStore, errorMessage, useStore } from '@/lib/store';
import { stopIfQueued } from '@/services/audioPlayer';
import { cancelDownload, deleteOfflineFile, downloadFromServer, downloadFromUrl, importAudioFile, useDownloadState } from '@/services/offlineStorage';
import type { Track } from '@/types/models';

const sheetStore = createStore<Track | null>(null);

export const openTrackActions = (track: Track) => sheetStore.set(track);
const close = () => sheetStore.set(null);

export function TrackActionsHost() {
  const track = useStore(sheetStore, (t) => t);
  return (
    <Modal visible={track !== null} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      {track ? <Sheet key={track.id} track={track} /> : null}
    </Modal>
  );
}

function Sheet({ track }: { track: Track }) {
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState('');
  const download = useDownloadState(track.id);
  const downloading = download.status === 'downloading';
  const size = formatBytes(track.sizeBytes ?? 0);

  const importFile = async () => {
    try {
      if (await importAudioFile(track.id)) {
        close();
        showToast('Saved to crate — offline ready');
      }
    } catch (e) {
      close();
      showToast(errorMessage(e), 'error');
    }
  };

  const startDownload = () => {
    const link = url.trim();
    close();
    downloadFromUrl(track.id, link)
      .then(() => showToast(`${track.title} — offline ready`))
      .catch((e: unknown) => showToast(errorMessage(e), 'error'));
  };

  const startServerDownload = () => {
    close();
    downloadFromServer(track.id)
      .then(() => showToast(`${track.title} — offline ready`))
      .catch((e: unknown) => showToast(errorMessage(e), 'error'));
  };

  const remove = () => {
    if (!track.localUri) return;
    try {
      stopIfQueued(track.id);
      deleteOfflineFile(track.id, track.localUri);
      close();
      showToast('Offline file deleted');
    } catch (e) {
      showToast(errorMessage(e), 'error');
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      <View style={[glass.card, styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.handle} />
        <Text style={text.title} numberOfLines={2}>
          {track.title}
        </Text>
        <Text style={[text.label, { marginTop: 4 }]}>
          {track.artist}
          {track.localUri && track.format ? ` · ${track.format} · ${size.value} ${size.unit}` : ''}
        </Text>

        {!track.localUri && !downloading ? (
          <Action icon="cloud-download-outline" label="Download audio" hint="Converted by your server · M4A" onPress={startServerDownload} />
        ) : null}
        <Action icon="folder-open-outline" label="Import high-res file" hint="FLAC · WAV · AIFF · MP3 320" onPress={importFile} />

        <Text style={[text.label, styles.section]}>Direct audio URL</Text>
        <View style={styles.urlRow}>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://…/track.flac"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
            editable={!downloading}
          />
          <Pressable
            accessibilityLabel={downloading ? 'Cancel download' : 'Download'}
            onPress={downloading ? () => cancelDownload(track.id) : startDownload}
            disabled={!downloading && !url.trim()}
            style={({ pressed }) => [styles.go, (!downloading && !url.trim()) && { opacity: 0.35 }, pressed && { opacity: 0.8 }]}>
            <Ionicons name={downloading ? 'close' : 'arrow-down'} size={20} color={colors.onLime} />
          </Pressable>
        </View>

        {track.localUri ? (
          <Action icon="trash-outline" label="Delete offline file" hint="Keeps the playlist entry" onPress={remove} danger />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function Action({
  icon,
  label,
  hint,
  onPress,
  danger,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  hint: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.action, pressed && { backgroundColor: colors.glassStrong }]}>
      <View style={[styles.actionIcon, danger && { borderColor: colors.danger }]}>
        <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.lime} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.actionLabel, danger && { color: colors.danger }]}>{label}</Text>
        <Text style={text.label}>{hint}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: '#0D0E10',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.glassBorder, marginBottom: 16 },
  section: { marginTop: 18, marginBottom: 8 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, marginTop: 14, borderRadius: 18 },
  actionIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  actionLabel: { fontFamily: fonts.displayMedium, fontSize: 13, color: colors.textPrimary, marginBottom: 2 },
  urlRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 18,
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.textPrimary,
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
  },
  go: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
});
