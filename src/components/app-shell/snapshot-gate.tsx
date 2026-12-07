"use client";

import type { ReactNode } from "react";
import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatePanel } from "@/components/status/status";
import type { SystemResponse } from "@/lib/client/api";
import { useCoopData } from "./coop-data";

export function GridSkeleton({ tiles = 6 }: { tiles?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: tiles }, (_, i) => (
        <Skeleton key={i} className="h-44 rounded-xl" />
      ))}
    </div>
  );
}

/**
 * Renders children once the first snapshot has arrived; before that shows a
 * skeleton, or an explicit error state if the server cannot be reached.
 */
export function SnapshotGate({
  children,
  skeleton,
}: {
  children: (data: SystemResponse) => ReactNode;
  skeleton?: ReactNode;
}) {
  const { snapshot } = useCoopData();
  if (snapshot.data) return <>{children(snapshot.data)}</>;
  if (snapshot.error) {
    return (
      <StatePanel
        icon={CloudOff}
        tone="critical"
        title="Cannot load coop status"
        description={
          <>
            {snapshot.error.message}. The dashboard keeps retrying in the background. If this persists, check that the
            CoopControl server is running.
          </>
        }
        action={
          <Button variant="outline" size="sm" onClick={snapshot.refresh}>
            Retry now
          </Button>
        }
      />
    );
  }
  return <>{skeleton ?? <GridSkeleton />}</>;
}
