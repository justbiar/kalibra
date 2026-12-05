"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { config } from "@/lib/wagmi";
import { LangProvider } from "@/lib/i18n";
import type { Lang } from "@/lib/dict";

export function Providers({ children, lang }: { children: ReactNode; lang: Lang }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <LangProvider lang={lang}>{children}</LangProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
