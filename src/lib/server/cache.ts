import "server-only";

/**
 * Minimal in-memory TTL cache with in-flight de-duplication. Keeps the
 * dashboard from hammering Home Assistant / Frigate when several browser
 * tabs poll at once. Process-local by design: this app is meant to run as a
 * single long-lived Node process on the home network.
 */
interface Entry<T> {
  expires: number;
  promise: Promise<T>;
}

const store = new Map<string, Entry<unknown>>();
const MAX_ENTRIES = 500;

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > now) return hit.promise;

  const promise = load();
  store.set(key, { expires: now + ttlMs, promise });
  // Failures are not cached.
  promise.catch(() => {
    if (store.get(key)?.promise === promise) store.delete(key);
  });

  if (store.size > MAX_ENTRIES) {
    for (const [k, v] of store) if (v.expires <= now) store.delete(k);
  }
  return promise;
}

export function invalidate(prefix = ""): void {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}
