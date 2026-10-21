import type { APIRoute } from 'astro';
import { importJobApi } from '../../../../../lib/import-job-api';
export const POST:APIRoute=({request,params})=>importJobApi.retry(request,params.id??'');
