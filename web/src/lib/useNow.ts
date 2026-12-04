"use client";

import { useEffect, useState } from "react";

/** Current unix time in seconds, refreshed every `everyMs`. 0n until mounted (keeps renders pure). */
export function useNow(everyMs = 5_000): bigint {
  const [now, setNow] = useState(0n);
  useEffect(() => {
    const tick = () => setNow(BigInt(Math.floor(Date.now() / 1000)));
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [everyMs]);
  return now;
}
