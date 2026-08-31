import type { APIRoute } from 'astro';
import { fetchTornApi } from '../../../lib/torn-api';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const warId = url.searchParams.get('warId');
    const apiKey = request.headers.get('X-Torn-ApiKey');

    if (!warId || !apiKey) {
      return new Response(JSON.stringify({ error: 'Missing warId or API key' }), { status: 400 });
    }

    const res = await fetchTornApi(`https://api.torn.com/v2/faction/${warId}/rankedwarreport?key=${apiKey}`);
    if (!res.ok) {
      return new Response(JSON.stringify({ error: 'Failed to fetch war report' }), { status: res.status });
    }

    const data = await res.json();
    if (!data.rankedwarreport) {
      return new Response(JSON.stringify({ error: 'Invalid response from Torn API' }), { status: 400 });
    }

    const { start, end } = data.rankedwarreport;
    return new Response(JSON.stringify({ start, end }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
