import { useEffect, useSyncExternalStore } from 'react';
import { createClientSessionStore, initialSessionSnapshot, type SessionContext, type SessionReason } from './client-session-store';
import { warControlsUrl } from './war-controls-state';
export type { SessionSnapshot, VerifiedSession } from './client-session-store';
const base = import.meta.env?.BASE_URL ?? '/';
const eventName = 'rosharan_session_changed';
const legacyKeys = ['rosharan_torn_api_key','rosharan_auth_verified','rosharan_player_name','rosharan_player_id','rosharan_faction_name','rosharan_faction_id','rosharan_faction_position','rosharan_can_edit_guides'];
export function clearLegacyCredentials(): void {
  if (typeof window === 'undefined') return;
  for (const storageName of ['localStorage','sessionStorage'] as const) {
    for (const key of legacyKeys) { try { window[storageName].removeItem(key); } catch { /* Never require browser persistence. */ } }
  }
}
let channel: BroadcastChannel | null = null;
let started = false;
function broadcast(reason: 'login'|'logout'|'permissions') {
  try { channel?.postMessage({ reason }); } catch { /* Focus revalidation is the fallback. */ }
  // Fallback for browsers without BroadcastChannel. Contains no identity or credential.
  try { window.localStorage.setItem(eventName, `${reason}:${Date.now()}`); window.localStorage.removeItem(eventName); } catch { /* Blocked storage works with BroadcastChannel/focus. */ }
  window.dispatchEvent(new CustomEvent(eventName, { detail: { reason } }));
}
const store = createClientSessionStore({
  load: () => fetch(warControlsUrl(base,'/api/users/me'),{credentials:'same-origin',cache:'no-store'}),
  logout: () => fetch(warControlsUrl(base,'/api/auth/logout'),{method:'POST',credentials:'same-origin'}),
  clearLocal() {
    clearLegacyCredentials();
    for (const name of ['localStorage','sessionStorage'] as const) {
      try {
        const storage=window[name];
        for (let i=storage.length-1;i>=0;i--) { const key=storage.key(i); if (key?.startsWith('rosharan-guide-draft:v1:')) storage.removeItem(key); }
      } catch { /* Draft persistence is optional. */ }
    }
  },
  notify: broadcast,
});
function start() {
  if (started || typeof window === 'undefined') return; started = true; clearLegacyCredentials();
  const receive = (reason: unknown) => {
    if (!['login','logout','permissions'].includes(String(reason))) return;
    if(reason==='permissions')store.invalidateCapabilities();
    else store.invalidate(reason === 'logout'?'logout':'switch');
    window.dispatchEvent(new CustomEvent(eventName,{detail:{reason}}));
    void store.refresh();
  };
  try { channel = new BroadcastChannel(eventName); channel.onmessage = event => receive(event.data?.reason); } catch { /* Focus fallback. */ }
  window.addEventListener('storage',event=>{ if(event.key===eventName && event.newValue) receive(event.newValue.split(':')[0]); });
  window.addEventListener('focus',()=>{void store.refresh();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') void store.refresh();});
  window.setInterval(()=>{if(document.visibilityState==='visible') void store.refresh();},60000);
}
export function getSessionSnapshot() { return store.getSnapshot(); }
export function getSessionContext() { return store.getContext(); }
export function subscribeSession(listener:()=>void) { start(); return store.subscribe(listener); }
export function refreshSession() { start(); return store.refresh(); }
export function invalidateSession(reason: SessionReason = 'expired', context?: SessionContext) { start(); store.invalidate(reason,context); }
export async function logoutSession() { start(); return store.logout(); }
export async function notifySessionChanged(reason: 'login'|'permissions') {
  start(); clearLegacyCredentials(); if(reason==='permissions')store.invalidateCapabilities();else store.invalidate('switch'); broadcast(reason);
  return store.refresh();
}
export function useSession() {
  const snapshot = useSyncExternalStore(subscribeSession,getSessionSnapshot,()=>initialSessionSnapshot);
  useEffect(()=>{void refreshSession();},[]); return snapshot;
}
