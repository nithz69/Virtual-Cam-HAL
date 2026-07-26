import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useHal } from '@/context/HalContext';
import { StatusBadge } from '@/components/StatusBadge';
import * as Haptics from 'expo-haptics';

const PRESETS = [
  { label: 'OBS (local)', url: 'rtsp://192.168.1.100:8554/live' },
  { label: 'FFmpeg out', url: 'rtsp://127.0.0.1:8554/stream' },
  { label: 'Custom RTMP→RTSP', url: 'rtsp://0.0.0.0:8554/obs' },
];

const PIPELINE_STEPS = [
  { step: 'OBS Studio', desc: 'Stream output → RTSP server (mediamtx/rtsp-simple-server)' },
  { step: 'FFmpeg', desc: 'Optional re-encode: ffmpeg -i rtsp://... -c:v copy -f rtsp rtsp://...' },
  { step: 'RTSP endpoint', desc: 'Configured URL below — HAL connects and pulls frames' },
  { step: 'VirtualCam HAL', desc: 'Decodes YUV frames, delivers to Android CameraService' },
  { step: 'Any app', desc: 'camera.open() sees virtual camera — no code changes needed' },
];

export default function StreamScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { status, rtspUrl, setRtspUrl, applyConfig, testConnection } = useHal();
  const [localUrl, setLocalUrl] = useState(rtspUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<null | boolean>(null);
  const topPad = Platform.OS === 'web' ? 67 : insets.top;

  const handleApply = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRtspUrl(localUrl);
    await applyConfig();
    setTestResult(null);
  };

  const handleTest = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTesting(true);
    setTestResult(null);
    setRtspUrl(localUrl);
    const ok = await testConnection();
    setTesting(false);
    setTestResult(ok);
  };

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingTop: topPad + 16, paddingBottom: insets.bottom + 90 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.foreground }]}>Stream Source</Text>
        <StatusBadge status={status} size="sm" />
      </View>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        Configure the RTSP endpoint the HAL pulls frames from. OBS → mediamtx → this URL.
      </Text>

      {/* URL Input */}
      <Text style={[styles.label, { color: colors.mutedForeground }]}>RTSP URL</Text>
      <TextInput
        style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
        value={localUrl}
        onChangeText={v => { setLocalUrl(v); setTestResult(null); }}
        placeholder="rtsp://192.168.x.x:8554/live"
        placeholderTextColor={colors.mutedForeground}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
      />

      {/* Test result */}
      {testResult !== null && (
        <View style={[styles.testBanner, {
          backgroundColor: testResult ? `${colors.primary}22` : `${colors.destructive}22`,
          borderColor: testResult ? colors.primary : colors.destructive,
        }]}>
          <Text style={[styles.testText, { color: testResult ? colors.primary : colors.destructive }]}>
            {testResult ? '✓ RTSP reachable — stream valid' : '✗ Cannot reach RTSP endpoint'}
          </Text>
        </View>
      )}

      {/* Action buttons */}
      <View style={styles.btnRow}>
        <Pressable
          onPress={handleTest}
          disabled={testing}
          style={({ pressed }) => [styles.btn, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
        >
          {testing
            ? <ActivityIndicator size="small" color={colors.secondary} />
            : <Text style={[styles.btnText, { color: colors.secondary }]}>Test Connection</Text>}
        </Pressable>
        <Pressable
          onPress={handleApply}
          style={({ pressed }) => [styles.btn, styles.btnPrimary, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
        >
          <Text style={[styles.btnText, { color: colors.primaryForeground }]}>Apply Config</Text>
        </Pressable>
      </View>

      {/* Presets */}
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>QUICK PRESETS</Text>
      {PRESETS.map(p => (
        <Pressable
          key={p.url}
          onPress={() => { setLocalUrl(p.url); setTestResult(null); }}
          style={({ pressed }) => [styles.presetRow, {
            backgroundColor: localUrl === p.url ? `${colors.primary}22` : colors.card,
            borderColor: localUrl === p.url ? colors.primary : colors.border,
            opacity: pressed ? 0.8 : 1,
          }]}
        >
          <View style={styles.presetLeft}>
            <Text style={[styles.presetLabel, { color: colors.foreground }]}>{p.label}</Text>
            <Text style={[styles.presetUrl, { color: colors.mutedForeground }]} numberOfLines={1}>{p.url}</Text>
          </View>
          {localUrl === p.url && <Text style={[styles.check, { color: colors.primary }]}>✓</Text>}
        </Pressable>
      ))}

      {/* Pipeline diagram */}
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground, marginTop: 8 }]}>PIPELINE</Text>
      <View style={[styles.pipelineCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {PIPELINE_STEPS.map((s, i) => (
          <View key={s.step}>
            <View style={styles.pipelineRow}>
              <View style={[styles.pipelineDot, { backgroundColor: colors.primary }]} />
              <View style={styles.pipelineText}>
                <Text style={[styles.pipelineStep, { color: colors.primary }]}>{s.step}</Text>
                <Text style={[styles.pipelineDesc, { color: colors.mutedForeground }]}>{s.desc}</Text>
              </View>
            </View>
            {i < PIPELINE_STEPS.length - 1 && (
              <View style={[styles.pipelineLine, { backgroundColor: colors.border }]} />
            )}
          </View>
        ))}
      </View>

      {/* OBS Setup hint */}
      <View style={[styles.hintCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.hintTitle, { color: colors.secondary }]}>OBS + mediamtx Setup</Text>
        <Text style={[styles.hintBody, { color: colors.mutedForeground }]}>
          {`1. Install mediamtx on your PC\n2. OBS → Settings → Stream → Custom → Server: rtsp://0.0.0.0:8554/live\n3. Start mediamtx, then click Start Streaming in OBS\n4. Set URL above to rtsp://<PC_IP>:8554/live\n5. Tap Apply Config and Start HAL on the Dashboard`}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1 },
  input: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  testBanner: { borderRadius: 8, borderWidth: 1, padding: 10 },
  testText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  btnRow: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { borderWidth: 0 },
  btnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1.5 },
  presetRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, padding: 12, gap: 10 },
  presetLeft: { flex: 1 },
  presetLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  presetUrl: { fontFamily: 'Inter_400Regular', fontSize: 11, marginTop: 2 },
  check: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  pipelineCard: { borderRadius: 10, borderWidth: 1, padding: 14, gap: 0 },
  pipelineRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  pipelineDot: { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
  pipelineText: { flex: 1 },
  pipelineStep: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  pipelineDesc: { fontFamily: 'Inter_400Regular', fontSize: 11, marginTop: 1 },
  pipelineLine: { width: 2, height: 14, marginLeft: 3, marginVertical: 2 },
  hintCard: { borderRadius: 10, borderWidth: 1, padding: 14, gap: 6 },
  hintTitle: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  hintBody: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 19 },
});
