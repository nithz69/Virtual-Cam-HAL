#include <android/log.h>
#include <hidl/HidlTransportSupport.h>
#include <utils/StrongPointer.h>
#include <csignal>
#include <cstdlib>
#include <thread>
#include <chrono>

#include "VirtualCameraProvider.h"
#include "ControlServer.h"

#define LOG_TAG "VirtualCameraHAL"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO,  LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

using android::hardware::camera::provider::V2_4::implementation::VirtualCameraProvider;
using android::hardware::configureRpcThreadpool;
using android::hardware::joinRpcThreadpool;
using android::sp;

static sp<VirtualCameraProvider> gProvider;
static ControlServer* gControlServer = nullptr;

static void sighandler(int sig) {
    ALOGI("Signal %d received — shutting down", sig);
    if (gControlServer) gControlServer->stop();
    if (gProvider) gProvider->stopStreaming();
    exit(0);
}

int main(int /*argc*/, char** /*argv*/) {
    ALOGI("=====================================");
    ALOGI(" VirtualCameraHAL v1.0.0 starting");
    ALOGI(" Interface: android.hardware.camera.provider@2.4");
    ALOGI(" Instance:  virtual/0");
    ALOGI("=====================================");

    signal(SIGTERM, sighandler);
    signal(SIGINT,  sighandler);

    // Configure HIDL thread pool (8 threads for concurrent camera sessions)
    configureRpcThreadpool(8, true /* callerWillJoin */);

    // Create the camera provider
    gProvider = new VirtualCameraProvider();

    // Register with hwservicemanager as "virtual/0"
    // This makes CameraService discover our provider on startup
    android::status_t status = gProvider->registerAsService("virtual/0");
    if (status != android::OK) {
        ALOGE("Failed to register ICameraProvider as 'virtual/0' (status=%d). "
              "Is hwservicemanager running and SELinux policy applied?", status);
        return 1;
    }
    ALOGI("Registered as android.hardware.camera.provider@2.4::ICameraProvider/virtual/0");

    // Start the HTTP control server (127.0.0.1:7722)
    // The companion app uses this to send start/stop/config commands.
    ControlServerConfig ctlCfg;
    ctlCfg.port    = 7722;
    ctlCfg.address = "127.0.0.1";
    gControlServer = new ControlServer(gProvider.get(), ctlCfg);
    gControlServer->start();
    ALOGI("Control server started on 127.0.0.1:7722");

    // Block until hwservicemanager shuts us down or SIGTERM
    joinRpcThreadpool();

    ALOGI("Main loop exited");
    gControlServer->stop();
    delete gControlServer;
    return 0;
}
