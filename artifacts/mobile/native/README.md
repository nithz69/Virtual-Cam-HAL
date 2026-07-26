# VirtualCamera HAL — Native Build Guide

This directory contains the C++ Camera HAL implementation that registers as
`android.hardware.camera.provider@2.4::ICameraProvider/virtual/0` with
Android's `hwservicemanager`. Once installed via the Magisk module, every app
on the device sees your virtual camera alongside any physical cameras.

## Architecture

```
OBS Studio
    │ RTSP stream
mediamtx / rtsp-simple-server
    │ rtsp://device_ip:8554/live
RtspDecoder (FFmpeg)
    │ YUV_420_888 frames
VirtualCameraDeviceSession
    │ BufferQueue → ANativeWindow
CameraService (Android framework)
    │ Camera2 API
Any app (Camera, Zoom, WhatsApp…)
```

The companion Android app communicates with the HAL binary via a lightweight
HTTP API on `127.0.0.1:7722`.

## Directory Structure

```
native/
├── build.sh                  ← Main build script (run this)
├── README.md                 ← This file
├── prebuilt/                 ← You must populate this
│   ├── ffmpeg/arm64-v8a/     ← FFmpeg arm64 libs + headers
│   └── hidl_stubs/arm64-v8a/ ← HIDL libs pulled from device
└── hal/
    ├── main.cpp              ← Entry point, hwservicemanager registration
    ├── VirtualCameraProvider.{h,cpp}      ← ICameraProvider@2.4
    ├── VirtualCameraDevice.{h,cpp}        ← ICameraDevice@3.2
    ├── VirtualCameraDeviceSession.{h,cpp} ← ICameraDeviceSession@3.2
    ├── RtspDecoder.{h,cpp}   ← FFmpeg RTSP pull + YUV conversion
    ├── ControlServer.{h,cpp}  ← HTTP control API (port 7722)
    ├── CMakeLists.txt         ← CMake build (recommended)
    ├── Android.bp             ← AOSP Soong build
    ├── Android.mk             ← Legacy ndk-build
    └── manifest.xml           ← VINTF HAL declaration
```

## Prerequisites

### 1. Android NDK r25+

```bash
# Download from https://developer.android.com/ndk/downloads
export NDK=/path/to/android-ndk-r25c
```

### 2. FFmpeg for arm64-v8a

The easiest way is to use ffmpeg-kit prebuilts:

```bash
# Option A: ffmpeg-kit prebuilt (recommended)
# Download from https://github.com/arthenica/ffmpeg-kit/releases
# Pick: ffmpeg-kit-full-X.X-android-arm64-v8a.zip
mkdir -p prebuilt/ffmpeg/arm64-v8a
unzip ffmpeg-kit-full-*.zip -d /tmp/ffmpeg-kit
cp -r /tmp/ffmpeg-kit/arm64-v8a/* prebuilt/ffmpeg/arm64-v8a/

# Option B: Build from source
git clone https://github.com/arthenica/ffmpeg-kit.git
cd ffmpeg-kit
./android.sh --enable-gpl --disable-x86 --disable-x86-64 --disable-arm-v7a
```

### 3. HIDL stub libraries (from a rooted device)

```bash
mkdir -p prebuilt/hidl_stubs/arm64-v8a

# Pull HIDL transport libs
for lib in libhidlbase libhidltransport libhwbinder libutils libcutils \
           libcamera_metadata libfmq; do
    adb pull /system/lib64/${lib}.so prebuilt/hidl_stubs/arm64-v8a/
done

# Pull Camera HAL interface libs
for lib in android.hardware.camera.provider@2.4 \
           android.hardware.camera.device@3.2 \
           android.hardware.camera.common@1.0; do
    adb pull /system/lib64/${lib}.so prebuilt/hidl_stubs/arm64-v8a/
done
```

## Build

```bash
cd native
bash build.sh
```

Output: `native/build/android.hardware.camera.provider@2.4-service-virtual`

## Package Magisk Module

```bash
cd magisk
bash build_module.sh ../native/build/android.hardware.camera.provider@2.4-service-virtual
# Output: VirtualCameraHAL_v1.0.0.zip
```

## Flash & Verify

1. Copy `VirtualCameraHAL_v1.0.0.zip` to the device
2. Magisk Manager → Modules → Install from storage → select ZIP
3. Reboot
4. Verify registration:
   ```bash
   adb shell lshal | grep virtual
   # Expected: android.hardware.camera.provider@2.4::ICameraProvider/virtual/0
   adb shell service call media.camera 3 | grep virtual
   ```
5. Open the companion app, configure your RTSP URL, tap START HAL

## AOSP Build (Alternative)

If you have an AOSP tree, copy this directory to
`device/vendor/virtual_camera/` and add to `device.mk`:

```makefile
PRODUCT_PACKAGES += android.hardware.camera.provider@2.4-service-virtual
DEVICE_MANIFEST_FILE += device/vendor/virtual_camera/manifest.xml
```

Then `m android.hardware.camera.provider@2.4-service-virtual`.

## Control API (port 7722)

| Method | Path         | Description                       |
|--------|-------------|-----------------------------------|
| GET    | /status      | Running state, stats, camera list |
| POST   | /start       | Start RTSP streaming              |
| POST   | /stop        | Stop streaming                    |
| POST   | /config      | Update RTSP URL / camera configs  |
| GET    | /logs        | Recent HAL log entries            |
| POST   | /test_rtsp   | Test RTSP connectivity            |

Example:
```bash
curl http://127.0.0.1:7722/status
curl -X POST http://127.0.0.1:7722/start \
  -H 'Content-Type: application/json' \
  -d '{"rtsp_url":"rtsp://192.168.1.100:8554/live"}'
```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| HAL not listed in lshal | Check SELinux: `adb shell dmesg \| grep avc \| grep virtual` |
| CameraService not finding camera | Verify VINTF manifest: `adb shell cat /vendor/etc/vintf/manifest.xml` |
| RTSP decode errors | Test URL with: `ffprobe rtsp://ip:port/path` |
| Control server unreachable | Check: `adb shell netstat -tlnp \| grep 7722` |
| Binary crashes on start | Check: `adb logcat -s VirtualCameraHAL VirtualCameraProvider` |
