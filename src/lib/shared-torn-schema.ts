import {pgTable,uuid,text,bigint,index,boolean} from 'drizzle-orm/pg-core';
const num=(name:string)=>bigint(name,{mode:'number'});
export const tornSharedReservations=pgTable('torn_shared_reservations',{
 id:uuid('id').primaryKey(),keyHash:text('key_hash').notNull(),ownerId:num('owner_id'),wasBootstrap:boolean('was_bootstrap').notNull(),requestedAt:num('requested_at').notNull(),
},t=>[index('torn_shared_reservations_time').on(t.requestedAt),index('torn_shared_reservations_owner').on(t.ownerId,t.requestedAt),index('torn_shared_reservations_key').on(t.keyHash,t.requestedAt)]);
export const tornSharedAliases=pgTable('torn_shared_aliases',{keyHash:text('key_hash').primaryKey(),ownerId:num('owner_id').notNull(),touchedAt:num('touched_at').notNull()});
export const tornSharedCooldowns=pgTable('torn_shared_cooldowns',{identity:text('identity').primaryKey(),untilAt:num('until_at').notNull()});
