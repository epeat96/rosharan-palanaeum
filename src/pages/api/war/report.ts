import type { APIRoute } from 'astro';
import { reportHandlers } from '../../../lib/report-runtime';
export const GET:APIRoute=({request})=>reportHandlers.live(request);
