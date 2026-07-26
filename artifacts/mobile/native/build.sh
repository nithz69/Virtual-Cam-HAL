#!/usr/bin/env bash
# build.sh — cross-compile the VirtualCamera HAL binary for Android arm64
# Requirements:
#   - Android NDK r25+ (set NDK=/path/to/ndk or export ANDROID_NDK_HOME)
#   - Pre-built FFmpeg for arm64-v8a (see README.md for how to get it)
# Usage:
#   bash build.sh
#   bash build.sh --clean
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HAL_DIR="$SCRIPT_DIR/hal"
BUILD_DIR="$SCRIPT_DIR/build"
ABI="arm64-v8a"
PLATFORM="android-28"   # min API 28 (Android 9); HAL HIDL 2.4 requires API 26+

# ── NDK detection ────────────────────────────────────────────────
NDK="${NDK:-${ANDROID_NDK_HOME:-${ANDROID_NDK:-}}}"
if [ -z "$NDK" ]; then
    # Common install locations
    for d in \
        "$HOME/Library/Android/sdk/ndk" \
        "$HOME/Android/Sdk/ndk" \
        "/opt/android-ndk" \
        "/usr/local/android-ndk"; do
        if [ -d "$d" ]; then
            # Pick the highest version
            NDK=$(ls -d "$d"/*/ 2>/dev/null | sort -V | tail -n1 | sed 's|/$||')
            [ -n "$NDK" ] && break
        fi
    done
fi

if [ -z "$NDK" ] || [ ! -f "$NDK/build/cmake/android.toolchain.cmake" ]; then
    echo "ERROR: Android NDK not found."
    echo "Set NDK=/path/to/ndk or export ANDROID_NDK_HOME"
    exit 1
fi
echo "NDK: $NDK"

# ── FFmpeg prebuilt ──────────────────────────────────────────────
FFMPEG_ROOT="$SCRIPT_DIR/prebuilt/ffmpeg/$ABI"
if [ ! -d "$FFMPEG_ROOT/include" ]; then
    echo ""
    echo "FFmpeg prebuilt not found at: $FFMPEG_ROOT"
    echo ""
    echo "To build FFmpeg for arm64-v8a, run:"
    echo "  git clone https://github.com/arthenica/ffmpeg-kit.git"
    echo "  cd ffmpeg-kit && ./android.sh --enable-gpl"
    echo "  # Or download prebuilt from: https://github.com/arthenica/ffmpeg-kit/releases"
    echo "  # Extract arm64-v8a FFmpeg libs to: native/prebuilt/ffmpeg/arm64-v8a/"
    echo ""
    echo "Alternatively, point to an existing FFmpeg arm64 build:"
    echo "  FFMPEG_ROOT=/path/to/ffmpeg bash build.sh"
    exit 1
fi
echo "FFmpeg: $FFMPEG_ROOT"

# ── HIDL stub libs ───────────────────────────────────────────────
# These are pulled from a rooted device or AOSP prebuilt tree.
# adb pull /system/lib64/libhidlbase.so native/prebuilt/hidl_stubs/arm64-v8a/
HIDL_STUBS="$SCRIPT_DIR/prebuilt/hidl_stubs/$ABI"
if [ ! -d "$HIDL_STUBS" ]; then
    echo ""
    echo "HIDL stubs not found at: $HIDL_STUBS"
    echo ""
    echo "Pull HIDL libs from a rooted Android device:"
    echo "  mkdir -p native/prebuilt/hidl_stubs/arm64-v8a"
    echo "  for lib in libhidlbase libhidltransport libhwbinder libutils libcutils libcamera_metadata; do"
    echo "    adb pull /system/lib64/\${lib}.so native/prebuilt/hidl_stubs/arm64-v8a/"
    echo "  done"
    echo "  for lib in android.hardware.camera.provider@2.4 android.hardware.camera.device@3.2 android.hardware.camera.common@1.0; do"
    echo "    adb pull /system/lib64/\${lib}.so native/prebuilt/hidl_stubs/arm64-v8a/"
    echo "  done"
    echo ""
    exit 1
fi

# ── Clean ────────────────────────────────────────────────────────
if [ "${1:-}" = "--clean" ]; then
    echo "Cleaning build directory…"
    rm -rf "$BUILD_DIR"
fi

mkdir -p "$BUILD_DIR"
cd "$BUILD_DIR"

# ── Configure ────────────────────────────────────────────────────
echo ""
echo "Configuring CMake for $ABI ($PLATFORM)…"
cmake "$HAL_DIR" \
    -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="$ABI" \
    -DANDROID_PLATFORM="$PLATFORM" \
    -DANDROID_STL="c++_shared" \
    -DCMAKE_BUILD_TYPE=Release \
    -DFFMPEG_ROOT="$FFMPEG_ROOT" \
    -DHIDL_STUB_DIR="$HIDL_STUBS" \
    -G Ninja

# ── Build ────────────────────────────────────────────────────────
echo ""
echo "Building…"
ninja -j$(nproc)

BINARY="$BUILD_DIR/android.hardware.camera.provider@2.4-service-virtual"
if [ -f "$BINARY" ]; then
    echo ""
    echo "✓ Build successful!"
    echo "  Binary: $BINARY"
    echo "  Size:   $(ls -lh "$BINARY" | awk '{print $5}')"
    echo ""
    echo "Next steps:"
    echo "  1. cd magisk && bash build_module.sh \"$BINARY\""
    echo "  2. Flash VirtualCameraHAL_v1.0.0.zip via Magisk Manager"
    echo "  3. Reboot device"
else
    echo "ERROR: Binary not found after build"
    exit 1
fi
