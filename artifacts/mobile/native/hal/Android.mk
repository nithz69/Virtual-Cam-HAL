LOCAL_PATH := $(call my-dir)
include $(CLEAR_VARS)

LOCAL_MODULE            := android.hardware.camera.provider@2.4-service-virtual
LOCAL_MODULE_RELATIVE_PATH := hw
LOCAL_PROPRIETARY_MODULE := true
LOCAL_MODULE_OWNER      := virtual_camera

LOCAL_SRC_FILES := \
    main.cpp \
    VirtualCameraProvider.cpp \
    VirtualCameraDevice.cpp \
    VirtualCameraDeviceSession.cpp \
    RtspDecoder.cpp \
    ControlServer.cpp

LOCAL_SHARED_LIBRARIES := \
    android.hardware.camera.common@1.0 \
    android.hardware.camera.device@3.2 \
    android.hardware.camera.provider@2.4 \
    libavcodec \
    libavformat \
    libavutil \
    libswscale \
    libbase \
    libcamera_metadata \
    libcutils \
    libfmq \
    libhidlbase \
    libhidltransport \
    libhwbinder \
    liblog \
    libutils

LOCAL_CPPFLAGS := -std=c++17 -Wno-unused-parameter
LOCAL_INIT_RC  := android.hardware.camera.provider@2.4-service-virtual.rc

include $(BUILD_EXECUTABLE)
