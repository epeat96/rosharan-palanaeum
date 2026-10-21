import type { APIRoute } from 'astro';
import { reportHandlers } from '../../../../../../lib/report-runtime';
export const GET:APIRoute=({request,params})=>reportHandlers.load(request,params.id);
export const PATCH:APIRoute=({request,params})=>reportHandlers.archive(request,params.id);
