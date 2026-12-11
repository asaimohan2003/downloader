import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlowBackdrop } from '@/components/GlowBackdrop';
import { colors, fonts, text } from '@/constants/theme';
import { errorMessage } from '@/lib/store';
import { signIn } from '@/services/authService';

export default function Login() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <GlowBackdrop intensity={1.2} />
      <SafeAreaView style={styles.safe}>
        <View style={styles.hero}>
          <View style={styles.badge}>
            <Ionicons name="disc" size={44} color={colors.lime} />
          </View>
          <Text style={styles.brand}>DOWN{'\n'}LOADER</Text>
          <Text style={[text.label, styles.tagline]}>Offline crate for the booth.{'\n'}Lossless · No signal needed.</Text>
        </View>

        <View style={styles.footer}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            onPress={onSignIn}
            disabled={busy}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            {busy ? (
              <ActivityIndicator color={colors.onLime} />
            ) : (
              <>
                <Ionicons name="logo-google" size={18} color={colors.onLime} />
                <Text style={styles.buttonText}>CONTINUE WITH GOOGLE</Text>
              </>
            )}
          </Pressable>
          <Text style={[text.label, styles.note]}>Read-only access to your YouTube playlists</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 28 },
  hero: { flex: 1, justifyContent: 'center', gap: 22 },
  badge: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    backgroundImage: 'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.03) 100%)',
    boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.2), 0 0 40px rgba(212,255,42,0.25)',
  },
  brand: { fontFamily: fonts.displayBlack, fontSize: 52, lineHeight: 58, color: colors.textPrimary, letterSpacing: -1 },
  tagline: { fontSize: 12, lineHeight: 20 },
  footer: { paddingBottom: 24, gap: 14 },
  button: {
    height: 60,
    borderRadius: 30,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
    boxShadow: '0 0 28px 4px rgba(212,255,42,0.45)',
  },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.9 },
  buttonText: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 1, color: colors.onLime },
  note: { textAlign: 'center' },
  error: { fontFamily: fonts.mono, fontSize: 12, color: colors.danger, textAlign: 'center' },
});
