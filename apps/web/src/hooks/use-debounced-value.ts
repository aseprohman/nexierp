"use client";

import { useEffect, useState } from "react";

/**
 * Nilai yang tertunda `delayMs` — untuk search server-side agar query tidak
 * dijalankan setiap ketikan (pola paging server, bukan usePaged client).
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}
