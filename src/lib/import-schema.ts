import { pgTable, uuid, text, bigint, jsonb, boolean, primaryKey, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ImportJob } from './import-job-types';
const num = (name: string) => bigint(name, { mode: 'number' });
export const importJobs = pgTable('import_jobs', {
  id: uuid('id').primaryKey(), sessionId: text('session_id').notNull(), userId: num('user_id').notNull(), factionId: num('faction_id').notNull(),
  from: num('range_from').notNull(), to: num('range_to').notNull(), status: text('status').notNull(), stages: jsonb('stages').$type<ImportJob['stages']>().notNull(),
  cancelRequested: boolean('cancel_requested').notNull().default(false), createdAt: num('created_at').notNull(), updatedAt: num('updated_at').notNull(),
  leaseToken: uuid('lease_token'), leaseUntil: num('lease_until'), workerId: text('worker_id'),
}, t => [uniqueIndex('import_jobs_active_session').on(t.sessionId,t.factionId).where(sql`${t.status} in ('queued','running')`),
  index('import_jobs_claim').on(t.status,t.leaseUntil,t.createdAt),index('import_jobs_owner').on(t.sessionId,t.userId,t.factionId,t.createdAt.desc()),
  check('import_jobs_range',sql`${t.from}>0 and ${t.to}>${t.from} and ${t.to}-${t.from}<=2678400`),
  check('import_jobs_status',sql`${t.status} in ('queued','running','completed','failed','cancelled')`)]);
export const importFactionState = pgTable('import_faction_state', {factionId:num('faction_id').primaryKey(),revision:num('revision').notNull().default(0)});
export const importOwnership = pgTable('import_ownership', {
  kind:text('kind').notNull(),eventId:num('event_id').notNull(),factionId:num('faction_id').notNull(),eventTime:num('event_time').notNull(),
},t=>[primaryKey({columns:[t.kind,t.eventId,t.factionId]}),index('import_ownership_scope').on(t.factionId,t.kind,t.eventTime),check('import_ownership_kind',sql`${t.kind} in ('attacks','revives')`)]);
export const importLegacyRetention = pgTable('import_legacy_retention',{kind:text('kind').notNull(),eventId:num('event_id').notNull()},t=>[primaryKey({columns:[t.kind,t.eventId]}),check('import_legacy_kind',sql`${t.kind} in ('attacks','revives')`)]);
export const importClearPreviews = pgTable('import_clear_previews',{
  id:uuid('id').primaryKey(),sessionId:text('session_id').notNull(),userId:num('user_id').notNull(),factionId:num('faction_id').notNull(),
  from:num('range_from').notNull(),to:num('range_to').notNull(),revision:num('revision').notNull(),counts:jsonb('counts').notNull(),expiresAt:num('expires_at').notNull(),
});
