import { useEffect, useRef } from "react";

/**
 * Call `refresh` on an interval while the tab is visible, and once more when
 * the tab becomes visible again. Used to keep "today" figures current.
 */
export function useAutoRefresh(refresh, intervalMs = 60_000) {
  const saved = useRef(refresh);
  useEffect(() => {
    saved.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") saved.current();
    };
    const timer = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [intervalMs]);
}
