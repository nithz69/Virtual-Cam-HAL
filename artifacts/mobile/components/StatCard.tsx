import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';

interface Props {
  label: string;
  value: string | number;
  unit?: string;
  highlight?: boolean;
  dim?: boolean;
}

export function StatCard({ label, value, unit, highlight, dim }: Props) {
  const colors = useColors();
  return (
    <View style={[styles.card, {
      backgroundColor: colors.card,
      borderColor: highlight ? colors.primary : colors.border,
      borderWidth: highlight ? 1 : 1,
      opacity: dim ? 0.5 : 1,
    }]}>
      <Text style={[styles.value, { color: highlight ? colors.primary : colors.foreground }]} numberOfLines={1}>
        {value}
        {unit ? <Text style={[styles.unit, { color: colors.mutedForeground }]}> {unit}</Text> : null}
      </Text>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 4,
  },
  value: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
  },
  unit: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
  },
  label: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
});
