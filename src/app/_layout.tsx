import { Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/components/MiniPlayer';
import { TAB_BAR_HEIGHT } from '@/components/TabBar';
import { ToastHost } from '@/components/Toast';
import { TrackActionsHost } from '@/components/TrackActions';
import { colors } from '@/constants/theme';
import { initDatabase } from '@/db/database';
import { useStore } from '@/lib/store';
import { initAudio } from '@/services/audioPlayer';
import { authStore, initAuth } from '@/services/authService';

// Synchronous, local-only setup: the first frame renders cached data, even in airplane mode.
initDatabase();
initAuth();

export default function RootLayout() {
  const signedIn = useStore(authStore, (s) => s.signedIn);

  useEffect(() => {
    void initAudio();
  }, []);

  return (
    <SafeAreaProvider style={styles.root}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: styles.root, animation: 'fade_from_bottom' }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="playlist/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="youtube-verify" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
      {signedIn ? <PlayerDock /> : null}
      <TrackActionsHost />
      <ToastHost />
    </SafeAreaProvider>
  );
}

function PlayerDock() {
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const inTabs = segments[0] === '(tabs)';
  // The full Player tab already shows these controls.
  if (segments[1] === 'player') return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <MiniPlayer bottom={insets.bottom + (inTabs ? TAB_BAR_HEIGHT + 14 : 12)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
});
