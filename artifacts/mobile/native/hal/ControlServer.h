#pragma once

#include <string>
#include <functional>
#include <thread>
#include <atomic>
#include <vector>

// Lightweight HTTP control server (mongoose-based)
// Listens on 127.0.0.1:7722 and exposes the HAL control REST API.

class VirtualCameraProvider;  // forward decl

struct ControlServerConfig {
    uint16_t    port    = 7722;
    std::string address = "127.0.0.1";
};

class ControlServer {
public:
    explicit ControlServer(VirtualCameraProvider* provider, ControlServerConfig cfg = {});
    ~ControlServer();

    void start();
    void stop();

private:
    void serverLoop();
    std::string handleRequest(const std::string& method, const std::string& path,
                              const std::string& body);

    // Route handlers — return JSON strings
    std::string handleStatus();
    std::string handleStart(const std::string& body);
    std::string handleStop();
    std::string handleConfig(const std::string& body);
    std::string handleLogs(const std::string& query);
    std::string handleTestRtsp(const std::string& body);

    VirtualCameraProvider* mProvider;
    ControlServerConfig    mCfg;
    std::thread            mThread;
    std::atomic<bool>      mRunning{false};
    int                    mServerFd = -1;

    // Simple log ring buffer for /logs endpoint
    struct LogEntry {
        std::string timestamp;
        std::string level;
        std::string tag;
        std::string message;
    };
    std::vector<LogEntry> mLogRing;
    size_t                mLogHead = 0;
    static constexpr size_t kMaxLogs = 500;

    void addLog(const std::string& level, const std::string& tag, const std::string& msg);
};
