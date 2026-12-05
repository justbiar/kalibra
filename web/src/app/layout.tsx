import type { Metadata } from "next";
import { Archivo, DM_Sans, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { DemoBar } from "@/components/DemoBar";

const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["italic"] });

export const metadata: Metadata = {
  title: "Kalibra · Expert RLHF paid in USDC on Avalanche",
  description:
    "Decentralized AI data labeling and RLHF market: experts stake to join, companies escrow USDC, payouts are claimed on Avalanche.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${dmSans.variable} ${archivo.variable} ${geistMono.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Providers>
          {children}
          <DemoBar />
        </Providers>
      </body>
    </html>
  );
}
