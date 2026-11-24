"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AppModuleKey, ModuleRegistryView } from "@nexierp/schemas";
import { fetchModuleRegistry } from "@/modules/core/api";

/** Query key untuk registry modul — invalidate setelah toggle. */
export const MODULES_QUERY_KEY = ["system", "modules"] as const;

/**
 * Registry modul dinamis dari backend NestJS-PostgreSQL (GET /system/modules).
 * `undefined` (sedang memuat) diperlakukan SEMUA aktif agar tidak flicker.
 */
export function useModuleRegistry() {
  return useQuery({
    queryKey: MODULES_QUERY_KEY,
    queryFn: fetchModuleRegistry,
    staleTime: 30_000,
  });
}

export function useEnabledModuleKeys(): Set<AppModuleKey> | undefined {
  const { data } = useModuleRegistry();
  if (!data) return undefined;
  return new Set(
    data.filter((m) => m.enabled).map((m) => m.key as AppModuleKey),
  );
}

export function useInvalidateModules() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: MODULES_QUERY_KEY });
}

export function isModuleEnabled(
  registry: ModuleRegistryView[] | undefined,
  key: AppModuleKey | string,
): boolean {
  if (!registry) return true; // belum termuat — anggap aktif (anti-flicker)
  return registry.find((m) => m.key === key)?.enabled ?? true;
}
