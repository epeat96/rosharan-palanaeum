import type { APIRoute } from 'astro';
import { authRequestId, getUserAuth } from '../../../lib/auth';
import { apiError, getCanEditGuides, jsonResponse, serverError } from '../../../lib/permissions';
import { readJsonBody, RequestBodyError } from '../../../lib/request-body';
import { GUIDE_WRITE_MAX_BYTES } from '../../../lib/api-validation';
import { renderGuideMarkdown } from '../../../lib/guide-markdown';

export const POST: APIRoute = async ({ request }) => {
  const requestId = authRequestId(request);
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401, requestId);
    if (!await getCanEditGuides(auth)) return apiError('Forbidden', 403, requestId);
    const body = await readJsonBody(request, { maxBytes: GUIDE_WRITE_MAX_BYTES, timeoutMs: 10000 });
    if (!body || typeof body !== 'object' || Array.isArray(body) || !('content' in body)
      || typeof body.content !== 'string' || new TextEncoder().encode(body.content).byteLength > 1048576) {
      return apiError('Content must be Markdown text of at most 1 MiB', 400, requestId);
    }
    return jsonResponse({ html: renderGuideMarkdown(body.content) }, 200, requestId);
  } catch (error) {
    return error instanceof RequestBodyError ? apiError(error.message, error.status, requestId) : serverError('Preview guide', requestId);
  }
};
