#pragma once

#include <android/hardware/camera/device/3.2/ICameraDeviceSession.h>
#include <android/hardware/camera/device/3.2/ICameraDeviceCallback.h>
#include <fmq/MessageQueue.h>
#include <hidl/Status.h>
#include <utils/Mutex.h>
#include <utils/Thread.h>
#include <memory>
#include <string>
#include <vector>

#include "RtspDecoder.h"

namespace android {
namespace hardware {
namespace camera {
namespace device {
namespace V3_2 {
namespace implementation {

using ::android::hardware::camera::device::V3_2::BufferCache;
using ::android::hardware::camera::device::V3_2::CameraMetadata;
using ::android::hardware::camera::device::V3_2::CaptureRequest;
using ::android::hardware::camera::device::V3_2::CaptureResult;
using ::android::hardware::camera::device::V3_2::HalStream;
using ::android::hardware::camera::device::V3_2::ICameraDeviceCallback;
using ::android::hardware::camera::device::V3_2::ICameraDeviceSession;
using ::android::hardware::camera::device::V3_2::RequestTemplate;
using ::android::hardware::camera::device::V3_2::Stream;
using ::android::hardware::camera::device::V3_2::StreamConfiguration;
using ::android::hardware::camera::device::V3_2::StreamType;
using ::android::hardware::camera::common::V1_0::Status;
using ::android::hardware::MessageQueue;
using ::android::hardware::MQDescriptorSync;
using ::android::hardware::Return;
using ::android::hardware::Void;
using ::android::hardware::hidl_vec;
using ::android::sp;

// Frame delivery thread
class FrameDeliveryThread : public Thread {
public:
    FrameDeliveryThread(sp<ICameraDeviceCallback> callback,
                        std::shared_ptr<RtspDecoder> decoder,
                        int width, int height, int fps);
    ~FrameDeliveryThread() override;

    void setActiveRequest(uint32_t frameNumber, buffer_handle_t* outBuffer,
                          int outputStreamId);
    void stop();

private:
    bool threadLoop() override;
    void deliverFrame(uint32_t frameNumber, buffer_handle_t* buf, int streamId);

    sp<ICameraDeviceCallback> mCallback;
    std::shared_ptr<RtspDecoder> mDecoder;
    int mWidth, mHeight, mFps;
    Mutex mLock;
    bool mRunning;

    struct PendingRequest {
        uint32_t frameNumber;
        buffer_handle_t* buffer;
        int streamId;
    };
    std::vector<PendingRequest> mPending;
};

class VirtualCameraDeviceSession : public ICameraDeviceSession {
public:
    VirtualCameraDeviceSession(
        const sp<ICameraDeviceCallback>& callback,
        std::shared_ptr<RtspDecoder> decoder,
        int width, int height, int fps,
        const std::string& format);
    ~VirtualCameraDeviceSession() override;

    // ICameraDeviceSession
    Return<void> constructDefaultRequestSettings(
            RequestTemplate type,
            constructDefaultRequestSettings_cb _hidl_cb) override;
    Return<void> configureStreams(
            const StreamConfiguration& requestedConfiguration,
            configureStreams_cb _hidl_cb) override;
    Return<void> processCaptureRequest(
            const hidl_vec<CaptureRequest>& requests,
            const hidl_vec<BufferCache>& cachesToRemove,
            processCaptureRequest_cb _hidl_cb) override;
    Return<void> getCaptureRequestMetadataQueue(
            getCaptureRequestMetadataQueue_cb _hidl_cb) override;
    Return<void> getCaptureResultMetadataQueue(
            getCaptureResultMetadataQueue_cb _hidl_cb) override;
    Return<void> flush(flush_cb _hidl_cb) override;
    Return<void> close() override;

private:
    mutable Mutex mLock;
    sp<ICameraDeviceCallback> mCallback;
    std::shared_ptr<RtspDecoder> mDecoder;
    int mWidth, mHeight, mFps;
    std::string mFormat;
    sp<FrameDeliveryThread> mDeliveryThread;
    bool mClosed;

    using RequestMetadataQueue = MessageQueue<uint8_t, kSynchronizedReadWrite>;
    using ResultMetadataQueue  = MessageQueue<uint8_t, kSynchronizedReadWrite>;
    std::unique_ptr<RequestMetadataQueue> mRequestMetadataQueue;
    std::unique_ptr<ResultMetadataQueue>  mResultMetadataQueue;

    CameraMetadata buildResultMetadata(int64_t timestampNs, int32_t frameNumber);
};

} // namespace implementation
} // namespace V3_2
} // namespace device
} // namespace camera
} // namespace hardware
} // namespace android
