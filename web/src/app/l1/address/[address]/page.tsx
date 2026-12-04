import { notFound } from "next/navigation";
import { isAddress } from "viem";
import { addressInfo } from "../../explorer";
import { Row, Shell } from "../../ui";

export const dynamic = "force-dynamic";

export default async function AddressPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address)) notFound();
  const a = await addressInfo(address).catch(() => null);
  if (!a) notFound();
  return (
    <Shell title={a.label ?? (a.contract ? "Contract" : "Account")}>
      <Row k="Address">
        <span className="font-mono">{a.address}</span>
      </Row>
      <Row k="Type">{a.contract ? "Contract" : "Account"}</Row>
      <Row k="Balance">{a.balance}</Row>
      <Row k="Nonce">{a.nonce}</Row>
    </Shell>
  );
}
