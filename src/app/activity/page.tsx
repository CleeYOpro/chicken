import { Suspense } from "react";
import type { Metadata } from "next";
import { ActivityPage } from "@/components/activity/activity-page";
import { GridSkeleton } from "@/components/app-shell/snapshot-gate";

export const metadata: Metadata = { title: "Activity" };

/** Filters can be preset from the URL (?device=…&type=…&range=7d), read behind Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<GridSkeleton tiles={2} />}>
      <ActivityPage />
    </Suspense>
  );
}
