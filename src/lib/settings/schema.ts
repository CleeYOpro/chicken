/**
 * Settings and device-configuration schema.
 *
 * This file is the single source of truth for the persisted configuration
 * shape. Types are inferred from the zod schemas so that what the server
 * validates and what the UI edits can never drift apart.
 *
 * Nothing in here is secret: integration URLs and credentials are read from
 * environment variables on the server (see src/lib/server/env.ts) and are
 * never stored in, or returned with, these settings.
 */
import { z } from "zod";

export const DATA_MODES = ["demo", "live"] as const;
export const DEVICE_KINDS = ["camera", "contact_sensor", "motion_sensor", "hub"] as const;

const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:mm");

const entityId = z
  .string()
  .trim()
  .max(255)
  .regex(/^$|^[a-z_]+\.[a-z0-9_]+$/, "Expected a Home Assistant entity id such as binary_sensor.coop_door");

const frigateCameraName = z
  .string()
  .trim()
  .max(64)
  .regex(/^$|^[A-Za-z0-9_-]+$/, "Frigate camera names use letters, numbers, - and _");

export const homeAssistantBindingSchema = z.object({
  /** Primary entity. binary_sensor for contact/motion, any entity for a hub. */
  stateEntityId: entityId.default(""),
  /** Optional battery sensor (numeric %). */
  batteryEntityId: entityId.default(""),
});

export const frigateBindingSchema = z.object({
  cameraName: frigateCameraName.default(""),
});

export const deviceConfigSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers and dashes only"),
  kind: z.enum(DEVICE_KINDS),
  name: z.string().trim().min(1).max(48),
  group: z.string().trim().min(1).max(48),
  order: z.number().int().min(0).max(999),
  enabled: z.boolean(),
  /** Shown on the Favorites tab of the home screen. */
  favorite: z.boolean().default(false),
  /** Free-text physical location, e.g. "North wall, above pop door". */
  location: z.string().trim().max(96).default(""),
  /** Parent hub for battery sensors that connect through a hub. */
  hubId: z.string().trim().max(48).default(""),
  homeAssistant: homeAssistantBindingSchema.default({ stateEntityId: "", batteryEntityId: "" }),
  frigate: frigateBindingSchema.default({ cameraName: "" }),
});

export const notificationPrefsSchema = z.object({
  /** In-app toast notifications. */
  inApp: z.boolean(),
  /** Desktop notifications via the browser Notification API. */
  browser: z.boolean(),
  motion: z.boolean(),
  objectDetections: z.boolean(),
  doorChanges: z.boolean(),
  deviceConnectivity: z.boolean(),
  batteryLow: z.boolean(),
  doorOpenAfterCurfew: z.boolean(),
});

export const refreshSchema = z.object({
  statusSeconds: z.number().int().min(5).max(600),
  eventsSeconds: z.number().int().min(10).max(900),
  cameraFrameSeconds: z.number().int().min(2).max(300),
});

export const thresholdsSchema = z.object({
  batteryLowPercent: z.number().int().min(5).max(50),
  batteryCriticalPercent: z.number().int().min(1).max(30),
  /** A sensor that has not reported for this long is flagged as stale. */
  sensorStaleMinutes: z.number().int().min(15).max(60 * 48),
  /** The door should be closed between curfewStart and curfewEnd (local time). */
  curfewStart: timeOfDay,
  curfewEnd: timeOfDay,
  /** Only alert when the door has been open this long during curfew (allows a quick evening check). */
  curfewGraceMinutes: z.number().int().min(0).max(240),
});

const isoTimestamp = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Expected an ISO timestamp");

export const demoScenarioSchema = z.object({
  /** Devices forced offline in demo mode (to exercise disconnected states), with the time it started. */
  forcedOffline: z.array(z.object({ deviceId: z.string(), since: isoTimestamp })).max(64),
  /** When set, the simulated door has been held open since this time. */
  doorLeftOpenSince: isoTimestamp.nullable(),
});

export const siteSchema = z.object({
  name: z.string().trim().min(1).max(64),
  areaSqFt: z.number().min(1).max(100000),
  /** IANA time zone used for curfew rules, day grouping and the demo simulation. */
  timeZone: z.string().trim().min(1).max(64),
});

export const settingsSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(DATA_MODES),
    site: siteSchema,
    refresh: refreshSchema,
    thresholds: thresholdsSchema,
    notifications: notificationPrefsSchema,
    integrations: z.object({
      homeAssistant: z.object({ enabled: z.boolean() }),
      frigate: z.object({ enabled: z.boolean() }),
    }),
    groups: z.array(z.string().trim().min(1).max(48)).min(1).max(32),
    devices: z.array(deviceConfigSchema).max(64),
    demo: demoScenarioSchema,
  })
  .superRefine((s, ctx) => {
    const ids = new Set<string>();
    s.devices.forEach((d, i) => {
      if (ids.has(d.id)) {
        ctx.addIssue({ code: "custom", path: ["devices", i, "id"], message: `Duplicate device id "${d.id}"` });
      }
      ids.add(d.id);
    });
    if (s.thresholds.batteryCriticalPercent >= s.thresholds.batteryLowPercent) {
      ctx.addIssue({
        code: "custom",
        path: ["thresholds", "batteryCriticalPercent"],
        message: "Critical threshold must be below the low-battery threshold",
      });
    }
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: s.site.timeZone });
    } catch {
      ctx.addIssue({ code: "custom", path: ["site", "timeZone"], message: "Unknown IANA time zone" });
    }
  });

export type DataMode = (typeof DATA_MODES)[number];
export type DeviceKind = (typeof DEVICE_KINDS)[number];
export type DeviceConfig = z.infer<typeof deviceConfigSchema>;
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;
export type CoopSettings = z.infer<typeof settingsSchema>;

export const DEVICE_KIND_LABEL: Record<DeviceKind, string> = {
  camera: "Camera",
  contact_sensor: "Contact sensor",
  motion_sensor: "Motion sensor",
  hub: "Hub",
};
