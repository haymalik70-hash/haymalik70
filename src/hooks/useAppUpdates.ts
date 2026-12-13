import { useCallback, useEffect, useRef, useState } from 'react';
import { APP_VERSION, SYSTEM_RELEASES, type SystemReleaseNote } from '../data/releases.ts';

type SwApplyCallback = ((reloadPage?: boolean) => Promise<void>) | null;

let pendingSwApply: SwApplyCallback = null;
let swNeedsRefresh = false;
const swListeners = new Set<() => void>();

export function registerAppSwUpdateHandler(applyFn: (reloadPage?: boolean) => Promise<void>) {
  pendingSwApply = applyFn;
  swNeedsRefresh = true;
  for (const listener of swListeners) {
    listener();
  }
}

export interface ServerSystemVersionInfo {
  version: string;
  releaseDate: string;
  buildId: string;
  serverTime?: string;
  uptimeSeconds?: number;
  releases: SystemReleaseNote[];
}

export interface AppUpdatesController {
  currentVersion: string;
  releases: SystemReleaseNote[];
  latestServerInfo: ServerSystemVersionInfo | null;
  updateAvailable: boolean;
  checkingUpdates: boolean;
  lastCheckedAt: string | null;
  updateCheckStatus: 'idle' | 'up_to_date' | 'update_available' | 'error';
  checkForUpdates: (options?: {
    alsoRefreshConfig?: boolean;
  }) => Promise<{ available: boolean; info: ServerSystemVersionInfo | null }>;
  applyUpdateNow: () => Promise<void>;
  markRemoteUpdateAvailable: () => void;
}

export function useAppUpdates(onRefreshConfig?: () => Promise<void>): AppUpdatesController {
  const [swUpdateReady, setSwUpdateReady] = useState(() => swNeedsRefresh);
  const [serverBuildChanged, setServerBuildChanged] = useState(false);
  const [latestServerInfo, setLatestServerInfo] = useState<ServerSystemVersionInfo | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<
    'idle' | 'up_to_date' | 'update_available' | 'error'
  >('idle');
  const bootBuildIdRef = useRef<string | null>(null);
  const latestInfoRef = useRef<ServerSystemVersionInfo | null>(null);
  const serverBuildChangedRef = useRef(false);

  useEffect(() => {
    const syncSw = () => {
      setSwUpdateReady(swNeedsRefresh);
    };
    swListeners.add(syncSw);
    return () => {
      swListeners.delete(syncSw);
    };
  }, []);

  const checkForUpdates = useCallback(
    async (options?: { alsoRefreshConfig?: boolean }) => {
      setCheckingUpdates(true);
      try {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.getRegistration().catch(() => null);
          if (registration) {
            await registration.update().catch(() => {});
            if (registration.waiting) {
              swNeedsRefresh = true;
              setSwUpdateReady(true);
            }
          }
        }

        const res = await fetch('/api/system/version', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!res.ok) {
          throw new Error('تعذر فحص حالة التحديثات حالياً.');
        }
        const info = (await res.json()) as ServerSystemVersionInfo;
        latestInfoRef.current = info;
        setLatestServerInfo(info);
        setLastCheckedAt(new Date().toISOString());

        if (!bootBuildIdRef.current) {
          bootBuildIdRef.current = info.buildId;
        }

        const hasNewServerBuild =
          info.version !== APP_VERSION ||
          (Boolean(bootBuildIdRef.current) && info.buildId !== bootBuildIdRef.current);

        if (hasNewServerBuild) {
          serverBuildChangedRef.current = true;
          setServerBuildChanged(true);
        }

        if (options?.alsoRefreshConfig && onRefreshConfig) {
          await onRefreshConfig();
        }

        const available = swNeedsRefresh || hasNewServerBuild || serverBuildChangedRef.current;
        setUpdateCheckStatus(available ? 'update_available' : 'up_to_date');
        return { available, info };
      } catch {
        setUpdateCheckStatus('error');
        return {
          available: swNeedsRefresh || serverBuildChangedRef.current,
          info: latestInfoRef.current,
        };
      } finally {
        setCheckingUpdates(false);
      }
    },
    [onRefreshConfig]
  );

  useEffect(() => {
    void checkForUpdates();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    }, 5 * 60 * 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [checkForUpdates]);

  const applyUpdateNow = useCallback(async () => {
    if (pendingSwApply) {
      try {
        await pendingSwApply(true);
        return;
      } catch {
        // Fallback to standard reload below
      }
    }
    window.location.reload();
  }, []);

  const markRemoteUpdateAvailable = useCallback(() => {
    serverBuildChangedRef.current = true;
    setServerBuildChanged(true);
    setUpdateCheckStatus('update_available');
  }, []);

  const updateAvailable = swUpdateReady || serverBuildChanged;

  return {
    currentVersion: APP_VERSION,
    releases: latestServerInfo?.releases ?? SYSTEM_RELEASES,
    latestServerInfo,
    updateAvailable,
    checkingUpdates,
    lastCheckedAt,
    updateCheckStatus,
    checkForUpdates,
    applyUpdateNow,
    markRemoteUpdateAvailable,
  };
}
