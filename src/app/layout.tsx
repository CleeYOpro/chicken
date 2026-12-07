import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { CoopDataProvider } from "@/components/app-shell/coop-data";
import { AppShell } from "@/components/app-shell/app-shell";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "CoopControl", template: "%s · CoopControl" },
  description: "Monitoring and management dashboard for a backyard chicken coop.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0d0e10",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <TooltipProvider delayDuration={200}>
          <CoopDataProvider>
            <AppShell>{children}</AppShell>
          </CoopDataProvider>
        </TooltipProvider>
        <Toaster theme="dark" position="top-right" closeButton />
      </body>
    </html>
  );
}
