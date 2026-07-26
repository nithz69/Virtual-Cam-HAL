import React, { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useHal, type VirtualCamera } from '@/context/HalContext';
import { StatusBadge } from '@/components/StatusBadge';
import * as Haptics from 'expo-haptics';

const FORMATS = ['YUV_420_888', 'JPEG', 'NV21', 'RGBA_8888'];
const RESOLUTIONS = ['3840x2160', '1920x1080', '1280x720', '640x480'];
const FPS_OPTIONS = [15, 24, 30, 60];

function makeCam(idx: number): VirtualCamera {
  return {
    id: `virtual/${idx}`,
    resolution: '1920x1080',
    format: 'YUV_420_888',
    fps: 30,
    enabled: true,
  };
}

function CameraCard({
  cam,
  onToggle,
  onDelete,
  onUpdate,
}: {
  cam: VirtualCamera;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdate: (cam: VirtualCamera) => void;
}) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: cam.enabled ? colors.primary : colors.border }]}>
      {/* Header row */}
      <Pressable onPress={() => setExpanded(v => !v)} style={styles.cardHeader}>
        <View style={styles.cardLeft}>
          <View style={[styles.camIcon, { backgroundColor: `${colors.primary}22` }]}>
            <Text style={[styles.camIconText, { color: colors.primary }]}>📷</Text>
          </View>
          <View>
            <Text style={[styles.camId, { color: colors.foreground }]}>{cam.id}</Text>
            <Text style={[styles.camMeta, { color: colors.mutedForeground }]}>
              {cam.resolution} · {cam.fps}fps · {cam.format}
            </Text>
          </View>
        </View>
        <View style={styles.cardRight}>
          <Switch
            value={cam.enabled}
            onValueChange={() => onToggle(cam.id)}
            trackColor={{ false: colors.border, true: `${colors.primary}66` }}
            thumbColor={cam.enabled ? colors.primary : colors.mutedForeground}
          />
        </View>
      </Pressable>

      {/* Expanded settings */}
      {expanded && (
        <View style={[styles.expandedSection, { borderTopColor: colors.border }]}>
          {/* Resolution picker */}
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>RESOLUTION</Text>
          <View style={styles.chipRow}>
            {RESOLUTIONS.map(r => (
              <Pressable
                key={r}
                onPress={() => onUpdate({ ...cam, resolution: r })}
                style={[styles.chip, {
                  backgroundColor: cam.resolution === r ? `${colors.primary}33` : colors.muted,
                  borderColor: cam.resolution === r ? colors.primary : colors.border,
                }]}
              >
                <Text style={[styles.chipText, { color: cam.resolution === r ? colors.primary : colors.mutedForeground }]}>{r}</Text>
              </Pressable>
            ))}
          </View>

          {/* Format picker */}
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>PIXEL FORMAT</Text>
          <View style={styles.chipRow}>
            {FORMATS.map(f => (
              <Pressable
                key={f}
                onPress={() => onUpdate({ ...cam, format: f })}
                style={[styles.chip, {
                  backgroundColor: cam.format === f ? `${colors.primary}33` : colors.muted,
                  borderColor: cam.format === f ? colors.primary : colors.border,
                }]}
              >
                <Text style={[styles.chipText, { color: cam.format === f ? colors.primary : colors.mutedForeground }]}>{f}</Text>
              </Pressable>
            ))}
          </View>

          {/* FPS picker */}
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>TARGET FPS</Text>
          <View style={styles.chipRow}>
            {FPS_OPTIONS.map(f => (
              <Pressable
                key={f}
                onPress={() => onUpdate({ ...cam, fps: f })}
                style={[styles.chip, {
                  backgroundColor: cam.fps === f ? `${colors.primary}33` : colors.muted,
                  borderColor: cam.fps === f ? colors.primary : colors.border,
                }]}
              >
                <Text style={[styles.chipText, { color: cam.fps === f ? colors.primary : colors.mutedForeground }]}>{f}</Text>
              </Pressable>
            ))}
          </View>

          {/* Camera ID */}
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>CAMERA ID</Text>
          <TextInput
            style={[styles.idInput, { backgroundColor: colors.muted, borderColor: colors.border, color: colors.foreground }]}
            value={cam.id}
            onChangeText={v => onUpdate({ ...cam, id: v })}
            placeholder="virtual/0"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
          />

          <Pressable
            onPress={() => {
              Alert.alert('Remove Camera', `Remove ${cam.id}?`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => onDelete(cam.id) },
              ]);
            }}
            style={[styles.deleteBtn, { borderColor: colors.destructive }]}
          >
            <Text style={[styles.deleteBtnText, { color: colors.destructive }]}>Remove Camera</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function CamerasScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { cameras, setCameras, status, applyConfig } = useHal();
  const topPad = Platform.OS === 'web' ? 67 : insets.top;

  const toggleCam = (id: string) => {
    setCameras(cameras.map(c => c.id === id ? { ...c, enabled: !c.enabled } : c));
  };
  const deleteCam = (id: string) => {
    setCameras(cameras.filter(c => c.id !== id));
  };
  const updateCam = (updated: VirtualCamera) => {
    setCameras(cameras.map(c => c.id === updated.id ? updated : c));
  };
  const addCam = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = cameras.length;
    setCameras([...cameras, makeCam(next)]);
  };
  const handleApply = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await applyConfig();
  };

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingTop: topPad + 16, paddingBottom: insets.bottom + 90 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: colors.foreground }]}>Virtual Cameras</Text>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
            {cameras.filter(c => c.enabled).length} of {cameras.length} enabled
          </Text>
        </View>
        <StatusBadge status={status} size="sm" />
      </View>

      <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
          Each entry registers as an <Text style={{ color: colors.primary, fontFamily: 'Inter_600SemiBold' }}>ICameraDevice</Text> with CameraService via hwservicemanager.
          Camera IDs appear in <Text style={{ color: colors.secondary }}>getCameraIdList()</Text> and are accessible to all apps via Camera2 API.
        </Text>
      </View>

      {cameras.map(cam => (
        <CameraCard
          key={cam.id}
          cam={cam}
          onToggle={toggleCam}
          onDelete={deleteCam}
          onUpdate={updateCam}
        />
      ))}

      <View style={styles.btnRow}>
        <Pressable
          onPress={addCam}
          style={({ pressed }) => [styles.btn, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.btnText, { color: colors.foreground }]}>+ Add Camera</Text>
        </Pressable>
        <Pressable
          onPress={handleApply}
          style={({ pressed }) => [styles.btn, styles.btnPrimary, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
        >
          <Text style={[styles.btnText, { color: colors.primaryForeground }]}>Apply</Text>
        </Pressable>
      </View>

      <View style={[styles.codeCard, { backgroundColor: '#05050c', borderColor: colors.border }]}>
        <Text style={[styles.codeTitle, { color: colors.mutedForeground }]}>CAMERA2 API DISCOVERY</Text>
        <Text style={styles.code}>{`// Any app can find your virtual camera:\nCameraManager mgr = ctx.getSystemService(CameraManager.class);\nfor (String id : mgr.getCameraIdList()) {\n  CameraCharacteristics ch = mgr.getCameraCharacteristics(id);\n  // virtual/0 appears here\n}`}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 2 },
  infoCard: { borderRadius: 10, borderWidth: 1, padding: 12 },
  infoText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
  card: { borderRadius: 10, borderWidth: 1, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, justifyContent: 'space-between' },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  cardRight: {},
  camIcon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  camIconText: { fontSize: 18 },
  camId: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  camMeta: { fontFamily: 'Inter_400Regular', fontSize: 11, marginTop: 2 },
  expandedSection: { borderTopWidth: 1, padding: 14, gap: 8 },
  fieldLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  idInput: { height: 38, borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, fontFamily: 'Inter_400Regular', fontSize: 13 },
  deleteBtn: { borderRadius: 8, borderWidth: 1, height: 36, alignItems: 'center', justifyContent: 'center' },
  deleteBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  btnRow: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { borderWidth: 0 },
  btnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  codeCard: { borderRadius: 8, borderWidth: 1, padding: 14, gap: 6 },
  codeTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1 },
  code: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#00ff88', lineHeight: 17 },
});
