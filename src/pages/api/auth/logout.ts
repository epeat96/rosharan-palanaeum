import type { APIRoute } from 'astro';
import { keyToFactionCache, userAuthCache } from '../../../lib/auth';

export const POST: APIRoute = async ({ request, cookies }) => {
  const apiKey = request.headers.get('X-Torn-ApiKey');
  
  if (apiKey) {
    keyToFactionCache.delete(apiKey);
    userAuthCache.delete(apiKey);
  }

  cookies.delete('rosharan_jwt', { path: '/' });

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
