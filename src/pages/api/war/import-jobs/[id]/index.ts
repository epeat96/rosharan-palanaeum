import type { APIRoute } from 'astro';
import { importJobApi } from '../../../../../lib/import-job-api';
export const GET:APIRoute=({request,params})=>importJobApi.get(request,params.id??'');
