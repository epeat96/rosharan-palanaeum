import { warControlsUrl } from './war-controls-state';
import { getSessionContext, invalidateSession } from './client-session';
/** Same-origin cookie requests; upstream credentials are resolved exclusively on the server. */
export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const context = getSessionContext();
  const headers = new Headers(options.headers);
  headers.delete('X-Torn-ApiKey'); headers.delete('X-Faction-Id');
  if (options.method && options.method.toUpperCase() !== 'GET' && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
  const response = await fetch(warControlsUrl(import.meta.env.BASE_URL,endpoint), { ...options,credentials:'same-origin',headers });
  if (response.status === 401 || response.status === 403) invalidateSession(response.status===401?'expired':'denied',context);
  return response;
}
