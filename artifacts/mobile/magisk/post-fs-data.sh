#!/system/bin/sh
# post-fs-data.sh — runs early in the boot process
# Copy the HAL binary into the vendor partition (via Magisk overlay)
# and patch the manifest so CameraService discovers our provider.

MODDIR="${0%/*}"
LOG=/data/local/tmp/vcam_hal_early.log
log() { echo "[$(date +%H:%M:%S)] $1" >> "$LOG"; }

log "post-fs-data.sh running — MODDIR=$MODDIR"

# Magisk's bind-mount system overlays $MODDIR/system → /system and
# $MODDIR/vendor → /vendor at boot. So files placed in:
#   $MODDIR/vendor/bin/hw/         → /vendor/bin/hw/
#   $MODDIR/vendor/etc/vintf/      → /vendor/etc/vintf/
# appear to the system as if they were installed.
# No explicit copying is needed here — Magisk handles it.

# Verify the binary is present (installed by Magisk flashing)
HAL_BINARY="$MODDIR/vendor/bin/hw/android.hardware.camera.provider@2.4-service-virtual"
if [ -f "$HAL_BINARY" ]; then
    chmod 755 "$HAL_BINARY"
    log "HAL binary found and executable: $HAL_BINARY"
else
    log "WARNING: HAL binary missing — camera injection will not work"
    log "Run native/build.sh and reflash the Magisk module."
fi

# Ensure the manifest fragment exists
MANIFEST="$MODDIR/vendor/etc/vintf/manifest/virtual_camera_manifest.xml"
if [ -f "$MANIFEST" ]; then
    log "VINTF manifest fragment present: $MANIFEST"
else
    log "WARNING: VINTF manifest fragment missing"
fi

log "post-fs-data.sh complete"
