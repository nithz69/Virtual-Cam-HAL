#include "RtspDecoder.h"
#include <android/log.h>
#include <chrono>
#include <cstring>

extern "C" {
#include <libavformat/avformat.h>
#include <libavcodec/avcodec.h>
#include <libavutil/imgutils.h>
#include <libavutil/time.h>
#include <libswscale/swscale.h>
}

#define LOG_TAG "RtspDecoder"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO,  LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)
#define ALOGV(...) __android_log_print(ANDROID_LOG_VERBOSE, LOG_TAG, __VA_ARGS__)

RtspDecoder::RtspDecoder(const std::string& url, int width, int height, int fps)
    : mUrl(url), mTargetWidth(width), mTargetHeight(height), mTargetFps(fps) {
    // Initialize FFmpeg (no-op in FFmpeg 4.x+)
    avformat_network_init();
    ALOGI("RtspDecoder created: %s -> %dx%d@%d", url.c_str(), width, height, fps);
}

RtspDecoder::~RtspDecoder() {
    stop();
    avformat_network_deinit();
}

void RtspDecoder::start() {
    if (mRunning.exchange(true)) return;
    mStartTime = std::chrono::steady_clock::now();
    mThread = std::thread([this]{ decodeLoop(); });
    ALOGI("Decoder thread started");
}

void RtspDecoder::stop() {
    mRunning.store(false);
    mFrameCv.notify_all();
    if (mThread.joinable()) mThread.join();
    closeStream();
    ALOGI("Decoder stopped");
}

void RtspDecoder::setUrl(const std::string& url) {
    std::lock_guard<std::mutex> lock(mLock);
    mUrl = url;
    // Signal thread to reconnect
    mRunning.store(false);
    mFrameCv.notify_all();
    if (mThread.joinable()) mThread.join();
    mRunning.store(true);
    mThread = std::thread([this]{ decodeLoop(); });
    ALOGI("URL updated, reconnecting: %s", url.c_str());
}

bool RtspDecoder::openStream() {
    std::string url;
    {
        std::lock_guard<std::mutex> lock(mLock);
        url = mUrl;
    }

    mFmtCtx = avformat_alloc_context();
    if (!mFmtCtx) { ALOGE("avformat_alloc_context failed"); return false; }

    // RTSP options: TCP transport, low latency
    AVDictionary* opts = nullptr;
    av_dict_set(&opts, "rtsp_transport", "tcp", 0);
    av_dict_set(&opts, "stimeout", "5000000", 0);    // 5 sec socket timeout
    av_dict_set(&opts, "reconnect", "1", 0);
    av_dict_set(&opts, "reconnect_at_eof", "1", 0);
    av_dict_set(&opts, "reconnect_streamed", "1", 0);
    av_dict_set(&opts, "fflags", "nobuffer+fastseek", 0);
    av_dict_set(&opts, "flags", "low_delay", 0);
    av_dict_set(&opts, "analyzeduration", "500000", 0);  // 0.5 sec
    av_dict_set(&opts, "probesize", "500000", 0);

    int ret = avformat_open_input(&mFmtCtx, url.c_str(), nullptr, &opts);
    av_dict_free(&opts);
    if (ret < 0) {
        char err[256]; av_strerror(ret, err, sizeof(err));
        ALOGE("avformat_open_input failed: %s — %s", url.c_str(), err);
        avformat_free_context(mFmtCtx); mFmtCtx = nullptr;
        return false;
    }

    ret = avformat_find_stream_info(mFmtCtx, nullptr);
    if (ret < 0) {
        ALOGE("avformat_find_stream_info failed"); closeStream(); return false;
    }

    // Find video stream
    mVideoStream = -1;
    for (unsigned i = 0; i < mFmtCtx->nb_streams; i++) {
        if (mFmtCtx->streams[i]->codecpar->codec_type == AVMEDIA_TYPE_VIDEO) {
            mVideoStream = (int)i; break;
        }
    }
    if (mVideoStream < 0) {
        ALOGE("No video stream found"); closeStream(); return false;
    }

    AVCodecParameters* par = mFmtCtx->streams[mVideoStream]->codecpar;
    const AVCodec* codec = avcodec_find_decoder(par->codec_id);
    if (!codec) { ALOGE("Codec not found"); closeStream(); return false; }

    mCodecCtx = avcodec_alloc_context3(codec);
    avcodec_parameters_to_context(mCodecCtx, par);
    mCodecCtx->thread_count = 2;
    mCodecCtx->flags |= AV_CODEC_FLAG_LOW_DELAY;

    ret = avcodec_open2(mCodecCtx, codec, nullptr);
    if (ret < 0) { ALOGE("avcodec_open2 failed"); closeStream(); return false; }

    // Allocate frames
    mFrame    = av_frame_alloc();
    mFrameYuv = av_frame_alloc();
    int yuvBufSize = av_image_get_buffer_size(AV_PIX_FMT_YUV420P, mTargetWidth, mTargetHeight, 1);
    mFrameBuffer.resize(yuvBufSize);
    av_image_fill_arrays(mFrameYuv->data, mFrameYuv->linesize,
        mFrameBuffer.data(), AV_PIX_FMT_YUV420P, mTargetWidth, mTargetHeight, 1);
    mFrameYuv->width  = mTargetWidth;
    mFrameYuv->height = mTargetHeight;
    mFrameYuv->format = AV_PIX_FMT_YUV420P;

    // SWS context for color/resize conversion
    mSwsCtx = sws_getContext(
        mCodecCtx->width, mCodecCtx->height, mCodecCtx->pix_fmt,
        mTargetWidth, mTargetHeight, AV_PIX_FMT_YUV420P,
        SWS_BILINEAR, nullptr, nullptr, nullptr);
    if (!mSwsCtx) { ALOGE("sws_getContext failed"); closeStream(); return false; }

    mPacket = av_packet_alloc();

    {
        std::lock_guard<std::mutex> sl(mStatsLock);
        mStats.connected  = true;
        mStats.width      = mCodecCtx->width;
        mStats.height     = mCodecCtx->height;
        mStats.codecName  = codec->name;
    }

    ALOGI("Stream opened: %s %dx%d codec=%s", url.c_str(),
          mCodecCtx->width, mCodecCtx->height, codec->name);
    return true;
}

