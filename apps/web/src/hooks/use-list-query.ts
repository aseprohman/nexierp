"use client";

/**
 * Hook list paginasi server generik (L1) — hasil audit reusable-coder
 * (E5b). Data tidak flicker saat ganti halaman/filter (keepPreviousData).
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { fetchPage, type ListParams } from "@/lib/list-page";

export function useListQuery<T>(
  queryKey: readonly unknown[],
  path: string,
  params: ListParams,
  opts?: { enabled?: boolean; refetchInterval?: number },
) {
  return useQuery({
    queryKey,
    queryFn: () => fetchPage<T>(path, params),
    placeholderData: keepPreviousData,
    enabled: opts?.enabled,
    refetchInterval: opts?.refetchInterval,
  });
}
