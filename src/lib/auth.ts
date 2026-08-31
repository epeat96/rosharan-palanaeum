import { fetchTornApi } from './torn-api';

// Simple in-memory cache to avoid hammering Torn API for the same API key
export const keyToFactionCache = new Map<string, { factionId: number; expires: number }>();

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

export const userAuthCache = new Map<string, { data: { id: number, name: string, factionId: number, position: string }, expires: number }>();

export async function getUserAuth(request: Request): Promise<{ id: number, name: string, factionId: number, position: string } | null> {
  const apiKey = request.headers.get('X-Torn-ApiKey');
  if (!apiKey) return null;
  
  const now = Date.now();
  const cached = userAuthCache.get(apiKey);
  if (cached && cached.expires > now) {
    return cached.data;
  }
  
  try {
    const res = await fetchTornApi(`https://api.torn.com/v2/user?selections=profile,faction&key=${apiKey}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.profile?.id && data?.faction?.id) {
        const authData = {
          id: data.profile.id,
          name: data.profile.name,
          factionId: data.faction.id,
          position: data.faction.position
        };
        // Cache for 30 minutes
        userAuthCache.set(apiKey, { data: authData, expires: now + 30 * 60 * 1000 });
        return authData;
      }
    }
  } catch (e) {
    console.error('Failed to fetch user auth from Torn API:', e);
  }

  return null;
}
