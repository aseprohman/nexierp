"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          refetchOnWindowFocus: false,
          retry: 1,
        },
      },
    });
    if (process.env.NODE_ENV !== "production") {
      client.getQueryCache().subscribe((event) => {
        const error = (
          event as unknown as {
            error?: unknown;
            query?: { queryKey?: unknown };
          }
        ).error;
        if (error) {
          console.error("[query-error]", event.query?.queryKey, error);
        }
      });
    }
    return client;
  });

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster position="top-right" />
    </QueryClientProvider>
  );
}
