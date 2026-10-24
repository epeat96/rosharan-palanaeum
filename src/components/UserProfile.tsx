import { usePageReady } from '../lib/use-page-ready';
import { useState } from 'react';
import { useSession, logoutSession } from '../lib/client-session';
import { warControlsUrl } from '../lib/war-controls-state';
export default function UserProfile() {
  const session=useSession();const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const base=import.meta.env.BASE_URL;
  usePageReady('session', session.status !== 'loading');
  async function leave() {
    setBusy(true);setError('');
    const result=await logoutSession();
    if(result.isCurrent()) {
      if(result.success)window.location.assign(warControlsUrl(base,'/login'));
      else setError('Sign-out was not confirmed. Your saved key may still be active. Try signing out again.');
    }
    setBusy(false);
  }
  if(session.status==='loading')return <p role="status" className="text-sm">Checking sign-in…</p>;
  return <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm">
    {session.user ? <p className="min-w-0 break-words font-bold">{session.user.name}</p> : !error && <a className="link min-h-11 inline-flex items-center" target="_blank" rel="noreferrer" title="Sign in in a new tab to keep your unsaved work here" href={warControlsUrl(base,`/login?reauth=1&returnTo=${encodeURIComponent(typeof window==='undefined'?'/':window.location.pathname+window.location.search)}`)}>Sign in again</a>}
    {(session.user || error) && <button onClick={leave} disabled={busy} className="btn btn-ghost min-h-11">{busy?'Signing out…':error?'Retry sign-out':'Sign out'}</button>}
    {error && <p role="alert" className="basis-full text-error break-words">{error}</p>}
  </div>;
}
