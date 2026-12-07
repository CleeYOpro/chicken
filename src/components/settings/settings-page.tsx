"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCoopData } from "@/components/app-shell/coop-data";
import { PageHeader } from "@/components/app-shell/page-header";
import { ApiError, api } from "@/lib/client/api";
import type { IntegrationStatus } from "@/lib/domain/types";
import type { CoopSettings, NotificationPrefs } from "@/lib/settings/schema";
import { cn } from "@/lib/utils";
import { DeviceManager } from "./device-manager";
import { IntegrationPanel } from "./integration-card";

const INTERVALS = [5, 10, 15, 30, 60, 120, 300, 600];

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-6">
      <CardHeader>
        <CardTitle className="text-[17px] font-semibold">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function ToggleRow({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn("flex items-center justify-between gap-4 py-2.5", disabled && "opacity-50")}>
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

function SecondsSelect({ id, value, onChange, min, max }: { id: string; value: number; onChange: (v: number) => void; min: number; max: number }) {
  const options = [...new Set([...INTERVALS.filter((v) => v >= min && v <= max), value])].sort((a, b) => a - b);
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((v) => (
          <SelectItem key={v} value={String(v)}>
            {v < 60 ? `${v} seconds` : `${v / 60} minute${v === 60 ? "" : "s"}`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function NumberField({ id, label, value, onChange, min, max, suffix }: { id: string; label: string; value: number; onChange: (v: number) => void; min: number; max: number; suffix?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} type="number" inputMode="numeric" min={min} max={max} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.valueAsNumber)} />
        {suffix && <span className="shrink-0 text-sm whitespace-nowrap text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { settingsResponse, settings, settingsError, saveSettings, resetSettings, deviceById, snapshot } = useCoopData();
  const [draft, setDraft] = useState<CoopSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [probe, setProbe] = useState<IntegrationStatus[] | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  const current = draft ?? settings;
  const dirty = Boolean(draft && settings && JSON.stringify(draft) !== JSON.stringify(settings));
  const update = (fn: (s: CoopSettings) => void) =>
    setDraft((prev) => {
      const next = structuredClone(prev ?? settings!);
      fn(next);
      return next;
    });

  const integrations = useMemo(() => {
    const byId = new Map((snapshot.data?.integrations ?? []).map((i) => [i.id, i]));
    for (const p of probe ?? []) byId.set(p.id, p);
    return byId;
  }, [snapshot.data, probe]);

  if (!current || !settingsResponse) {
    return (
      <>
        <PageHeader title="Settings" />
        {settingsError ? (
          <p className="rounded-2xl bg-crit/15 p-4 text-sm">Could not load settings: {settingsError.message}</p>
        ) : (
          <div className="space-y-4">
            <Skeleton className="h-40 rounded-[22px] bg-card" />
            <Skeleton className="h-72 rounded-[22px] bg-card" />
          </div>
        )}
      </>
    );
  }

  const locked = settingsResponse.lockedMode;
  const env = settingsResponse.environment;
  const notif = (key: keyof NotificationPrefs) => (v: boolean) => update((s) => void (s.notifications[key] = v));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await saveSettings(draft);
      setDraft(null);
      setErrors(new Map());
      toast.success("Settings saved");
    } catch (err) {
      if (err instanceof ApiError && err.issues) {
        setErrors(new Map(err.issues.map((i) => [i.path, i.message])));
        toast.error(`Not saved: ${err.issues[0]?.path} — ${err.issues[0]?.message}`);
      } else toast.error(`Not saved: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const test = async (id: "home_assistant" | "frigate") => {
    setTesting(id);
    try {
      const res = await api.integrations(true);
      setProbe(res.integrations);
      const r = res.integrations.find((i) => i.id === id);
      if (r?.reachable) toast.success(`${r.label} reachable${r.version ? ` (version ${r.version})` : ""}`);
      else toast.error(`${r?.label ?? id}: ${r?.error ?? "not reachable"}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setTesting(null);
    }
  };

  const enableBrowser = async (v: boolean) => {
    if (v && typeof Notification !== "undefined" && Notification.permission !== "granted") {
      const p = await Notification.requestPermission();
      if (p !== "granted") {
        toast.error("Desktop notifications were blocked by the browser");
        return;
      }
    }
    update((s) => void (s.notifications.browser = v));
  };

  const timeZones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  const scenarioDevice = current.devices.filter((d) => d.enabled);

  return (
    <>
      <PageHeader title="Settings" description="Devices, integrations, notifications and refresh behaviour" />
      {settingsResponse.loadError && <p className="mb-4 rounded-2xl bg-warn/12 p-4 text-sm text-warn">{settingsResponse.loadError}</p>}

      <div className="space-y-4">
        <Section id="data-source" title="Data source" description="Where readings, events and camera images come from.">
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Data source">
            {(
              [
                ["live", "Home Assistant & Frigate", "Sensors from Home Assistant, cameras from Frigate, over your local network."],
                ["demo", "Simulator", "Built-in device simulator. Works without any hardware or network access."],
              ] as const
            ).map(([mode, title, text]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={current.mode === mode}
                disabled={Boolean(locked)}
                onClick={() => update((s) => void (s.mode = mode))}
                className={cn(
                  "rounded-2xl bg-surface p-4 text-left ring-1 ring-transparent transition disabled:cursor-not-allowed disabled:opacity-60",
                  current.mode === mode ? "ring-primary" : "hover:bg-accent",
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className={cn("size-3.5 rounded-full border-2", current.mode === mode ? "border-primary bg-primary" : "border-muted-foreground")} />
                  {title}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">{text}</span>
              </button>
            ))}
          </div>
          {locked && <p className="mt-3 text-xs text-muted-foreground">Fixed by COOPCONTROL_LOCK_MODE on the server.</p>}
          {current.mode === "live" && !env.homeAssistantConfigured && !env.frigateConfigured && (
            <p className="mt-3 text-xs text-warn">
              Neither Home Assistant nor Frigate is configured on the server yet. Devices will show as not connected until the environment variables below are set.
            </p>
          )}
        </Section>

        <Section id="site" title="Coop">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="site-name">Name</Label>
              <Input id="site-name" value={current.site.name} maxLength={64} onChange={(e) => update((s) => void (s.site.name = e.target.value))} />
            </div>
            <NumberField id="site-area" label="Area" suffix="sq ft" value={current.site.areaSqFt} min={1} max={100000} onChange={(v) => update((s) => void (s.site.areaSqFt = v))} />
            <div className="space-y-1.5">
              <Label htmlFor="site-tz">Time zone</Label>
              <Input id="site-tz" list="tz-list" value={current.site.timeZone} onChange={(e) => update((s) => void (s.site.timeZone = e.target.value))} />
              <datalist id="tz-list">
                {timeZones.map((tz) => (
                  <option key={tz} value={tz} />
                ))}
              </datalist>
            </div>
          </div>
          {errors.get("site.timeZone") && <p className="mt-2 text-xs text-crit">{errors.get("site.timeZone")}</p>}
        </Section>

        <Section id="devices" title="Devices" description="Rename, group, favourite, reorder and map each device to its integration.">
          <DeviceManager draft={current} update={update} statusById={deviceById} errors={errors} />
        </Section>

        <Section id="home-assistant" title="Home Assistant" description="Contact sensor, motion sensor and hub states.">
          <IntegrationPanel
            status={integrations.get("home_assistant")}
            enabled={current.integrations.homeAssistant.enabled}
            onEnabledChange={(v) => update((s) => void (s.integrations.homeAssistant.enabled = v))}
            onTest={() => test("home_assistant")}
            testing={testing === "home_assistant"}
            description="Reads entity states and history through the Home Assistant REST API."
            setup={
              <>
                <p>
                  1. In Home Assistant, open your profile → Security → <em>Long-lived access tokens</em> and create a token.
                </p>
                <p>
                  2. On the machine running CoopControl, set <code>HOME_ASSISTANT_URL</code> (e.g. <code>http://homeassistant.local:8123</code>) and{" "}
                  <code>HOME_ASSISTANT_TOKEN</code> in <code>.env.local</code>, then restart the server.
                </p>
                <p>3. Map each sensor to its entity ids under Devices above. The token never leaves the server.</p>
              </>
            }
          />
        </Section>

        <Section id="frigate" title="Frigate NVR" description="Camera stills, live streams and object-detection events.">
          <IntegrationPanel
            status={integrations.get("frigate")}
            enabled={current.integrations.frigate.enabled}
            onEnabledChange={(v) => update((s) => void (s.integrations.frigate.enabled = v))}
            onTest={() => test("frigate")}
            testing={testing === "frigate"}
            description={`Reads camera stats, latest frames, MJPEG streams and events from the Frigate API${env.frigateAuth ? " (authenticated)" : ""}.`}
            setup={
              <>
                <p>
                  1. Set <code>FRIGATE_URL</code>, e.g. <code>http://frigate.local:5000</code> (internal, unauthenticated port) or{" "}
                  <code>https://frigate.local:8971</code> with a trusted certificate.
                </p>
                <p>
                  2. For the authenticated port also set <code>FRIGATE_USERNAME</code> and <code>FRIGATE_PASSWORD</code>. Restart the server.
                </p>
                <p>3. Under Devices, set each camera&apos;s Frigate camera name exactly as it appears in Frigate&apos;s config.</p>
              </>
            }
          />
        </Section>

        <Section id="notifications" title="Notifications" description="Alerts for new events while the dashboard is open.">
          <div className="divide-y">
            <ToggleRow label="In-app alerts" checked={current.notifications.inApp} onChange={notif("inApp")} />
            <ToggleRow label="Desktop notifications" hint="Uses the browser's notification permission" checked={current.notifications.browser} onChange={(v) => void enableBrowser(v)} />
            <ToggleRow label="Door left open during curfew" checked={current.notifications.doorOpenAfterCurfew} onChange={notif("doorOpenAfterCurfew")} />
            <ToggleRow label="Door opened / closed" checked={current.notifications.doorChanges} onChange={notif("doorChanges")} />
            <ToggleRow label="Device disconnected / reconnected" checked={current.notifications.deviceConnectivity} onChange={notif("deviceConnectivity")} />
            <ToggleRow label="Low battery" checked={current.notifications.batteryLow} onChange={notif("batteryLow")} />
            <ToggleRow label="Motion sensor triggers" hint="Frequent during the day" checked={current.notifications.motion} onChange={notif("motion")} />
            <ToggleRow label="Camera detections" hint="Birds, people and possible predators" checked={current.notifications.objectDetections} onChange={notif("objectDetections")} />
          </div>
        </Section>

        <Section id="refresh" title="Refresh & thresholds">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="r-status">Device status</Label>
              <SecondsSelect id="r-status" value={current.refresh.statusSeconds} min={5} max={600} onChange={(v) => update((s) => void (s.refresh.statusSeconds = v))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-events">Events & charts</Label>
              <SecondsSelect id="r-events" value={current.refresh.eventsSeconds} min={10} max={900} onChange={(v) => update((s) => void (s.refresh.eventsSeconds = v))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-frames">Camera stills</Label>
              <SecondsSelect id="r-frames" value={current.refresh.cameraFrameSeconds} min={2} max={300} onChange={(v) => update((s) => void (s.refresh.cameraFrameSeconds = v))} />
            </div>
            <NumberField id="t-low" label="Low battery at" suffix="%" value={current.thresholds.batteryLowPercent} min={5} max={50} onChange={(v) => update((s) => void (s.thresholds.batteryLowPercent = v))} />
            <NumberField id="t-crit" label="Critical battery at" suffix="%" value={current.thresholds.batteryCriticalPercent} min={1} max={30} onChange={(v) => update((s) => void (s.thresholds.batteryCriticalPercent = v))} />
            <NumberField id="t-stale" label="Sensor silent after" suffix="min" value={current.thresholds.sensorStaleMinutes} min={15} max={2880} onChange={(v) => update((s) => void (s.thresholds.sensorStaleMinutes = v))} />
            <div className="space-y-1.5">
              <Label htmlFor="t-cs">Door curfew from</Label>
              <Input id="t-cs" type="time" value={current.thresholds.curfewStart} onChange={(e) => update((s) => void (s.thresholds.curfewStart = e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-ce">Door curfew until</Label>
              <Input id="t-ce" type="time" value={current.thresholds.curfewEnd} onChange={(e) => update((s) => void (s.thresholds.curfewEnd = e.target.value))} />
            </div>
            <NumberField id="t-grace" label="Curfew grace period" suffix="min" value={current.thresholds.curfewGraceMinutes} min={0} max={240} onChange={(v) => update((s) => void (s.thresholds.curfewGraceMinutes = v))} />
          </div>
          {[...errors.entries()].filter(([k]) => k.startsWith("thresholds") || k.startsWith("refresh")).map(([k, v]) => (
            <p key={k} className="mt-2 text-xs text-crit">
              {v}
            </p>
          ))}
        </Section>

        {current.mode === "demo" && (
          <Section id="scenarios" title="Test scenarios" description="Exercise alert and disconnected states with the simulator.">
            <div className="divide-y">
              <ToggleRow
                label="Door left open"
                checked={current.demo.doorLeftOpenSince !== null}
                onChange={(v) => update((s) => void (s.demo.doorLeftOpenSince = v ? new Date().toISOString() : null))}
              />
              {scenarioDevice.map((d) => (
                <ToggleRow
                  key={d.id}
                  label={`${d.name} offline`}
                  checked={current.demo.forcedOffline.some((f) => f.deviceId === d.id)}
                  onChange={(v) =>
                    update((s) => {
                      s.demo.forcedOffline = s.demo.forcedOffline.filter((f) => f.deviceId !== d.id);
                      if (v) s.demo.forcedOffline.push({ deviceId: d.id, since: new Date().toISOString() });
                    })
                  }
                />
              ))}
            </div>
          </Section>
        )}

        <div className="flex justify-end pt-2">
          <Button
            variant="ghost"
            className="rounded-full text-muted-foreground"
            onClick={async () => {
              if (!window.confirm("Reset all settings to the defaults? Device names, mappings and preferences will be lost.")) return;
              try {
                await resetSettings();
                setDraft(null);
                setErrors(new Map());
                toast.success("Settings reset to defaults");
              } catch (err) {
                toast.error((err as Error).message);
              }
            }}
          >
            <RotateCcw /> Reset to defaults
          </Button>
        </div>
      </div>

      {dirty && (
        <div className="fixed inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.75rem)] z-30 mx-auto flex max-w-xl items-center gap-2 rounded-full bg-secondary p-1.5 pl-5 shadow-[0_8px_30px_rgba(0,0,0,0.6)] ring-1 ring-white/10">
          <span className="text-sm">Unsaved changes</span>
          <Button variant="ghost" size="sm" className="ml-auto rounded-full" onClick={() => { setDraft(null); setErrors(new Map()); }} disabled={saving}>
            Discard
          </Button>
          <Button size="sm" className="rounded-full" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />} Save
          </Button>
        </div>
      )}
    </>
  );
}
