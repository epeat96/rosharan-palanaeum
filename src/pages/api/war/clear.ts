import type { APIRoute } from 'astro';
import { importJobApi } from '../../../lib/import-job-api';
export const POST:APIRoute=({request})=>importJobApi.clear(request);
