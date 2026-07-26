#include "VirtualCameraProvider.h"
#include <android/log.h>
#include <sstream>

#define LOG_TAG "VirtualCameraProvider"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO,  LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace android {
namespace hardware {
namespace camera {
namespace provider {
namespace V2_4 {
namespace implementation {

VirtualCameraProvider::VirtualCameraProvider() {
    ALOGI("VirtualCameraProvider created");
    // Default single camera config
    mCameraConfigs.push_back({"virtual/0", "1920x1080", "YUV_420_888", 30, true});
    mRtspUrl = "rtsp://192.168.1.100:8554/live";
    rebuildDeviceMap();
}

VirtualCameraProvider::~VirtualCameraProvider() {
    ALOGI("VirtualCameraProvider destroyed");
}

Return<Status> VirtualCameraProvider::setCallback(
        const sp<ICameraProviderCallback>& callback) {
    Mutex::Autolock lock(mLock);
    mCallback = callback;
    ALOGI("Callback registered");
    return Status::OK;
}

Return<void> VirtualCameraProvider::getVendorTags(getVendorTags_cb _hidl_cb) {
    _hidl_cb(Status::OK, {});
    return Void();
}

Return<void> VirtualCameraProvider::getCameraIdList(getCameraIdList_cb _hidl_cb) {
    Mutex::Autolock lock(mLock);
    hidl_vec<hidl_string> ids;
    std::vector<hidl_string> idVec;
    for (const auto& cfg : mCameraConfigs) {
        if (cfg.enabled) {
            idVec.push_back(hidl_string(cfg.id));
            ALOGI("Advertising camera: %s", cfg.id.c_str());
        }
    }
    ids.setToExternal(idVec.data(), idVec.size());
    _hidl_cb(Status::OK, ids);
    return Void();
}

Return<void> VirtualCameraProvider::isSetTorchModeSupported(
        isSetTorchModeSupported_cb _hidl_cb) {
    _hidl_cb(Status::OK, false);
    return Void();
}

Return<void> VirtualCameraProvider::getCameraDeviceInterface_V1_x(
        const hidl_string& /*cameraDeviceName*/,
        getCameraDeviceInterface_V1_x_cb _hidl_cb) {
    // V1 not supported
    _hidl_cb(Status::OPERATION_NOT_SUPPORTED, nullptr);
    return Void();
}

Return<void> VirtualCameraProvider::getCameraDeviceInterface_V3_x(
        const hidl_string& cameraDeviceName,
        getCameraDeviceInterface_V3_x_cb _hidl_cb) {
    Mutex::Autolock lock(mLock);
    std::string name = cameraDeviceName;
    auto it = mDevices.find(name);
    if (it != mDevices.end()) {
        ALOGI("Returning device interface for %s", name.c_str());
        _hidl_cb(Status::OK, it->second);
    } else {
        ALOGE("Unknown camera device: %s", name.c_str());
        _hidl_cb(Status::ILLEGAL_ARGUMENT, nullptr);
    }
    return Void();
}

void VirtualCameraProvider::setRtspUrl(const std::string& url) {
    Mutex::Autolock lock(mLock);
    mRtspUrl = url;
    for (auto& kv : mDevices) {
        kv.second->setRtspUrl(url);
    }
    ALOGI("RTSP URL updated: %s", url.c_str());
}

void VirtualCameraProvider::setCameras(const std::vector<CameraConfig>& configs) {
    Mutex::Autolock lock(mLock);
    // Notify removed cameras
    for (const auto& oldCfg : mCameraConfigs) {
        bool found = false;
        for (const auto& newCfg : configs) {
            if (newCfg.id == oldCfg.id) { found = true; break; }
        }
        if (!found && mCallback != nullptr) {
            notifyDeviceStatusChange(oldCfg.id, CameraDeviceStatus::NOT_PRESENT);
        }
    }
    mCameraConfigs = configs;
    rebuildDeviceMap();
    // Notify added cameras
    if (mCallback != nullptr) {
        for (const auto& cfg : configs) {
            if (cfg.enabled) {
                notifyDeviceStatusChange(cfg.id, CameraDeviceStatus::PRESENT);
            }
        }
    }
}

void VirtualCameraProvider::startStreaming() {
    Mutex::Autolock lock(mLock);
    for (auto& kv : mDevices) {
        kv.second->startStreaming();
    }
}

void VirtualCameraProvider::stopStreaming() {
    Mutex::Autolock lock(mLock);
    for (auto& kv : mDevices) {
        kv.second->stopStreaming();
    }
}

std::string VirtualCameraProvider::getRtspUrl() const {
    Mutex::Autolock lock(mLock);
    return mRtspUrl;
}

std::vector<CameraConfig> VirtualCameraProvider::getCameraConfigs() const {
    Mutex::Autolock lock(mLock);
    return mCameraConfigs;
}

void VirtualCameraProvider::rebuildDeviceMap() {
    for (const auto& cfg : mCameraConfigs) {
        if (mDevices.find(cfg.id) == mDevices.end()) {
            mDevices[cfg.id] = new VirtualCameraDevice(cfg.id, mRtspUrl, cfg);
            ALOGI("Created VirtualCameraDevice: %s (%s @ %dfps)", cfg.id.c_str(), cfg.resolution.c_str(), cfg.fps);
        }
    }
    // Remove stale devices
    std::vector<std::string> toRemove;
    for (const auto& kv : mDevices) {
        bool found = false;
        for (const auto& cfg : mCameraConfigs) {
            if (cfg.id == kv.first) { found = true; break; }
        }
        if (!found) toRemove.push_back(kv.first);
    }
    for (const auto& id : toRemove) mDevices.erase(id);
}

void VirtualCameraProvider::notifyDeviceStatusChange(
        const std::string& cameraId, CameraDeviceStatus status) {
    if (mCallback != nullptr) {
        hidl_string devName(cameraId);
        auto ret = mCallback->cameraDeviceStatusChange(devName, status);
        if (!ret.isOk()) {
            ALOGE("Failed to notify device status change for %s", cameraId.c_str());
        }
    }
}

} // namespace implementation
} // namespace V2_4
} // namespace provider
} // namespace camera
} // namespace hardware
} // namespace android
