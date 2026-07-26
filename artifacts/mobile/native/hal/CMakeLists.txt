cmake_minimum_required(VERSION 3.18)
project(VirtualCameraHAL)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Android NDK toolchain sets these:
#   CMAKE_ANDROID_ARCH_ABI   (e.g. arm64-v8a)
#   CMAKE_ANDROID_PLATFORM   (e.g. android-28)
#   CMAKE_ANDROID_NDK

# ── FFmpeg (must be pre-built for Android arm64) ─────────────────
# Set FFMPEG_ROOT to your arm64-v8a FFmpeg prefix
set(FFMPEG_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../prebuilt/ffmpeg/arm64-v8a"
    CACHE PATH "Path to FFmpeg arm64-v8a prebuilt")

find_library(AVCODEC_LIB  avcodec  HINTS "${FFMPEG_ROOT}/lib")
find_library(AVFORMAT_LIB avformat HINTS "${FFMPEG_ROOT}/lib")
find_library(AVUTIL_LIB   avutil   HINTS "${FFMPEG_ROOT}/lib")
find_library(SWSCALE_LIB  swscale  HINTS "${FFMPEG_ROOT}/lib")

# ── HIDL / AOSP stubs for standalone NDK build ───────────────────
# If building inside AOSP tree, use Android.bp instead.
# For NDK build: link against prebuilt HIDL shared libs from a rooted device.
set(HIDL_STUB_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../prebuilt/hidl_stubs/arm64-v8a"
    CACHE PATH "Prebuilt HIDL stub libs from device")

# ── Sources ──────────────────────────────────────────────────────
add_executable(virtual_camera_hal
    main.cpp
    VirtualCameraProvider.cpp
    VirtualCameraDevice.cpp
    VirtualCameraDeviceSession.cpp
    RtspDecoder.cpp
    ControlServer.cpp
)

target_include_directories(virtual_camera_hal PRIVATE
    "${FFMPEG_ROOT}/include"
    "${CMAKE_SYSROOT}/usr/include"
)

target_link_libraries(virtual_camera_hal
    # FFmpeg
    ${AVFORMAT_LIB}
    ${AVCODEC_LIB}
    ${AVUTIL_LIB}
    ${SWSCALE_LIB}
    # Android system libs
    android
    log
    # HIDL transport (from device prebuilts or AOSP tree)
    -L${HIDL_STUB_DIR}
    libhidlbase
    libhidltransport
    libhwbinder
    libutils
    libcutils
    libcamera_metadata
    android.hardware.camera.provider@2.4
    android.hardware.camera.device@3.2
    android.hardware.camera.common@1.0
    # Network
    -lz
)

set_target_properties(virtual_camera_hal PROPERTIES
    OUTPUT_NAME "android.hardware.camera.provider@2.4-service-virtual"
)

# Strip release binary
if(CMAKE_BUILD_TYPE STREQUAL "Release")
    add_custom_command(TARGET virtual_camera_hal POST_BUILD
        COMMAND ${CMAKE_STRIP} $<TARGET_FILE:virtual_camera_hal>
        COMMENT "Stripping release binary")
endif()
