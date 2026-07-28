import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks, revives } from '../../../lib/schema';
import { and, gte, lte, eq, asc } from 'drizzle-orm';

// ── Constants ────────────────────────────────────────────────────────────────
const BONUS_COUNTS = new Set([10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]);
const INVALID_RESULTS = new Set(['Stalemate', 'Lost', 'Escape']);

// ── Types ────────────────────────────────────────────────────────────────────
interface AttackRow {
  id: number;
  started: number;
  attacker_id: number;
  attacker_name: string;
  mod_war: number;
  chain: number;
  result: string;
  respect_gain: number;
}

interface ReviveRow {
  id: number;
  timestamp: number;
  reviver_id: number;
  reviver_name: string;
  reviver_skill: number;
  target_id: number;
  target_name: string;
  target_faction_name: string;
  success_chance: number;
  result: string;
}

interface MemberAttackSummary {
  attackerId: number;
  member: string;
  total: number;
  totalValid: number;
  totalInvalid: number;
  inside: number;
  validOutside: number;
  invalidOutside: number;
}

interface MemberReviveSummary {
  reviverId: number;
  member: string;
  total: number;
  successful: number;
  failed: number;
  avgChancePct: number;
}

/**
 * Classifies attacks using the same algorithm as report.py:
 * 
 * 1. Sort attacks by `started` timestamp.
 * 2. Chain group detection: chain > 0 forms contiguous blocks; chain == 0 breaks.
 * 3. Bonus hit = winning war attack (mod_war==2) with chain in BONUS_COUNTS.
 * 4. inside = mod_war == 2
 * 5. valid_outside = mod_war == 1, valid result, in a chain group that has a bonus
 * 6. invalid_outside = everything else that's outside
 */
function classifyAttacks(attacks: AttackRow[]): {
  classified: (AttackRow & { category: string })[];
  memberSummaries: MemberAttackSummary[];
} {
  if (attacks.length === 0) {
    return { classified: [], memberSummaries: [] };
  }

  // Sort by started
  const sorted = [...attacks].sort((a, b) => (a.started ?? 0) - (b.started ?? 0));

  // Chain group detection
  let currentGroup = 0;
  const chainGroups: number[] = [];

  for (const attack of sorted) {
    const chain = attack.chain ?? 0;
    if (chain === 1) {
      currentGroup++;
    }
    chainGroups.push(chain > 0 ? currentGroup : 0);
  }

  // Find groups with bonus hits
  const groupsWithBonus = new Set<number>();
  for (let i = 0; i < sorted.length; i++) {
    const attack = sorted[i];
    const chain = attack.chain ?? 0;
    const isValidResult = !INVALID_RESULTS.has(attack.result ?? '');
    const isWar = (attack.mod_war ?? 0) === 2;

    if (BONUS_COUNTS.has(chain) && isWar && isValidResult && chainGroups[i] > 0) {
      groupsWithBonus.add(chainGroups[i]);
    }
  }

  // Classify each attack
  const classified = sorted.map((attack, i) => {
    const isWar = (attack.mod_war ?? 0) === 2;
    const isOutside = (attack.mod_war ?? 0) === 1;
    const isValidResult = !INVALID_RESULTS.has(attack.result ?? '');
    const inChain = chainGroups[i] > 0;
    const inBonusGroup = groupsWithBonus.has(chainGroups[i]);

    let category = 'unknown';
    if (isWar) {
      category = 'inside';
    } else if (isOutside && isValidResult && inChain && inBonusGroup) {
      category = 'valid_outside';
    } else if (isOutside) {
      category = 'invalid_outside';
    }

    return { ...attack, category };
  });

  // Per-member breakdown
  const memberMap = new Map<number, {
    name: string;
    inside: number;
    validOutside: number;
    invalidOutside: number;
    unknown: number;
  }>();

  for (const attack of classified) {
    const id = attack.attacker_id;
    if (!id) continue;
    if (!memberMap.has(id)) {
      memberMap.set(id, { name: attack.attacker_name ?? 'Unknown', inside: 0, validOutside: 0, invalidOutside: 0, unknown: 0 });
    }
    const entry = memberMap.get(id)!;
    if (attack.category === 'inside') entry.inside++;
    else if (attack.category === 'valid_outside') entry.validOutside++;
    else if (attack.category === 'invalid_outside') entry.invalidOutside++;
    else entry.unknown++;
  }

  const memberSummaries: MemberAttackSummary[] = Array.from(memberMap.entries())
    .map(([attackerId, data]) => ({
      attackerId,
      member: data.name,
      inside: data.inside,
      validOutside: data.validOutside,
      invalidOutside: data.invalidOutside + data.unknown,
      totalValid: data.inside + data.validOutside,
      totalInvalid: data.invalidOutside + data.unknown,
      total: data.inside + data.validOutside + data.invalidOutside + data.unknown,
    }))
    .sort((a, b) => b.total - a.total);

  return { classified, memberSummaries };
}

