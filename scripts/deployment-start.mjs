import { validateRuntimeDatabase } from './deployment-db-role.mjs';

try {
  await validateRuntimeDatabase();
} catch (error) {
  console.error(`Deployment startup rejected: ${error.code ? `database ${error.code}` : error.message}`);
  process.exit(1);
}
// Import only after validation; the adapter starts listening during module loading.
await import('../dist/server/entry.mjs');
