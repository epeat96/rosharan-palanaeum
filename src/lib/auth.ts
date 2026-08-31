import { fetchTornApi } from './torn-api';

// Simple in-memory cache to avoid hammering Torn API for the same API key
const keyToFactionCache = new Map<string, { factionId: number; expires: number }>();

export async function getFactionId(request: Request): Promise<number | null> {
  const apiKey = request.headers.get('X-Torn-ApiKey');
  if (!apiKey) return null;
  
  const now = Date.now();
  const cached = keyToFactionCache.get(apiKey);
  if (cached && cached.expires > now) {
    return cached.factionId;
  }

  try {
    const res = await fetchTornApi(`https://api.torn.com/v2/user?selections=faction&key=${apiKey}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.faction?.id) {
        // Cache for 5 minutes
        keyToFactionCache.set(apiKey, { factionId: data.faction.id, expires: now + 5 * 60 * 1000 });
        return data.faction.id;
      }
    }
  } catch (e) {
    console.error('Failed to fetch faction ID from Torn API:', e);
  }

  // Fallback to header if API call fails but we shouldn't rely on this for security
  // We'll omit it to strictly enforce valid API keys.
  return null;
}