function computeReviveSummaries(revives: ReviveRow[], opposingFactionName: string): MemberReviveSummary[] {
  if (revives.length === 0) return [];

  const memberMap = new Map<number, {
    name: string;
    total: number;
    successful: number;
    chancesSum: number;
  }>();

  for (const r of revives) {
    if (r.target_faction_name !== opposingFactionName) continue;

    const id = r.reviver_id;
    if (!id) continue;
    if (!memberMap.has(id)) {
      memberMap.set(id, { name: r.reviver_name ?? 'Unknown', total: 0, successful: 0, chancesSum: 0 });
    }
    const entry = memberMap.get(id)!;
    entry.total++;
    if ((r.result ?? '').toLowerCase() === 'success') entry.successful++;
    entry.chancesSum += r.success_chance ?? 0;
  }

  return Array.from(memberMap.entries())
    .map(([reviverId, data]) => ({
      reviverId,
      member: data.name,
      total: data.total,
      successful: data.successful,
      failed: data.total - data.successful,
      avgChancePct: data.total > 0 ? Math.round((data.chancesSum / data.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const from = parseInt(url.searchParams.get('from') || '0', 10);
    const to = parseInt(url.searchParams.get('to') || '2147483647', 10);

    // Fetch all attacks within range
    const attacksResult = await db.select({
      id: attacks.id,
      started: attacks.started,
      attacker_id: attacks.attacker_id,
      attacker_name: attacks.attacker_name,
      mod_war: attacks.mod_war,
      chain: attacks.chain,
      result: attacks.result,
      respect_gain: attacks.respect_gain
    }).from(attacks)
      .where(and(gte(attacks.started, from), lte(attacks.started, to)))
      .orderBy(asc(attacks.started));

    const { classified, memberSummaries: attackSummaries } = classifyAttacks(attacksResult as AttackRow[]);

    // Get opposing faction name within range
    const warRow = await db.select({
      defender_faction_name: attacks.defender_faction_name
    }).from(attacks)
      .where(and(eq(attacks.mod_war, 2), gte(attacks.started, from), lte(attacks.started, to)))
      .orderBy(asc(attacks.started))
      .limit(1);
    const opposingFactionName = warRow[0]?.defender_faction_name || 'Unknown Faction';

    // Overall attack stats
    const totalAttacks = classified.length;
    const inside = classified.filter(a => a.category === 'inside').length;
    const validOutside = classified.filter(a => a.category === 'valid_outside').length;
    const invalidOutside = classified.filter(a => a.category === 'invalid_outside').length;
    const totalValid = inside + validOutside;
    const totalInvalid = totalAttacks - totalValid;
    const uniqueAttackers = new Set(classified.map(a => a.attacker_id).filter(Boolean)).size;

    // Fetch all revives within range
    const revivesResult = await db.select({
      id: revives.id,
      timestamp: revives.timestamp,
      reviver_id: revives.reviver_id,
      reviver_name: revives.reviver_name,
      reviver_skill: revives.reviver_skill,
      target_id: revives.target_id,
      target_name: revives.target_name,
      target_faction_name: revives.target_faction_name,
      success_chance: revives.success_chance,
      result: revives.result
    }).from(revives)
      .where(and(gte(revives.timestamp, from), lte(revives.timestamp, to)))
      .orderBy(asc(revives.timestamp));
    const warRevives = (revivesResult as ReviveRow[]).filter(r => r.target_faction_name === opposingFactionName);
    const reviveSummaries = computeReviveSummaries(warRevives, opposingFactionName);

    const totalRevives = warRevives.length;
    const totalSuccessful = warRevives.filter(r => (r.result ?? '').toLowerCase() === 'success').length;
    const totalFailed = totalRevives - totalSuccessful;
    const uniqueRevivers = new Set(warRevives.map(r => r.reviver_id).filter(Boolean)).size;

    return new Response(JSON.stringify({
      meta: {
        opposingFactionName,
      },
      attacks: {
        total: totalAttacks,
        totalValid,
        totalInvalid,
        inside,
        validOutside,
        invalidOutside,
        uniqueAttackers,
        members: attackSummaries,
        raw: classified,
      },
      revives: {
        total: totalRevives,
        successful: totalSuccessful,
        failed: totalFailed,
        uniqueRevivers,
        members: reviveSummaries,
        raw: warRevives,
      },
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
