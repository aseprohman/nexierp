"use client";

import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};

/** Hindari hydration mismatch: true setelah komponen ter-mount di client. */
export function useHydrated() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}
