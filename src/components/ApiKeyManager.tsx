import { useState } from 'react';
import { apiFetch } from '../lib/api-client';
import { useSession, notifySessionChanged, logoutSession } from '../lib/client-session';
import { CredentialNotice } from './AuthGate';
interface Props { /** @deprecated Raw keys are never exposed to browser consumers. */ onKeyChange?: (key:null)=>void }
export default function ApiKeyManager({onKeyChange}:Props) {
  const session=useSession();const [key,setKey]=useState(''),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false);
  async function save(event:React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();if(busy||!key.trim())return;setBusy(true);setMessage('');setError(false);
    try {const response=await apiFetch('/api/auth/login',{method:'POST',body:JSON.stringify({apiKey:key.trim()})});
      if(!response.ok)throw new Error('Cannot use this key. Check the key, your faction and its permissions, then try again.');
      setKey('');onKeyChange?.(null);await notifySessionChanged('login');setMessage('Key replaced. Your old sign-in has ended.');
    }catch{setError(true);setMessage('Cannot use this key. Check the key, your faction and its permissions, then try again.');}finally{setBusy(false);}
  }
  async function clear(){
    setBusy(true);onKeyChange?.(null);
    const result=await logoutSession();
    if(result.isCurrent()) {
      setError(!result.success);
      setMessage(result.success?'Key deleted. You are signed out.':'Sign-out was not confirmed. Your saved key may still be active. Try signing out again.');
    }
    setBusy(false);
  }
  return <section className="card bg-base-100 p-4 sm:p-6 space-y-4 min-w-0" aria-labelledby="key-manager-title"><h2 id="key-manager-title" className="text-xl font-bold">Torn API key</h2>
    <p role="status">{session.user?.hasCredential?'Your Torn key is connected.':'Add a Torn key to connect.'}</p>
    <CredentialNotice />
    <form onSubmit={save} className="space-y-2"><label htmlFor="api-key-input" className="block font-semibold">Replace Torn API key</label><div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap"><input id="api-key-input" type={visible?'text':'password'} value={key} onChange={e=>setKey(e.target.value)} className="input input-bordered min-w-0 w-full sm:flex-1 text-base" style={{minHeight:44}} disabled={busy || session.status==='loading'} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="credential-notice" /><button type="button" onClick={()=>setVisible(v=>!v)} className="btn btn-ghost min-h-11" aria-pressed={visible}>{visible?'Hide':'Show'} key</button><button id="api-key-save-btn" type="submit" disabled={busy||!key.trim()} className="btn btn-primary min-h-11">{busy?'Working…':'Replace key'}</button></div></form>
    <button id="api-key-clear-btn" onClick={clear} disabled={busy} className="btn btn-outline min-h-11">Delete key & sign out</button>
    {message && <p role={error?'alert':'status'} className={error?'text-error':''}>{message}</p>}
  </section>;
}
