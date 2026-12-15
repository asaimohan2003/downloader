import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { createElement, createRef, useState, type RefObject } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { showToast } from '@/components/Toast';
import { colors, fonts, limeGlowShadow, text } from '@/constants/theme';
import { errorMessage } from '@/lib/store';
import { uploadYoutubeCookies } from '@/services/youtubeCookies';

const START = 'https://www.youtube.com/';
const ROBOTS = 'https://www.youtube.com/robots.txt';
// Mobile Chrome UA — Google often blocks the default React Native WebView user-agent for login/captcha.
const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

type WV = { injectJavaScript: (script: string) => void };
const webRef = createRef<WV>() as RefObject<WV>;
// RN 0.88 + React 19 types currently resolve WebView props to `never`.
const web = (props: Record<string, unknown>) => createElement(WebView as never, props);

export default function YoutubeVerifyScreen() {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(START);

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Same tab → robots.txt, then grab cookies (yt-dlp's recommended export pattern).
      webRef.current?.injectJavaScript(`window.location.href=${JSON.stringify(ROBOTS)};true;`);
      await new Promise((r) => setTimeout(r, 1500));
      await uploadYoutubeCookies();
      showToast('YouTube verified — streaming unlocked');
      router.back();
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable accessibilityLabel="Close" onPress={() => router.back()} hitSlop={10} style={styles.iconBtn}>
          <Ionicons name="close" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Verify YouTube</Text>
          <Text style={text.label} numberOfLines={1}>
            {url.replace(/^https?:\/\//, '')}
          </Text>
        </View>
      </View>

      <Text style={[text.label, styles.hint]}>
        Solve the captcha or sign in below, then tap Done. Cookies are sent only to your download server.
      </Text>

      {web({
        ref: webRef,
        source: { uri: START },
        style: styles.web,
        userAgent: UA,
        sharedCookiesEnabled: true,
        thirdPartyCookiesEnabled: true,
        domStorageEnabled: true,
        javaScriptEnabled: true,
        setSupportMultipleWindows: false,
        onNavigationStateChange: (s: { url: string }) => setUrl(s.url),
      })}

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          accessibilityLabel="I've verified"
          onPress={finish}
          disabled={busy}
          style={({ pressed }) => [styles.done, busy && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}>
          {busy ? <ActivityIndicator color={colors.onLime} /> : <Text style={styles.doneText}>Done — save cookies</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
  },
  title: { fontFamily: fonts.displayMedium, fontSize: 14, color: colors.textPrimary },
  hint: { paddingHorizontal: 16, paddingBottom: 10, lineHeight: 16 },
  web: { flex: 1, backgroundColor: '#fff' },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.background },
  done: {
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
    boxShadow: limeGlowShadow,
  },
  doneText: { fontFamily: fonts.displayMedium, fontSize: 13, color: colors.onLime },
});
