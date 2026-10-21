export interface VerifiedSession {
  id: number; name: string; factionId: number; position: string; hasCredential: boolean;
  can_edit_guides: boolean; can_manage_reports: boolean; can_manage_payouts: boolean; can_manage_permissions: boolean;
}
export type SessionReason = 'expired'|'denied'|'logout'|'switch'|'network';
export interface SessionSnapshot { status: 'loading'|'authenticated'|'anonymous'|'unavailable'; user: VerifiedSession|null; reason?: SessionReason }
export const initialSessionSnapshot: SessionSnapshot = { status: 'loading', user: null };
function verified(value: unknown): value is VerifiedSession {
  const u = value as VerifiedSession;
  return !!u && Number.isSafeInteger(u.id) && u.id > 0 && [55523,53765,56416].includes(u.factionId)
    && typeof u.name === 'string' && !!u.name.trim() && typeof u.position === 'string' && !!u.position.trim()
    && ['hasCredential','can_edit_guides','can_manage_reports','can_manage_payouts','can_manage_permissions'].every(key=>typeof u[key as keyof VerifiedSession] === 'boolean');
}
export function createClientSessionStore(deps: { load(): Promise<Response>; logout(): Promise<Response>; clearLocal(): void; notify(reason: 'logout'): void }) {
  let state = initialSessionSnapshot, generation = 0;
  let pending: Promise<SessionSnapshot>|null = null;
  const listeners = new Set<()=>void>();
  const publish = (next: SessionSnapshot) => { state = next; for (const listener of listeners) listener(); return state; };
  function invalidate(reason: SessionReason) { generation++; pending=null; publish({status:reason === 'network'?'unavailable':'anonymous',user:null,reason}); }
  return {
    getSnapshot: () => state,
    subscribe(listener:()=>void) { listeners.add(listener); return ()=>{listeners.delete(listener);}; },
    invalidate,
    invalidateCapabilities() {
      if (!state.user) return invalidate('denied');
      generation++;pending=null;
      publish({...state,user:{...state.user,can_edit_guides:false,can_manage_reports:false,can_manage_payouts:false,can_manage_permissions:false}});
    },
    refresh(): Promise<SessionSnapshot> {
      if (pending) return pending;
      const revision = generation;
      pending = (async () => {
        try {
          const response = await deps.load();
          const data = response.ok ? await response.json() : null;
          if (revision !== generation) return state;
          if (response.status === 401 || response.status === 403) return publish({status:'anonymous',user:null,reason:response.status===401?'expired':'denied'});
          if (!response.ok || !verified(data)) return publish({status:'unavailable',user:null,reason:'network'});
          const switched = state.user && (state.user.id !== data.id || state.user.factionId !== data.factionId);
          return publish({status:'authenticated',user:data,...(switched?{reason:'switch' as const}:{})});
        } catch { return revision === generation ? publish({status:'unavailable',user:null,reason:'network'}) : state; }
        finally { if (revision === generation) pending = null; }
      })();
      return pending;
    },
    async logout(): Promise<boolean> {
      invalidate('logout');
      try { deps.clearLocal(); } catch { /* Storage may be blocked. */ }
      try {
        const response = await deps.logout();
        if (!response.ok) { publish({status:'unavailable',user:null,reason:'logout'}); return false; }
        publish({status:'anonymous',user:null,reason:'logout'}); return true;
      } catch { publish({status:'unavailable',user:null,reason:'logout'}); return false; }
      finally { deps.notify('logout'); }
    },
  };
}
