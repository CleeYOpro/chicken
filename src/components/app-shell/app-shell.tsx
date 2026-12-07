import { Suspense, type ReactNode } from "react";
import { BottomNavFallback, BottomNavLinks } from "./nav";
import { ShellBanners } from "./shell-status";
import { NotificationWatcher } from "./notification-watcher";
import { DoorHotkey } from "./door-hotkey";

/**
 * Phone-style chrome on every screen size: content on a black page and a
 * floating pill navigation bar at the bottom. The nav reads the pathname, so
 * it sits inside <Suspense> with a static fallback (required for dynamic
 * routes under Cache Components).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh bg-background">
      <main className="mx-auto w-full max-w-6xl px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-36 sm:px-6">
        <ShellBanners />
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-30 mx-auto flex max-w-xl gap-1 rounded-full bg-nav p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.6)] ring-1 ring-white/5"
      >
        <Suspense fallback={<BottomNavFallback />}>
          <BottomNavLinks />
        </Suspense>
      </nav>

      <NotificationWatcher />
      <DoorHotkey />
    </div>
  );
}
