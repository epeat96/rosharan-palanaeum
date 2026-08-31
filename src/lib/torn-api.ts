export const rateLimits = new Map<string, number[]>();

export async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function fetchTornApi(url: string, apiKey?: string): Promise<Response> {
  // Try to extract API key from URL if not provided
  if (!apiKey) {
    try {
      const u = new URL(url);
      apiKey = u.searchParams.get('key') || undefined;
    } catch {
      // ignore
    }
  }

  if (apiKey) {
    let history = rateLimits.get(apiKey);
    if (!history) {
      history = [];
      rateLimits.set(apiKey, history);
    }

    const now = Date.now();
    // Prune requests older than 60s
    while (history.length > 0 && history[0] <= now - 60000) {
      history.shift();
    }

    const count = history.length;
    let delayMs = 0;

    if (count >= 100) {
      // Hard block until the oldest request falls out of the 60s window
      delayMs = Math.max(0, history[0] + 60000 - now);
    } else if (count >= 90) {
      delayMs = 2000;
    } else if (count >= 75) {
      delayMs = 1000;
    } else if (count >= 50) {
      delayMs = 500;
    }

    if (delayMs > 0) {
      await sleep(delayMs);
    }

    // Add current request to history
    history.push(Date.now());
  }

  return fetch(url);
}
