/**
 * System health rules. Pure function of device readings + thresholds, so the
 * same rules apply regardless of which provider produced the readings.
 */
import type { CoopSettings } from "@/lib/settings/schema";
import type { BatteryReading, DeviceStatus, HealthIssue, IntegrationStatus, SystemHealth } from "./types";
import { MINUTE, inDailyWindow, minuteOfDay } from "./time";

export function batteryLevel(
  percent: number | null,
  thresholds: CoopSettings["thresholds"],
): BatteryReading["level"] {
  if (percent === null || Number.isNaN(percent)) return "unknown";
  if (percent <= thresholds.batteryCriticalPercent) return "critical";
  if (percent <= thresholds.batteryLowPercent) return "low";
  return "ok";
}

export function computeHealth(
  devices: DeviceStatus[],
  integrations: IntegrationStatus[],
  settings: Pick<CoopSettings, "thresholds" | "site" | "mode">,
  now: number,
): SystemHealth {
  const issues: HealthIssue[] = [];
  const { thresholds } = settings;

  if (settings.mode === "live") {
    for (const i of integrations) {
      if (!i.enabled) continue;
      if (!i.configured) {
        issues.push({ level: "warning", code: `integration-unconfigured:${i.id}`, message: `${i.label} is enabled but not configured (${i.envVars.join(", ")})` });
      } else if (i.reachable === false) {
        issues.push({ level: "critical", code: `integration-unreachable:${i.id}`, message: `${i.label} unreachable${i.error ? `: ${i.error}` : ""}` });
      }
    }
  }

  const offlineHubs = new Set(
    devices.filter((d) => d.device.kind === "hub" && d.connectivity === "offline").map((d) => d.device.id),
  );

  for (const d of devices) {
    const { device } = d;
    const name = device.name;

    if (d.source === "none") {
      issues.push({ level: "warning", code: `unmapped:${device.id}`, deviceId: device.id, message: `${name}: ${d.problem ?? "no data source"}` });
      continue;
    }

    if (d.connectivity === "offline") {
      if (device.kind === "hub") {
        issues.push({ level: "critical", code: `offline:${device.id}`, deviceId: device.id, message: `${name} offline — sensors paired to it cannot report` });
      } else if (!(device.hubId && offlineHubs.has(device.hubId))) {
        issues.push({ level: "warning", code: `offline:${device.id}`, deviceId: device.id, message: `${name} offline` });
      }
    } else if (d.connectivity === "unknown" && d.problem) {
      issues.push({ level: "warning", code: `unknown:${device.id}`, deviceId: device.id, message: `${name}: ${d.problem}` });
    }

    if (d.battery?.level === "critical") {
      issues.push({ level: "critical", code: `battery-critical:${device.id}`, deviceId: device.id, message: `${name} battery critical (${d.battery.percent}%)` });
    } else if (d.battery?.level === "low") {
      issues.push({ level: "warning", code: `battery-low:${device.id}`, deviceId: device.id, message: `${name} battery low (${d.battery.percent}%)` });
    }

    if (device.kind !== "camera" && d.connectivity === "online" && d.lastSeenAt) {
      const silentFor = now - Date.parse(d.lastSeenAt);
      if (silentFor > thresholds.sensorStaleMinutes * MINUTE) {
        issues.push({
          level: "warning",
          code: `stale:${device.id}`,
          deviceId: device.id,
          message: `${name} has not reported for ${Math.round(silentFor / (60 * MINUTE))} h`,
        });
      }
    }

    const openFor = d.contact?.lastChangedAt ? now - Date.parse(d.contact.lastChangedAt) : Infinity;
    if (
      device.kind === "contact_sensor" &&
      d.contact?.state === "open" &&
      openFor >= thresholds.curfewGraceMinutes * MINUTE &&
      inDailyWindow(minuteOfDay(now, settings.site.timeZone), thresholds.curfewStart, thresholds.curfewEnd)
    ) {
      issues.push({
        level: "critical",
        code: `door-curfew:${device.id}`,
        deviceId: device.id,
        message: `${name}: door open during curfew (${thresholds.curfewStart}–${thresholds.curfewEnd})`,
      });
    }
  }

  const level = issues.some((i) => i.level === "critical")
    ? "critical"
    : issues.length
      ? "warning"
      : devices.length
        ? "ok"
        : "unknown";

  const headline =
    level === "ok"
      ? "All systems operational"
      : level === "unknown"
        ? "No devices configured"
        : issues.length === 1
          ? "1 issue needs attention"
          : `${issues.length} issues need attention`;

  issues.sort((a, b) => (a.level === b.level ? 0 : a.level === "critical" ? -1 : 1));
  return { level, headline, issues };
}
