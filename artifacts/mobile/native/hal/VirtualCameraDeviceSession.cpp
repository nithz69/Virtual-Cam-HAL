#include "VirtualCameraDeviceSession.h"
#include <android/log.h>
#include <hardware/gralloc.h>
#include <system/window.h>
#include <sync/sync.h>
#include <time.h>

#define LOG_TAG "VirtualCamSession"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO,  LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)
#define ALOGV(...) __android_log_print(ANDROID_LOG_VERBOSE, LOG_TAG, __VA_ARGS__)

namespace android {
namespace hardware {
namespace camera {
namespace device {
namespace V3_2 {
namespace implementation {

// ──────────────────────────────────────────────────────────────
// FrameDeliveryThread
// ──────────────────────────────────────────────────────────────
FrameDeliveryThread::FrameDeliveryThread(
        sp<ICameraDeviceCallback> callback,
        std::shared_ptr<RtspDecoder> decoder,
        int width, int height, int fps)
    : mCallback(callback), mDecoder(decoder),
      mWidth(width), mHeight(height), mFps(fps), mRunning(true) {}

FrameDeliveryThread::~FrameDeliveryThread() { stop(); }

void FrameDeliveryThread::stop() {
    Mutex::Autolock l(mLock);
    mRunning = false;
}

void FrameDeliveryThread::setActiveRequest(uint32_t frameNumber,
        buffer_handle_t* outBuffer, int outputStreamId) {
    Mutex::Autolock l(mLock);
    mPending.push_back({frameNumber, outBuffer, outputStreamId});
}

bool FrameDeliveryThread::threadLoop() {
    Mutex::Autolock l(mLock);
    if (!mRunning) return false;
    if (mPending.empty()) {
        mLock.unlock();
        usleep(5000); // 5ms
        mLock.lock();
        return mRunning;
    }

    auto req = mPending.front();
    mPending.erase(mPending.begin());

    // Get next decoded frame from RTSP decoder
    RtspDecoder::Frame frame = mDecoder->nextFrame();
    if (!frame.data || frame.size == 0) {
        // No frame yet — deliver black frame to keep pipeline alive
        ALOGV("No frame from decoder, delivering black frame");
    }

    deliverFrame(req.frameNumber, req.buffer, req.streamId);
    return mRunning;
}

void FrameDeliveryThread::deliverFrame(uint32_t frameNumber,
        buffer_handle_t* buf, int streamId) {
    if (!buf) return;

    // Lock the ANativeWindowBuffer and write YUV data
    ANativeWindow_Buffer anbuf;
    ANativeWindowBuffer* anb = reinterpret_cast<ANativeWindowBuffer*>(*buf);
    if (anb) {
        // In a production HAL, use GrallocModule to lock the buffer,
        // copy the decoded YUV frame, then unlock+queue.
        // Here we demonstrate the callback path.
        RtspDecoder::Frame frame = mDecoder->nextFrame();
        if (frame.data && frame.size > 0 && anb->bits) {
            size_t yuvSize = (size_t)(anb->stride * anb->height * 3 / 2);
            memcpy(anb->bits, frame.data, std::min((size_t)frame.size, yuvSize));
        }
    }

    // Send shutter notification
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    int64_t timestampNs = ts.tv_sec * 1000000000LL + ts.tv_nsec;

    ShutterMsg shutter;
    shutter.frameNumber = frameNumber;
    shutter.timestamp = (uint64_t)timestampNs;
    mCallback->notify({{ shutter }});

    // Send capture result
    CaptureResult result;
    result.frameNumber = frameNumber;
    result.partialResult = 1;

    hidl_vec<CaptureResult> results = { result };
    mCallback->processCaptureResult(results);

    ALOGV("Delivered frame %u", frameNumber);
}

// ──────────────────────────────────────────────────────────────
// VirtualCameraDeviceSession
// ──────────────────────────────────────────────────────────────
VirtualCameraDeviceSession::VirtualCameraDeviceSession(
        const sp<ICameraDeviceCallback>& callback,
        std::shared_ptr<RtspDecoder> decoder,
        int width, int height, int fps,
        const std::string& format)
    : mCallback(callback), mDecoder(decoder),
      mWidth(width), mHeight(height), mFps(fps), mFormat(format), mClosed(false) {

    mRequestMetadataQueue = std::make_unique<RequestMetadataQueue>(1024 * 1024, false);
    mResultMetadataQueue  = std::make_unique<ResultMetadataQueue>(1024 * 1024, false);

    if (mDecoder) mDecoder->start();
    ALOGI("Session created %dx%d@%d", width, height, fps);
}

VirtualCameraDeviceSession::~VirtualCameraDeviceSession() {
    if (mDeliveryThread != nullptr) {
        mDeliveryThread->stop();
        mDeliveryThread->join();
    }
    if (mDecoder) mDecoder->stop();
}

Return<void> VirtualCameraDeviceSession::constructDefaultRequestSettings(
        RequestTemplate type, constructDefaultRequestSettings_cb _hidl_cb) {

    CameraMetadata meta;
    // Build a minimal default request settings
    uint8_t ctrlMode = ANDROID_CONTROL_MODE_AUTO;
    meta.update(ANDROID_CONTROL_MODE, &ctrlMode, 1);

    uint8_t afMode = ANDROID_CONTROL_AF_MODE_OFF;
    meta.update(ANDROID_CONTROL_AF_MODE, &afMode, 1);

    uint8_t aeMode = ANDROID_CONTROL_AE_MODE_ON;
    meta.update(ANDROID_CONTROL_AE_MODE, &aeMode, 1);

    int32_t fpsRange[] = { mFps, mFps };
    meta.update(ANDROID_CONTROL_AE_TARGET_FPS_RANGE, fpsRange, 2);

    uint8_t intent = (type == RequestTemplate::PREVIEW)
        ? ANDROID_CONTROL_CAPTURE_INTENT_PREVIEW
        : ANDROID_CONTROL_CAPTURE_INTENT_STILL_CAPTURE;
    meta.update(ANDROID_CONTROL_CAPTURE_INTENT, &intent, 1);

    _hidl_cb(Status::OK, meta);
    return Void();
}

Return<void> VirtualCameraDeviceSession::configureStreams(
        const StreamConfiguration& requestedConfig,
        configureStreams_cb _hidl_cb) {
    Mutex::Autolock lock(mLock);

    hidl_vec<HalStream> halStreams;
    halStreams.resize(requestedConfig.streams.size());

    for (size_t i = 0; i < requestedConfig.streams.size(); i++) {
        const Stream& s = requestedConfig.streams[i];
        HalStream& hs = halStreams[i];
        hs.id = s.id;
        hs.overrideFormat = s.format;
        hs.producerUsage = 0;
        hs.consumerUsage = 0;
        hs.maxBuffers = 4;
        ALOGI("Configured stream %d: %dx%d fmt=%d", s.id, s.width, s.height, (int)s.format);
    }

    // Start the frame delivery thread
    if (mDeliveryThread == nullptr) {
        mDeliveryThread = new FrameDeliveryThread(mCallback, mDecoder, mWidth, mHeight, mFps);
        mDeliveryThread->run("VirtCamDeliver");
    }

    _hidl_cb(Status::OK, halStreams);
    return Void();
}

Return<void> VirtualCameraDeviceSession::processCaptureRequest(
        const hidl_vec<CaptureRequest>& requests,
        const hidl_vec<BufferCache>& /*cachesToRemove*/,
        processCaptureRequest_cb _hidl_cb) {
    Mutex::Autolock lock(mLock);
    uint32_t numProcessed = 0;

    for (const auto& req : requests) {
        if (req.outputBuffers.size() > 0) {
            buffer_handle_t* buf = const_cast<buffer_handle_t*>(
                &req.outputBuffers[0].buffer.getNativeHandle());
            mDeliveryThread->setActiveRequest(
                req.frameNumber, buf,
                req.outputBuffers[0].streamId);
        }
        numProcessed++;
    }

    _hidl_cb(Status::OK, numProcessed);
    return Void();
}

Return<void> VirtualCameraDeviceSession::getCaptureRequestMetadataQueue(
        getCaptureRequestMetadataQueue_cb _hidl_cb) {
    _hidl_cb(*mRequestMetadataQueue->getDesc());
    return Void();
}

Return<void> VirtualCameraDeviceSession::getCaptureResultMetadataQueue(
        getCaptureResultMetadataQueue_cb _hidl_cb) {
    _hidl_cb(*mResultMetadataQueue->getDesc());
    return Void();
}

Return<void> VirtualCameraDeviceSession::flush(flush_cb _hidl_cb) {
    _hidl_cb(Status::OK);
    return Void();
}

Return<void> VirtualCameraDeviceSession::close() {
    Mutex::Autolock lock(mLock);
    if (!mClosed) {
        if (mDeliveryThread != nullptr) {
            mDeliveryThread->stop();
            mDeliveryThread->join();
            mDeliveryThread = nullptr;
        }
        if (mDecoder) mDecoder->stop();
        mClosed = true;
        ALOGI("Session closed");
    }
    return Void();
}

} // namespace implementation
} // namespace V3_2
} // namespace device
} // namespace camera
} // namespace hardware
} // namespace android
