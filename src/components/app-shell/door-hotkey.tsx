"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/lib/client/api";
import { refreshAllPolls } from "@/hooks/use-polling";
import { useCoopData } from "./coop-data";

/**
 * Keyboard shortcut G: toggle the coop door (first door contact sensor) in the
 * built-in simulator. The server stamps the change with its clock, so the
 * tile, history and Activity show the moment the key was pressed.
 */
export function DoorHotkey() {
  const { devices } = useCoopData();
  const doorId = devices.find((d) => d.device.kind === "contact_sensor")?.device.id ?? null;
  const doorRef = useRef(doorId);
  const busy = useRef(false);

  useEffect(() => {
    doorRef.current = doorId;
  });

  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "g" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='combobox']")) return;
      const id = doorRef.current;
      if (!id || busy.current) return;

      busy.current = true;
      try {
        await api.toggleDoor(id);
        refreshAllPolls();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not change the door");
      } finally {
        busy.current = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return null;
}
