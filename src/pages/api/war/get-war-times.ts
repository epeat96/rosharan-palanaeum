import type { APIRoute } from 'astro';
import { fetchTornApi } from '../../../lib/torn-api';
import { requireFreshUserAuth, getRequestTornKey } from '../../../lib/auth';
import { RequestLimitError } from '../../../lib/request-limits';
import { UpstreamError } from '../../../lib/upstream-fetch';
import { retryAfterSeconds } from '../../../lib/import-credential';
import { apiError, canManageReports, jsonResponse, serverError } from '../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = await requireFreshUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!canManageReports(auth)) return apiError('Commander rank or above required', 403);
    const url = new URL(request.url);
    const warId = url.searchParams.get('warId');
    const apiKey = await getRequestTornKey(request);

    if (!apiKey) return apiError('Session credential unavailable. Sign in again.', 401);
    if (!warId) {
      return apiError('Missing warId', 400);
    }

    // Validate warId is a positive integer to prevent path manipulation
    const warIdNum = parseInt(warId, 10);
    if (!Number.isSafeInteger(warIdNum) || warIdNum <= 0 || String(warIdNum) !== warId) {
      return apiError('Invalid warId', 400);
    }

    const searchParams = new URLSearchParams({
      key: apiKey,
    });
    const res = await fetchTornApi(`https://api.torn.com/v2/faction/${warIdNum}/rankedwarreport?${searchParams.toString()}`, apiKey);
    if (res.status === 429) throw new RequestLimitError(retryAfterSeconds(res));
    if (!res.ok) {
      return apiError('Failed to fetch war report', res.status);
    }

    const data = await res.json();
    if (!data.rankedwarreport) {
      return apiError('Invalid response from Torn API', 400);
    }

    const { start, end, winner } = data.rankedwarreport;
    const ourFactionId = auth.factionId;
    
    let warResult = 'unknown';
    if (ourFactionId && winner) {
      warResult = ourFactionId === winner ? 'victory' : 'defeat';
    }

    return jsonResponse({ start, end, warResult });
  } catch (error) {
    if (error instanceof RequestLimitError || error instanceof UpstreamError) {
      const response = apiError(error.message, error.status);
      if (error instanceof RequestLimitError) response.headers.set('Retry-After', String(error.retryAfter));
      return response;
    }
    return serverError('Load war times');
  }
};
