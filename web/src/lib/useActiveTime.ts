"use client";

import { useEffect, useRef, useState } from "react";

const IDLE_AFTER_MS = 10_000;
const TICK_MS = 250;

/**
 * Counts time the user is actually working on the current task: the tab is visible and there was
 * mouse, keyboard, scroll or touch input in the last 10 seconds. Resets when `key` changes; stops while `paused`.
 * An auxiliary anti-bot signal only; the real protection is stake + honeypots.
 */
export function useActiveTime(key: string, paused = false) {
  const [ms, setMs] = useState(0);
  const lastInput = useRef(0);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    lastInput.current = Date.now();
    const mark = () => (lastInput.current = Date.now());
    const events = ["mousemove", "keydown", "scroll", "touchstart", "pointerdown"] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const timer = setInterval(() => {
      if (!pausedRef.current && document.visibilityState === "visible" && Date.now() - lastInput.current < IDLE_AFTER_MS) {
        setMs((v) => v + TICK_MS);
      }
    }, TICK_MS);
    return () => {
      events.forEach((e) => window.removeEventListener(e, mark));
      clearInterval(timer);
      setMs(0);
    };
  }, [key]);

  return ms;
}
