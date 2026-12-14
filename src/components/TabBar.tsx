import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassIconButton } from '@/components/GlassIconButton';
import { glass } from '@/constants/theme';

const ICONS = {
  index: { on: 'disc', off: 'disc-outline', label: 'Crate' },
  search: { on: 'search', off: 'search-outline', label: 'Search' },
  offline: { on: 'cloud-done', off: 'cloud-done-outline', label: 'Offline files' },
  player: { on: 'musical-notes', off: 'musical-notes-outline', label: 'Player' },
  profile: { on: 'person', off: 'person-outline', label: 'Profile' },
} as const;

export const TAB_BAR_HEIGHT = 72;

export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { bottom: insets.bottom + 10 }]} pointerEvents="box-none">
      <View style={[glass.card, styles.bar]}>
        {state.routes.map((route, i) => {
          const meta = ICONS[route.name as keyof typeof ICONS];
          if (!meta) return null;
          const focused = state.index === i;
          return (
            <GlassIconButton
              key={route.key}
              icon={focused ? meta.on : meta.off}
              label={meta.label}
              active={focused}
              size={50}
              onPress={() => {
                if (!focused) navigateToTab(route.key);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    gap: 14,
    padding: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(18,19,22,0.92)',
  },
});
