import { warControlsUrl } from './war-controls-state';

/**
 * Centralized fetch wrapper for frontend API calls.
 * Automatically handles:
 * - Base URL resolution
 * - credentials: 'same-origin' (for basic auth / cookies)
 * - Torn API Key injection from localStorage
 * - Defaulting to JSON for POST requests
 */

export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const url = warControlsUrl(import.meta.env.BASE_URL, endpoint);

  // Grab the key from local storage if running in the browser
  let apiKey = '';
  let factionId = '';
  if (typeof window !== 'undefined') {
    try {
      apiKey = localStorage.getItem('rosharan_torn_api_key') || '';
      factionId = localStorage.getItem('rosharan_faction_id') || '';
    } catch {
      // Ignore localStorage errors
    }
  }

  const defaultHeaders: Record<string, string> = {};
  if (apiKey) {
    defaultHeaders['X-Torn-ApiKey'] = apiKey;
  }
  if (factionId) {
    defaultHeaders['X-Faction-Id'] = factionId;
  }
  
  if (options.method && options.method.toUpperCase() !== 'GET') {
    defaultHeaders['Content-Type'] = 'application/json';
  }

  const mergedOptions: RequestInit = {
    ...options,
    credentials: 'same-origin', // Crucial for Traefik Basic Auth
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
  };

  return fetch(url, mergedOptions);
}
