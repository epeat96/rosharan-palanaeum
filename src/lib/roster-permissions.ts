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
  private uncertainWrites = new Map<number, boolean>();
  constructor(
    private read: () => Promise<Record<number, boolean>>,
    private write: (member: PermissionMember, checked: boolean) => Promise<void>,
    private onConfirmedWrite: () => void = () => {},
  ) {}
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
    let confirmedWrite = false;
    try {
      const values = await this.read();
      const feedback = { ...this.snapshot.feedback };
      for (const id of Object.keys(this.snapshot.uncertain)) {
        if (this.snapshot.uncertain[Number(id)]) feedback[Number(id)] = { kind: 'success', message: `Server permission confirmed: ${values[Number(id)] ? 'enabled' : 'disabled'}.` };
      }
      confirmedWrite = [...this.uncertainWrites].some(([id, checked]) => (values[id] ?? false) === checked);
      // A successful authoritative read settles every uncertain attempt, even
      // a mismatch. Later unrelated refreshes must not announce those writes.
      this.uncertainWrites.clear();
      this.patch({ values, uncertain: {}, feedback, ready: true, error: null });
    } catch (error) {
      this.patch({ ready: false, error: message(error) });
      return false;
    } finally { this.patch({ reading: false }); }
    if (confirmedWrite) this.onConfirmedWrite();
    return true;
  };

  update = async (member: PermissionMember, checked: boolean): Promise<boolean> => {
    const id = member.id;
    if (!this.snapshot.ready || this.snapshot.reading || this.snapshot.pending[id] || this.snapshot.uncertain[id]) return false;
    const previous = this.snapshot.values[id] ?? false;
    this.patch({ pending: { ...this.snapshot.pending, [id]: true }, values: { ...this.snapshot.values, [id]: checked } });
    let writeError = '';
    let confirmedWrite = false;
    try { await this.write(member, checked); }
    catch (error) { writeError = message(error); }
    try {
      // POST returns only an acknowledgment; GET supplies the authoritative value.
      const values = await this.read();
      const confirmed = values[id] ?? false;
      confirmedWrite = confirmed === checked;
      const feedback: PermissionFeedback = writeError || confirmed !== checked
        ? { kind: 'error', message: `${writeError || 'The server did not confirm the requested change.'} Server permission confirmed: ${confirmed ? 'enabled' : 'disabled'}. You can retry.` }
        : { kind: 'success', message: `Permission saved and confirmed: ${confirmed ? 'enabled' : 'disabled'}.` };
      // A full read must not overwrite another member's pending optimistic value.
      this.patch({ values: { ...this.snapshot.values, [id]: confirmed }, uncertain: { ...this.snapshot.uncertain, [id]: false }, feedback: { ...this.snapshot.feedback, [id]: feedback } });
    } catch (error) {
      this.uncertainWrites.set(id, checked);
      this.patch({ values: { ...this.snapshot.values, [id]: previous }, uncertain: { ...this.snapshot.uncertain, [id]: true }, feedback: { ...this.snapshot.feedback, [id]: {
        kind: 'error', message: `${writeError ? `${writeError} ` : ''}Unable to confirm server permission: ${message(error)} Last confirmed value shown; recheck permissions before editing again.`,
      } } });
    } finally { this.patch({ pending: { ...this.snapshot.pending, [id]: false } }); }
    if (confirmedWrite) this.onConfirmedWrite();
    return true;
  };
}

async function permissionRequest(base: string, _legacyKey: string | null, options: RequestInit, fetcher: typeof fetch) {
  let response: Response;
  try {
    response = await fetcher(`${rosterBase(base)}/api/admin/users`, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
  } catch { throw new Error('Network error accessing permissions. Check your connection.'); }
  if (response.status === 401) throw new Error('HTTP 401: Only Leaders and Co-leaders can manage permissions.');
  return checkedRosterJson(response);
}

export async function readPermissions(base: string, key: string | null = null, fetcher: typeof fetch = fetch): Promise<Record<number, boolean>> {
  const data = await permissionRequest(base, key, { cache: 'no-store' }, fetcher);
  if (!Array.isArray(data) || !data.every(p => p && Number.isSafeInteger(p.id) && p.id > 0 && typeof p.can_edit_guides === 'boolean')) {
    throw new Error('Invalid permission response. Please recheck permissions.');
  }
  return Object.fromEntries(data.map(p => [p.id, p.can_edit_guides]));
}

export async function writePermission(member: PermissionMember, checked: boolean, base: string, key: string | null = null, fetcher: typeof fetch = fetch): Promise<void> {
  const data = await permissionRequest(base, key, { method: 'POST', body: JSON.stringify({ userId: member.id, can_edit_guides: checked }) }, fetcher);
  if (!data || typeof data !== 'object' || !('success' in data) || data.success !== true) {
    throw new Error('The server did not acknowledge the permission update.');
  }
}
