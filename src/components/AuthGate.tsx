import { usePageReady } from '../lib/use-page-ready';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api-client';
import { notifySessionChanged, clearLegacyCredentials } from '../lib/client-session';
import { safeReturnTarget } from '../lib/return-target';
export function CredentialNotice() {
  return <div className="text-sm text-base-content/80 space-y-2" id="credential-notice">
    <p>Your key is encrypted on the server for up to 7 days, with a 12-hour idle limit. Your browser receives a signed, HttpOnly session cookie; the key is never saved in browser storage. Signing protects the cookie’s integrity; it does not encrypt it.</p>
    <p>Signing out deletes this session’s stored key and revokes its cookie. Replacing the key revokes the previous session. You can also revoke the key in Torn’s API settings.</p>
    <details><summary className="cursor-pointer min-h-11 flex items-center underline">Minimum Torn permissions</summary>
      <ul className="list-disc pl-5 space-y-1">
        <li>Sign-in and guides: user <code>basic</code> and <code>faction</code> selections to verify your identity and membership.</li>
        <li>Roster and dashboard: faction <code>members</code>.</li>
        <li>War imports: faction <code>attacks</code> and <code>revives</code>; war lookup: <code>rankedwarreport</code>. Your faction position must also permit access to those records.</li>
      </ul>
      <p className="mt-2">Create a custom key with only the selections you use in <a className="link" href="https://www.torn.com/preferences.php#tab=api" target="_blank" rel="noreferrer">Torn API settings</a>. Full access is unnecessary. <a className="link" href="https://www.torn.com/api.html" target="_blank" rel="noreferrer">Check Torn’s selection permissions</a>.</p>
    </details>
  </div>;
}
export default function AuthGate({ initiallyAuthenticated = false, returnTo = '/' }: { initiallyAuthenticated?: boolean; returnTo?: string }) {
  const [ready,setReady]=useState(false);
  useEffect(()=>setReady(true),[]);
  usePageReady('login', ready);
  const [key,setKey]=useState(''),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  if(initiallyAuthenticated) return null;
  async function submit(event:React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();if(busy || !key.trim())return;setBusy(true);setError('');clearLegacyCredentials();
    try {
      const response=await apiFetch('/api/auth/login',{method:'POST',body:JSON.stringify({apiKey:key.trim()})});
      if(!response.ok) {
        setError(response.status===403?'Membership in Rosharan Alliance, Vanguard or Citadel is required.':response.status===401?'Torn rejected this key. Check its value and required selections.':response.status===429?'The request limit was reached. Wait a minute and retry.':'Sign-in is temporarily unavailable. Your destination is saved; please retry.');return;
      }
      setKey('');void notifySessionChanged('login');
      window.location.assign(safeReturnTarget(returnTo,import.meta.env.BASE_URL));
    } catch {setError('Could not reach the server. Your destination is saved; please retry.');}
    finally {setBusy(false);}
  }
  return <main id="main-content" tabIndex={-1} className="min-h-dvh w-full min-w-0 flex items-center justify-center p-4 sm:p-8 bg-base-200">
    <section className="w-full max-w-lg min-w-0 space-y-5" aria-labelledby="login-title">
      <div><p className="font-cinzel text-sm tracking-widest text-primary mb-2">Rosharan Palanaeum</p><h1 id="login-title" className="text-3xl font-bold header-title">Enter the archives</h1><p className="mt-2">For Rosharan Alliance, Vanguard and Citadel members.</p></div>
      <form onSubmit={submit} className="theme-panel theme-panel-body space-y-4" aria-busy={!ready||busy}>
        <div><label htmlFor="auth-api-key-input" className="block font-semibold mb-2">Torn API key</label>
          <div className="flex min-w-0 flex-wrap gap-2"><input id="auth-api-key-input" type={visible?'text':'password'} value={key} onChange={event=>setKey(event.target.value)} className="input input-bordered min-w-0 w-full flex-1 text-base" style={{minHeight:44}} autoComplete="off" autoCapitalize="none" spellCheck={false} required disabled={!ready||busy} aria-invalid={!!error} aria-describedby={error?'login-error credential-notice':'credential-notice'} />
            <button type="button" onClick={()=>setVisible(value=>!value)} className="btn btn-ghost min-h-11" aria-controls="auth-api-key-input" aria-pressed={visible}>{visible?'Hide':'Show'} key</button></div>
        </div>
        {error && <p id="login-error" role="alert" className="text-error">{error}</p>}
        <button id="auth-verify-btn" type="submit" disabled={!ready || busy || !key.trim()} className="btn btn-primary w-full min-h-11">{!ready?'Preparing sign-in…':busy?'Verifying…':'Verify & Enter'}</button>
        <p role="status" aria-live="polite" className="text-sm">{busy?'Checking your current Torn membership…':''}</p>
      </form>
      <CredentialNotice />
    </section>
  </main>;
}
