#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
const force = process.argv.includes('--force');

if (existsSync(envPath) && !force) {
  console.log('⚠️  .env file already exists! Pass --force to overwrite.');
  process.exit(0);
}

// 24 random bytes in hex (48 chars) — hex is alphanumeric so no URI encoding needed
const dbPassword = randomBytes(24).toString('hex');
const runtimePassword = randomBytes(24).toString('hex');

// 32 random bytes in hex (64 chars / 256-bit entropy) for JWT signing
const jwtSecret = randomBytes(32).toString('hex');
const sessionEncryptionKey = randomBytes(32).toString('base64');

const envContent = `# Rosharan Palanaeum — Environment Configuration
# Generated on: ${new Date().toISOString()}

# PostgreSQL Database Password (used by db service)
POSTGRES_PASSWORD=${dbPassword}

# PostgreSQL runtime role (DML only; never used for migrations)
POSTGRES_RUNTIME_USER=rosharan_runtime
POSTGRES_RUNTIME_PASSWORD=${runtimePassword}
DATABASE_URL=postgresql://rosharan_runtime:${encodeURIComponent(runtimePassword)}@db:5432/rosharan_db

# Restricted deployment step only; do not pass this URL to the application
MIGRATION_DATABASE_URL=postgresql://rosharan:${encodeURIComponent(dbPassword)}@db:5432/rosharan_db

# Secret key for JWT signing and verification (HS256)
JWT_SECRET=${jwtSecret}

# Independent AES-256-GCM server session encryption material
SESSION_ENCRYPTION_KEY=${sessionEncryptionKey}
# Comma-separated old base64 keys only during bounded operator rotation
SESSION_ENCRYPTION_PREVIOUS_KEYS=

# Create a fresh htpasswd file OUTSIDE the repository and mount it in Traefik.
# This path is inside the Traefik container, not the application container.
TRAEFIK_BASIC_AUTH_USERSFILE=/run/secrets/rosharan-basic-auth
`;

// Atomic replacement also restores mode 0600 when --force replaces a permissive
// existing file. Exclusive creation prevents following an attacker-created link.
const temporaryPath = `${envPath}.${randomBytes(8).toString('hex')}.tmp`;
try {
  writeFileSync(temporaryPath, envContent, { mode: 0o600, flag: 'wx' });
  renameSync(temporaryPath, envPath);
} finally {
  if (existsSync(temporaryPath)) unlinkSync(temporaryPath);
}
console.log('✅ Generated secure .env file with fresh POSTGRES_PASSWORD and JWT_SECRET.');
