#!/system/bin/sh
# service.sh — runs after boot_completed in Magisk context
# Ensures hwservicemanager is ready before launching the HAL

MODDIR="${0%/*}"
LOG=/data/local/tmp/vcam_hal.log

log() { echo "[$(date +%H:%M:%S)] $1" >> "$LOG"; }

log "VirtualCamera HAL service.sh started"

# Wait for hwservicemanager to be ready (max 30s)
for i in $(seq 1 30); do
    if getprop ro.vendor.build.version.release > /dev/null 2>&1; then
        if [ "$(getprop init.svc.hwservicemanager)" = "running" ]; then
            log "hwservicemanager ready after ${i}s"
            break
        fi
    fi
    sleep 1
done

# Wait for cameraserver to be up
for i in $(seq 1 20); do
    if [ "$(getprop init.svc.cameraserver)" = "running" ]; then
        log "cameraserver ready after ${i}s"
        break
    fi
    sleep 1
done

HAL_BIN=/vendor/bin/hw/android.hardware.camera.provider@2.4-service-virtual

if [ ! -f "$HAL_BIN" ]; then
    log "ERROR: HAL binary not found at $HAL_BIN"
    exit 1
fi

log "Launching HAL binary: $HAL_BIN"
# The binary registers with hwservicemanager and then blocks.
# It is managed by init via the .rc file; this script handles edge cases.
exec "$HAL_BIN" >> "$LOG" 2>&1
