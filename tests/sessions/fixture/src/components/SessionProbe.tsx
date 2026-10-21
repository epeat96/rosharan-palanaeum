import {apiFetch} from '../../../../../src/lib/api-client';
export default function SessionProbe(){return <button onClick={()=>void apiFetch('/api/denied')}>Simulate forbidden action</button>;}
