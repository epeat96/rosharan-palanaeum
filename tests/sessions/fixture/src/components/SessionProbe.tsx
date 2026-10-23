import {apiFetch} from '../../../../../src/lib/api-client';
import {refreshSession} from '../../../../../src/lib/client-session';
import {useState} from 'react';
export default function SessionProbe(){
  const [state,setState]=useState('');
  async function recheck(){const session=await refreshSession();setState(`${session.status}:${session.reason??''}`);}
  return <><button onClick={()=>void apiFetch('/api/denied')}>Simulate forbidden action</button><button onClick={()=>void recheck()}>Recheck session</button><output aria-label="Session probe state">{state}</output></>;
}
