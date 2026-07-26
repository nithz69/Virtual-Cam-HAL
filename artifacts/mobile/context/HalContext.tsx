import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const HAL_URL = 'http://127.0.0.1:7722';
const POLL_MS = 2000;

export type ServiceStatus = 'stopped' | 'starting' | 'running' | 'error' | 'unreachable';
export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  tag: string;
  message: string;
}

export interface VirtualCamera {
  id: string;
  resolution: string;
  format: string;
  fps: number;
  enabled: boolean;
}

export interface HalStats {
  fps: number;
  resolution: string;
  bitrate: number;
  latencyMs: number;
  framesDelivered: number;
  framesDropped: number;
  uptime: number;
}

export interface StreamSource {
  type: 'rtsp' | 'obs_rtmp';
  url: string;
  label: string;
}

const DEFAULT_CAMERAS: VirtualCamera[] = [
  { id: 'virtual/0', resolution: '1920x1080', format: 'YUV_420_888', fps: 30, enabled: true },
];

const DEFAULT_STATS: HalStats = {
  fps: 0,
  resolution: '—',
  bitrate: 0,
  latencyMs: 0,
  framesDelivered: 0,
  framesDropped: 0,
  uptime: 0,
};

interface HalContextValue {
  status: ServiceStatus;
  rtspUrl: string;
  setRtspUrl: (url: string) => void;
  cameras: VirtualCamera[];
  setCameras: (cameras: VirtualCamera[]) => void;
  stats: HalStats;
  logs: LogEntry[];
  clearLogs: () => void;
  startHal: () => Promise<void>;
  stopHal: () => Promise<void>;
  applyConfig: () => Promise<void>;
  testConnection: () => Promise<boolean>;
  halVersion: string;
  lastError: string | null;
}

const HalContext = createContext<HalContextValue | null>(null);

function makeFakeLog(level: LogLevel, tag: string, message: string): LogEntry {
  return {
    id: Date.now().toString() + Math.random().toString(36).substr(2, 6),
    timestamp: new Date().toISOString().slice(11, 23),
    level,
    tag,
    message,
  };
}

