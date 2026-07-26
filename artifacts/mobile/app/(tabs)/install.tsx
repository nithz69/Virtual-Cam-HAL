import React, { useState } from 'react';
import {
  Linking,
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
import * as Haptics from 'expo-haptics';

const STEPS = [
  {
    n: '01',
    title: 'Root with Magisk',
    desc: 'Your device must be rooted with Magisk (26.x+). KernelSU also works. Do not use SuperSU.',
  },
  {
    n: '02',
    title: 'Build the native HAL binary',
    desc: 'Clone the repo and run `./native/build.sh` with NDK r25+. This compiles the C++ Camera HAL provider and control server for arm64-v8a.',
    code: `git clone <this-repo>\ncd native/hal\nndk-build NDK_PROJECT_PATH=. APP_BUILD_SCRIPT=Android.mk\n# or with CMake:\ncmake -DCMAKE_TOOLCHAIN_FILE=$NDK/cmake/android.toolchain.cmake \\\n  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-28 ..\nmake -j$(nproc)`,
  },
  {
    n: '03',
    title: 'Package the Magisk module',
    desc: 'Run the packaging script to create the installable ZIP. The script copies the binary, init.rc, and SELinux policy into the module structure.',
    code: `cd magisk\nbash build_module.sh\n# Outputs: VirtualCameraHAL_v1.0.0.zip`,
  },
  {
    n: '04',
    title: 'Flash via Magisk Manager',
    desc: 'In Magisk → Modules → Install from storage, select VirtualCameraHAL_v1.0.0.zip. After flashing, reboot the device.',
  },
  {
    n: '05',
    title: 'Verify HAL registration',
    desc: 'After reboot, run adb shell to confirm the provider registered:',
    code: `adb shell service list | grep camera\n# Should show: android.hardware.camera.provider@2.4::ICameraProvider/virtual/0\nadb shell lshal | grep virtual`,
  },
  {
    n: '06',
    title: 'Configure and start',
    desc: 'Open this app, go to Stream tab, enter your OBS RTSP URL, then press START HAL on the Dashboard. The virtual camera will appear in all camera apps.',
  },
];

const COMPAT = [
  { label: 'Android version', value: 'Android 8.0+ (API 26+)', ok: true },
  { label: 'Architecture', value: 'arm64-v8a required', ok: true },
  { label: 'Root required', value: 'Magisk 26+ or KernelSU', ok: null },
  { label: 'HAL interface', value: 'camera.provider@2.4 / camera.device@3.2', ok: true },
  { label: 'RTSP decoder', value: 'FFmpeg 6.x (bundled)', ok: true },
  { label: 'SELinux', value: 'Policy patched by module installer', ok: true },
];

export default function InstallScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { status, halVersion } = useHal();
  const [expanded, setExpanded] = useState<string | null>(null);
  const topPad = Platform.OS === 'web' ? 67 : insets.top;

  const halActive = status === 'running';

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingTop: topPad + 16, paddingBottom: insets.bottom + 90 }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.title, { color: colors.foreground }]}>Magisk Module</Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        Install the VirtualCam HAL as a system service via Magisk. The binary registers as{' '}
        <Text style={{ color: colors.primary }}>ICameraProvider</Text> with hwservicemanager on boot.
      </Text>

      {/* Status banner */}
      <View style={[styles.statusBanner, {
        backgroundColor: halActive ? `${colors.primary}22` : `${colors.warning}22`,
        borderColor: halActive ? colors.primary : colors.warning,
      }]}>
        <View style={[styles.statusDot, { backgroundColor: halActive ? colors.primary : colors.warning }]} />
        <Text style={[styles.statusText, { color: halActive ? colors.primary : colors.warning }]}>
          {halActive
            ? `HAL active — v${halVersion} running`
            : 'HAL not detected — follow steps below to install'}
        </Text>
      </View>

      {/* Compatibility table */}
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>REQUIREMENTS</Text>
      <View style={[styles.table, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {COMPAT.map((row, i) => (
          <View key={row.label} style={[styles.tableRow, i < COMPAT.length - 1 && { borderBottomColor: colors.border, borderBottomWidth: 1 }]}>
            <Text style={[styles.tableLabel, { color: colors.mutedForeground }]}>{row.label}</Text>
            <View style={styles.tableRight}>
              {row.ok !== null && (
                <Text style={{ color: row.ok ? colors.primary : colors.warning, fontSize: 12, marginRight: 6 }}>
                  {row.ok ? '✓' : '⚠'}
                </Text>
              )}
              <Text style={[styles.tableValue, { color: colors.foreground }]} numberOfLines={2}>{row.value}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Steps */}
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>INSTALLATION STEPS</Text>
      {STEPS.map(step => (
        <Pressable
          key={step.n}
          onPress={async () => {
            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setExpanded(expanded === step.n ? null : step.n);
          }}
          style={[styles.stepCard, {
            backgroundColor: colors.card,
            borderColor: expanded === step.n ? colors.primary : colors.border,
          }]}
        >
          <View style={styles.stepHeader}>
            <Text style={[styles.stepN, { color: colors.primary }]}>{step.n}</Text>
            <Text style={[styles.stepTitle, { color: colors.foreground }]}>{step.title}</Text>
            <Text style={[styles.stepChevron, { color: colors.mutedForeground }]}>
              {expanded === step.n ? '▲' : '▼'}
            </Text>
          </View>
          {expanded === step.n && (
            <View style={styles.stepBody}>
              <Text style={[styles.stepDesc, { color: colors.mutedForeground }]}>{step.desc}</Text>
              {step.code && (
                <View style={[styles.codeBlock, { backgroundColor: '#05050c', borderColor: colors.border }]}>
                  <Text style={styles.code}>{step.code}</Text>
                </View>
              )}
            </View>
          )}
        </Pressable>
      ))}

      {/* Architecture note */}
      <View style={[styles.archCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.archTitle, { color: colors.secondary }]}>How it works</Text>
        <Text style={[styles.archBody, { color: colors.mutedForeground }]}>
          {`The HAL binary implements HIDL interface android.hardware.camera.provider@2.4::ICameraProvider and registers with hwservicemanager as "virtual/0".\n\nCameraService discovers all registered providers via hwservicemanager at startup. When any app calls CameraManager.getCameraIdList(), your virtual camera ID is returned alongside physical cameras.\n\nWhen the app opens the virtual camera, CameraService calls into your HAL's ICameraDeviceSession. The session pulls frames from the RTSP stream via FFmpeg, converts them to YUV_420_888, and delivers them through a BufferQueue back to the app.\n\nSELinux policy injected by the Magisk module grants the service the "hal_camera" domain, which is the same context used by real camera HALs.`}
        </Text>
      </View>

      {/* mediamtx link */}
      <Pressable
        onPress={() => Linking.openURL('https://github.com/bluenviron/mediamtx')}
        style={[styles.linkBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <Text style={[styles.linkText, { color: colors.secondary }]}>mediamtx — RTSP server for OBS →</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  statusBanner: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, padding: 12, gap: 10 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, flex: 1 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1.5, marginTop: 4 },
  table: { borderRadius: 10, borderWidth: 1, overflow: 'hidden' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'space-between' },
  tableLabel: { fontFamily: 'Inter_400Regular', fontSize: 12, flex: 1 },
  tableRight: { flexDirection: 'row', alignItems: 'center', flex: 1, justifyContent: 'flex-end' },
  tableValue: { fontFamily: 'Inter_500Medium', fontSize: 11, textAlign: 'right', flexShrink: 1 },
  stepCard: { borderRadius: 10, borderWidth: 1, overflow: 'hidden' },
  stepHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  stepN: { fontFamily: 'Inter_700Bold', fontSize: 13, width: 28 },
  stepTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, flex: 1 },
  stepChevron: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  stepBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 8 },
  stepDesc: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
  codeBlock: { borderRadius: 8, borderWidth: 1, padding: 12 },
  code: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#00ff88', lineHeight: 17 },
  archCard: { borderRadius: 10, borderWidth: 1, padding: 14, gap: 6 },
  archTitle: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  archBody: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 19 },
  linkBtn: { borderRadius: 10, borderWidth: 1, padding: 14, alignItems: 'center' },
  linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
});
