import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, text } from '@/constants/theme';

export interface Stat {
  label: string;
  value: string;
  unit?: string;
}

/** Three overlapping glass lenses: a large centre value flanked by two smaller ones. */
export function StatLens({ left, center, right }: { left: Stat; center: Stat; right: Stat }) {
  return (
    <View style={styles.row}>
      <Lens stat={left} style={styles.side} valueSize={22} />
      <Lens stat={center} style={styles.center} valueSize={40} />
      <Lens stat={right} style={styles.side} valueSize={22} />
    </View>
  );
}

function Lens({ stat, style, valueSize }: { stat: Stat; style: object; valueSize: number }) {
  return (
    <View style={[styles.lens, style]}>
      <Text style={text.label}>{stat.label}</Text>
      <Text style={[text.number, { fontSize: valueSize }]} numberOfLines={1} adjustsFontSizeToFit>
        {stat.value}
        {stat.unit ? <Text style={styles.unit}> {stat.unit}</Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 18 },
  lens: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    backgroundImage:
      'linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 55%, rgba(255,255,255,0.08) 100%)',
    boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.18), 0 12px 32px rgba(0,0,0,0.6)',
  },
  side: { width: 112, height: 112, zIndex: 0 },
  center: {
    width: 150,
    height: 150,
    marginHorizontal: -22,
    zIndex: 1,
    backgroundColor: 'rgba(12,12,14,0.72)',
  },
  unit: { fontFamily: fonts.mono, fontSize: 11, color: colors.textSecondary },
});
