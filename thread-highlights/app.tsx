import { useEffect, useMemo, useState } from "react";
import {
  definePluginApp,
  experimental_useSidebarThreads,
  useBbContext,
  useSettings,
} from "@get-bb/plugin-sdk/app";
import {
  applyThreadHighlights,
  buildThreadHighlights,
  parseRecentDays,
} from "./highlight";
import "./styles.css";

const CLOCK_REFRESH_MS = 60_000;

function readAppFocus(): boolean {
  return document.visibilityState === "visible" && document.hasFocus();
}

function useAppFocus(): boolean {
  const [isFocused, setIsFocused] = useState(readAppFocus);

  useEffect(() => {
    const update = () => setIsFocused(readAppFocus());
    update();
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return isFocused;
}

/** Paints BB's existing rows; this plugin deliberately does not replace the list. */
function ThreadHighlightsOverlay() {
  const { status, threads } = experimental_useSidebarThreads();
  const { threadId: activeThreadId } = useBbContext();
  const { values } = useSettings();
  const recentDays = parseRecentDays(values?.recentDays);
  const isAppFocused = useAppFocus();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const highlights = useMemo(
    () =>
      status === "ready"
        ? buildThreadHighlights(threads, {
            activeThreadId,
            isAppFocused,
            now,
            recentDays,
          })
        : new Map(),
    [activeThreadId, isAppFocused, now, recentDays, status, threads],
  );

  useEffect(() => {
    let frame: number | null = null;
    const paint = () => {
      frame = null;
      applyThreadHighlights(document, highlights);
    };
    const schedulePaint = () => {
      if (frame === null) frame = window.requestAnimationFrame(paint);
    };

    paint();
    const observer = new MutationObserver(schedulePaint);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      applyThreadHighlights(document, new Map());
    };
  }, [highlights]);

  return null;
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({
    id: "thread-highlights",
    component: ThreadHighlightsOverlay,
  });
});
