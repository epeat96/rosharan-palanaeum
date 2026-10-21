import type { APIRoute } from 'astro';
import { reportHandlers } from '../../../../lib/report-runtime';
export const GET:APIRoute=({request})=>reportHandlers.list(request);
export const POST:APIRoute=({request})=>reportHandlers.save(request);
