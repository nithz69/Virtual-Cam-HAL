import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useHal } from '@/context/HalContext';
import { StatusBadge } from '@/components/StatusBadge';
import { StatCard } from '@/components/StatCard';
import { TerminalLog } from '@/components/TerminalLog';
import * as Haptics from 'expo-haptics';

function formatUptime(s: number) {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

function formatBitrate(kbps: number) {
  if (kbps === 0) return '—';
  if (kbps >= 1000) return `${(kbps / 1000).toFixed(1)} Mbps`;
  return `${kbps} kbps`;
}

export default function DashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { status, stats, logs, halVersion, startHal, stopHal, lastError } = useHal();
  const ringAnim = useRef(new Animated.Value(1)).current;
  const ringOpacity = useRef(new Animated.Value(0.4)).current;

  const isRunning = status === 'running';
  const isStarting = status === 'starting';
  const isBusy = isStarting;

  useEffect(() => {
    if (isRunning) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(ringAnim, { toValue: 1.4, duration: 1200, useNativeDriver: true }),
            Animated.timing(ringOpacity, { toValue: 0, duration: 1200, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(ringAnim, { toValue: 1, duration: 0, useNativeDriver: true }),
            Animated.timing(ringOpacity, { toValue: 0.4, duration: 0, useNativeDriver: true }),
          ]),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      ringAnim.setValue(1);
      ringOpacity.setValue(0);
    }
  }, [isRunning, ringAnim, ringOpacity]);

  const dotColor = isRunning ? colors.primary
    : isStarting ? colors.warning
    : status === 'error' ? colors.destructive
    : colors.mutedForeground;

  const handleToggle = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isRunning || isStarting) await stopHal();
    else await startHal();
  };

  const topPad = Platform.OS === 'web' ? 67 : insets.top;

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingTop: topPad + 16, paddingBottom: insets.bottom + 90 }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.appTitle, { color: colors.primary }]}>VirtualCam HAL</Text>
          <Text style={[styles.version, { color: colors.mutedForeground }]}>v{halVersion} · camera.provider@2.4</Text>
        </View>
        <StatusBadge status={status} size="sm" />
      </View>

      {/* Big status circle */}
      <View style={styles.circleWrap}>
        <Animated.View style={[styles.ring, {
          borderColor: dotColor,
          transform: [{ scale: ringAnim }],
          opacity: ringOpacity,
        }]} />
        <Pressable
          onPress={handleToggle}
          disabled={isBusy}
          style={({ pressed }) => [styles.circle, {
            backgroundColor: colors.card,
            borderColor: dotColor,
            opacity: pressed ? 0.8 : 1,
          }]}
        >
          <Text style={[styles.circleIcon, { color: dotColor }]}>
            {isRunning ? '⏹' : isStarting ? '⏳' : '▶'}
          </Text>
          <Text style={[styles.circleLabel, { color: dotColor }]}>
            {isRunning ? 'STOP HAL' : isStarting ? 'STARTING…' : 'START HAL'}
          </Text>
        </Pressable>
      </View>

      {/* Error banner */}
      {lastError ? (
        <View style={[styles.errorBanner, { backgroundColor: `${colors.destructive}22`, borderColor: colors.destructive }]}>
          <Text style={[styles.errorText, { color: colors.destructive }]}>{lastError}</Text>
        </View>
      ) : null}

      {/* Uptime */}
      {isRunning && (
        <Text style={[styles.uptime, { color: colors.mutedForeground }]}>
          Uptime: {formatUptime(stats.uptime)}
        </Text>
      )}

      {/* Stats grid */}
      <View style={styles.statsRow}>
        <StatCard label="FPS" value={isRunning ? stats.fps.toFixed(1) : '—'} highlight={isRunning} dim={!isRunning} />
        <StatCard label="Resolution" value={isRunning ? stats.resolution : '—'} dim={!isRunning} />
      </View>
      <View style={styles.statsRow}>
        <StatCard label="Bitrate" value={isRunning ? formatBitrate(stats.bitrate) : '—'} dim={!isRunning} />
        <StatCard label="Latency" value={isRunning ? stats.latencyMs : '—'} unit={isRunning ? 'ms' : undefined} dim={!isRunning} />
      </View>
      <View style={styles.statsRow}>
        <StatCard label="Frames ✓" value={isRunning ? stats.framesDelivered.toLocaleString() : '—'} dim={!isRunning} />
        <StatCard label="Dropped" value={isRunning ? stats.framesDropped.toLocaleString() : '—'}
          highlight={isRunning && stats.framesDropped > 0} dim={!isRunning} />
      </View>

      {/* Offline notice */}
      {status === 'unreachable' && (
        <View style={[styles.noticeBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.noticeTitle, { color: colors.warning }]}>HAL Service Not Found</Text>
          <Text style={[styles.noticeBody, { color: colors.mutedForeground }]}>
            The control server at 127.0.0.1:7722 is unreachable.{'\n'}
            Install the Magisk module from the Install tab, then reboot.{'\n'}
            Once active, the HAL registers with hwservicemanager automatically.
          </Text>
        </View>
      )}

      {/* Mini log */}
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>RECENT EVENTS</Text>
      <TerminalLog logs={logs.slice(0, 20)} maxHeight={200} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  appTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, letterSpacing: 0.5 },
  version: { fontFamily: 'Inter_400Regular', fontSize: 11, marginTop: 2 },
  circleWrap: { alignItems: 'center', justifyContent: 'center', marginVertical: 12, height: 180 },
  ring: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 2,
  },
  circle: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  circleIcon: { fontSize: 36 },
  circleLabel: { fontFamily: 'Inter_700Bold', fontSize: 12, letterSpacing: 1.5 },
  uptime: { fontFamily: 'Inter_400Regular', fontSize: 12, textAlign: 'center', marginTop: -4 },
  statsRow: { flexDirection: 'row', gap: 10 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1.5, marginTop: 8 },
  errorBanner: { borderRadius: 8, borderWidth: 1, padding: 12 },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  noticeBanner: { borderRadius: 10, borderWidth: 1, padding: 14, gap: 6 },
  noticeTitle: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  noticeBody: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
});