void RtspDecoder::closeStream() {
    if (mSwsCtx)   { sws_freeContext(mSwsCtx);  mSwsCtx   = nullptr; }
    if (mFrame)    { av_frame_free(&mFrame);     mFrame    = nullptr; }
    if (mFrameYuv) { av_frame_free(&mFrameYuv);  mFrameYuv = nullptr; }
    if (mPacket)   { av_packet_free(&mPacket);   mPacket   = nullptr; }
    if (mCodecCtx) { avcodec_free_context(&mCodecCtx); mCodecCtx = nullptr; }
    if (mFmtCtx)   { avformat_close_input(&mFmtCtx); }
    mVideoStream = -1;
    std::lock_guard<std::mutex> sl(mStatsLock);
    mStats.connected = false;
}

void RtspDecoder::decodeLoop() {
    ALOGI("Decode loop starting");
    while (mRunning.load()) {
        if (!openStream()) {
            ALOGE("Failed to open stream, retrying in 2s");
            for (int i = 0; i < 20 && mRunning.load(); i++) {
                std::this_thread::sleep_for(std::chrono::milliseconds(100));
            }
            continue;
        }

        while (mRunning.load()) {
            int ret = av_read_frame(mFmtCtx, mPacket);
            if (ret < 0) {
                char err[256]; av_strerror(ret, err, sizeof(err));
                ALOGE("av_read_frame: %s — reconnecting", err);
                break;
            }
            if (mPacket->stream_index != mVideoStream) {
                av_packet_unref(mPacket); continue;
            }

            ret = avcodec_send_packet(mCodecCtx, mPacket);
            av_packet_unref(mPacket);
            if (ret < 0) continue;

            while (avcodec_receive_frame(mCodecCtx, mFrame) == 0) {
                convertAndEnqueue(mFrame);
                av_frame_unref(mFrame);
            }
        }
        closeStream();
    }
    ALOGI("Decode loop exited");
}

void RtspDecoder::convertAndEnqueue(AVFrame* frame) {
    if (!mSwsCtx || !mFrameYuv) return;

    auto t0 = std::chrono::steady_clock::now();

    sws_scale(mSwsCtx,
        frame->data, frame->linesize, 0, frame->height,
        mFrameYuv->data, mFrameYuv->linesize);

    auto t1 = std::chrono::steady_clock::now();

    std::lock_guard<std::mutex> fl(mFrameLock);
    mLatestFrame.data   = mFrameYuv->data[0];
    mLatestFrame.size   = (size_t)(mTargetWidth * mTargetHeight * 3 / 2);
    mLatestFrame.pts    = frame->pts;
    mLatestFrame.width  = mTargetWidth;
    mLatestFrame.height = mTargetHeight;
    mHasFrame = true;
    mFrameCv.notify_one();

    // Update stats
    mFrameCount++;
    auto now = std::chrono::steady_clock::now();
    double elapsed = std::chrono::duration<double>(now - mStartTime).count();
    int64_t latency = std::chrono::duration_cast<std::chrono::milliseconds>(t1 - t0).count();

    std::lock_guard<std::mutex> sl(mStatsLock);
    mStats.fps       = elapsed > 0 ? (double)mFrameCount / elapsed : 0.0;
    mStats.latencyMs = latency;
    mStats.delivered = mFrameCount;
    ALOGV("Frame %lu pts=%lld fps=%.1f", (unsigned long)mFrameCount,
          (long long)frame->pts, mStats.fps);
}

RtspDecoder::Frame RtspDecoder::nextFrame() {
    std::unique_lock<std::mutex> fl(mFrameLock);
    if (!mHasFrame) return {};
    return mLatestFrame;  // Shallow copy — caller must not free data
}

RtspDecoder::Stats RtspDecoder::getStats() const {
    std::lock_guard<std::mutex> sl(mStatsLock);
    return mStats;
}
