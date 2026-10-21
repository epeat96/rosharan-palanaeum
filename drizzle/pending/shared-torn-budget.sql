CREATE TABLE torn_shared_reservations(id uuid PRIMARY KEY,key_hash text NOT NULL,owner_id bigint,was_bootstrap boolean NOT NULL,requested_at bigint NOT NULL);
CREATE INDEX torn_shared_reservations_time ON torn_shared_reservations(requested_at);
CREATE INDEX torn_shared_reservations_owner ON torn_shared_reservations(owner_id,requested_at);
CREATE INDEX torn_shared_reservations_key ON torn_shared_reservations(key_hash,requested_at);
CREATE TABLE torn_shared_aliases(key_hash text PRIMARY KEY,owner_id bigint NOT NULL,touched_at bigint NOT NULL);
CREATE TABLE torn_shared_cooldowns(identity text PRIMARY KEY,until_at bigint NOT NULL);
