-- Consolidate into the coordinator-reviewed migration; no journal mutation here.
-- Participant faction/time scope is shared by summary and raw pages.
CREATE INDEX IF NOT EXISTS attacks_attacker_time_id_idx ON attacks (attacker_faction_id, started, id);
CREATE INDEX IF NOT EXISTS attacks_defender_time_id_idx ON attacks (defender_faction_id, started, id);
CREATE INDEX IF NOT EXISTS revives_faction_time_id_idx ON revives (reviver_faction_id, timestamp, id);
