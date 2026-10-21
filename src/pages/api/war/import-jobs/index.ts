import type { APIRoute } from 'astro';
import { importJobApi } from '../../../../lib/import-job-api';
export const GET:APIRoute=({request})=>importJobApi.list(request);
export const POST:APIRoute=({request})=>importJobApi.start(request);
