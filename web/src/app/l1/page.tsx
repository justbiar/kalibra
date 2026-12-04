import { redirect } from "next/navigation";
import { formatUnits, isAddress, isHash } from "viem";
import { chainInfo } from "./explorer";
import { Addr, Row, Shell, when } from "./ui";

export const dynamic = "force-dynamic";

const CONTRACTS: [string, string][] = [
  ["KalibraPool", process.env.NEXT_PUBLIC_POOL_ADDRESS || ""],
  ["Demo USDC", process.env.NEXT_PUBLIC_USDC_ADDRESS || ""],
  ["TeleporterMessenger (ICM)", "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf"],
];

export default async function ExplorerHome({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  if (q && isHash(q)) redirect(`/l1/tx/${q}`);
  if (q && isAddress(q)) redirect(`/l1/address/${q}`);
  const c = await chainInfo();
  return (
    <Shell title={c.name}>
      <form className="border-b border-ink/10 px-5 py-3">
        <input name="q" placeholder="Search a tx hash or an address" className="w-full rounded-xl bg-canvas px-4 py-2.5 font-mono text-sm outline-none" />
      </form>
      <Row k="Chain ID">{c.chainId}</Row>
      <Row k="Latest block">
        {c.height.toString()} · {when(c.time)}
      </Row>
      <Row k="Gas token">{c.symbol}</Row>
      <Row k="Gas price">{formatUnits(c.gasPrice, 9)} gwei</Row>
      {CONTRACTS.filter(([, a]) => a).map(([n, a]) => (
        <Row key={n} k={n}>
          <Addr a={a} />
        </Row>
      ))}
    </Shell>
  );
}
