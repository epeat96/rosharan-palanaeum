import type { APIRoute } from 'astro';
import { fetchTornApi } from '../../../lib/torn-api';

export const GET: APIRoute = async ({ params, request }) => {
  const path = params.path;
  if (!path) {
    return new Response(JSON.stringify({ error: 'Missing API path' }), { status: 400 });
  }

  // Get the API key from the X-Torn-ApiKey header sent by the client
  const apiKey = request.headers.get('X-Torn-ApiKey');

  // Verify it exists
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'Missing or invalid X-Torn-ApiKey header' }), { status: 401 });
  }

  // Construct the Torn API URL, forwarding any query parameters (like selections)
  const url = new URL(request.url);
  const searchParams = new URLSearchParams(url.search);
  
  // Add the API key as a query parameter for Torn's API
  searchParams.set('key', apiKey);
  const tornUrl = `https://api.torn.com/v2/${path}?${searchParams.toString()}`;

  try {
    const response = await fetchTornApi(tornUrl);
    const data = await response.json();
    return new Response(JSON.stringify(data), {
      status: response.status,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Failed to proxy request to Torn API' }), { status: 500 });
  }
};
