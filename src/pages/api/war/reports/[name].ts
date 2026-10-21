import type { APIRoute } from 'astro';
import { reportHandlers } from '../../../../lib/report-runtime';
// Name-based reads and payout identity remain compatible. DELETE is now a
// recoverable archive requiring ?expectedRevision=N; stable-ID APIs are preferred.
export const GET:APIRoute=({request,params})=>reportHandlers.loadName(request,params.name);
export const DELETE:APIRoute=({request,params})=>reportHandlers.deleteName(request,params.name);
