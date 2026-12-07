"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Star, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConnectivityBadge, DeviceIcon } from "@/components/status/status";
import type { DeviceStatus } from "@/lib/domain/types";
import { DEVICE_KINDS, DEVICE_KIND_LABEL, type CoopSettings, type DeviceConfig, type DeviceKind } from "@/lib/settings/schema";
import { cn } from "@/lib/utils";

type Update = (fn: (s: CoopSettings) => void) => void;

const ID_PREFIX: Record<DeviceKind, string> = {
  camera: "cam",
  contact_sensor: "contact",
  motion_sensor: "motion",
  hub: "hub",
};

function newDevice(kind: DeviceKind, s: CoopSettings): DeviceConfig {
  let n = 1;
  while (s.devices.some((d) => d.id === `${ID_PREFIX[kind]}-${n}`)) n++;
  return {
    id: `${ID_PREFIX[kind]}-${n}`,
    kind,
    name: `New ${DEVICE_KIND_LABEL[kind].toLowerCase()}`,
    group: s.groups[0],
    order: Math.max(-1, ...s.devices.map((d) => d.order)) + 1,
    enabled: true,
    favorite: false,
    location: "",
    hubId: kind === "contact_sensor" || kind === "motion_sensor" ? (s.devices.find((d) => d.kind === "hub")?.id ?? "") : "",
    homeAssistant: { stateEntityId: "", batteryEntityId: "" },
    frigate: { cameraName: "" },
  };
}

