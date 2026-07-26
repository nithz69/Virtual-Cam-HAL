import React, { useRef } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import type { LogEntry, LogLevel } from '@/context/HalContext';

const LEVEL_COLOR: Record<LogLevel, string> = {
  DEBUG: '#666680',
  INFO: '#00ff88',
  WARN: '#ffaa00',
  ERROR: '#ff3d3d',
};

function LogLine({ entry }: { entry: LogEntry }) {
  const col = LEVEL_COLOR[entry.level];
  return (
    <View style={styles.line}>
      <Text style={[styles.ts]}>{entry.timestamp} </Text>
      <Text style={[styles.level, { color: col }]}>{entry.level.padEnd(5)} </Text>
      <Text style={[styles.tag]}>{entry.tag}: </Text>
      <Text style={[styles.msg, { color: entry.level === 'ERROR' ? '#ff3d3d' : '#c8c8e0' }]} numberOfLines={3}>{entry.message}</Text>
    </View>
  );
}

interface Props {
  logs: LogEntry[];
  maxHeight?: number;
}

export function TerminalLog({ logs, maxHeight }: Props) {
  const colors = useColors();
  const listRef = useRef<FlatList>(null);

  return (
    <View style={[styles.container, { backgroundColor: '#05050c', borderColor: colors.border, maxHeight }]}>
      <FlatList
        ref={listRef}
        data={logs}
        keyExtractor={item => item.id}
        renderItem={({ item }) => <LogLine entry={item} />}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>No logs yet…</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    flex: 1,
  },
  content: { padding: 10, gap: 4 },
  line: { flexDirection: 'row', flexWrap: 'wrap' },
  ts: { fontFamily: 'Inter_400Regular', fontSize: 10, color: '#444460' },
  level: { fontFamily: 'Inter_700Bold', fontSize: 10 },
  tag: { fontFamily: 'Inter_600SemiBold', fontSize: 10, color: '#8888aa' },
  msg: { fontFamily: 'Inter_400Regular', fontSize: 10, flex: 1 },
  empty: { fontFamily: 'Inter_400Regular', fontSize: 12, textAlign: 'center', padding: 20 },
});
