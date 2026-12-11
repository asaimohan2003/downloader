import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/Toast';
import { colors, fonts, glass, limeGlowShadow, text } from '@/constants/theme';
import { errorMessage } from '@/lib/store';
import { addPlaylistByLink } from '@/services/youtubeService';

export function AddPlaylistSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const id = await addPlaylistByLink(link);
      setLink('');
      onClose();
      router.push({ pathname: '/playlist/[id]', params: { id } });
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[glass.card, styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.handle} />
          <Text style={text.title}>Add playlist by link</Text>
          <Text style={[text.label, styles.hint]}>
            Paste a YouTube or YouTube Music playlist link. Public and unlisted playlists work from any account.
          </Text>
          <View style={styles.row}>
            <TextInput
              value={link}
              onChangeText={setLink}
              placeholder="music.youtube.com/playlist?list=…"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              autoFocus
              editable={!busy}
              onSubmitEditing={submit}
              style={styles.input}
            />
            <Pressable
              accessibilityLabel="Add playlist"
              onPress={submit}
              disabled={busy || !link.trim()}
              style={({ pressed }) => [styles.go, (busy || !link.trim()) && { opacity: 0.35 }, pressed && { opacity: 0.8 }]}>
              {busy ? <ActivityIndicator color={colors.onLime} /> : <Ionicons name="add" size={24} color={colors.onLime} />}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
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
  hint: { marginTop: 6, marginBottom: 16, lineHeight: 16, textTransform: 'none' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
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