export function DeviceManager({
  draft,
  update,
  statusById,
  errors,
}: {
  draft: CoopSettings;
  update: Update;
  statusById: Map<string, DeviceStatus>;
  errors: Map<string, string>;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newGroup, setNewGroup] = useState("");
  const devices = [...draft.devices].sort((a, b) => a.order - b.order);
  const hubs = draft.devices.filter((d) => d.kind === "hub");

  const patch = (id: string, fn: (d: DeviceConfig) => void) =>
    update((s) => {
      const d = s.devices.find((x) => x.id === id);
      if (d) fn(d);
    });

  const move = (id: string, delta: number) =>
    update((s) => {
      const sorted = [...s.devices].sort((a, b) => a.order - b.order);
      const i = sorted.findIndex((d) => d.id === id);
      const j = i + delta;
      if (j < 0 || j >= sorted.length) return;
      [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
      sorted.forEach((d, k) => (d.order = k));
    });

  return (
    <div className="space-y-5">
      <div>
        <Label className="mb-2 block text-xs text-muted-foreground">Rooms / groups</Label>
        <div className="flex flex-wrap items-center gap-2">
          {draft.groups.map((g) => {
            const used = draft.devices.some((d) => d.group === g);
            return (
              <span key={g} className="inline-flex h-8 items-center gap-1 rounded-full bg-secondary pr-1 pl-3 text-sm">
                {g}
                <button
                  type="button"
                  disabled={used || draft.groups.length === 1}
                  title={used ? "Move its devices to another group first" : `Remove ${g}`}
                  onClick={() => update((s) => void (s.groups = s.groups.filter((x) => x !== g)))}
                  className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-white/10 hover:text-foreground disabled:opacity-30"
                  aria-label={`Remove group ${g}`}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            );
          })}
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const g = newGroup.trim();
              if (!g || draft.groups.includes(g)) return;
              update((s) => void s.groups.push(g));
              setNewGroup("");
            }}
          >
            <Input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="New group" className="h-8 w-36 rounded-full" maxLength={48} />
            <Button type="submit" size="icon-sm" variant="secondary" className="rounded-full" aria-label="Add group">
              <Plus />
            </Button>
          </form>
        </div>
      </div>

      <ul className="divide-y overflow-hidden rounded-2xl bg-surface">
        {devices.map((d, i) => {
          const open = expanded === d.id;
          const status = statusById.get(d.id);
          const idx = draft.devices.findIndex((x) => x.id === d.id);
          const err = [...errors.entries()].filter(([k]) => k.startsWith(`devices.${idx}.`)).map(([, v]) => v);
          return (
            <li key={d.id} className={cn(!d.enabled && "opacity-60")}>
              <div className="flex items-center gap-2 px-3 py-2.5">
                <DeviceIcon kind={d.kind} className="text-muted-foreground" />
                <Input
                  value={d.name}
                  onChange={(e) => patch(d.id, (x) => void (x.name = e.target.value))}
                  aria-label={`Name of ${d.id}`}
                  className="h-8 max-w-48 min-w-0 flex-1 border-transparent bg-transparent px-1.5 font-medium shadow-none focus-visible:border-input dark:bg-transparent"
                  maxLength={48}
                />
                <span className="hidden text-xs text-muted-foreground md:inline">{DEVICE_KIND_LABEL[d.kind]}</span>
                {status && <ConnectivityBadge connectivity={status.connectivity} className="hidden sm:inline-flex" />}
                <div className="ml-auto flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={d.favorite ? "Remove from favorites" : "Add to favorites"}
                    aria-pressed={d.favorite}
                    onClick={() => patch(d.id, (x) => void (x.favorite = !x.favorite))}
                  >
                    <Star className={cn(d.favorite ? "fill-warn text-warn" : "text-muted-foreground")} />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(d.id, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === devices.length - 1} onClick={() => move(d.id, 1)}>
                    <ArrowDown />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={open ? "Collapse" : "Edit details"} aria-expanded={open} onClick={() => setExpanded(open ? null : d.id)}>
                    <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
                  </Button>
                </div>
              </div>
              {err.length > 0 && <p className="px-4 pb-2 text-xs text-crit">{err.join(" · ")}</p>}

              {open && (
                <div className="grid gap-4 border-t bg-card/40 px-4 py-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${d.id}-group`}>Group</Label>
                    <Select value={d.group} onValueChange={(v) => patch(d.id, (x) => void (x.group = v))}>
                      <SelectTrigger id={`${d.id}-group`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {draft.groups.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${d.id}-loc`}>Location</Label>
                    <Input id={`${d.id}-loc`} value={d.location} maxLength={96} onChange={(e) => patch(d.id, (x) => void (x.location = e.target.value))} placeholder="e.g. North wall, above the pop door" />
                  </div>

                  {d.kind === "camera" ? (
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor={`${d.id}-frigate`}>Frigate camera name</Label>
                      <Input
                        id={`${d.id}-frigate`}
                        value={d.frigate.cameraName}
                        onChange={(e) => patch(d.id, (x) => void (x.frigate.cameraName = e.target.value.trim()))}
                        placeholder="as in Frigate's config.yml, e.g. mainrun"
                        className="font-mono"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor={`${d.id}-entity`}>Home Assistant entity</Label>
                        <Input
                          id={`${d.id}-entity`}
                          value={d.homeAssistant.stateEntityId}
                          onChange={(e) => patch(d.id, (x) => void (x.homeAssistant.stateEntityId = e.target.value.trim()))}
                          placeholder={
                            d.kind === "contact_sensor"
                              ? "binary_sensor.coop_door_contact"
                              : d.kind === "motion_sensor"
                                ? "binary_sensor.coop_motion"
                                : "optional, e.g. binary_sensor.hub_status"
                          }
                          className="font-mono"
                        />
                      </div>
                      {d.kind !== "hub" && (
                        <div className="space-y-1.5">
                          <Label htmlFor={`${d.id}-battery`}>Battery entity</Label>
                          <Input
                            id={`${d.id}-battery`}
                            value={d.homeAssistant.batteryEntityId}
                            onChange={(e) => patch(d.id, (x) => void (x.homeAssistant.batteryEntityId = e.target.value.trim()))}
                            placeholder="sensor.coop_motion_battery"
                            className="font-mono"
                          />
                        </div>
                      )}
                      {d.kind !== "hub" && (
                        <div className="space-y-1.5">
                          <Label htmlFor={`${d.id}-hub`}>Connects through</Label>
                          <Select value={d.hubId || "none"} onValueChange={(v) => patch(d.id, (x) => void (x.hubId = v === "none" ? "" : v))}>
                            <SelectTrigger id={`${d.id}-hub`} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No hub (direct)</SelectItem>
                              {hubs.map((h) => (
                                <SelectItem key={h.id} value={h.id}>
                                  {h.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </>
                  )}

                  <div className="flex items-center justify-between gap-3 sm:col-span-2">
                    <label className="flex items-center gap-2 text-sm">
                      <Switch checked={d.enabled} onCheckedChange={(v) => patch(d.id, (x) => void (x.enabled = v))} />
                      Enabled
                    </label>
                    <span className="text-xs text-muted-foreground">
                      id <code>{d.id}</code>
                    </span>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        update((s) => {
                          s.devices = s.devices.filter((x) => x.id !== d.id);
                          s.devices.forEach((x) => x.hubId === d.id && (x.hubId = ""));
                        });
                        setExpanded(null);
                      }}
                    >
                      <Trash2 /> Remove
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" className="rounded-full">
            <Plus /> Add device
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {DEVICE_KINDS.map((k) => (
            <DropdownMenuItem
              key={k}
              onSelect={() => {
                const d = newDevice(k, draft);
                update((s) => void s.devices.push(d));
                setExpanded(d.id);
              }}
            >
              <DeviceIcon kind={k} /> {DEVICE_KIND_LABEL[k]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
