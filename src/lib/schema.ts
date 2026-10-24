import { pgTable, uuid, bigint, text, integer, doublePrecision, boolean, jsonb } from 'drizzle-orm/pg-core';

export const attacks = pgTable('attacks', {
  id: bigint('id', { mode: 'number' }).primaryKey(),
  code: text('code'),
  started: bigint('started', { mode: 'number' }),
  ended: bigint('ended', { mode: 'number' }),

  attacker_id: bigint('attacker_id', { mode: 'number' }),
  attacker_name: text('attacker_name'),
  attacker_level: integer('attacker_level'),
  attacker_faction_id: bigint('attacker_faction_id', { mode: 'number' }),
  attacker_faction_name: text('attacker_faction_name'),

  defender_id: bigint('defender_id', { mode: 'number' }),
  defender_name: text('defender_name'),
  defender_level: integer('defender_level'),
  defender_faction_id: bigint('defender_faction_id', { mode: 'number' }),
  defender_faction_name: text('defender_faction_name'),

  result: text('result'),
  respect_gain: doublePrecision('respect_gain'),
  respect_loss: doublePrecision('respect_loss'),
  chain: integer('chain'),
  is_interrupted: boolean('is_interrupted').default(false),
  is_stealthed: boolean('is_stealthed').default(false),
  is_raid: boolean('is_raid').default(false),
  is_ranked_war: boolean('is_ranked_war').default(false),

  mod_fair_fight: doublePrecision('mod_fair_fight'),
  mod_war: doublePrecision('mod_war'),
  mod_retaliation: doublePrecision('mod_retaliation'),
  mod_group: doublePrecision('mod_group'),
  mod_overseas: doublePrecision('mod_overseas'),
  mod_chain: doublePrecision('mod_chain'),
  mod_warlord: doublePrecision('mod_warlord'),

  finishing_hit_effects: jsonb('finishing_hit_effects').default('[]'),
}, table => [
  index('attacks_attacker_time_id_idx').on(table.attacker_faction_id, table.started, table.id),
  index('attacks_defender_time_id_idx').on(table.defender_faction_id, table.started, table.id),
]);

export const revives = pgTable('revives', {
  id: bigint('id', { mode: 'number' }).primaryKey(),
  timestamp: bigint('timestamp', { mode: 'number' }),

  reviver_id: bigint('reviver_id', { mode: 'number' }),
  reviver_name: text('reviver_name'),
  reviver_faction_id: bigint('reviver_faction_id', { mode: 'number' }),
  reviver_faction_name: text('reviver_faction_name'),
  reviver_skill: doublePrecision('reviver_skill'),

  target_id: bigint('target_id', { mode: 'number' }),
  target_name: text('target_name'),
  target_faction_id: bigint('target_faction_id', { mode: 'number' }),
  target_faction_name: text('target_faction_name'),

  target_hospital_reason: text('target_hospital_reason'),
  target_early_discharge: boolean('target_early_discharge').default(false),
  target_last_action: bigint('target_last_action', { mode: 'number' }),
  target_online_status: text('target_online_status'),

  success_chance: doublePrecision('success_chance'),
  result: text('result'),
}, table => [
  index('revives_faction_time_id_idx').on(table.reviver_faction_id, table.timestamp, table.id),
]);

import { primaryKey, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const reports = pgTable('reports', {
  id: uuid('id').defaultRandom().notNull().unique(),
  revision: integer('revision').notNull().default(1),
  updated_at: bigint('updated_at', { mode: 'number' }),
  created_by: bigint('created_by', { mode: 'number' }),
  updated_by: bigint('updated_by', { mode: 'number' }),
  archived_at: bigint('archived_at', { mode: 'number' }),
  parent_id: uuid('parent_id'),
  snapshot_trust: text('snapshot_trust').notNull().default('legacy-unverified'),
  versions: jsonb('versions').notNull().default([]),
  name: text('name').notNull(),
  faction_id: bigint('faction_id', { mode: 'number' }).notNull(),
  created_at: bigint('created_at', { mode: 'number' }),
  data: jsonb('data'),
  war_result: text('war_result').default('unknown'),
}, (table) => {
  return {
    pk: primaryKey({ columns: [table.name, table.faction_id] }),
    historyIndex: index('reports_faction_history').on(table.faction_id, table.updated_at.desc(), table.id),
    nameIndex: index('reports_faction_name').on(table.faction_id, sql`lower(${table.name})`),
    revisionPositive: check('reports_revision_positive', sql`${table.revision} > 0`),
    trustAllowed: check('reports_trust_allowed', sql`${table.snapshot_trust} IN ('legacy-unverified', 'server-generated')`),
    versionsArray: check('reports_versions_array', sql`jsonb_typeof(${table.versions}) = 'array'`),
  }
});

export const users = pgTable('users', {
  id: bigint('id', { mode: 'number' }).primaryKey(), // Torn user ID
  faction_id: bigint('faction_id', { mode: 'number' }),
  name: text('name'),
  can_edit_guides: boolean('can_edit_guides').default(false),
});

export const guides = pgTable('guides', {
  slug: text('slug').primaryKey(),
  id: uuid('id').defaultRandom().notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  author: text('author').notNull(),
  pubDate: bigint('pubDate', { mode: 'number' }).notNull(),
  tags: jsonb('tags').$type<string[]>().default([]),
  featured: boolean('featured').default(false),
  content: text('content').notNull(),
  revision: integer('revision').notNull().default(1),
  updatedAt: bigint('updated_at', { mode: 'number' }),
  updatedBy: bigint('updated_by', { mode: 'number' }),
  updatedByName: text('updated_by_name'),
});

export { sessions } from "./session-schema";
export { importJobs, importFactionState, importOwnership, importLegacyRetention, importClearPreviews } from './import-schema';
export { tornSharedReservations, tornSharedAliases, tornSharedCooldowns } from './shared-torn-schema';
