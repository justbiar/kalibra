"use client";

import { useCallback } from "react";
import { useConnection, useSignMessage } from "wagmi";
import { actionMessage, type SignedAction } from "./signing";

/** POST to a Kalibra API route with a wallet signature over the action, pool, payload and time. */
export function useSignedPost() {
  const { address } = useConnection();
  const { signMessageAsync } = useSignMessage();

  return useCallback(
    async <T = unknown>(path: string, action: SignedAction, poolId: string, payload: unknown, extra?: object): Promise<T> => {
      if (!address) throw new Error("Connect your wallet first");
      const ts = Date.now();
      const signature = await signMessageAsync({ message: actionMessage(action, poolId, payload, ts) });
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...extra, account: address, ts, signature, payload }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      return json as T;
    },
    [address, signMessageAsync],
  );
}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json as T;
}
