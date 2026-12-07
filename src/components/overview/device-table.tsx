"use client";

import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DeviceStatus } from "@/lib/domain/types";
import { DEVICE_KIND_LABEL } from "@/lib/settings/schema";
import {
  BatteryIndicator,
  ConnectivityBadge,
  DeviceIcon,
  RelativeTime,
  SourceBadge,
} from "@/components/status/status";

export function deviceHref(d: DeviceStatus) {
  return d.device.kind === "camera" ? `/cameras/${d.device.id}` : `/sensors#${d.device.id}`;
}

/** Every configured device with connectivity, last report, battery and data source. */
export function DeviceTable({ devices, timeZone }: { devices: DeviceStatus[]; timeZone: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Device</TableHead>
          <TableHead className="hidden md:table-cell">Type</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="hidden sm:table-cell">Last seen</TableHead>
          <TableHead>Battery</TableHead>
          <TableHead className="hidden lg:table-cell">Source</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {devices.map((d) => (
          <TableRow key={d.device.id}>
            <TableCell className="max-w-[220px]">
              <Link href={deviceHref(d)} className="flex items-center gap-2.5 hover:underline">
                <DeviceIcon kind={d.device.kind} open={d.contact?.state === "open"} className="text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{d.device.name}</span>
                  {(d.problem || d.note) && (
                    <span className="block truncate text-xs text-muted-foreground" title={d.problem ?? d.note}>
                      {d.problem ?? d.note}
                    </span>
                  )}
                </span>
              </Link>
            </TableCell>
            <TableCell className="hidden text-muted-foreground md:table-cell">{DEVICE_KIND_LABEL[d.device.kind]}</TableCell>
            <TableCell>
              <ConnectivityBadge connectivity={d.connectivity} />
            </TableCell>
            <TableCell className="hidden text-muted-foreground sm:table-cell">
              <RelativeTime iso={d.lastSeenAt} timeZone={timeZone} />
            </TableCell>
            <TableCell>
              <BatteryIndicator battery={d.battery} />
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <SourceBadge source={d.source} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
