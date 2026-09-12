#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
const force = process.argv.includes('--force');

if (existsSync(envPath) && !force) {
  console.log('⚠️  .env file already exists! Pass --force to overwrite.');
  process.exit(0);
}

// 24 random bytes in hex (48 chars) — hex is alphanumeric so no URI encoding needed
const dbPassword = randomBytes(24).toString('hex');

// 32 random bytes in hex (64 chars / 256-bit entropy) for JWT signing
const jwtSecret = randomBytes(32).toString('hex');

const envContent = `# Rosharan Palanaeum — Environment Configuration
# Generated on: ${new Date().toISOString()}

# PostgreSQL Database Password (used by db service)
POSTGRES_PASSWORD=${dbPassword}

# PostgreSQL Connection String (used by app service)
DATABASE_URL=postgresql://rosharan:${dbPassword}@db:5432/rosharan_db

# Secret key for JWT signing and verification (HS256)
JWT_SECRET=${jwtSecret}
`;

writeFileSync(envPath, envContent, { mode: 0o600 });
console.log('✅ Generated secure .env file with fresh POSTGRES_PASSWORD and JWT_SECRET.');
