import { useEffect, useRef } from "react";
import { useRouter } from "@tanstack/react-router";
import type { TabItem } from "./TabNav";

const IDLE_TIMEOUT_MS = 3000;
const FALLBACK_DELAY_MS = 1500;

export function usePreloadTabs(tabs: readonly TabItem[]) {
  const router = useRouter();
  const latest = useRef(tabs);
  latest.current = tabs;
  const count = tabs.length;

  useEffect(() => {
    if (count === 0) return;
    const load = () => {
      for (const tab of latest.current) void router.preloadRoute({ to: tab.to }).catch(() => undefined);
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(load, { timeout: IDLE_TIMEOUT_MS });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(load, FALLBACK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [router, count]);
}
