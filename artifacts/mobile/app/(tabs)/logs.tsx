import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useHal, type LogLevel } from '@/context/HalContext';
import { TerminalLog } from '@/components/TerminalLog';
import { StatusBadge } from '@/components/StatusBadge';
import * as Haptics from 'expo-haptics';

const LEVELS: (LogLevel | 'ALL')[] = ['ALL', 'INFO', 'WARN', 'ERROR'];

export default function LogsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { logs, clearLogs, status } = useHal();
  const [filter, setFilter] = useState<LogLevel | 'ALL'>('ALL');
  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const bottomPad = Platform.OS === 'web' ? 34 : insets.bottom;

  const filtered = filter === 'ALL' ? logs : logs.filter(l => l.level === filter);
  const errorCount = logs.filter(l => l.level === 'ERROR').length;
  const warnCount = logs.filter(l => l.level === 'WARN').length;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 12, borderBottomColor: colors.border }]}>
        <View style={styles.headerTop}>
          <Text style={[styles.title, { color: colors.foreground }]}>HAL Logs</Text>
          <StatusBadge status={status} size="sm" />
        </View>
        <View style={styles.headerStats}>
          <Text style={[styles.logCount, { color: colors.mutedForeground }]}>{logs.length} entries</Text>
          {errorCount > 0 && <Text style={[styles.badge, { backgroundColor: `${colors.destructive}33`, color: colors.destructive }]}>{errorCount} ERR</Text>}
          {warnCount > 0 && <Text style={[styles.badge, { backgroundColor: `${colors.warning}33`, color: colors.warning }]}>{warnCount} WARN</Text>}
          <Pressable
            onPress={async () => { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); clearLogs(); }}
            style={[styles.clearBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.clearText, { color: colors.mutedForeground }]}>Clear</Text>
          </Pressable>
        </View>

        {/* Level filter */}
        <View style={styles.filterRow}>
          {LEVELS.map(l => (
            <Pressable
              key={l}
              onPress={() => setFilter(l)}
              style={[styles.filterBtn, {
                backgroundColor: filter === l ? (
                  l === 'ERROR' ? `${colors.destructive}33`
                  : l === 'WARN' ? `${colors.warning}33`
                  : `${colors.primary}22`
                ) : colors.card,
                borderColor: filter === l ? (
                  l === 'ERROR' ? colors.destructive
                  : l === 'WARN' ? colors.warning
                  : colors.primary
                ) : colors.border,
              }]}
            >
              <Text style={[styles.filterText, {
                color: filter === l ? (
                  l === 'ERROR' ? colors.destructive
                  : l === 'WARN' ? colors.warning
                  : colors.primary
                ) : colors.mutedForeground,
              }]}>{l}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Terminal log */}
      <View style={[styles.logWrap, { paddingBottom: bottomPad + 90 }]}>
        <TerminalLog logs={filtered} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1, gap: 8 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  headerStats: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logCount: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  badge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, fontFamily: 'Inter_600SemiBold', fontSize: 10 },
  clearBtn: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 'auto' },
  clearText: { fontFamily: 'Inter_500Medium', fontSize: 12 },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterBtn: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  filterText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  logWrap: { flex: 1, paddingHorizontal: 10, paddingTop: 10 },
});
