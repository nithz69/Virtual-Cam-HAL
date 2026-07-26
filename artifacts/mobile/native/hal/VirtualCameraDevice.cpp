#include "VirtualCameraDevice.h"
#include "VirtualCameraDeviceSession.h"
#include <android/log.h>
#include <sstream>
#include <camera/CameraMetadata.h>

#define LOG_TAG "VirtualCameraDevice"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO,  LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

using namespace android::hardware::camera::provider::V2_4::implementation;

namespace android {
namespace hardware {
namespace camera {
namespace device {
namespace V3_2 {
namespace implementation {

VirtualCameraDevice::VirtualCameraDevice(
        const std::string& cameraId,
        const std::string& rtspUrl,
        const CameraConfig& cfg)
    : mCameraId(cameraId), mRtspUrl(rtspUrl), mFps(cfg.fps), mFormat(cfg.format) {
    parseResolution(cfg.resolution, mWidth, mHeight);
    mDecoder = std::make_shared<RtspDecoder>(rtspUrl, mWidth, mHeight, mFps);
    ALOGI("VirtualCameraDevice created: %s %dx%d@%d %s",
          cameraId.c_str(), mWidth, mHeight, mFps, mFormat.c_str());
}

VirtualCameraDevice::~VirtualCameraDevice() {
    mDecoder.reset();
}

void VirtualCameraDevice::parseResolution(const std::string& res, int& w, int& h) {
    size_t pos = res.find('x');
    if (pos != std::string::npos) {
        w = std::stoi(res.substr(0, pos));
        h = std::stoi(res.substr(pos + 1));
    } else {
        w = 1920; h = 1080;
    }
}

Return<void> VirtualCameraDevice::getResourceCost(getResourceCost_cb _hidl_cb) {
    CameraResourceCost cost;
    cost.resourceCost = 100;
    _hidl_cb(Status::OK, cost);
    return Void();
}

Return<void> VirtualCameraDevice::getCameraCharacteristics(
        getCameraCharacteristics_cb _hidl_cb) {
    CameraMetadata meta;
    buildCameraCharacteristics(meta);
    _hidl_cb(Status::OK, meta);
    return Void();
}

void VirtualCameraDevice::buildCameraCharacteristics(CameraMetadata& meta) {
    // Lens facing: EXTERNAL (3) for virtual camera
    uint8_t lensFacing = ANDROID_LENS_FACING_EXTERNAL;
    meta.update(ANDROID_LENS_FACING, &lensFacing, 1);

    // Supported hardware level: LIMITED
    uint8_t hwLevel = ANDROID_INFO_SUPPORTED_HARDWARE_LEVEL_LIMITED;
    meta.update(ANDROID_INFO_SUPPORTED_HARDWARE_LEVEL, &hwLevel, 1);

    // Supported capabilities
    uint8_t caps[] = { ANDROID_REQUEST_AVAILABLE_CAPABILITIES_BACKWARD_COMPATIBLE };
    meta.update(ANDROID_REQUEST_AVAILABLE_CAPABILITIES, caps, 1);

    // Active array size
    int32_t activeArray[] = { 0, 0, mWidth, mHeight };
    meta.update(ANDROID_SENSOR_INFO_ACTIVE_ARRAY_SIZE, activeArray, 4);

    // Pre-correction active array size
    meta.update(ANDROID_SENSOR_INFO_PRE_CORRECTION_ACTIVE_ARRAY_SIZE, activeArray, 4);

    // Pixel array size
    int32_t pixelArray[] = { mWidth, mHeight };
    meta.update(ANDROID_SENSOR_INFO_PIXEL_ARRAY_SIZE, pixelArray, 2);

    // Supported output streams: YUV_420_888 and JPEG
    // Format, width, height, isInput pairs
    int32_t streamConfigs[] = {
        HAL_PIXEL_FORMAT_YCbCr_420_888, mWidth, mHeight, ANDROID_SCALER_AVAILABLE_STREAM_CONFIGURATIONS_OUTPUT,
        HAL_PIXEL_FORMAT_YCbCr_420_888, 1280, 720, ANDROID_SCALER_AVAILABLE_STREAM_CONFIGURATIONS_OUTPUT,
        HAL_PIXEL_FORMAT_YCbCr_420_888, 640, 480, ANDROID_SCALER_AVAILABLE_STREAM_CONFIGURATIONS_OUTPUT,
        HAL_PIXEL_FORMAT_BLOB, mWidth, mHeight, ANDROID_SCALER_AVAILABLE_STREAM_CONFIGURATIONS_OUTPUT,
    };
    meta.update(ANDROID_SCALER_AVAILABLE_STREAM_CONFIGURATIONS, streamConfigs,
                sizeof(streamConfigs) / sizeof(streamConfigs[0]));

    // Min frame durations (in ns): 1/fps
    int64_t fps_ns = (int64_t)(1e9 / mFps);
    int64_t minDurations[] = {
        HAL_PIXEL_FORMAT_YCbCr_420_888, mWidth, mHeight, fps_ns,
        HAL_PIXEL_FORMAT_YCbCr_420_888, 1280, 720, fps_ns,
        HAL_PIXEL_FORMAT_YCbCr_420_888, 640, 480, fps_ns,
        HAL_PIXEL_FORMAT_BLOB, mWidth, mHeight, fps_ns,
    };
    meta.update(ANDROID_SCALER_AVAILABLE_MIN_FRAME_DURATIONS, minDurations,
                sizeof(minDurations) / sizeof(minDurations[0]));

    // AE available fps ranges
    int32_t fpsRanges[] = { mFps, mFps };
    meta.update(ANDROID_CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES, fpsRanges, 2);

    // Max regions: AE=0, AWB=0, AF=0
    int32_t maxRegions[] = { 0, 0, 0 };
    meta.update(ANDROID_CONTROL_MAX_REGIONS, maxRegions, 3);

    // AF available modes: OFF only
    uint8_t afModes[] = { ANDROID_CONTROL_AF_MODE_OFF };
    meta.update(ANDROID_CONTROL_AF_AVAILABLE_MODES, afModes, 1);

    // AE available modes
    uint8_t aeModes[] = { ANDROID_CONTROL_AE_MODE_OFF, ANDROID_CONTROL_AE_MODE_ON };
    meta.update(ANDROID_CONTROL_AE_AVAILABLE_MODES, aeModes, 2);

    // Flash: not available
    uint8_t flashAvail = ANDROID_FLASH_INFO_AVAILABLE_FALSE;
    meta.update(ANDROID_FLASH_INFO_AVAILABLE, &flashAvail, 1);

    // Timestamp source: UNKNOWN
    uint8_t tsSource = ANDROID_SENSOR_INFO_TIMESTAMP_SOURCE_UNKNOWN;
    meta.update(ANDROID_SENSOR_INFO_TIMESTAMP_SOURCE, &tsSource, 1);

    ALOGI("Camera characteristics built for %s", mCameraId.c_str());
}

Return<Status> VirtualCameraDevice::setTorchMode(TorchMode /*mode*/) {
    return Status::OPERATION_NOT_SUPPORTED;
}

Return<void> VirtualCameraDevice::open(
        const sp<ICameraDeviceCallback>& callback,
        open_cb _hidl_cb) {
    Mutex::Autolock lock(mLock);
    ALOGI("Opening camera device: %s", mCameraId.c_str());

    if (mActiveSession != nullptr) {
        ALOGE("Camera %s already open", mCameraId.c_str());
        _hidl_cb(Status::CAMERA_IN_USE, nullptr);
        return Void();
    }

    sp<VirtualCameraDeviceSession> session =
        new VirtualCameraDeviceSession(callback, mDecoder, mWidth, mHeight, mFps, mFormat);
    mActiveSession = session;

    ALOGI("Camera session opened for %s", mCameraId.c_str());
    _hidl_cb(Status::OK, session);
    return Void();
}

Return<void> VirtualCameraDevice::dumpState(const ::android::hardware::hidl_handle& /*fd*/) {
    return Void();
}

void VirtualCameraDevice::setRtspUrl(const std::string& url) {
    Mutex::Autolock lock(mLock);
    mRtspUrl = url;
    if (mDecoder) mDecoder->setUrl(url);
}

void VirtualCameraDevice::startStreaming() {
    if (mDecoder) mDecoder->start();
}

void VirtualCameraDevice::stopStreaming() {
    if (mDecoder) mDecoder->stop();
}

} // namespace implementation
} // namespace V3_2
} // namespace device
} // namespace camera
} // namespace hardware
} // namespace android
