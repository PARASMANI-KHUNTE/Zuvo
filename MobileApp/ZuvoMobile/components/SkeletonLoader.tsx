import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ZuvoTheme } from '@/constants/theme';

export function SkeletonLoader({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.wrap}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.avatar} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.lineShort} />
              <View style={styles.lineTiny} />
            </View>
          </View>
          <View style={styles.lineFull} />
          <View style={styles.lineMed} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  card: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    gap: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: ZuvoTheme.surfaceElevated },
  lineShort: { height: 12, width: '45%', borderRadius: 6, backgroundColor: ZuvoTheme.surfaceElevated },
  lineTiny: { height: 10, width: '25%', borderRadius: 6, backgroundColor: ZuvoTheme.surfaceElevated },
  lineFull: { height: 14, width: '92%', borderRadius: 6, backgroundColor: ZuvoTheme.surfaceElevated },
  lineMed: { height: 12, width: '68%', borderRadius: 6, backgroundColor: ZuvoTheme.surfaceElevated },
});
