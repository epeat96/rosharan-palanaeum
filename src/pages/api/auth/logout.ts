import type { APIRoute } from 'astro';
import { keyToFactionCache, userAuthCache } from '../../../lib/auth';

export const POST: APIRoute = async ({ request }) => {
  const apiKey = request.headers.get('X-Torn-ApiKey');
  
  if (apiKey) {
    keyToFactionCache.delete(apiKey);
    userAuthCache.delete(apiKey);
  }

  return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
