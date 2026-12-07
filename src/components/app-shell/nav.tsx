"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, House, RadioTower, Settings, Webcam, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const NAV_ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/cameras", label: "Cameras", icon: Webcam },
  { href: "/sensors", label: "Sensors", icon: RadioTower },
  { href: "/activity", label: "Activity", icon: ChartColumn },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function Links({ pathname }: { pathname: string | null }) {
  return NAV_ITEMS.map(({ href, label, icon: Icon }) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[11px] font-medium transition-colors sm:text-xs",
          active ? "bg-nav-active text-primary" : "text-[#a1a1a6] hover:text-foreground",
        )}
      >
        <Icon className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} fill={active && href === "/" ? "currentColor" : "none"} aria-hidden />
        <span className="truncate">{label}</span>
      </Link>
    );
  });
}

/** Reads the pathname; render inside <Suspense> with <BottomNavFallback/>. */
export function BottomNavLinks() {
  const pathname = usePathname();
  return <Links pathname={pathname} />;
}

/** Same links without an active state, for the prerendered shell. */
export function BottomNavFallback() {
  return <Links pathname={null} />;
}
