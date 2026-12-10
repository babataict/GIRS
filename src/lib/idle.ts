import { useEffect, useRef } from "react";

const EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"] as const;

/**
 * Calls `onIdle` once after `minutes` without user activity [SR-11]. Uses timestamps, so a
 * sleeping laptop or throttled background tab still times out when it wakes.
 */
export function useIdleTimeout(enabled: boolean, minutes: number, onIdle: () => void) {
  const last = useRef(Date.now());
  const cb = useRef(onIdle);
  cb.current = onIdle;

  useEffect(() => {
    if (!enabled) return;
    last.current = Date.now();
    const touch = () => {
      last.current = Date.now();
    };
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - last.current >= minutes * 60_000) {
        window.clearInterval(timer);
        cb.current();
      }
    }, 5_000);
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
    };
  }, [enabled, minutes]);
}
