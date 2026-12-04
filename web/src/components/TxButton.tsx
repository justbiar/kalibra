"use client";

import { useEffect } from "react";
import type { Abi, Address, TransactionReceipt } from "viem";
import { useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { EXPLORER } from "@/lib/wagmi";

type WriteArgs = { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] };

/** A button that sends one contract call and shows its status with a Snowtrace link. */
export function TxButton({
  label,
  request,
  disabled,
  onConfirmed,
  full = false,
  variant = "btn",
}: {
  label: string;
  request: () => WriteArgs | null;
  disabled?: boolean;
  onConfirmed?: (receipt: TransactionReceipt) => void;
  full?: boolean;
  variant?: "btn" | "btn-ghost" | "btn-dark";
}) {
  const { writeContract, data: hash, isPending, error, reset } = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (receipt.data?.status === "success") onConfirmed?.(receipt.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.isSuccess]);

  const busy = isPending || receipt.isLoading;

  return (
    <div className={`space-y-1 ${full ? "w-full" : ""}`}>
      <button
        className={`${variant} ${full ? "w-full py-3" : ""}`}
        disabled={disabled || busy}
        onClick={() => {
          reset();
          const r = request();
          // Call sites pass typed ABIs; the loose type here keeps this button generic.
          if (r) writeContract(r as Parameters<typeof writeContract>[0]);
        }}
      >
        {isPending ? "Confirm in wallet…" : receipt.isLoading ? "Waiting for block…" : label}
      </button>
      {hash && (
        <a className="block text-xs text-flame underline" href={`${EXPLORER}/tx/${hash}`} target="_blank">
          {receipt.data?.status === "reverted" ? "Reverted" : receipt.isSuccess ? "Confirmed" : "Sent"}: {hash.slice(0, 10)}…
        </a>
      )}
      {error && <p className="max-w-md text-xs text-red-600">{error.message.split("\n")[0]}</p>}
    </div>
  );
}
