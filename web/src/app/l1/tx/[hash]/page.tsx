import { notFound } from "next/navigation";
import { isHash } from "viem";
import { label, txInfo } from "../../explorer";
import { Addr, Row, Shell, when } from "../../ui";

export const dynamic = "force-dynamic";

export default async function TxPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  if (!isHash(hash)) notFound();
  const tx = await txInfo(hash).catch(() => null);
  if (!tx) notFound();
  return (
    <Shell title="Transaction">
      <Row k="Hash">
        <span className="font-mono">{tx.hash}</span>
      </Row>
      <Row k="Status">{tx.status === "success" ? "✓ Success" : "✗ Reverted"}</Row>
      <Row k="Method">
        <span className="font-mono">{tx.method}</span>
      </Row>
      <Row k="Block">
        {tx.block.toString()} · {when(tx.time)}
      </Row>
      <Row k="From">
        <Addr a={tx.from} name={label(tx.from)} />
      </Row>
      <Row k={tx.created ? "Created" : "To"}>
        <Addr a={tx.to} name={label(tx.to)} />
      </Row>
      <Row k="Value">{tx.value}</Row>
      <Row k="Fee">{tx.fee}</Row>
      <Row k="Gas used">{tx.gasUsed.toString()}</Row>
      <Row k="Events">{tx.logs}</Row>
    </Shell>
  );
}
