// Loading threshold (DUX19, A-U9-4): a request-driven wait shows nothing until it has lasted LOADING_DELAY_MS.
import { useEffect, useState, type ReactNode } from 'react';

export const LOADING_DELAY_MS = 200;

/** False until `on` has stayed true for `delayMs`; false at once when `on` turns false. */
export function useDelayedFlag(on: boolean, delayMs: number = LOADING_DELAY_MS): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) {
      setShown(false);
      return undefined;
    }
    const id = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(id);
  }, [on, delayMs]);
  return on && shown;
}

/** Renders `children` only once it has been mounted for LOADING_DELAY_MS (Suspense fallbacks, "Loading…" lines). */
export function Delayed({ children }: { children: ReactNode }): ReactNode {
  return useDelayedFlag(true) ? children : null;
}
