import { randomUUID } from 'node:crypto';
import { parsePermissionMutation, SMALL_MUTATION_MAX_BYTES, ValidationError } from './api-validation';
import { readJsonBody, RequestBodyError } from './request-body';
import { apiError, canManagePermissions, FAMILY_FACTION_IDS, jsonResponse, serverError, type UserAuth } from './permissions';
import type { SecurityEvent } from './security-events';

type PermissionRow = { id: number; name: string; faction_id: number; can_edit_guides: boolean };
interface Dependencies {
  authenticate: (request: Request) => Promise<UserAuth | null>;
  getKey: (request: Request) => Promise<string | null>;
  fetchRoster: (factionId: number, key: string, signal: AbortSignal) => Promise<Response>;
  persist: (row: PermissionRow) => Promise<void>;
  recordEvent: (event: SecurityEvent) => Promise<void>;
  requestId?: (request: Request) => string;
}
class PermissionError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
function rosterMembers(value: unknown): { id: number; name: string }[] {
  if (!value || typeof value !== 'object' || !('members' in value) || 'error' in value) throw new PermissionError(502, 'Target membership could not be verified');
  const raw = value.members;
  const members: unknown[] = Array.isArray(raw) ? raw
    : raw && typeof raw === 'object' ? Object.entries(raw).map(([id, member]) => ({ ...(member as object), id: /^\d+$/.test(id) ? Number(id) : NaN })) : [];
  if (!raw || typeof raw !== 'object' || members.length > 1000 || members.some(member => {
    if (!member || typeof member !== 'object') return true;
    const { id, name } = member as { id?: unknown; name?: unknown };
    return typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || typeof name !== 'string'
      || !name.trim() || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name);
  })) throw new PermissionError(502, 'Target membership could not be verified');
  const parsed = members as { id: number; name: string }[];
  if (new Set(parsed.map(member => member.id)).size !== parsed.length) throw new PermissionError(502, 'Target membership could not be verified');
  return parsed;
}

/** Fresh auth, streamed schema validation, upstream membership, then one permission write. */
export function createPermissionMutationHandler(dependencies: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const requestId = dependencies.requestId?.(request) ?? randomUUID();
    let auth: UserAuth | null = null;
    let targetId: number | undefined;
    let action: SecurityEvent['action'] = 'guide_edit_change';
    const event = (outcome: SecurityEvent['outcome']) => dependencies.recordEvent({
      event: 'permission', action, outcome, requestId,
      ...(auth ? { actorId: auth.id, factionId: auth.factionId } : {}),
      scope: { type: 'family', ...(targetId ? { targetActorId: targetId } : {}) },
    });
    try {
      auth = await dependencies.authenticate(request);
      if (!auth) throw new PermissionError(401, 'Sign in again to manage permissions.');
      if (!canManagePermissions(auth)) throw new PermissionError(403, 'Only faction leadership may manage permissions.');
      const body = parsePermissionMutation(await readJsonBody(request, { maxBytes: SMALL_MUTATION_MAX_BYTES, timeoutMs: 5000 }));
      targetId = body.userId;
      action = body.can_edit_guides ? 'guide_edit_grant' : 'guide_edit_revoke';
      const key = await dependencies.getKey(request);
      if (!key) throw new PermissionError(401, 'Sign in again to verify target membership.');
      let target: { id: number; name: string; faction_id: number } | undefined;
      for (const factionId of FAMILY_FACTION_IDS) {
        let response: Response;
        let data: unknown;
        try {
          response = await dependencies.fetchRoster(factionId, key, request.signal);
          if (!response.ok) throw new Error();
          data = await response.json();
        } catch { throw new PermissionError(502, 'Target membership could not be verified. Please retry.'); }
        for (const member of rosterMembers(data)) {
          if (member.id !== targetId) continue;
          if (target) throw new PermissionError(502, 'Target membership could not be verified');
          target = { id: member.id, name: member.name, faction_id: factionId };
        }
      }
      if (!target) throw new PermissionError(403, 'Target is not a family member');
      await dependencies.persist({ ...target, can_edit_guides: body.can_edit_guides });
      await event('success');
      return jsonResponse({ success: true }, 200, requestId);
    } catch (error) {
      const known = error instanceof PermissionError || error instanceof RequestBodyError || error instanceof ValidationError;
      await event(known && error.status < 500 ? 'denied' : 'failure');
      return known ? apiError(error.message, error.status, requestId) : serverError('Update member permissions', requestId);
    }
  };
}
