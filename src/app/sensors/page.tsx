import type { Metadata } from "next";
import { SensorsPage } from "@/components/sensors/sensors-page";

export const metadata: Metadata = { title: "Sensors" };

export default function Page() {
  return <SensorsPage />;
}
