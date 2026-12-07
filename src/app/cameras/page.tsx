import type { Metadata } from "next";
import { CamerasPage } from "@/components/cameras/cameras-page";

export const metadata: Metadata = { title: "Cameras" };

export default function Page() {
  return <CamerasPage />;
}
