import { Suspense } from "react";
import type { Metadata } from "next";
import { CameraDetail } from "@/components/cameras/camera-detail";
import { GridSkeleton } from "@/components/app-shell/snapshot-gate";

export const metadata: Metadata = { title: "Camera" };

/** Camera ids come from runtime settings, so params resolve at request time behind Suspense. */
export default function Page({ params }: PageProps<"/cameras/[id]">) {
  return (
    <Suspense fallback={<GridSkeleton tiles={2} />}>
      <CameraRoute params={params} />
    </Suspense>
  );
}

async function CameraRoute({ params }: { params: PageProps<"/cameras/[id]">["params"] }) {
  const { id } = await params;
  return <CameraDetail deviceId={decodeURIComponent(id)} />;
}
