import { defineConfig } from 'drizzle-kit';
// Generation consumes the exported schema; credentials must be supplied explicitly.

export default defineConfig({
  schema: './src/lib/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
