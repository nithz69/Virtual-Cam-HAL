#pragma once

#include <android/hardware/camera/device/3.2/ICameraDevice.h>
#include <android/hardware/camera/device/3.2/ICameraDeviceSession.h>
#include <hidl/Status.h>
#include <utils/Mutex.h>
#include <string>
#include <memory>

#include "RtspDecoder.h"

namespace android {
namespace hardware {
namespace camera {
namespace provider {
namespace V2_4 {
namespace implementation {

struct CameraConfig;

} // namespace implementation
} // namespace V2_4
} // namespace provider
} // namespace camera
} // namespace hardware
} // namespace android

namespace android {
namespace hardware {
namespace camera {
namespace device {
namespace V3_2 {
namespace implementation {

using ::android::hardware::camera::common::V1_0::CameraResourceCost;
using ::android::hardware::camera::common::V1_0::Status;
using ::android::hardware::camera::common::V1_0::TorchMode;
using ::android::hardware::camera::device::V3_2::ICameraDevice;
using ::android::hardware::camera::device::V3_2::ICameraDeviceCallback;
using ::android::hardware::camera::device::V3_2::ICameraDeviceSession;
using ::android::hardware::Return;
using ::android::hardware::Void;
using ::android::hardware::hidl_string;
using ::android::hardware::hidl_vec;
using ::android::sp;

struct VirtualCameraDevice : public ICameraDevice {
    explicit VirtualCameraDevice(
        const std::string& cameraId,
        const std::string& rtspUrl,
        const android::hardware::camera::provider::V2_4::implementation::CameraConfig& cfg);
    ~VirtualCameraDevice() override;

    // ICameraDevice
    Return<void> getResourceCost(getResourceCost_cb _hidl_cb) override;
    Return<void> getCameraCharacteristics(getCameraCharacteristics_cb _hidl_cb) override;
    Return<Status> setTorchMode(TorchMode mode) override;
    Return<void> open(const sp<ICameraDeviceCallback>& callback, open_cb _hidl_cb) override;
    Return<void> dumpState(const ::android::hardware::hidl_handle& fd) override;

    void setRtspUrl(const std::string& url);
    void startStreaming();
    void stopStreaming();

private:
    mutable Mutex mLock;
    std::string mCameraId;
    std::string mRtspUrl;
    int mWidth;
    int mHeight;
    int mFps;
    std::string mFormat;
    std::shared_ptr<RtspDecoder> mDecoder;
    sp<ICameraDeviceSession> mActiveSession;

    void buildCameraCharacteristics(android::hardware::camera::device::V3_2::CameraMetadata& meta);
    void parseResolution(const std::string& res, int& w, int& h);
};

} // namespace implementation
} // namespace V3_2
} // namespace device
} // namespace camera
} // namespace hardware
} // namespace android
