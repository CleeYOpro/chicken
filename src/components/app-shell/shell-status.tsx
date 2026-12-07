"use client";

import { CloudOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusDot, type Tone } from "@/components/status/status";
import type { IntegrationStatus } from "@/lib/domain/types";
import { formatRelative } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import { useCoopData } from "./coop-data";

/** Connection problems only: server unreachable, stale data, unreadable settings file. */
export function ShellBanners() {
  const { snapshot, stale } = useCoopData();
  const now = useNow();
  const data = snapshot.data;

  return (
    <div className="space-y-2 empty:hidden [&:not(:empty)]:mb-4">
      {!data && snapshot.error && (
        <div className="flex items-center gap-2 rounded-2xl bg-crit/15 px-4 py-3 text-sm">
          <CloudOff className="size-4 shrink-0 text-crit" aria-hidden />
          <span>Cannot load coop status: {snapshot.error.message}. Retrying automatically.</span>
        </div>
      )}
      {stale && (
        <div className="flex items-center gap-2 rounded-2xl bg-warn/12 px-4 py-3 text-sm">
          <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
          <span className="min-w-0 flex-1">
            Showing stale data
            {snapshot.lastSuccessAt && now ? ` from ${formatRelative(snapshot.lastSuccessAt, now)}` : ""}
            {snapshot.error ? ` — ${snapshot.error.message}` : ""}.
          </span>
          <Button variant="secondary" size="sm" className="rounded-full" onClick={snapshot.refresh}>
            Retry
          </Button>
        </div>
      )}
      {data?.settingsWarning && (
        <div className="flex items-center gap-2 rounded-2xl bg-warn/12 px-4 py-3 text-sm">
          <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
          {data.settingsWarning}
        </div>
      )}
    </div>
  );
}

export function integrationState(i: IntegrationStatus): { tone: Tone; label: string } {
  if (!i.configured) return { tone: "neutral", label: "Not configured" };
  if (!i.enabled) return { tone: "neutral", label: "Disabled" };
  if (i.reachable === false) return { tone: "critical", label: "Unreachable" };
  if (i.reachable) return { tone: "ok", label: "Connected" };
  return { tone: "neutral", label: "Not checked" };
}

export function IntegrationMiniStatus() {
  const { snapshot } = useCoopData();
  const list = snapshot.data?.integrations ?? [];
  return (
    <ul className="space-y-1.5 text-xs">
      {list.map((i) => {
        const s = integrationState(i);
        return (
          <li key={i.id} className="flex items-center gap-2">
            <StatusDot tone={s.tone} />
            <span>{i.label}</span>
            <span className="ml-auto text-muted-foreground">{s.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
