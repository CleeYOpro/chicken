"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { CoopEvent, Severity } from "@/lib/domain/types";
import type { NotificationPrefs } from "@/lib/settings/schema";
import { formatClock } from "@/lib/format";
import { useCoopData } from "./coop-data";

function wanted(e: CoopEvent, prefs: NotificationPrefs): boolean {
  switch (e.type) {
    case "motion":
      return prefs.motion;
    case "object_detected":
      return prefs.objectDetections;
    case "door_opened":
    case "door_closed":
      return prefs.doorChanges;
    case "device_offline":
    case "device_online":
      return prefs.deviceConnectivity;
    case "battery_low":
      return prefs.batteryLow;
  }
}

function notify(title: string, body: string, severity: Severity, prefs: NotificationPrefs, tag: string) {
  if (prefs.inApp) {
    const show = severity === "critical" ? toast.error : severity === "warning" ? toast.warning : toast;
    show(title, { description: body });
  }
  if (prefs.browser && typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification(title, { body, tag });
    } catch {
      // Some mobile browsers only allow notifications from a service worker.
    }
  }
}

/**
 * Watches each snapshot for new events and new health issues and raises
 * in-app / desktop notifications according to the user's preferences.
 * Nothing is announced on first load or right after a data-mode switch.
 */
export function NotificationWatcher() {
  const { snapshot, settings, deviceById, timeZone } = useCoopData();
  const seenEvents = useRef<Set<string>>(new Set());
  const seenIssues = useRef<Set<string>>(new Set());
  const mode = useRef<string | null>(null);

  useEffect(() => {
    const data = snapshot.data;
    if (!data || !settings) return;
    const prefs = settings.notifications;

    if (mode.current !== data.mode) {
      mode.current = data.mode;
      seenEvents.current = new Set(data.recentEvents.map((e) => e.id));
      seenIssues.current = new Set(data.health.issues.map((i) => i.code));
      return;
    }

    const fresh = data.recentEvents.filter((e) => !seenEvents.current.has(e.id));
    fresh.forEach((e) => seenEvents.current.add(e.id));
    const toAnnounce = fresh.filter((e) => wanted(e, prefs)).reverse().slice(-4);
    for (const e of toAnnounce) {
      const device = deviceById.get(e.deviceId)?.device.name ?? e.deviceId;
      notify(
        `${device}: ${e.summary}`,
        formatClock(e.timestamp, timeZone),
        e.severity,
        prefs,
        e.id,
      );
    }

    const current = new Set(data.health.issues.map((i) => i.code));
    for (const issue of data.health.issues) {
      if (seenIssues.current.has(issue.code)) continue;
      const isCurfew = issue.code.startsWith("door-curfew:");
      const isOffline = issue.code.startsWith("offline:");
      if ((isCurfew && prefs.doorOpenAfterCurfew) || (isOffline && prefs.deviceConnectivity && !fresh.some((e) => e.type === "device_offline"))) {
        notify(issue.message, "Check the coop", issue.level, prefs, issue.code);
      }
    }
    seenIssues.current = current;
  }, [snapshot.data, settings, deviceById, timeZone]);

  return null;
}
