import { createUpstreamFetcher, UpstreamError, validateTornRequest } from './upstream-fetch';
import type { SharedTornBudget } from './shared-torn-budget';
/** Admission wraps each physical upstream request, including createTornClient's cold owner proof. */
export function createSharedTornFetcher(upstream:ReturnType<typeof createUpstreamFetcher>,getBudget:()=>Promise<SharedTornBudget>) {
  const fetch=async(url:string,apiKey?:string,signal?:AbortSignal):Promise<Response>=>{
    const {parsed,key}=validateTornRequest(url,apiKey);
    if(signal?.aborted)throw new UpstreamError('Request aborted',499);
    const budget=await getBudget();await budget.reserve(key);
    if(signal?.aborted)throw new UpstreamError('Request aborted',499);
    const response=await upstream(url,key,signal);
    const data=await response.clone().json().catch(()=>null);
    await budget.noteResponse(key,response.status,data?.error?.code,response.headers.get('Retry-After'));
    if(response.ok&&!data?.error&&parsed.pathname==='/v2/user'&&parsed.searchParams.get('selections')?.split(',').includes('basic')&&Number.isSafeInteger(data?.profile?.id)&&data.profile.id>0){
      await budget.register(key,data.profile.id);
    }
    // Synchronous local owner registration remains compatible. Shared proof registration above is awaited before response release.
    return response;
  };
  return Object.assign(fetch,{registerKeyOwner:upstream.registerKeyOwner,forgetKeyOwner:upstream.forgetKeyOwner,isKeyOwnerKnown:upstream.isKeyOwnerKnown});
}
