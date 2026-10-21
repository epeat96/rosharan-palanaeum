import type { APIRoute } from 'astro';
import { createCspReportHandler } from '../../lib/csp-report';

// Browsers report failures on anonymous login too. This endpoint has no DB/auth dependency.
const report = createCspReportHandler();
export const POST: APIRoute = ({ request }) => report(request);