export function HalProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ServiceStatus>('unreachable');
  const [rtspUrl, setRtspUrlState] = useState<string>('rtsp://192.168.1.100:8554/live');
  const [cameras, setCamerasState] = useState<VirtualCamera[]>(DEFAULT_CAMERAS);
  const [stats, setStats] = useState<HalStats>(DEFAULT_STATS);
  const [logs, setLogs] = useState<LogEntry[]>([
    makeFakeLog('INFO', 'HalContext', 'App started — HAL service not yet detected'),
    makeFakeLog('INFO', 'HalContext', 'Install Magisk module and reboot to activate HAL'),
  ]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [halVersion, setHalVersion] = useState<string>('1.0.0');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const addLog = useCallback((level: LogLevel, tag: string, message: string) => {
    setLogs(prev => [makeFakeLog(level, tag, message), ...prev].slice(0, 500));
  }, []);

  const clearLogs = useCallback(() => setLogs([]), []);

  // Persist settings
  useEffect(() => {
    AsyncStorage.multiGet(['hal_rtsp_url', 'hal_cameras']).then(pairs => {
      const urlVal = pairs[0][1];
      const camVal = pairs[1][1];
      if (urlVal) setRtspUrlState(urlVal);
      if (camVal) {
        try { setCamerasState(JSON.parse(camVal)); } catch {}
      }
    });
  }, []);

  const setRtspUrl = useCallback((url: string) => {
    setRtspUrlState(url);
    AsyncStorage.setItem('hal_rtsp_url', url);
  }, []);

  const setCameras = useCallback((cams: VirtualCamera[]) => {
    setCamerasState(cams);
    AsyncStorage.setItem('hal_cameras', JSON.stringify(cams));
  }, []);

  const pollStatus = useCallback(async () => {
    try {
      const resp = await fetch(`${HAL_URL}/status`, { signal: AbortSignal.timeout(1500) });
      if (resp.ok) {
        const data = await resp.json() as {
          running: boolean;
          fps: number;
          resolution: string;
          bitrate: number;
          latency_ms: number;
          frames_delivered: number;
          frames_dropped: number;
          uptime: number;
          rtsp_url: string;
          version: string;
        };
        setStatus(data.running ? 'running' : 'stopped');
        setStats({
          fps: data.fps ?? 0,
          resolution: data.resolution ?? '—',
          bitrate: data.bitrate ?? 0,
          latencyMs: data.latency_ms ?? 0,
          framesDelivered: data.frames_delivered ?? 0,
          framesDropped: data.frames_dropped ?? 0,
          uptime: data.uptime ?? 0,
        });
        if (data.version) setHalVersion(data.version);
        setLastError(null);
      } else {
        setStatus('error');
      }
    } catch {
      setStatus('unreachable');
    }
  }, []);

  useEffect(() => {
    pollStatus();
    pollRef.current = setInterval(pollStatus, POLL_MS);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [pollStatus]);

  // Poll logs when running
  useEffect(() => {
    if (status !== 'running') return;
    const id = setInterval(async () => {
      try {
        const resp = await fetch(`${HAL_URL}/logs?since=last&limit=50`, { signal: AbortSignal.timeout(1000) });
        if (resp.ok) {
          const data = await resp.json() as { logs: LogEntry[] };
          if (data.logs?.length) {
            setLogs(prev => [...data.logs, ...prev].slice(0, 500));
          }
        }
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  const startHal = useCallback(async () => {
    setStatus('starting');
    addLog('INFO', 'HalContext', 'Sending start command to HAL service…');
    try {
      const resp = await fetch(`${HAL_URL}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rtsp_url: rtspUrl, cameras }),
        signal: AbortSignal.timeout(3000),
      });
      if (resp.ok) {
        addLog('INFO', 'HalContext', 'HAL service started successfully');
        setStatus('running');
      } else {
        const err = await resp.text();
        addLog('ERROR', 'HalContext', `Start failed: ${err}`);
        setStatus('error');
        setLastError(err);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'unreachable';
      addLog('ERROR', 'HalContext', `Cannot reach HAL control server: ${msg}`);
      setStatus('unreachable');
      setLastError(msg);
    }
  }, [rtspUrl, cameras, addLog]);

  const stopHal = useCallback(async () => {
    addLog('INFO', 'HalContext', 'Sending stop command…');
    try {
      await fetch(`${HAL_URL}/stop`, { method: 'POST', signal: AbortSignal.timeout(3000) });
      setStatus('stopped');
      setStats(DEFAULT_STATS);
      addLog('INFO', 'HalContext', 'HAL service stopped');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'unknown';
      addLog('WARN', 'HalContext', `Stop command failed (${msg}) — service may still be running`);
    }
  }, [addLog]);

  const applyConfig = useCallback(async () => {
    addLog('INFO', 'HalContext', `Applying config: ${rtspUrl}`);
    try {
      const resp = await fetch(`${HAL_URL}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rtsp_url: rtspUrl, cameras }),
        signal: AbortSignal.timeout(3000),
      });
      if (resp.ok) {
        addLog('INFO', 'HalContext', 'Config applied — HAL reloading stream');
      } else {
        addLog('WARN', 'HalContext', 'Config sent but HAL returned an error');
      }
    } catch {
      addLog('WARN', 'HalContext', 'HAL unreachable — config saved locally, will apply on next start');
    }
  }, [rtspUrl, cameras, addLog]);

  const testConnection = useCallback(async (): Promise<boolean> => {
    addLog('INFO', 'RtspTest', `Testing RTSP connection: ${rtspUrl}`);
    try {
      const resp = await fetch(`${HAL_URL}/test_rtsp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rtspUrl }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const data = await resp.json() as { success: boolean; resolution?: string; codec?: string; message?: string };
        if (data.success) {
          addLog('INFO', 'RtspTest', `✓ Connected — ${data.resolution ?? '?'} @ ${data.codec ?? '?'}`);
          return true;
        }
        addLog('WARN', 'RtspTest', data.message ?? 'Connection failed');
        return false;
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'unreachable';
      addLog('ERROR', 'RtspTest', `Test failed: ${msg}`);
    }
    return false;
  }, [rtspUrl, addLog]);

  return (
    <HalContext.Provider value={{
      status, rtspUrl, setRtspUrl, cameras, setCameras,
      stats, logs, clearLogs, startHal, stopHal, applyConfig,
      testConnection, halVersion, lastError,
    }}>
      {children}
    </HalContext.Provider>
  );
}

export function useHal() {
  const ctx = useContext(HalContext);
  if (!ctx) throw new Error('useHal must be used within HalProvider');
  return ctx;
}
