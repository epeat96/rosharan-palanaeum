import type { APIRoute } from 'astro';
import { importJobApi } from '../../../lib/import-job-api';
/** Compatibility URL: enqueues the same durable two-stage job; callers poll its ID. */
export const POST:APIRoute=({request})=>importJobApi.start(request);
