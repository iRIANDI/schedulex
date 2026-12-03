"use client";

import { useSyncExternalStore } from "react";

const subscribeNoop = () => () => {};

/**
 * false during SSR and hydration, true after. Lets components read browser-only state
 * (localStorage, window) without a setState-in-effect cascade or a hydration mismatch.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribeNoop, () => true, () => false);
}
