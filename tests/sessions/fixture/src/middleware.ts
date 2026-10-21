import {defineMiddleware} from 'astro:middleware';
import {getUserAuth} from '../../../../src/lib/auth';
import {safeReturnTarget} from '../../../../src/lib/return-target';
export const onRequest=defineMiddleware(async(context,next)=>{
  const base=import.meta.env.BASE_URL.replace(/\/$/,'');const path=context.url.pathname.slice(base.length);
  if(path.startsWith('/guides/') && !await getUserAuth(context.request))return context.redirect(`${base}/login?returnTo=${encodeURIComponent(safeReturnTarget(context.url.pathname+context.url.search,base))}`);
  const response=await next();response.headers.set('Cache-Control','private, no-store');return response;
});
