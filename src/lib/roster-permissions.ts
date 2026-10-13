import { checkedRosterJson, rosterBase } from './roster-client';

export interface PermissionMember { id: number; name: string; faction_id: number }
interface PermissionFeedback { kind: 'success' | 'error'; message: string }
interface PermissionSnapshot {
  values: Record<number, boolean>;
  pending: Record<number, boolean>;
  uncertain: Record<number, boolean>;
  feedback: Record<number, PermissionFeedback>;
  ready: boolean;
  reading: boolean;
  error: string | null;
}
const message = (error: unknown) => error instanceof Error ? error.message : 'Request failed. Please retry.';

/** Locks each member synchronously, including the read that confirms a write. */
export class PermissionStore {
  private snapshot: PermissionSnapshot = { values: {}, pending: {}, uncertain: {}, feedback: {}, ready: false, reading: false, error: null };
  private listeners = new Set<() => void>();
  constructor(private read: () => Promise<Record<number, boolean>>, private write: (member: PermissionMember, checked: boolean) => Promise<void>) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private patch(update: Partial<PermissionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...update };
    this.listeners.forEach(listener => listener());
  }

  reload = async (): Promise<boolean> => {
    if (this.snapshot.reading || Object.values(this.snapshot.pending).some(Boolean)) return false;
    this.patch({ reading: true });
    try {
      const values = await this.read();
      const feedback = { ...this.snapshot.feedback };
      for (const id of Object.keys(this.snapshot.uncertain)) {
        if (this.snapshot.uncertain[Number(id)]) feedback[Number(id)] = { kind: 'success', message: `Server permission confirmed: ${values[Number(id)] ? 'enabled' : 'disabled'}.` };
      }
      this.patch({ values, uncertain: {}, feedback, ready: true, error: null });
      return true;
    } catch (error) {
      this.patch({ ready: false, error: message(error) });
      return false;
    } finally { this.patch({ reading: false }); }
  };

  update = async (member: PermissionMember, checked: boolean): Promise<boolean> => {
    const id = member.id;
    if (!this.snapshot.ready || this.snapshot.reading || this.snapshot.pending[id] || this.snapshot.uncertain[id]) return false;
    const previous = this.snapshot.values[id] ?? false;
    this.patch({ pending: { ...this.snapshot.pending, [id]: true }, values: { ...this.snapshot.values, [id]: checked } });
    let writeError = '';
    try { await this.write(member, checked); }
    catch (error) { writeError = message(error); }
    try {
      // POST returns only an acknowledgment; GET supplies the authoritative value.
      const values = await this.read();
      const confirmed = values[id] ?? false;
      const feedback: PermissionFeedback = writeError || confirmed !== checked
        ? { kind: 'error', message: `${writeError || 'The server did not confirm the requested change.'} Server permission confirmed: ${confirmed ? 'enabled' : 'disabled'}. You can retry.` }
        : { kind: 'success', message: `Permission saved and confirmed: ${confirmed ? 'enabled' : 'disabled'}.` };
      // A full read must not overwrite another member's pending optimistic value.
      this.patch({ values: { ...this.snapshot.values, [id]: confirmed }, uncertain: { ...this.snapshot.uncertain, [id]: false }, feedback: { ...this.snapshot.feedback, [id]: feedback } });
    } catch (error) {
      this.patch({ values: { ...this.snapshot.values, [id]: previous }, uncertain: { ...this.snapshot.uncertain, [id]: true }, feedback: { ...this.snapshot.feedback, [id]: {
        kind: 'error', message: `${writeError ? `${writeError} ` : ''}Unable to confirm server permission: ${message(error)} Last confirmed value shown; recheck permissions before editing again.`,
      } } });
    } finally { this.patch({ pending: { ...this.snapshot.pending, [id]: false } }); }
    return true;
  };
}

async function permissionRequest(base: string, key: string | null, options: RequestInit, fetcher: typeof fetch) {
  if (!key) throw new Error('No API key found. Please complete authentication.');
  let response: Response;
  try {
    response = await fetcher(`${rosterBase(base)}/api/admin/users`, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Torn-ApiKey': key } });
  } catch { throw new Error('Network error accessing permissions. Check your connection.'); }
  if (response.status === 401) throw new Error('HTTP 401: Only Leaders and Co-leaders can manage permissions.');
  return checkedRosterJson(response);
}

export async function readPermissions(base: string, key: string | null, fetcher: typeof fetch = fetch): Promise<Record<number, boolean>> {
  const data = await permissionRequest(base, key, { cache: 'no-store' }, fetcher);
  if (!Array.isArray(data) || !data.every(p => p && typeof p.id === 'number' && typeof p.can_edit_guides === 'boolean')) {
    throw new Error('Invalid permission response. Please recheck permissions.');
  }
  return Object.fromEntries(data.map(p => [p.id, p.can_edit_guides]));
}

export async function writePermission(member: PermissionMember, checked: boolean, base: string, key: string | null, fetcher: typeof fetch = fetch): Promise<void> {
  const data = await permissionRequest(base, key, { method: 'POST', body: JSON.stringify({ userId: member.id, name: member.name, faction_id: member.faction_id, can_edit_guides: checked }) }, fetcher);
  if (!data || typeof data !== 'object' || !('success' in data) || data.success !== true) {
    throw new Error('The server did not acknowledge the permission update.');
  }
}
