#pragma once

#include <string>
#include <vector>
#include <thread>
#include <mutex>
#include <condition_variable>
#include <queue>
#include <atomic>
#include <cstdint>

// Forward declarations for FFmpeg types (avoid including headers in .h)
struct AVFormatContext;
struct AVCodecContext;
struct AVFrame;
struct AVPacket;
struct SwsContext;

class RtspDecoder {
public:
    struct Frame {
        uint8_t* data = nullptr;
        size_t   size = 0;
        int64_t  pts  = 0;
        int      width = 0;
        int      height = 0;
    };

    struct Stats {
        double  fps         = 0.0;
        int64_t latencyMs   = 0;
        int64_t bitrate     = 0;       // bits/sec
        uint64_t delivered  = 0;
        uint64_t dropped    = 0;
        bool     connected  = false;
        int      width      = 0;
        int      height     = 0;
        std::string codecName;
    };

    explicit RtspDecoder(const std::string& url, int width, int height, int fps);
    ~RtspDecoder();

    void start();
    void stop();
    void setUrl(const std::string& url);

    // Returns the most recent decoded frame (copy). Non-blocking.
    Frame nextFrame();

    Stats getStats() const;

private:
    void decodeLoop();
    bool openStream();
    void closeStream();
    void convertAndEnqueue(AVFrame* frame);

    mutable std::mutex mLock;
    std::string        mUrl;
    int                mTargetWidth;
    int                mTargetHeight;
    int                mTargetFps;
    std::atomic<bool>  mRunning{false};
    std::thread        mThread;

    // FFmpeg state
    AVFormatContext*   mFmtCtx   = nullptr;
    AVCodecContext*    mCodecCtx = nullptr;
    SwsContext*        mSwsCtx   = nullptr;
    AVFrame*           mFrame    = nullptr;
    AVFrame*           mFrameYuv = nullptr;
    AVPacket*          mPacket   = nullptr;
    int                mVideoStream = -1;

    // Frame ring buffer (latest frame only — no queue; camera HAL is pull-model)
    std::vector<uint8_t>    mFrameBuffer;
    std::mutex              mFrameLock;
    std::condition_variable mFrameCv;
    bool                    mHasFrame = false;
    Frame                   mLatestFrame;

    // Stats
    mutable std::mutex mStatsLock;
    Stats              mStats;
    uint64_t           mFrameCount = 0;
    int64_t            mLastPts    = 0;
    std::chrono::steady_clock::time_point mStartTime;
};
