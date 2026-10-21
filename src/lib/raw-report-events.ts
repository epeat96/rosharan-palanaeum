import { and, or, eq, gt, asc, ilike } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { attacks, revives } from "./schema";
import { parseReportRange, scopedAttacks, scopedRevives } from "./permissions";

export interface RawEventsQuery {
  kind: "attacks" | "revives";
  factionId: number;
  from: number;
  to: number;
  limit: number;
  search: string;
  after?: { time: number; id: number };
}
export class RawEventsQueryError extends Error {}
const invalid = (): never => {
  throw new RawEventsQueryError("Invalid raw event filters or cursor");
};
const binding = (query: RawEventsQuery) => [
  1,
  query.kind,
  query.factionId,
  query.from,
  query.to,
  query.search,
];

export function parseRawEventsQuery(
  url: URL,
  factionId: number,
): RawEventsQuery {
  const params = url.searchParams;
  const kind = params.get("kind");
  const range = parseReportRange(params.get("from"), params.get("to"));
  const limitText = params.get("limit") ?? "50";
  const limit = Number(limitText);
  const search = (params.get("q") ?? "").trim().toLowerCase();
  if (
    (kind !== "attacks" && kind !== "revives") ||
    !range ||
    !/^\d+$/.test(limitText) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    search.length > 120
  )
    return invalid();
  const query: RawEventsQuery = { kind, factionId, ...range, limit, search };
  const cursor = params.get("cursor");
  if (cursor !== null) {
    if (!/^[A-Za-z0-9_-]{1,1024}$/.test(cursor)) return invalid();
    let value: unknown;
    try {
      value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    } catch {
      return invalid();
    }
    if (
      !Array.isArray(value) ||
      value.length !== 8 ||
      JSON.stringify(value.slice(0, 6)) !== JSON.stringify(binding(query))
    )
      return invalid();
    const [time, id] = value.slice(6);
    if (
      !Number.isSafeInteger(time) ||
      time < query.from ||
      time > query.to ||
      !Number.isSafeInteger(id) ||
      id <= 0
    )
      return invalid();
    query.after = { time, id };
  }
  return query;
}
export function encodeRawCursor(
  query: RawEventsQuery,
  row: { time: number; id: number },
): string {
  return Buffer.from(
    JSON.stringify([...binding(query), row.time, row.id]),
  ).toString("base64url");
}
export function buildRawEventsQuery(
  database: NodePgDatabase<any>,
  query: RawEventsQuery,
) {
  const pattern = `%${query.search.replace(/[\\%_]/g, "\\$&")}%`;
  if (query.kind === "attacks") {
    return database
      .select({
        id: attacks.id,
        started: attacks.started,
        attacker_name: attacks.attacker_name,
        defender_name: attacks.defender_name,
        result: attacks.result,
        chain: attacks.chain,
        respect_gain: attacks.respect_gain,
      })
      .from(attacks)
      .where(
        and(
          scopedAttacks(query.factionId, query.from, query.to),
          query.after
            ? or(
                gt(attacks.started, query.after.time),
                and(
                  eq(attacks.started, query.after.time),
                  gt(attacks.id, query.after.id),
                ),
              )
            : undefined,
          query.search
            ? or(
                ilike(attacks.attacker_name, pattern),
                ilike(attacks.defender_name, pattern),
                ilike(attacks.result, pattern),
              )
            : undefined,
        ),
      )
      .orderBy(asc(attacks.started), asc(attacks.id))
      .limit(query.limit + 1);
  }
  return database
    .select({
      id: revives.id,
      timestamp: revives.timestamp,
      reviver_name: revives.reviver_name,
      target_name: revives.target_name,
      target_faction_name: revives.target_faction_name,
      result: revives.result,
      success_chance: revives.success_chance,
    })
    .from(revives)
    .where(
      and(
        scopedRevives(query.factionId, query.from, query.to),
        query.after
          ? or(
              gt(revives.timestamp, query.after.time),
              and(
                eq(revives.timestamp, query.after.time),
                gt(revives.id, query.after.id),
              ),
            )
          : undefined,
        query.search
          ? or(
              ilike(revives.reviver_name, pattern),
              ilike(revives.target_name, pattern),
              ilike(revives.target_faction_name, pattern),
              ilike(revives.result, pattern),
            )
          : undefined,
      ),
    )
    .orderBy(asc(revives.timestamp), asc(revives.id))
    .limit(query.limit + 1);
}
export function rawEventsPage(
  query: RawEventsQuery,
  result: Record<string, unknown>[],
) {
  const rows = result.slice(0, query.limit);
  const last = rows.at(-1);
  const nextCursor =
    result.length > query.limit && last
      ? encodeRawCursor(query, {
          time: Number(
            last[query.kind === "attacks" ? "started" : "timestamp"],
          ),
          id: Number(last.id),
        })
      : null;
  return { rows, nextCursor };
}
