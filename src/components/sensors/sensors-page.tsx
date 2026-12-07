"use client";

import { BatteryWarning, RadioTower } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useCoopData } from "@/components/app-shell/coop-data";
import { SnapshotGate } from "@/components/app-shell/snapshot-gate";
import { PageHeader } from "@/components/app-shell/page-header";
import { StatePanel } from "@/components/status/status";
import { ContactSensorCard } from "./contact-sensor-card";
import { MotionSensorCard } from "./motion-sensor-card";
import { HubCard } from "./hub-card";

export function SensorsPage() {
  const { settings } = useCoopData();
  return (
    <>
      <PageHeader title="Sensors" description="Door contact, motion and hub status with history" />
      <SnapshotGate>
        {(data) => {
          const sensors = data.devices.filter((d) => d.device.kind !== "camera");
          const low = sensors.filter((d) => d.battery?.level === "low" || d.battery?.level === "critical");
          if (!sensors.length) {
            return <StatePanel icon={RadioTower} title="No sensors configured" description="Add sensors in Settings → Devices." />;
          }
          return (
            <div className="space-y-4">
              {low.map((d) => (
                <Alert key={d.device.id} className={d.battery!.level === "critical" ? "border-crit/40" : "border-warn/40"}>
                  <BatteryWarning className={d.battery!.level === "critical" ? "text-crit" : "text-warn"} />
                  <AlertTitle>
                    {d.device.name} battery {d.battery!.level === "critical" ? "critical" : "low"}: {d.battery!.percent}%
                  </AlertTitle>
                  <AlertDescription>
                    Below the {d.battery!.level === "critical" ? settings?.thresholds.batteryCriticalPercent : settings?.thresholds.batteryLowPercent}%
                    threshold. Replace the battery soon; the sensor will stop reporting{" "}
                    {d.device.kind === "contact_sensor" ? "door changes" : "motion"} when it runs flat.
                  </AlertDescription>
                </Alert>
              ))}
              {sensors.map((s) =>
                s.device.kind === "contact_sensor" ? (
                  <ContactSensorCard key={s.device.id} status={s} />
                ) : s.device.kind === "motion_sensor" ? (
                  <MotionSensorCard key={s.device.id} status={s} />
                ) : (
                  <HubCard key={s.device.id} status={s} />
                ),
              )}
            </div>
          );
        }}
      </SnapshotGate>
    </>
  );
}
