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
      if(!response.ok)throw new Error('Verification failed. Check the key, membership and requested permissions, then retry.');
      setKey('');onKeyChange?.(null);await notifySessionChanged('login');setMessage('Server credential replaced. The previous session was revoked.');
    }catch{setError(true);setMessage('Verification failed. Check the key, membership and requested permissions, then retry.');}finally{setBusy(false);}
  }
  async function clear(){
    setBusy(true);onKeyChange?.(null);
    const result=await logoutSession();
    if(result.isCurrent()) {
      setError(!result.success);
      setMessage(result.success?'Server credential deleted and session revoked.':'Local credentials cleared. Your server session may still be active. Retry clearing the key.');
    }
    setBusy(false);
  }
  return <section className="card bg-base-100 p-4 sm:p-6 space-y-4 min-w-0" aria-labelledby="key-manager-title"><h2 id="key-manager-title" className="text-xl font-bold">Torn credential</h2>
    <p role="status">{session.user?.hasCredential?'An encrypted credential is held for this session.':'Verify a key to connect your session.'}</p>
    <CredentialNotice />
    <form onSubmit={save} className="space-y-2"><label htmlFor="api-key-input" className="block font-semibold">Replace Torn API key</label><div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap"><input id="api-key-input" type={visible?'text':'password'} value={key} onChange={e=>setKey(e.target.value)} className="input input-bordered min-w-0 w-full sm:flex-1 text-base" style={{minHeight:44}} disabled={busy || session.status==='loading'} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="credential-notice" /><button type="button" onClick={()=>setVisible(v=>!v)} className="btn btn-ghost min-h-11" aria-pressed={visible}>{visible?'Hide':'Show'} key</button><button id="api-key-save-btn" type="submit" disabled={busy||!key.trim()} className="btn btn-primary min-h-11">{busy?'Working…':'Verify & replace'}</button></div></form>
    <button id="api-key-clear-btn" onClick={clear} disabled={busy} className="btn btn-outline min-h-11">Delete server key & sign out</button>
    {message && <p role={error?'alert':'status'} className={error?'text-error':''}>{message}</p>}
  </section>;
}
