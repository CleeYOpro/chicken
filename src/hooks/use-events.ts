"use client";

import { api } from "@/lib/client/api";
import type { EventsResponse, EventType } from "@/lib/domain/types";
import { useCoopData } from "@/components/app-shell/coop-data";
import { usePolling, type PollState } from "./use-polling";

export type RangeSpec = { kind: "relative"; ms: number } | { kind: "absolute"; from: number; to: number };

export interface EventsSpec {
  range: RangeSpec;
  devices?: string[];
  types?: EventType[];
  limit?: number;
  bucket?: "hour" | "day";
}

export function resolveRange(range: RangeSpec, now = Date.now()): { from: Date; to: Date } {
  return range.kind === "relative"
    ? { from: new Date(now - range.ms), to: new Date(now) }
    : { from: new Date(range.from), to: new Date(range.to) };
}

/** Poll /api/events. Relative ranges slide forward on every refresh. */
export function useEvents(spec: EventsSpec | null): PollState<EventsResponse> {
  const { intervals, snapshot } = useCoopData();
  // Re-query when the data mode changes so demo and live results never mix.
  const mode = snapshot.data?.mode ?? "pending";
  const key = spec ? `${mode}:${JSON.stringify(spec)}` : null;
  const interval = spec?.range.kind === "absolute" ? Math.max(intervals.eventsMs, 300_000) : intervals.eventsMs;

  return usePolling(
    key,
    (signal) => {
      const { from, to } = resolveRange(spec!.range);
      return api.events({ from, to, devices: spec!.devices, types: spec!.types, limit: spec!.limit, bucket: spec!.bucket }, signal);
    },
    interval,
  );
}
