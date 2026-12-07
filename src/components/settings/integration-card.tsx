"use client";

import { Loader2, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { StatusDot } from "@/components/status/status";
import { integrationState } from "@/components/app-shell/shell-status";
import type { IntegrationStatus } from "@/lib/domain/types";
import { formatRelative } from "@/lib/format";
import { useNow } from "@/hooks/use-now";

/** Connection status for one integration. Credentials are configured server-side only. */
export function IntegrationPanel({
  status,
  enabled,
  onEnabledChange,
  onTest,
  testing,
  description,
  setup,
}: {
  status: IntegrationStatus | undefined;
  enabled: boolean;
  onEnabledChange: (v: boolean) => void;
  onTest: () => void;
  testing: boolean;
  description: string;
  setup: React.ReactNode;
}) {
  const now = useNow();
  const s = status ? integrationState({ ...status, enabled }) : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{description}</p>
      <div className="grid gap-3 rounded-2xl bg-surface p-4 text-sm sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2 sm:col-span-2">
          <span className="inline-flex items-center gap-2 font-medium">
            {s && <StatusDot tone={s.tone} />}
            {s?.label ?? "Loading…"}
          </span>
          <label className="flex items-center gap-2 text-sm">
            Use in live mode
            <Switch checked={enabled} onCheckedChange={onEnabledChange} />
          </label>
        </div>
        <Field label="Server">{status?.target ?? <span className="text-muted-foreground">not set</span>}</Field>
        <Field label="Version">{status?.version ?? "—"}</Field>
        <Field label="Latency">{status?.latencyMs !== undefined ? `${status.latencyMs} ms` : "—"}</Field>
        <Field label="Last checked">{status?.checkedAt && now ? formatRelative(status.checkedAt, now) : "never"}</Field>
        {status?.error && <p className="text-xs text-crit sm:col-span-2">{status.error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" className="rounded-full" onClick={onTest} disabled={testing || !status?.configured}>
          {testing ? <Loader2 className="animate-spin" /> : <PlugZap />} Test connection
        </Button>
        <span className="text-xs text-muted-foreground">Read-only: CoopControl only reads states, events and images.</span>
      </div>
      <details className="rounded-2xl bg-surface p-4 text-sm [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1 [&_code]:text-xs">
        <summary className="cursor-pointer font-medium">Setup</summary>
        <div className="mt-3 space-y-2 text-muted-foreground">{setup}</div>
      </details>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="truncate">{children}</span>
    </div>
  );
}
