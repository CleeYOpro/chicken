import type { CoopSettings, DeviceConfig } from "./schema";

/**
 * Starting device configuration, taken from the existing smart-home app
 * ("Coop outside" room): five cameras, a door contact sensor, a PIR motion
 * sensor and the hub the two battery sensors pair through.
 *
 * Frigate camera names are pre-filled with the lowercase device name, the
 * most common naming convention. Home Assistant entity ids are left blank
 * because they depend on the integration that exposes the sensors; map them
 * in Settings → Devices before switching to live mode.
 */
export const DEFAULT_DEVICES: DeviceConfig[] = [
  camera("backdoor", "Backdoor", 0, "House back door, facing the coop"),
  camera("coopdoor", "CoopDoor", 1, "Coop entrance", true),
  camera("cooppatio", "CoopPatio", 2, "Covered patio beside the coop"),
  camera("eglu", "Eglu", 3, "Inside the Eglu house"),
  camera("mainrun", "MainRun", 4, "Main run, wide angle", true),
  {
    id: "contact-sensor",
    kind: "contact_sensor",
    name: "Contact Sensor",
    group: "Coop outside",
    order: 5,
    enabled: true,
    favorite: true,
    location: "Coop door",
    hubId: "smart-hub",
    homeAssistant: { stateEntityId: "", batteryEntityId: "" },
    frigate: { cameraName: "" },
  },
  {
    id: "motion-sensor",
    kind: "motion_sensor",
    name: "Motion Sensor",
    group: "Coop outside",
    order: 6,
    enabled: true,
    favorite: true,
    location: "Run, under the roof line",
    hubId: "smart-hub",
    homeAssistant: { stateEntityId: "", batteryEntityId: "" },
    frigate: { cameraName: "" },
  },
  {
    id: "smart-hub",
    kind: "hub",
    name: "Smart Hub",
    group: "Coop outside",
    order: 7,
    enabled: true,
    favorite: false,
    location: "Indoors, mains powered",
    hubId: "",
    homeAssistant: { stateEntityId: "", batteryEntityId: "" },
    frigate: { cameraName: "" },
  },
];

function camera(id: string, name: string, order: number, location: string, favorite = false): DeviceConfig {
  return {
    id: `cam-${id}`,
    kind: "camera",
    name,
    group: "Coop outside",
    order,
    enabled: true,
    favorite,
    location,
    hubId: "",
    homeAssistant: { stateEntityId: "", batteryEntityId: "" },
    frigate: { cameraName: id },
  };
}

export function createDefaultSettings(timeZone: string): CoopSettings {
  return {
    version: 1,
    mode: "demo",
    site: { name: "Backyard coop", areaSqFt: 165, timeZone },
    refresh: { statusSeconds: 15, eventsSeconds: 60, cameraFrameSeconds: 10 },
    thresholds: {
      batteryLowPercent: 20,
      batteryCriticalPercent: 10,
      sensorStaleMinutes: 360,
      curfewStart: "21:00",
      curfewEnd: "06:00",
      curfewGraceMinutes: 10,
    },
    notifications: {
      inApp: true,
      browser: false,
      motion: false,
      objectDetections: false,
      doorChanges: true,
      deviceConnectivity: true,
      batteryLow: true,
      doorOpenAfterCurfew: true,
    },
    integrations: { homeAssistant: { enabled: true }, frigate: { enabled: true } },
    groups: ["Coop outside", "House"],
    devices: structuredClone(DEFAULT_DEVICES),
    demo: { forcedOffline: [], doorLeftOpenSince: null },
  };
}
