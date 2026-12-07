"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface PollState<T> {
  /** Most recent successful result (kept on error, and while a new key loads). */
  data: T | undefined;
  /** Error from the most recent attempt, cleared on success. */
  error: Error | null;
  /** True until the first successful response for the current key. */
  isLoading: boolean;
  /** Epoch ms of the last successful response. */
  lastSuccessAt: number | null;
  refresh: () => void;
}

const REFRESH_ALL = "coopcontrol:refresh-all";

/** Make every active poll fetch again right away (e.g. after a change the user just made). */
export function refreshAllPolls() {
  window.dispatchEvent(new Event(REFRESH_ALL));
}

interface Internal<T> {
  key: string | null;
  data: T | undefined;
  error: Error | null;
  lastSuccessAt: number | null;
}

/**
 * Poll `fetcher` every `intervalMs` while the tab is visible.
 * - Re-fetches immediately when the tab becomes visible again.
 * - Keeps the previous data on failure so the UI can show it as stale.
 * - Aborts in-flight requests when the key changes or on unmount.
 * Pass key = null to pause.
 */
export function usePolling<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  intervalMs: number,
): PollState<T> {
  const [state, setState] = useState<Internal<T>>({ key: null, data: undefined, error: null, lastSuccessAt: null });
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!key) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const run = async () => {
      clearTimeout(timer);
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const data = await fetcherRef.current(current.signal);
        if (!disposed && !current.signal.aborted) {
          setState({ key, data, error: null, lastSuccessAt: Date.now() });
        }
      } catch (err) {
        if (!disposed && !current.signal.aborted) {
          setState((s) => ({ ...s, error: err instanceof Error ? err : new Error(String(err)) }));
        }
      } finally {
        if (!disposed && !current.signal.aborted && document.visibilityState === "visible") {
          timer = setTimeout(run, intervalMs);
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") void run();
      else {
        clearTimeout(timer);
        controller?.abort();
      }
    };

    const onRefreshAll = () => void run();

    void run();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(REFRESH_ALL, onRefreshAll);
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(REFRESH_ALL, onRefreshAll);
    };
  }, [key, intervalMs, nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  return {
    data: state.data,
    error: state.error,
    isLoading: key !== null && state.key !== key,
    lastSuccessAt: state.lastSuccessAt,
    refresh,
  };
}
