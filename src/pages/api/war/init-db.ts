import type { APIRoute } from 'astro';
import { apiError } from '../../../lib/permissions';

// Migrations belong to restricted operator/deployment commands, never HTTP requests.
export const ALL: APIRoute = () => apiError('Database initialization is unavailable over HTTP', 410);
