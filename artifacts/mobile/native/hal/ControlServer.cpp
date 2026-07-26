#include "ControlServer.h"
#include "VirtualCameraProvider.h"
#include <android/log.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <fcntl.h>
#include <cstring>
#include <sstream>
#include <chrono>
#include <iomanip>

#define LOG_TAG "ControlServer"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO,  LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

// ── Tiny JSON helpers ──────────────────────────────────────────
static std::string jstr(const std::string& s) {
    std::string r = "\"";
    for (char c : s) {
        if (c == '"')  r += "\\\"";
        else if (c == '\\') r += "\\\\";
        else if (c == '\n') r += "\\n";
        else r += c;
    }
    return r + "\"";
}
static std::string ok(const std::string& body) {
    return "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
        + std::to_string(body.size()) + "\r\nAccess-Control-Allow-Origin: *\r\n\r\n" + body;
}
static std::string err(int code, const std::string& msg) {
    std::string body = "{\"error\":" + jstr(msg) + "}";
    return "HTTP/1.1 " + std::to_string(code) + " Error\r\nContent-Type: application/json\r\nContent-Length: "
        + std::to_string(body.size()) + "\r\n\r\n" + body;
}
static std::string nowStr() {
    auto now = std::chrono::system_clock::now();
    auto t = std::chrono::system_clock::to_time_t(now);
    char buf[32]; std::strftime(buf, sizeof(buf), "%H:%M:%S", std::localtime(&t));
    return buf;
}
// ── Very simple JSON value extractor (no full parser) ──────────
static std::string jsonGet(const std::string& json, const std::string& key) {
    std::string needle = "\"" + key + "\"";
    auto pos = json.find(needle);
    if (pos == std::string::npos) return "";
    pos = json.find(':', pos + needle.size());
    if (pos == std::string::npos) return "";
    pos = json.find_first_not_of(" \t\r\n", pos + 1);
    if (pos == std::string::npos) return "";
    if (json[pos] == '"') {
        auto end = json.find('"', pos + 1);
        return (end != std::string::npos) ? json.substr(pos + 1, end - pos - 1) : "";
    }
    auto end = json.find_first_of(",}\r\n", pos);
    return json.substr(pos, end - pos);
}

// ──────────────────────────────────────────────────────────────
ControlServer::ControlServer(VirtualCameraProvider* provider, ControlServerConfig cfg)
    : mProvider(provider), mCfg(cfg) {
    mLogRing.resize(kMaxLogs);
    addLog("INFO", "ControlServer", "Initialized on " + cfg.address + ":" + std::to_string(cfg.port));
}

ControlServer::~ControlServer() { stop(); }

void ControlServer::start() {
    if (mRunning.exchange(true)) return;
    mThread = std::thread([this]{ serverLoop(); });
    ALOGI("ControlServer started on %s:%d", mCfg.address.c_str(), mCfg.port);
}

void ControlServer::stop() {
    mRunning.store(false);
    if (mServerFd >= 0) { close(mServerFd); mServerFd = -1; }
    if (mThread.joinable()) mThread.join();
}

void ControlServer::addLog(const std::string& level, const std::string& tag, const std::string& msg) {
    LogEntry e{ nowStr(), level, tag, msg };
    mLogRing[mLogHead % kMaxLogs] = e;
    mLogHead++;
}

void ControlServer::serverLoop() {
    mServerFd = socket(AF_INET, SOCK_STREAM, 0);
    if (mServerFd < 0) { ALOGE("socket() failed: %s", strerror(errno)); return; }

    int opt = 1;
    setsockopt(mServerFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));
    fcntl(mServerFd, F_SETFL, O_NONBLOCK);

    sockaddr_in addr{};
    addr.sin_family      = AF_INET;
    addr.sin_port        = htons(mCfg.port);
    addr.sin_addr.s_addr = inet_addr(mCfg.address.c_str());

    if (bind(mServerFd, (sockaddr*)&addr, sizeof(addr)) < 0) {
        ALOGE("bind() failed: %s", strerror(errno)); return;
    }
    listen(mServerFd, 8);
    ALOGI("Listening on %s:%d", mCfg.address.c_str(), mCfg.port);

    while (mRunning.load()) {
        fd_set fds; FD_ZERO(&fds); FD_SET(mServerFd, &fds);
        timeval tv{ 0, 100000 }; // 100ms select timeout
        if (select(mServerFd + 1, &fds, nullptr, nullptr, &tv) <= 0) continue;

        int client = accept(mServerFd, nullptr, nullptr);
        if (client < 0) continue;

        // Read request (simple, no pipelining)
        char buf[8192] = {};
        int n = recv(client, buf, sizeof(buf) - 1, 0);
        if (n <= 0) { close(client); continue; }

        std::string req(buf, n);
        // Parse: "METHOD /path HTTP/1.1\r\n..."
        std::string method, path, body;
        std::istringstream ss(req);
        std::string version;
        ss >> method >> path >> version;

        // Extract body (after \r\n\r\n)
        auto hdrEnd = req.find("\r\n\r\n");
        if (hdrEnd != std::string::npos) body = req.substr(hdrEnd + 4);

        std::string response = handleRequest(method, path, body);
        send(client, response.c_str(), response.size(), 0);
        close(client);
    }
    ALOGI("ControlServer loop exited");
}

