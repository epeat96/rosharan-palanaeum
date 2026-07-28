/**
 * Shared Torn API pagination utilities.
 * Ports the pagination guards from fetch_attacks.py / fetch_revives.py.
 */

const REQUEST_DELAY = 500; // ms between requests

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Extracts the 'next' pagination URL from the Torn API response metadata.
 */
export function getNextUrl(data: Record<string, unknown>): string | null {
  try {
    const meta = data._metadata as Record<string, unknown> | undefined;
    const links = meta?.links as Record<string, unknown> | undefined;
    return (links?.next as string) ?? null;
  } catch {
    return null;
  }
}

/**
 * Returns true when the next URL's 'from' >= targetToTs, or if the API
 * signals end-of-data by setting from >= to in the URL itself.
 */
export function isExhausted(nextUrl: string, targetToTs: number): boolean {
  try {
    const url = new URL(nextUrl);
    const fromTs = parseInt(url.searchParams.get('from') ?? '', 10);
    if (isNaN(fromTs)) return false;

    const urlTo = url.searchParams.get('to');
    if (urlTo) {
      const toTs = parseInt(urlTo, 10);
      if (!isNaN(toTs) && fromTs >= toTs) return true;
    }

    return fromTs >= targetToTs;
  } catch {
    return false;
  }
}

/**
 * Returns the 'from' query parameter from a URL, or null.
 */
export function getFromParam(url: string): number | null {
  try {
    const u = new URL(url);
    const val = parseInt(u.searchParams.get('from') ?? '', 10);
    return isNaN(val) ? null : val;
  } catch {
    return null;
  }
}

export interface PaginationResult {
  pages: number;
  totalItems: number;
}

export { REQUEST_DELAY };
