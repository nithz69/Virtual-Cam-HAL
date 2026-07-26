#pragma once

#include <android/hardware/camera/provider/2.4/ICameraProvider.h>
#include <android/hardware/camera/provider/2.4/ICameraProviderCallback.h>
#include <hidl/MQDescriptor.h>
#include <hidl/Status.h>
#include <utils/Mutex.h>

#include <map>
#include <string>
#include <vector>
#include <memory>

#include "VirtualCameraDevice.h"
#include "ControlServer.h"

namespace android {
namespace hardware {
namespace camera {
namespace provider {
namespace V2_4 {
namespace implementation {

using ::android::hardware::camera::common::V1_0::CameraDeviceStatus;
using ::android::hardware::camera::common::V1_0::TorchModeStatus;
using ::android::hardware::camera::common::V1_0::VendorTagSection;
using ::android::hardware::camera::provider::V2_4::ICameraProvider;
using ::android::hardware::camera::provider::V2_4::ICameraProviderCallback;
using ::android::hardware::Return;
using ::android::hardware::Void;
using ::android::hardware::hidl_string;
using ::android::hardware::hidl_vec;
using ::android::sp;

struct CameraConfig {
    std::string id;          // e.g. "virtual/0"
    std::string resolution;  // e.g. "1920x1080"
    std::string format;      // e.g. "YUV_420_888"
    int fps;
    bool enabled;
};

class VirtualCameraProvider : public ICameraProvider {
public:
    explicit VirtualCameraProvider();
    ~VirtualCameraProvider() override;

    // ICameraProvider interface
    Return<Status> setCallback(const sp<ICameraProviderCallback>& callback) override;
    Return<void> getVendorTags(getVendorTags_cb _hidl_cb) override;
    Return<void> getCameraIdList(getCameraIdList_cb _hidl_cb) override;
    Return<void> isSetTorchModeSupported(isSetTorchModeSupported_cb _hidl_cb) override;
    Return<void> getCameraDeviceInterface_V1_x(
            const hidl_string& cameraDeviceName,
            getCameraDeviceInterface_V1_x_cb _hidl_cb) override;
    Return<void> getCameraDeviceInterface_V3_x(
            const hidl_string& cameraDeviceName,
            getCameraDeviceInterface_V3_x_cb _hidl_cb) override;

    // Control API — called by ControlServer
    void setRtspUrl(const std::string& url);
    void setCameras(const std::vector<CameraConfig>& configs);
    void startStreaming();
    void stopStreaming();
    std::string getRtspUrl() const;
    std::vector<CameraConfig> getCameraConfigs() const;

private:
    mutable Mutex mLock;
    sp<ICameraProviderCallback> mCallback;
    std::string mRtspUrl;
    std::vector<CameraConfig> mCameraConfigs;
    std::map<std::string, sp<VirtualCameraDevice>> mDevices;

    void rebuildDeviceMap();
    void notifyDeviceStatusChange(const std::string& cameraId, CameraDeviceStatus status);
};

} // namespace implementation
} // namespace V2_4
} // namespace provider
} // namespace camera
} // namespace hardware
} // namespace android
