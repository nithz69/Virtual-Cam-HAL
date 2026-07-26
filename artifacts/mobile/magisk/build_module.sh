#!/usr/bin/env bash
# build_module.sh — package the Magisk module ZIP
# Run from the magisk/ directory after building the native binary.
# Usage: bash build_module.sh [HAL_BINARY_PATH]
set -euo pipefail

VERSION="1.0.0"
OUT="VirtualCameraHAL_v${VERSION}.zip"
HAL_BIN="${1:-../native/hal/build/android.hardware.camera.provider@2.4-service-virtual}"

echo "=== VirtualCamera HAL — Magisk Module Builder ==="
echo "Version: $VERSION"

# Check HAL binary
if [ ! -f "$HAL_BIN" ]; then
    echo "WARNING: HAL binary not found at $HAL_BIN"
    echo "The module ZIP will be created WITHOUT the binary."
    echo "Build it first: cd ../native/hal && bash ../../native/build.sh"
    echo ""
    HAL_BIN=""
fi

# Create staging directory
STAGING=$(mktemp -d)
trap 'rm -rf "$STAGING"' EXIT

# Copy module files
cp -r META-INF "$STAGING/"
cp module.prop "$STAGING/"
cp service.sh "$STAGING/"
cp post-fs-data.sh "$STAGING/"
cp sepolicy.rule "$STAGING/"
cp -r system "$STAGING/"

# Create vendor directory structure
mkdir -p "$STAGING/vendor/bin/hw"
mkdir -p "$STAGING/vendor/etc/vintf/manifest"
mkdir -p "$STAGING/vendor/etc/init"

# Copy VINTF manifest
cp vendor/etc/vintf/manifest/virtual_camera_manifest.xml \
   "$STAGING/vendor/etc/vintf/manifest/"

# Copy init.rc
cp system/etc/init/virtual_camera_hal.rc \
   "$STAGING/vendor/etc/init/"

# Copy HAL binary if available
if [ -n "$HAL_BIN" ] && [ -f "$HAL_BIN" ]; then
    cp "$HAL_BIN" "$STAGING/vendor/bin/hw/android.hardware.camera.provider@2.4-service-virtual"
    echo "HAL binary included ✓"
else
    echo "HAL binary NOT included — add manually before flashing"
    echo "Place it at: vendor/bin/hw/android.hardware.camera.provider@2.4-service-virtual"
fi

# Create ZIP
pushd "$STAGING" > /dev/null
zip -r9 "$(pwd)/$OUT" . > /dev/null
popd > /dev/null
mv "$STAGING/$OUT" "./$OUT"

echo ""
echo "Module ZIP created: ./$OUT"
echo ""
echo "Flash via: Magisk Manager → Modules → Install from storage"
echo "Then reboot the device."
ls -lh "./$OUT"
