import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlowBackdrop } from '@/components/GlowBackdrop';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatLens } from '@/components/StatLens';
import { showToast } from '@/components/Toast';
import { BOTTOM_CHROME, colors, fonts, glass, limeGlowShadow, text } from '@/constants/theme';
import { getPlaylists, getStorageStats, useLive } from '@/db/database';
import { formatBytes } from '@/lib/format';
import { hideChromeOnScroll } from '@/lib/scrollChrome';
import { errorMessage, useStore } from '@/lib/store';
import { authStore, signOut } from '@/services/authService';
import { chooseExportFolder, getExportFolderName } from '@/services/offlineStorage';
import { cookiesOnServer } from '@/services/youtubeCookies';

const SERVER = process.env.EXPO_PUBLIC_DOWNLOAD_API_URL?.replace(/^https?:\/\//, '') ?? 'Not configured';

export default function ProfileScreen() {
  const user = useStore(authStore, (s) => s.user);
  const playlists = useLive('playlists', getPlaylists);
  const stats = useLive('stats', getStorageStats);
  const [folder, setFolder] = useState(getExportFolderName);
  const [ytOk, setYtOk] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void cookiesOnServer().then(setYtOk).catch(() => setYtOk(false));
    }, []),
  );
  const size = formatBytes(stats.bytes);
  const initial = (user?.name ?? user?.email ?? '?').charAt(0).toUpperCase();

  const pickFolder = () =>
    chooseExportFolder()
      .then(setFolder)
      .catch((e: unknown) => /cancel/i.test(errorMessage(e)) || showToast(errorMessage(e), 'error'));

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Downloaded audio stays on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <View style={styles.root}>
      <GlowBackdrop />
      <SafeAreaView edges={['top']} style={styles.root}>
        <ScrollView {...hideChromeOnScroll} contentContainerStyle={{ paddingBottom: BOTTOM_CHROME - 60 }} showsVerticalScrollIndicator={false}>
          <ScreenHeader title="Profile" caption="Your account & storage" />

          <View style={styles.hero}>
            <View style={styles.ring}>
              {user?.photo ? (
                <Image source={user.photo} style={styles.avatar} cachePolicy="disk" contentFit="cover" />
              ) : (
                <View style={[styles.avatar, styles.fallback]}>
                  <Text style={styles.initial}>{initial}</Text>
                </View>
              )}
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {user?.name ?? 'Signed in'}
            </Text>
            {user?.email ? <Text style={text.label}>{user.email}</Text> : null}
          </View>

          <StatLens
            left={{ label: 'Lists', value: String(playlists.length) }}
            center={{ label: 'Offline', value: String(stats.count) }}
            right={{ label: 'Stored', value: size.value, unit: size.unit }}
          />

          <Text style={[text.label, styles.section]}>Settings</Text>
          <View style={[glass.card, styles.card]}>
            <Row
              icon="shield-checkmark-outline"
              label="Verify YouTube"
              value={ytOk ? 'Cookies on server — tap to refresh' : 'Solve captcha on this phone'}
              onPress={() => router.push('/youtube-verify')}
              chevron
            />
            <View style={styles.sep} />
            <Row
              icon="folder-open-outline"
              label="Save folder"
              value={folder ?? 'Tap to choose where files are copied'}
              onPress={pickFolder}
              chevron
            />
            <View style={styles.sep} />
            <Row icon="server-outline" label="Download server" value={SERVER} />
          </View>

          <View style={[glass.card, styles.card, { marginTop: 18 }]}>
            <Row icon="log-out-outline" label="Sign out" value="Keeps your downloaded music" onPress={confirmSignOut} danger />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Row({
  icon,
  label,
  value,
  onPress,
  chevron,
  danger,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  onPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
}) {
  const tint = danger ? colors.danger : colors.lime;
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.glassStrong }]}>
      <View style={[styles.icon, danger && { borderColor: colors.danger }]}>
        <Ionicons name={icon} size={20} color={tint} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.label, danger && { color: colors.danger }]}>{label}</Text>
        <Text style={text.label} numberOfLines={1}>
          {value}
        </Text>
      </View>
      {chevron ? <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  hero: { alignItems: 'center', marginTop: 28, gap: 8, paddingHorizontal: 30 },
  ring: {
    width: 128,
    height: 128,
    borderRadius: 64,
    padding: 5,
    borderWidth: 2,
    borderColor: colors.lime,
    boxShadow: limeGlowShadow,
    marginBottom: 10,
  },
  avatar: { flex: 1, borderRadius: 60 },
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.limeMuted },
  initial: { fontFamily: fonts.displayBlack, fontSize: 46, color: colors.lime },
  name: { fontFamily: fonts.display, fontSize: 20, color: colors.textPrimary },
  section: { paddingHorizontal: 20, marginBottom: 10 },
  card: { marginHorizontal: 16, borderRadius: 26, paddingVertical: 6, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 12 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  label: { fontFamily: fonts.displayMedium, fontSize: 13, color: colors.textPrimary },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: 72 },
});
