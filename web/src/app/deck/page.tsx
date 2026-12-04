import type { Metadata } from "next";
import { Deck } from "./Deck";

export const metadata: Metadata = { title: "Kalibra · Pitch deck" };

/** The pitch deck. /deck presents one slide at a time; /deck?all=1 lists every slide for printing to PDF. */
export default async function DeckPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { all } = await searchParams;
  return <Deck all={all === "1"} />;
}
