import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import type { ServiceStatus } from '@/context/HalContext';

interface Props { status: ServiceStatus; size?: 'sm' | 'md' | 'lg' }

const LABELS: Record<ServiceStatus, string> = {
  running: 'RUNNING',
  stopped: 'STOPPED',
  starting: 'STARTING',
  error: 'ERROR',
  unreachable: 'OFFLINE',
};

export function StatusBadge({ status, size = 'md' }: Props) {
  const colors = useColors();
  const pulse = useRef(new Animated.Value(1)).current;

  const dotColor = status === 'running' ? colors.primary
    : status === 'starting' ? colors.warning
    : status === 'error' ? colors.destructive
    : colors.mutedForeground;

  useEffect(() => {
    if (status === 'running' || status === 'starting') {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.3, duration: 700, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      pulse.setValue(1);
    }
  }, [status, pulse]);

  const dotSize = size === 'sm' ? 8 : size === 'lg' ? 16 : 10;
  const fontSize = size === 'sm' ? 10 : size === 'lg' ? 14 : 11;

  return (
    <View style={styles.row}>
      <Animated.View style={[styles.dot, { width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: dotColor, opacity: pulse }]} />
      <Text style={[styles.label, { color: dotColor, fontSize }]}>{LABELS[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: {},
  label: { fontFamily: 'Inter_600SemiBold', letterSpacing: 1.5 },
});
