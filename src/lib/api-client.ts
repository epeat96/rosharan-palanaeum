/**
 * Centralized fetch wrapper for frontend API calls.
 * Automatically handles:
 * - Base URL resolution
 * - credentials: 'same-origin' (for basic auth / cookies)
 * - Torn API Key injection from localStorage
 * - Defaulting to JSON for POST requests
 */

export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
  const url = `${base}${endpoint}`;

  // Grab the key from local storage if running in the browser
  let apiKey = '';
  if (typeof window !== 'undefined') {
    try {
      apiKey = localStorage.getItem('rosharan_torn_api_key') || '';
    } catch {
      // Ignore localStorage errors
    }
  }

  const defaultHeaders: Record<string, string> = {};
  if (apiKey) {
    defaultHeaders['Authorization'] = `ApiKey ${apiKey}`;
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
