import type { APIRoute } from 'astro';
import { authRequestId, requireFreshUserAuth } from '../../lib/auth';
import { db } from '../../lib/db';
import { apiError, getCanEditGuides, jsonResponse, serverError, type UserAuth } from '../../lib/permissions';
import { readJsonBody, RequestBodyError } from '../../lib/request-body';
import { parseGuideFields, ValidationError, GUIDE_WRITE_MAX_BYTES, SMALL_MUTATION_MAX_BYTES } from '../../lib/api-validation';
import { createGuide, updateGuide, deleteGuide } from '../../lib/guide-store';
import { recordSecurityEvent } from '../../lib/security-events';

async function save(request: Request, editing: boolean): Promise<Response> {
  const requestId = authRequestId(request);
  let actor: UserAuth | null = null;
  const finish = async (response: Response) => {
    await recordSecurityEvent({ event: 'guide', action: editing ? 'guide_update' : 'guide_create',
      outcome: response.ok ? 'success' : response.status >= 500 ? 'failure' : 'denied', requestId,
      ...(actor ? { actorId: actor.id, factionId: actor.factionId } : {}), scope: { type: 'family' } });
    return response;
  };
  const error = (message: string, status: number) => finish(apiError(message, status, requestId));
  try {
    actor = await requireFreshUserAuth(request);
    if (!actor) return error('Unauthorized', 401);
    if (!await getCanEditGuides(actor)) return error('Forbidden', 403);
    const body = await readJsonBody(request, { maxBytes: GUIDE_WRITE_MAX_BYTES, timeoutMs: 10000 });
    if (!editing && body && typeof body === 'object' && ('originalSlug' in body || 'expectedRevision' in body)) {
      return error('Use Save Changes to update an existing guide', 400);
    }
    const fields = parseGuideFields(body);
    if (!editing) {
      const created = await createGuide(db, fields, actor);
      return created ? finish(jsonResponse({ success: true, slug: created.slug, revision: created.revision }, 201, requestId))
        : error('That URL slug already exists. Choose another slug; the existing guide was not changed.', 409);
    }
    const envelope = body as Record<string, unknown>;
    if (typeof envelope.originalSlug !== 'string' || envelope.originalSlug !== fields.slug) {
      return error('Published URL slugs are permanent. Keep the original slug.', 400);
    }
    if (!Number.isSafeInteger(envelope.expectedRevision) || Number(envelope.expectedRevision) < 1
      || Number(envelope.expectedRevision) >= 2147483647) return error('A valid original guide revision is required', 400);
    if (typeof envelope.guideId !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(envelope.guideId)) {
      return error('Open the latest guide before saving changes.', 400);
    }
    const result = await updateGuide(db, envelope.originalSlug, Number(envelope.expectedRevision), fields, actor, envelope.guideId);
    if (result.kind === 'missing') return error('Guide not found', 404);
    if (result.kind === 'conflict') return error('This guide changed since you opened it. Your draft is kept. Open the latest guide and compare before applying your changes.', 409);
    if (result.kind === 'invalid-identity') return error('Published URL slugs are permanent', 400);
    return finish(jsonResponse({ success: true, slug: result.guide.slug, revision: result.guide.revision, unchanged: result.kind === 'unchanged' }, 200, requestId));
  } catch (caught) {
    return caught instanceof RequestBodyError || caught instanceof ValidationError
      ? error(caught.message, caught.status) : finish(serverError('Save guide', requestId));
  }
}
export const POST: APIRoute = ({ request }) => save(request, false);
export const PATCH: APIRoute = ({ request }) => save(request, true);

export const DELETE: APIRoute = async ({ request }) => {
  const requestId = authRequestId(request);
  let actor: UserAuth | null = null;
  const finish = async (response: Response) => {
    await recordSecurityEvent({ event: 'guide', action: 'guide_delete',
      outcome: response.ok ? 'success' : response.status >= 500 ? 'failure' : 'denied', requestId,
      ...(actor ? { actorId: actor.id, factionId: actor.factionId } : {}), scope: { type: 'family' } });
    return response;
  };
  // Only these branches can prove the mutation never matched a guide. A generic
  // server failure (including a lost commit acknowledgement) carries no proof.
  const error = (message: string, status: number) => finish(jsonResponse({ error: message, requestId, deletionRejected: true }, status, requestId));
  try {
    actor = await requireFreshUserAuth(request);
    if (!actor) return error('Sign in again to delete this guide.', 401);
    if (!await getCanEditGuides(actor)) return error('You do not have permission to delete guides.', 403);
    const body = await readJsonBody(request, { maxBytes: SMALL_MUTATION_MAX_BYTES, timeoutMs: 10000 });
    if (!body || typeof body !== 'object' || Array.isArray(body)) return error('Choose a guide to delete.', 400);
    const { originalSlug, expectedRevision, guideId } = body as Record<string, unknown>;
    if (typeof originalSlug !== 'string' || originalSlug.length > 200
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(originalSlug)
      || typeof guideId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(guideId)
      || !Number.isSafeInteger(expectedRevision) || Number(expectedRevision) < 1 || Number(expectedRevision) > 2147483647) {
      return error('Open the latest guide before deleting it.', 400);
    }
    const result = await deleteGuide(db, originalSlug, Number(expectedRevision), guideId);
    if (result.kind === 'missing') return error('This guide was already deleted. Return to guides.', 404);
    if (result.kind === 'conflict') return error('This guide changed. Open the latest guide before deleting it.', 409);
    return finish(jsonResponse({ success: true }, 200, requestId));
  } catch (caught) {
    return caught instanceof RequestBodyError ? error(caught.message, caught.status) : finish(serverError('Delete guide', requestId));
  }
};