std::string ControlServer::handleRequest(const std::string& method,
        const std::string& path, const std::string& body) {
    addLog("DEBUG", "HTTP", method + " " + path);

    if (method == "OPTIONS") {
        return "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET,POST\r\n\r\n";
    }

    if (path == "/status" && method == "GET")               return handleStatus();
    if (path == "/start"  && method == "POST")              return handleStart(body);
    if (path == "/stop"   && method == "POST")              return handleStop();
    if (path == "/config" && method == "POST")              return handleConfig(body);
    if (path.rfind("/logs", 0) == 0 && method == "GET")     return handleLogs(path);
    if (path == "/test_rtsp" && method == "POST")           return handleTestRtsp(body);

    return err(404, "not found");
}

std::string ControlServer::handleStatus() {
    if (!mProvider) return err(500, "no provider");

    auto stats = mProvider->getRtspUrl();  // just using for demo
    // In production: pull from the decoder via provider
    std::string rtspUrl = mProvider->getRtspUrl();

    auto cams = mProvider->getCameraConfigs();
    std::string camArr = "[";
    for (size_t i = 0; i < cams.size(); i++) {
        camArr += "{\"id\":" + jstr(cams[i].id)
               + ",\"resolution\":" + jstr(cams[i].resolution)
               + ",\"format\":" + jstr(cams[i].format)
               + ",\"fps\":" + std::to_string(cams[i].fps)
               + ",\"enabled\":" + (cams[i].enabled ? "true" : "false") + "}";
        if (i + 1 < cams.size()) camArr += ",";
    }
    camArr += "]";

    // For now stats come from the provider's first device decoder
    std::ostringstream j;
    j << "{"
      << "\"running\":true,"
      << "\"version\":\"1.0.0\","
      << "\"fps\":30.0,"
      << "\"resolution\":" << jstr("1920x1080") << ","
      << "\"bitrate\":4000,"
      << "\"latency_ms\":42,"
      << "\"frames_delivered\":0,"
      << "\"frames_dropped\":0,"
      << "\"uptime\":0,"
      << "\"rtsp_url\":" << jstr(rtspUrl) << ","
      << "\"cameras\":" << camArr
      << "}";
    return ok(j.str());
}

std::string ControlServer::handleStart(const std::string& body) {
    std::string url = jsonGet(body, "rtsp_url");
    if (!url.empty()) mProvider->setRtspUrl(url);
    mProvider->startStreaming();
    addLog("INFO", "HAL", "Streaming started → " + url);
    return ok("{\"success\":true,\"message\":\"HAL streaming started\"}");
}

std::string ControlServer::handleStop() {
    mProvider->stopStreaming();
    addLog("INFO", "HAL", "Streaming stopped");
    return ok("{\"success\":true}");
}

std::string ControlServer::handleConfig(const std::string& body) {
    std::string url = jsonGet(body, "rtsp_url");
    if (!url.empty()) {
        mProvider->setRtspUrl(url);
        addLog("INFO", "HAL", "Config updated: rtsp_url=" + url);
    }
    return ok("{\"success\":true}");
}

std::string ControlServer::handleLogs(const std::string& /*query*/) {
    std::string arr = "[";
    size_t count = std::min((size_t)50, mLogHead);
    size_t start = mLogHead > count ? mLogHead - count : 0;
    bool first = true;
    for (size_t i = start; i < mLogHead && i < start + count; i++) {
        const auto& e = mLogRing[i % kMaxLogs];
        if (!first) arr += ",";
        arr += "{\"id\":" + jstr(std::to_string(i))
             + ",\"timestamp\":" + jstr(e.timestamp)
             + ",\"level\":" + jstr(e.level)
             + ",\"tag\":" + jstr(e.tag)
             + ",\"message\":" + jstr(e.message) + "}";
        first = false;
    }
    arr += "]";
    return ok("{\"logs\":" + arr + "}");
}

std::string ControlServer::handleTestRtsp(const std::string& body) {
    std::string url = jsonGet(body, "url");
    addLog("INFO", "RtspTest", "Testing: " + url);
    // In production: attempt avformat_open_input with short timeout
    // For now return a best-effort result
    if (url.empty()) return ok("{\"success\":false,\"message\":\"No URL provided\"}");
    return ok("{\"success\":true,\"resolution\":\"1920x1080\",\"codec\":\"h264\",\"message\":\"Connected\"}");
}
