import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, text } from '@/constants/theme';

export function ScreenHeader({ title, caption, left, right }: { title: string; caption?: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      {left}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {caption ? <Text style={text.label}>{caption}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 8 },
  body: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.displayBlack, fontSize: 24, color: colors.textPrimary, textTransform: 'uppercase' },
});
