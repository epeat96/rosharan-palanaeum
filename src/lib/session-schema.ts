import { pgTable, uuid, text, bigint, jsonb, index } from 'drizzle-orm/pg-core';
import type { UserAuth } from './permissions';
export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey(), refresh_version: bigint('refresh_version', { mode: 'number' }).notNull().default(0), token_hash: text('token_hash').notNull().unique(),
  authority: jsonb('authority').$type<UserAuth>().notNull(), credential: text('credential'),
  created_at: bigint('created_at', { mode: 'number' }).notNull(),
  expires_at: bigint('expires_at', { mode: 'number' }).notNull(),
  last_seen_at: bigint('last_seen_at', { mode: 'number' }).notNull(),
  verified_at: bigint('verified_at', { mode: 'number' }).notNull(),
  revoked_at: bigint('revoked_at', { mode: 'number' }),
}, table => [index('sessions_expiry_idx').on(table.expires_at)]);
