import { useEffect } from 'react';
import { markPageReady } from './page-readiness';

/** Call with a committed success/empty/error state, never merely request start.
 * Readiness is one-shot per document; later refreshes/actions are independent.
 * Keep existing abort/generation/session fences on every data state update.
 */
export function usePageReady(key: string, settled: boolean) {
  useEffect(() => { if (settled) markPageReady(key); }, [key, settled]);
}
