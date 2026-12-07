"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, type SettingsResponse, type SystemResponse } from "@/lib/client/api";
import type { DeviceStatus } from "@/lib/domain/types";
import type { CoopSettings } from "@/lib/settings/schema";
import { usePolling, type PollState } from "@/hooks/use-polling";
import { useNow } from "@/hooks/use-now";

interface CoopDataValue {
  snapshot: PollState<SystemResponse>;
  /** Data is older than expected (missed refreshes or the last refresh failed). */
  stale: boolean;
  devices: DeviceStatus[];
  deviceById: Map<string, DeviceStatus>;
  settingsResponse: SettingsResponse | undefined;
  settings: CoopSettings | undefined;
  settingsError: Error | null;
  saveSettings: (next: CoopSettings) => Promise<SettingsResponse>;
  resetSettings: () => Promise<SettingsResponse>;
  intervals: { statusMs: number; eventsMs: number; frameMs: number };
  timeZone: string;
}

const CoopDataContext = createContext<CoopDataValue | null>(null);

export function CoopDataProvider({ children }: { children: ReactNode }) {
  const settingsPoll = usePolling("settings", (signal) => api.settings(signal), 5 * 60_000);
  const [saved, setSaved] = useState<{ at: number; value: SettingsResponse } | null>(null);

  const settingsResponse =
    saved && saved.at > (settingsPoll.lastSuccessAt ?? 0) ? saved.value : settingsPoll.data;
  const settings = settingsResponse?.settings;

  const intervals = useMemo(
    () => ({
      statusMs: (settings?.refresh.statusSeconds ?? 15) * 1000,
      eventsMs: (settings?.refresh.eventsSeconds ?? 60) * 1000,
      frameMs: (settings?.refresh.cameraFrameSeconds ?? 10) * 1000,
    }),
    [settings],
  );

  const snapshot = usePolling("system", (signal) => api.system(signal), intervals.statusMs);
  const { refresh: refreshSnapshot } = snapshot;

  const saveSettings = useCallback(
    async (next: CoopSettings) => {
      const res = await api.saveSettings(next);
      setSaved({ at: Date.now(), value: res });
      refreshSnapshot();
      return res;
    },
    [refreshSnapshot],
  );

  const resetSettings = useCallback(async () => {
    const res = await api.resetSettings();
    setSaved({ at: Date.now(), value: res });
    refreshSnapshot();
    return res;
  }, [refreshSnapshot]);

  const now = useNow();
  const stale = Boolean(
    snapshot.data &&
      (snapshot.error ||
        (now !== null &&
          snapshot.lastSuccessAt !== null &&
          now - snapshot.lastSuccessAt > Math.max(3 * intervals.statusMs, 30_000))),
  );

  const devices = useMemo(() => snapshot.data?.devices ?? [], [snapshot.data]);
  const deviceById = useMemo(() => new Map(devices.map((d) => [d.device.id, d])), [devices]);

  const value: CoopDataValue = {
    snapshot,
    stale,
    devices,
    deviceById,
    settingsResponse,
    settings,
    settingsError: settingsPoll.error,
    saveSettings,
    resetSettings,
    intervals,
    timeZone: snapshot.data?.timeZone ?? settings?.site.timeZone ?? "UTC",
  };

  return <CoopDataContext.Provider value={value}>{children}</CoopDataContext.Provider>;
}

export function useCoopData(): CoopDataValue {
  const ctx = useContext(CoopDataContext);
  if (!ctx) throw new Error("useCoopData must be used inside <CoopDataProvider>");
  return ctx;
}
