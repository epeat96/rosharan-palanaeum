# War Page Payout Refactor Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the War Page dashboard to support the new payouts/scoring system — adding Losses, Defensive Hospitalizations, Offensive/Defensive Revive split, Valid Score, Share Tier with rank-based floors, member roster integration, and a full Payout Execution UI with budget distribution, URL generation, and persistence.

**Architecture:** All new metrics are computed server-side in `report.ts` and returned as enriched JSON. The fetch endpoints drop all `filters=` parameters so the Torn API returns all data by default. Member names/roles are fetched from the Torn faction roster API before scoring runs, seeding a rank lookup used for share floors. The Payout UI lives in a new `PayoutPanel.tsx` sub-component and persists finalized distributions via the existing `POST /api/war/reports` endpoint. Scoring weights and tier/floor config live in a single `warConfig.ts` file.

**Tech Stack:** Astro 4, React 18, Recharts, Drizzle ORM (PostgreSQL), TypeScript.

---

## Prerequisite: Understand the Existing Data Model

Before touching any file, read the following and understand them fully:

- **`src/lib/schema.ts`** — DB tables: `attacks` (`mod_war`, `result`, `chain`, `attacker_id/name`, `defender_id/name`, `attacker_faction_id`, `defender_faction_id`) and `revives` (`reviver_id/name`, `reviver_faction_id`, `target_faction_id/name`, `result`, `success_chance`). The `reports` table stores arbitrary JSON blobs keyed by name.
- **`src/pages/api/war/report.ts`** — Server-side classification. Key facts:
  - `mod_war === 2` → inside hit; `mod_war === 1` → outside hit
  - `valid_outside` = outside + valid result + in a chain group with a bonus hit
  - **Currently only outgoing attacks are fetched** — incoming and all revives are missing.
- **`src/pages/api/war/fetch-attacks.ts`** — Uses `filters=outgoing`. Remove this filter entirely.
- **`src/pages/api/war/fetch-revives.ts`** — Uses `filters=outgoing`. Remove this filter entirely.
- **`src/pages/api/war/reports/index.ts`** — Existing `POST /api/war/reports` upserts a `{ name, data }` blob. Payout persistence will reuse this.
- **`src/components/WarReport.tsx`** — Monolithic 797-line React component. All UI lives here.

**Torn API — Faction Members Endpoint:**
`GET https://api.torn.com/v2/faction/members?key=API_KEY`
Returns `{ members: { [userId]: { name, position, ... } } }`.
- `position` is the member's rank label (e.g. `"Recruit"`, `"Squire"`, `"Knight"`, `"Commander"`, `"Leader"`).
- This is called server-side in `report.ts` using the API key from the request header.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `src/lib/warConfig.ts` | **Create** | Scoring weights, tier thresholds, rank-based share floors |
| `src/lib/warMetrics.ts` | **Create** | Pure functions: classify attacks → compute all metrics |
| `src/pages/api/war/fetch-attacks.ts` | **Modify** | Remove `filters=outgoing`; unify attacks + revives in one call |
| `src/pages/api/war/fetch-revives.ts` | **Modify** | Remove `filters=outgoing` |
| `src/pages/api/war/report.ts` | **Modify** | Fetch member roster; call buildWarMetrics; return enriched JSON |
| `src/pages/api/war/payouts.ts` | **Create** | `POST` endpoint to persist finalized payout distributions |
| `src/components/war/types.ts` | **Create** | All shared TypeScript interfaces |
| `src/components/war/KpiTile.tsx` | **Create** | Avg Valid Score KPI tile |
| `src/components/war/AttacksTable.tsx` | **Create** | Attack report table with all new columns |
| `src/components/war/RevivesTable.tsx` | **Create** | Revives table (offensive/defensive split) |
| `src/components/war/DeviationChart.tsx` | **Create** | Deviation bar chart (3 colors, positive+negative) |
| `src/components/war/LossesChart.tsx` | **Create** | Hits Fed bar chart |
| `src/components/war/PayoutPanel.tsx` | **Create** | Budget input, editable shares, payment URL generation |
| `src/components/war/WarReportSummary.tsx` | **Create** | Composes KPI + charts + tables + payout panel |
| `src/components/WarReport.tsx` | **Modify** | Replace summary JSX with `<WarReportSummary />`; unify fetch button |

---

## Task 1: Create `warConfig.ts` — Scoring Weights, Tier Thresholds & Rank Floors

**Files:**
- Create: `src/lib/warConfig.ts`

This is the single file that controls all scoring math and payout policy. Any weight, tier, or floor change flows from here.

- [ ] **Step 1: Create the config file**

```typescript
// src/lib/warConfig.ts

/**
 * War payout scoring configuration.
 * Edit ONLY this file to adjust weights, tier boundaries, or share floors.
 */
export const WAR_CONFIG = {
  /**
   * Score weights for Valid Score.
   * Formula: validScore = (inside * 1) + (validOutside * 1) + (defensiveRevives * 1) + (offensiveRevives * 3) + (defensiveHosps * 1)
   */
  weights: {
    inside: 1,
    validOutside: 1,
    defensiveRevive: 1,
    offensiveRevive: 3,
    defensiveHosp: 1,
  },

  /**
   * Share tier multiplier boundaries based on deviation from the faction mean.
   * Deviation = (memberScore - mean) / mean. Evaluated top-down (first match wins).
   */
  tiers: [
    { label: '2.0x', minDeviation: 0.75 },    // +75% or more above mean → capped at 2x
    { label: '1.5x', minDeviation: 0.50 },    // +50% to +75%
    { label: '1.25x', minDeviation: 0.25 },   // +25% to +50%
    { label: '1.0x', minDeviation: -0.25 },   // within +/-25% of mean
    { label: '0.75x', minDeviation: -0.50 },  // -25% to -50%
    { label: '0.5x', minDeviation: -Infinity }, // below -50%
  ] as const,

  /** Hard cap on the share multiplier (2x maximum). */
  maxMultiplier: 2.0,

  /**
   * Minimum share floor by member rank.
   * A member's effective shares = max(computedShares, floor).
   * Rank strings must match the `position` field returned by the Torn faction members API.
   * Ranks not listed here have no floor (0).
   */
  rankFloors: {
    'Recruit': 1,
    'Squire': 0.75,
    'Knight': 0.5,
    'Commander': 0.25,
    // Leader and co-leader: 0 (no floor)
  } as Record<string, number>,
} as const;

export type TierLabel = typeof WAR_CONFIG.tiers[number]['label'];
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/warConfig.ts
git commit -m "feat(war): add warConfig with scoring weights, share tiers, and rank-based share floors"
```

---

## Task 2: Create `warMetrics.ts` — Pure Metric Computation Functions

**Files:**
- Create: `src/lib/warMetrics.ts`

Pure functions only — no DB calls, no HTTP. The `buildWarMetrics` orchestrator accepts a `memberRoles` map populated by the server from the Torn API.

> **Key domain rules:**
> - **Losses (Hits Fed):** `attacks` rows where `defender_faction_id === ourFactionId` AND `mod_war === 2`.
> - **Defensive Hospitalizations:** `attacks` rows where BOTH attacker and defender are in our faction AND `result === 'Hospitalized'`.
> - **Offensive Revives:** `revives` where `reviver_faction_id === ourFactionId` AND `target_faction_id !== ourFactionId`.
> - **Defensive Revives:** `revives` where `reviver_faction_id === ourFactionId` AND `target_faction_id === ourFactionId`.
> - **Share Tier Multiplier:** Computed from deviation off mean, capped at `maxMultiplier`.
> - **Effective Shares:** `max(tierMultiplier, rankFloor[memberRank])`. If a member has no rank data, floor is 0.

- [ ] **Step 1: Write the types**

```typescript
// src/lib/warMetrics.ts
import { WAR_CONFIG, type TierLabel } from './warConfig';

// -- Raw row types (matching DB schema) ---------------------------------------

export interface RawAttack {
  id: number;
  started: number;
  attacker_id: number | null;
  attacker_name: string | null;
  attacker_faction_id: number | null;
  defender_id: number | null;
  defender_name: string | null;
  defender_faction_id: number | null;
  mod_war: number | null;
  chain: number | null;
  result: string | null;
  respect_gain: number | null;
}

export interface RawRevive {
  id: number;
  timestamp: number;
  reviver_id: number | null;
  reviver_name: string | null;
  reviver_faction_id: number | null;
  target_id: number | null;
  target_name: string | null;
  target_faction_id: number | null;
  success_chance: number | null;
  result: string | null;
  target_early_discharge: boolean | null;
}

// -- Output types -------------------------------------------------------------

export interface MemberAttackMetrics {
  memberId: number;
  member: string;
  rank: string;           // Torn position label, e.g. 'Recruit', 'Knight'
  // Hit counts
  total: number;
  inside: number;
  validOutside: number;
  invalidOutside: number;
  // New metrics
  losses: number;               // Hits Fed — display-only, never affects Valid Score
  defensiveHosps: number;
  offensiveRevives: number;
  defensiveRevives: number;
  // Scoring
  totalValid: number;           // inside + validOutside (no revives)
  validScore: number;           // weighted formula
  shareTier: TierLabel;
  deviationPct: number;         // % deviation from mean (negative allowed)
  effectiveShares: number;      // max(tierMultiplier, rankFloor)
}

export interface MemberReviveMetrics {
  memberId: number;
  member: string;
  totalRevives: number;
  successfulRevives: number;
  failedRevives: number;
  offensiveRevives: number;
  defensiveRevives: number;
  avgChancePct: number;
}

export interface WarMetricsResult {
  ourFactionId: number;
  memberAttacks: MemberAttackMetrics[];
  memberRevives: MemberReviveMetrics[];
  factionMeanValidScore: number;
  totalLosses: number;
  totalOffensiveRevives: number;
  totalDefensiveRevives: number;
  totalDefensiveHosps: number;
}
```

- [ ] **Step 2: Write `classifyOutgoingAttacks` (preserve existing chain logic exactly)**

```typescript
// Append to src/lib/warMetrics.ts

const BONUS_COUNTS = new Set([10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]);
const INVALID_RESULTS = new Set(['Stalemate', 'Lost', 'Escape']);

/**
 * Classifies outgoing attacks (attacker is in our faction).
 * Chain group logic is preserved exactly from the original report.ts.
 */
export function classifyOutgoingAttacks(
  outgoing: RawAttack[],
  ourFactionId: number,
): Map<number, Pick<MemberAttackMetrics, 'inside' | 'validOutside' | 'invalidOutside'>> {
  const sorted = [...outgoing].sort((a, b) => (a.started ?? 0) - (b.started ?? 0));

  let currentGroup = 0;
  const chainGroups: number[] = [];
  for (const attack of sorted) {
    const chain = attack.chain ?? 0;
    if (chain === 1) currentGroup++;
    chainGroups.push(chain > 0 ? currentGroup : 0);
  }

  const groupsWithBonus = new Set<number>();
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const chain = a.chain ?? 0;
    const isWar = (a.mod_war ?? 0) === 2;
    const isValid = !INVALID_RESULTS.has(a.result ?? '');
    if (BONUS_COUNTS.has(chain) && isWar && isValid && chainGroups[i] > 0) {
      groupsWithBonus.add(chainGroups[i]);
    }
  }

  const result = new Map<number, Pick<MemberAttackMetrics, 'inside' | 'validOutside' | 'invalidOutside'>>();

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const id = a.attacker_id;
    if (!id) continue;
    if (a.attacker_faction_id !== ourFactionId) continue;

    if (!result.has(id)) result.set(id, { inside: 0, validOutside: 0, invalidOutside: 0 });
    const entry = result.get(id)!;

    const isWar = (a.mod_war ?? 0) === 2;
    const isOutside = (a.mod_war ?? 0) === 1;
    const isValid = !INVALID_RESULTS.has(a.result ?? '');
    const inChain = chainGroups[i] > 0;
    const inBonus = groupsWithBonus.has(chainGroups[i]);

    if (isWar) {
      entry.inside++;
    } else if (isOutside && isValid && inChain && inBonus) {
      entry.validOutside++;
    } else {
      entry.invalidOutside++;
    }
  }

  return result;
}
```

- [ ] **Step 3: Write `computeLosses`**

```typescript
// Append to src/lib/warMetrics.ts

/**
 * Counts incoming war hits (our member was the defender, enemy used war modifier).
 * These are "Hits Fed" and must NOT affect Valid Score.
 */
export function computeLosses(
  allAttacks: RawAttack[],
  ourFactionId: number,
): Map<number, number> {
  const lossMap = new Map<number, number>();
  for (const a of allAttacks) {
    if (a.defender_faction_id !== ourFactionId) continue;
    if ((a.mod_war ?? 0) !== 2) continue;
    const defenderId = a.defender_id;
    if (!defenderId) continue;
    lossMap.set(defenderId, (lossMap.get(defenderId) ?? 0) + 1);
  }
  return lossMap;
}
```

- [ ] **Step 4: Write `computeDefensiveHosps`**

```typescript
// Append to src/lib/warMetrics.ts

/**
 * Counts attacks where attacker and defender are BOTH in our faction and result is 'Hospitalized'.
 * These are intentional friendly-fire hosps to protect members.
 */
export function computeDefensiveHosps(
  allAttacks: RawAttack[],
  ourFactionId: number,
): Map<number, number> {
  const hospMap = new Map<number, number>();
  for (const a of allAttacks) {
    if (a.attacker_faction_id !== ourFactionId) continue;
    if (a.defender_faction_id !== ourFactionId) continue;
    if ((a.result ?? '').toLowerCase() !== 'hospitalized') continue;
    const attackerId = a.attacker_id;
    if (!attackerId) continue;
    hospMap.set(attackerId, (hospMap.get(attackerId) ?? 0) + 1);
  }
  return hospMap;
}
```

- [ ] **Step 5: Write `classifyRevives`**

```typescript
// Append to src/lib/warMetrics.ts

export interface ReviveClassification {
  offensive: Map<number, { name: string; successful: number; failed: number; chancesSum: number }>;
  defensive: Map<number, { name: string; successful: number; failed: number; chancesSum: number }>;
}

/**
 * Splits revives into offensive (vs enemy faction) and defensive (vs own faction).
 * Only counts revives where the REVIVER is in our faction.
 */
export function classifyRevives(
  revives: RawRevive[],
  ourFactionId: number,
): ReviveClassification {
  const offensive = new Map<number, { name: string; successful: number; failed: number; chancesSum: number }>();
  const defensive = new Map<number, { name: string; successful: number; failed: number; chancesSum: number }>();

  for (const r of revives) {
    if (r.reviver_faction_id !== ourFactionId) continue;
    const id = r.reviver_id;
    if (!id) continue;

    const isSuccess = (r.result ?? '').toLowerCase() === 'success';
    const chance = r.success_chance ?? 0;
    const isOffensive = r.target_faction_id !== ourFactionId;
    const map = isOffensive ? offensive : defensive;

    if (!map.has(id)) map.set(id, { name: r.reviver_name ?? 'Unknown', successful: 0, failed: 0, chancesSum: 0 });
    const entry = map.get(id)!;
    if (isSuccess) entry.successful++; else entry.failed++;
    entry.chancesSum += chance;
  }

  return { offensive, defensive };
}
```

- [ ] **Step 6: Write `computeValidScore` and `computeShareTier`**

```typescript
// Append to src/lib/warMetrics.ts

/**
 * Computes a member's weighted valid score.
 * Formula: (inside * 1) + (validOutside * 1) + (defensiveRevives * 1) + (offensiveRevives * 3) + (defensiveHosps * 1)
 */
export function computeValidScore(params: {
  validOutside: number;
  inside: number;
  defensiveRevives: number;
  offensiveRevives: number;
  defensiveHosps: number;
}): number {
  const w = WAR_CONFIG.weights;
  return (
    params.validOutside * w.validOutside +
    params.inside * w.inside +
    params.defensiveRevives * w.defensiveRevive +
    params.offensiveRevives * w.offensiveRevive +
    params.defensiveHosps * w.defensiveHosp
  );
}

/**
 * Computes share tier and deviation from mean.
 * Returns the tier label and deviation percentage (can be negative).
 */
export function computeShareTier(validScore: number, mean: number): { tier: TierLabel; deviationPct: number } {
  if (mean === 0) return { tier: '1.0x', deviationPct: 0 };
  const deviation = (validScore - mean) / mean;
  for (const tier of WAR_CONFIG.tiers) {
    if (deviation >= tier.minDeviation) {
      return { tier: tier.label, deviationPct: Math.round(deviation * 1000) / 10 };
    }
  }
  return { tier: '0.5x', deviationPct: Math.round(deviation * 1000) / 10 };
}

/**
 * Parses a tier label like '1.5x' into a numeric multiplier (1.5).
 */
export function tierToMultiplier(tier: TierLabel): number {
  return parseFloat(tier.replace('x', ''));
}

/**
 * Computes effective shares = max(tierMultiplier, rankFloor).
 * If the member's rank is not in rankFloors, floor is 0.
 */
export function computeEffectiveShares(tier: TierLabel, rank: string): number {
  const tierMult = Math.min(tierToMultiplier(tier), WAR_CONFIG.maxMultiplier);
  const floor = (WAR_CONFIG.rankFloors as Record<string, number>)[rank] ?? 0;
  return Math.max(tierMult, floor);
}
```

- [ ] **Step 7: Write `buildWarMetrics` — top-level orchestrator**

```typescript
// Append to src/lib/warMetrics.ts

/**
 * Top-level function. Takes raw DB rows + member role map → returns fully computed metrics.
 *
 * @param allAttacks    All attacks in range (both directions stored in DB)
 * @param allRevives    All revives in range
 * @param ourFactionId  Our faction's numeric ID
 * @param memberRoles   Map of memberId → Torn position label (from faction members API)
 */
export function buildWarMetrics(
  allAttacks: RawAttack[],
  allRevives: RawRevive[],
  ourFactionId: number,
  memberRoles: Map<number, string>,
): WarMetricsResult {
  // Separate into outgoing (our faction attacking) and incoming (our faction defending)
  const outgoing = allAttacks.filter(a => a.attacker_faction_id === ourFactionId);
  const incoming = allAttacks.filter(a => a.defender_faction_id === ourFactionId);

  const outgoingByMember = classifyOutgoingAttacks(outgoing, ourFactionId);
  const lossesByMember = computeLosses(allAttacks, ourFactionId);
  const hospByMember = computeDefensiveHosps(allAttacks, ourFactionId);
  const { offensive: offRevMap, defensive: defRevMap } = classifyRevives(allRevives, ourFactionId);

  // Collect all member IDs
  const allMemberIds = new Set<number>();
  outgoingByMember.forEach((_, id) => allMemberIds.add(id));
  lossesByMember.forEach((_, id) => allMemberIds.add(id));
  hospByMember.forEach((_, id) => allMemberIds.add(id));
  offRevMap.forEach((_, id) => allMemberIds.add(id));
  defRevMap.forEach((_, id) => allMemberIds.add(id));

  // Build name lookup from attack rows (role data from memberRoles map)
  const nameMap = new Map<number, string>();
  for (const a of allAttacks) {
    if (a.attacker_id && a.attacker_name) nameMap.set(a.attacker_id, a.attacker_name);
    if (a.defender_id && a.defender_name) nameMap.set(a.defender_id, a.defender_name);
  }
  for (const r of allRevives) {
    if (r.reviver_id && r.reviver_name) nameMap.set(r.reviver_id, r.reviver_name);
  }

  // Pre-mean pass: gather component scores per member
  const preMean = Array.from(allMemberIds).map(id => {
    const hits = outgoingByMember.get(id) ?? { inside: 0, validOutside: 0, invalidOutside: 0 };
    const offRev = offRevMap.get(id) ?? { successful: 0, failed: 0, chancesSum: 0, name: '' };
    const defRev = defRevMap.get(id) ?? { successful: 0, failed: 0, chancesSum: 0, name: '' };
    return {
      id,
      inside: hits.inside,
      validOutside: hits.validOutside,
      invalidOutside: hits.invalidOutside,
      offensiveRevives: offRev.successful,
      defensiveRevives: defRev.successful,
      defensiveHosps: hospByMember.get(id) ?? 0,
    };
  });

  const validScores = preMean.map(m => computeValidScore(m));
  const participating = validScores.filter(s => s > 0);
  const factionMeanValidScore = participating.length > 0
    ? participating.reduce((a, b) => a + b, 0) / participating.length
    : 0;

  const memberAttacks: MemberAttackMetrics[] = preMean.map((m, i) => {
    const validScore = validScores[i];
    const { tier, deviationPct } = computeShareTier(validScore, factionMeanValidScore);
    const rank = memberRoles.get(m.id) ?? '';
    const effectiveShares = computeEffectiveShares(tier, rank);
    return {
      memberId: m.id,
      member: nameMap.get(m.id) ?? 'Unknown',
      rank,
      total: m.inside + m.validOutside + m.invalidOutside,
      inside: m.inside,
      validOutside: m.validOutside,
      invalidOutside: m.invalidOutside,
      losses: lossesByMember.get(m.id) ?? 0,
      defensiveHosps: m.defensiveHosps,
      offensiveRevives: m.offensiveRevives,
      defensiveRevives: m.defensiveRevives,
      totalValid: m.inside + m.validOutside,
      validScore,
      shareTier: tier,
      deviationPct,
      effectiveShares,
    };
  }).sort((a, b) => b.validScore - a.validScore);

  const allReviveIds = new Set<number>([...offRevMap.keys(), ...defRevMap.keys()]);
  const memberRevives: MemberReviveMetrics[] = Array.from(allReviveIds).map(id => {
    const off = offRevMap.get(id) ?? { name: '', successful: 0, failed: 0, chancesSum: 0 };
    const def = defRevMap.get(id) ?? { name: '', successful: 0, failed: 0, chancesSum: 0 };
    const name = off.name || def.name || nameMap.get(id) ?? 'Unknown';
    const totalRevives = off.successful + off.failed + def.successful + def.failed;
    const successfulRevives = off.successful + def.successful;
    const failedRevives = off.failed + def.failed;
    const totalChances = off.chancesSum + def.chancesSum;
    return {
      memberId: id,
      member: name,
      totalRevives,
      successfulRevives,
      failedRevives,
      offensiveRevives: off.successful,
      defensiveRevives: def.successful,
      avgChancePct: totalRevives > 0 ? Math.round((totalChances / totalRevives) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.totalRevives - a.totalRevives);

  return {
    ourFactionId,
    memberAttacks,
    memberRevives,
    factionMeanValidScore,
    totalLosses: Array.from(lossesByMember.values()).reduce((a, b) => a + b, 0),
    totalOffensiveRevives: Array.from(offRevMap.values()).reduce((a, b) => a + b.successful, 0),
    totalDefensiveRevives: Array.from(defRevMap.values()).reduce((a, b) => a + b.successful, 0),
    totalDefensiveHosps: Array.from(hospByMember.values()).reduce((a, b) => a + b, 0),
  };
}
```

- [ ] **Step 8: Commit**

```bash
git add src/lib/warConfig.ts src/lib/warMetrics.ts
git commit -m "feat(war): add warMetrics with rank-floor share computation and unified attack direction handling"
```

---

## Task 3: Modify Fetch Endpoints — Remove Direction Filters

**Files:**
- Modify: `src/pages/api/war/fetch-attacks.ts`
- Modify: `src/pages/api/war/fetch-revives.ts`

The Torn API returns all attacks (both incoming and outgoing) by default when no `filters=` param is specified. Simply remove the filter from the URL — no `direction` param needed, no dual-pass loop.

- [ ] **Step 1: Remove `filters=outgoing` from `fetch-attacks.ts`**

Find the line (approx. line 111):
```typescript
let url = `https://api.torn.com/v2/faction/attacks?filters=outgoing&limit=100&sort=ASC&from=${from}&to=${to}&key=${apiKey}`;
```

Replace with:
```typescript
let url = `https://api.torn.com/v2/faction/attacks?limit=100&sort=ASC&from=${from}&to=${to}&key=${apiKey}`;
```

Also remove `direction` from the body parsing type (there is no `direction` param anymore):
```typescript
let body: { from: number; to: number };
try {
  body = await request.json();
  from = body.from;
  to = body.to;
  if (!from || !to || from >= to) throw new Error('Invalid range');
} catch {
  return new Response(JSON.stringify({ error: 'Invalid body. Expected { from, to }' }), { status: 400 });
}
```

The pagination while loop is **unchanged**.

- [ ] **Step 2: Remove `filters=outgoing` from `fetch-revives.ts`**

Find the line (approx. line 82):
```typescript
let url = `https://api.torn.com/v2/faction/revives?limit=100&filters=outgoing&sort=ASC&from=${from}&to=${to}&key=${apiKey}`;
```

Replace with:
```typescript
let url = `https://api.torn.com/v2/faction/revives?limit=100&sort=ASC&from=${from}&to=${to}&key=${apiKey}`;
```

- [ ] **Step 3: Commit**

```bash
git add src/pages/api/war/fetch-attacks.ts src/pages/api/war/fetch-revives.ts
git commit -m "feat(war): remove direction filters from fetch endpoints — API returns all data by default"
```

---

## Task 4: Modify `report.ts` — Fetch Member Roster + Use New Metrics

**Files:**
- Modify: `src/pages/api/war/report.ts`

The GET handler now:
1. Fetches the faction member roster from Torn API to populate `memberRoles`.
2. Queries all attacks (no faction filter — both directions are in the DB) and all revives.
3. Calls `buildWarMetrics` with the role map.
4. Returns enriched JSON including `effectiveShares` per member.

- [ ] **Step 1: Update imports, remove old inline functions**

Remove the `classifyAttacks` function (lines 65–157) and `computeReviveSummaries` function (lines 159–193). Replace the import block at the top of `report.ts`:

```typescript
import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks, revives } from '../../../lib/schema';
import { and, gte, lte, asc } from 'drizzle-orm';
import { buildWarMetrics, type RawAttack, type RawRevive } from '../../../lib/warMetrics';
```

- [ ] **Step 2: Rewrite the GET handler**

```typescript
export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const from = parseInt(url.searchParams.get('from') || '0', 10);
    const to = parseInt(url.searchParams.get('to') || '2147483647', 10);

    // API key is forwarded from the client (same header used by fetch-attacks)
    const apiKey = request.headers.get('X-Torn-ApiKey');

    // ── Fetch faction member roster for rank/role data ────────────────────────
    // memberRoles: Map<userId, positionLabel>
    const memberRoles = new Map<number, string>();
    let ourFactionId = 0;

    if (apiKey) {
      try {
        const rosterResp = await fetch(
          `https://api.torn.com/v2/faction/members?key=${apiKey}`
        );
        if (rosterResp.ok) {
          const rosterData = await rosterResp.json();
          // Response shape: { faction: { id }, members: { [userId]: { name, position } } }
          if (rosterData.faction?.id) ourFactionId = rosterData.faction.id;
          const members = rosterData.members ?? {};
          for (const [idStr, memberInfo] of Object.entries(members)) {
            const memberId = parseInt(idStr, 10);
            const info = memberInfo as { name?: string; position?: string };
            if (info.position) memberRoles.set(memberId, info.position);
          }
        }
      } catch {
        // Non-fatal: we proceed without role data
      }
    }

    // ── Fallback: infer ourFactionId from first attack if roster call failed ──
    if (ourFactionId === 0) {
      const factionRow = await db.select({ faction_id: attacks.attacker_faction_id })
        .from(attacks)
        .where(and(gte(attacks.started, from), lte(attacks.started, to)))
        .orderBy(asc(attacks.started))
        .limit(1);
      ourFactionId = factionRow[0]?.faction_id ?? 0;
    }

    // ── Fetch all attacks in range ────────────────────────────────────────────
    const allAttacksResult = await db.select({
      id: attacks.id, started: attacks.started,
      attacker_id: attacks.attacker_id, attacker_name: attacks.attacker_name, attacker_faction_id: attacks.attacker_faction_id,
      defender_id: attacks.defender_id, defender_name: attacks.defender_name, defender_faction_id: attacks.defender_faction_id,
      mod_war: attacks.mod_war, chain: attacks.chain, result: attacks.result, respect_gain: attacks.respect_gain,
    }).from(attacks)
      .where(and(gte(attacks.started, from), lte(attacks.started, to)))
      .orderBy(asc(attacks.started));

    // ── Opposing faction name (first inside hit by our faction) ───────────────
    const opposingFactionRow = allAttacksResult.find(
      a => a.attacker_faction_id === ourFactionId && (a.mod_war ?? 0) === 2
    );
    const opposingFactionName = (opposingFactionRow as any)?.defender_faction_name ?? 'Unknown Faction';

    // ── Fetch all revives in range ────────────────────────────────────────────
    const allRevivesResult = await db.select({
      id: revives.id, timestamp: revives.timestamp,
      reviver_id: revives.reviver_id, reviver_name: revives.reviver_name, reviver_faction_id: revives.reviver_faction_id,
      target_id: revives.target_id, target_name: revives.target_name, target_faction_id: revives.target_faction_id,
      success_chance: revives.success_chance, result: revives.result, target_early_discharge: revives.target_early_discharge,
    }).from(revives)
      .where(and(gte(revives.timestamp, from), lte(revives.timestamp, to)))
      .orderBy(asc(revives.timestamp));

    // ── Build metrics ─────────────────────────────────────────────────────────
    const metrics = buildWarMetrics(
      allAttacksResult as RawAttack[],
      allRevivesResult as RawRevive[],
      ourFactionId,
      memberRoles,
    );

    // ── Aggregate totals ──────────────────────────────────────────────────────
    const outgoing = allAttacksResult.filter(a => a.attacker_faction_id === ourFactionId);
    const totalAttacks = outgoing.length;
    const totalInside = metrics.memberAttacks.reduce((s, m) => s + m.inside, 0);
    const totalValidOutside = metrics.memberAttacks.reduce((s, m) => s + m.validOutside, 0);
    const totalInvalidOutside = metrics.memberAttacks.reduce((s, m) => s + m.invalidOutside, 0);
    const totalValid = totalInside + totalValidOutside;
    const uniqueAttackers = new Set(outgoing.map(a => a.attacker_id).filter(Boolean)).size;
    const totalRevives = metrics.memberRevives.reduce((s, m) => s + m.totalRevives, 0);
    const totalSuccessful = metrics.memberRevives.reduce((s, m) => s + m.successfulRevives, 0);
    const totalFailed = metrics.memberRevives.reduce((s, m) => s + m.failedRevives, 0);
    const uniqueRevivers = new Set(allRevivesResult.map(r => r.reviver_id).filter(Boolean)).size;

    return new Response(JSON.stringify({
      meta: {
        opposingFactionName,
        ourFactionId,
        factionMeanValidScore: metrics.factionMeanValidScore,
        totalLosses: metrics.totalLosses,
        totalOffensiveRevives: metrics.totalOffensiveRevives,
        totalDefensiveRevives: metrics.totalDefensiveRevives,
        totalDefensiveHosps: metrics.totalDefensiveHosps,
      },
      attacks: {
        total: totalAttacks,
        totalValid,
        totalInvalid: totalAttacks - totalValid,
        inside: totalInside,
        validOutside: totalValidOutside,
        invalidOutside: totalInvalidOutside,
        uniqueAttackers,
        members: metrics.memberAttacks,  // now includes rank + effectiveShares
        raw: outgoing,
      },
      revives: {
        total: totalRevives,
        successful: totalSuccessful,
        failed: totalFailed,
        uniqueRevivers,
        members: metrics.memberRevives,
        raw: allRevivesResult,
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
```

> **Note:** The `apiFetch` helper in `WarReport.tsx` already attaches `X-Torn-ApiKey` to every request, so the report endpoint will receive it automatically.

- [ ] **Step 3: Commit**

```bash
git add src/pages/api/war/report.ts
git commit -m "feat(war): report.ts fetches faction roster for ranks; uses buildWarMetrics with unified attack direction"
```

---

## Task 5: Create `payouts.ts` — Persist Finalized Payout Distributions

**Files:**
- Create: `src/pages/api/war/payouts.ts`

A simple `POST` endpoint that upserts a finalized payout record into the existing `reports` table. Reuses the same storage mechanism as saved reports — the `name` is generated as `payout:<reportName>:<timestamp>`.

- [ ] **Step 1: Create the endpoint**

```typescript
// src/pages/api/war/payouts.ts
import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { reports } from '../../../lib/schema';

/**
 * POST /api/war/payouts
 * Body: { name: string; budget: number; distribution: { memberId, member, shares, amount }[] }
 * Persists the finalized payout distribution as a report blob.
 */
export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const { name, budget, distribution } = body;

    if (!name || !budget || !distribution) {
      return new Response(JSON.stringify({ error: 'Missing name, budget, or distribution' }), { status: 400 });
    }

    const createdAt = Math.floor(Date.now() / 1000);
    const payoutName = `payout:${name}:${createdAt}`;

    await db.insert(reports).values({
      name: payoutName,
      created_at: createdAt,
      data: { type: 'payout', name, budget, distribution, createdAt },
    }).onConflictDoUpdate({
      target: reports.name,
      set: { data: { type: 'payout', name, budget, distribution, createdAt }, created_at: createdAt },
    });

    return new Response(JSON.stringify({ ok: true, savedAs: payoutName }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/api/war/payouts.ts
git commit -m "feat(war): add payouts.ts endpoint to persist finalized payout distributions"
```

---

## Task 6: Create Shared Front-End Types

**Files:**
- Create: `src/components/war/types.ts`

- [ ] **Step 1: Create the types file**

```typescript
// src/components/war/types.ts

export interface MemberAttackMetrics {
  memberId: number;
  member: string;
  rank: string;
  total: number;
  inside: number;
  validOutside: number;
  invalidOutside: number;
  losses: number;
  defensiveHosps: number;
  offensiveRevives: number;
  defensiveRevives: number;
  totalValid: number;
  validScore: number;
  shareTier: string;
  deviationPct: number;
  effectiveShares: number;
}

export interface MemberReviveMetrics {
  memberId: number;
  member: string;
  totalRevives: number;
  successfulRevives: number;
  failedRevives: number;
  offensiveRevives: number;
  defensiveRevives: number;
  avgChancePct: number;
}

export interface ReportMeta {
  opposingFactionName: string;
  ourFactionId: number;
  factionMeanValidScore: number;
  totalLosses: number;
  totalOffensiveRevives: number;
  totalDefensiveRevives: number;
  totalDefensiveHosps: number;
}

export interface ReportData {
  meta: ReportMeta;
  attacks: {
    total: number;
    totalValid: number;
    totalInvalid: number;
    inside: number;
    validOutside: number;
    invalidOutside: number;
    uniqueAttackers: number;
    members: MemberAttackMetrics[];
    raw?: any[];
  };
  revives: {
    total: number;
    successful: number;
    failed: number;
    uniqueRevivers: number;
    members: MemberReviveMetrics[];
    raw?: any[];
  };
}

/** A single row in the payout distribution table. */
export interface PayoutRow {
  memberId: number;
  member: string;
  shares: number;       // editable by leadership
  amount: number;       // Math.round(budget * shares / totalShares)
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/types.ts
git commit -m "feat(war): add shared front-end TypeScript types including PayoutRow"
```

---

## Task 7: Create `KpiTile` Component

**Files:**
- Create: `src/components/war/KpiTile.tsx`

- [ ] **Step 1: Create KpiTile.tsx**

```tsx
// src/components/war/KpiTile.tsx
import type { ReportMeta } from './types';

interface Props { meta: ReportMeta; }

/**
 * Top-level KPI tile: faction average valid score (hits + revive points).
 */
export function KpiTile({ meta }: Props) {
  const avg = meta.factionMeanValidScore.toFixed(1);

  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(20,15,8,0.95) 0%, rgba(40,28,12,0.95) 100%)',
      border: '2px solid var(--gold-bright)',
      borderRadius: '12px',
      padding: '1.5rem 2rem',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '0.25rem',
      textAlign: 'center',
      boxShadow: '0 0 24px rgba(251,191,36,0.12)',
    }}>
      <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--gold-shine)', fontFamily: "'Cinzel', serif" }}>
        {avg}
      </div>
      <div style={{ fontFamily: "'Cinzel', serif", fontSize: '0.7rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--parchment-mid)' }}>
        Avg Valid Score (Hits + Revive Pts)
      </div>
      <div style={{ marginTop: '0.75rem', display: 'flex', gap: '2rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <span style={{ fontSize: '0.75rem', color: 'var(--parchment-mid)' }}>
          🏥 <strong style={{ color: 'var(--parchment-bright)' }}>{meta.totalDefensiveHosps}</strong> Def. Hosps
        </span>
        <span style={{ fontSize: '0.75rem', color: 'var(--parchment-mid)' }}>
          ⚔️ <strong style={{ color: 'var(--parchment-bright)' }}>{meta.totalOffensiveRevives}</strong> Off. Revives
        </span>
        <span style={{ fontSize: '0.75rem', color: 'var(--parchment-mid)' }}>
          💉 <strong style={{ color: 'var(--parchment-bright)' }}>{meta.totalDefensiveRevives}</strong> Def. Revives
        </span>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/KpiTile.tsx
git commit -m "feat(war): add KpiTile showing faction mean valid score"
```

---

## Task 8: Create `AttacksTable` Component

**Files:**
- Create: `src/components/war/AttacksTable.tsx`

- [ ] **Step 1: Create AttacksTable.tsx**

Columns: Member | Rank | Overall Total | Inside | Valid Outside | Invalid Outside | Def. Hosps | Def. Revives | Off. Revives | Valid Score | Share Tier | Eff. Shares | Hits Fed

```tsx
// src/components/war/AttacksTable.tsx
import type { MemberAttackMetrics } from './types';

interface Props {
  members: MemberAttackMetrics[];
  onExportCsv: () => void;
}

const TIER_COLORS: Record<string, string> = {
  '2.0x': '#86efac',
  '1.5x': '#6ee7b7',
  '1.25x': '#93c5fd',
  '1.0x': 'var(--parchment-bright)',
  '0.75x': '#fcd34d',
  '0.5x': '#f87171',
};

export function AttacksTable({ members, onExportCsv }: Props) {
  const columns = [
    'Member', 'Rank', 'Overall Total', 'Inside', 'Valid Outside', 'Invalid Outside',
    'Def. Hosps', 'Def. Revives', 'Off. Revives', 'Valid Score', 'Share Tier', 'Eff. Shares', 'Hits Fed',
  ];

  return (
    <div className="stat-card rounded-lg p-4">
      <div className="flex justify-between items-center mb-4">
        <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '0.8rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)' }}>
          Attack Report
        </h3>
        <button onClick={onExportCsv} className="px-3 py-1.5 rounded flex items-center gap-2 transition-all bg-sky-900/30 hover:bg-sky-800/50 text-sky-200 border border-sky-800/50 shadow-sm">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span className="text-xs font-medium uppercase tracking-wider">Export CSV</span>
        </button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <thead>
            <tr>
              {columns.map(col => (
                <th key={col} style={{ fontFamily: "'Cinzel', serif", fontSize: '0.65rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)', borderBottom: '2px solid var(--bronze-frame)', padding: '0.5rem 0.75rem', textAlign: col === 'Member' || col === 'Rank' ? 'left' : 'right', whiteSpace: 'nowrap' }}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map(m => (
              <tr key={m.memberId} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', whiteSpace: 'nowrap' }}>{m.member}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-mid)', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>{m.rank || '—'}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right' }}>{m.total}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#f59e0b', textAlign: 'right' }}>{m.inside}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#38bdf8', textAlign: 'right' }}>{m.validOutside}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#f87171', textAlign: 'right' }}>{m.invalidOutside}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#a78bfa', textAlign: 'right' }}>{m.defensiveHosps}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#34d399', textAlign: 'right' }}>{m.defensiveRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#fb923c', textAlign: 'right' }}>{m.offensiveRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--gold-shine)', textAlign: 'right', fontWeight: 700 }}>{m.validScore.toFixed(1)}</td>
                <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                  <span style={{ color: TIER_COLORS[m.shareTier] ?? 'var(--parchment-bright)', fontWeight: 600, fontSize: '0.8rem' }}>
                    {m.shareTier}
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--parchment-mid)', marginLeft: '0.25rem' }}>
                    ({m.deviationPct > 0 ? '+' : ''}{m.deviationPct}%)
                  </span>
                </td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--gold-shine)', textAlign: 'right', fontWeight: 600 }}>
                  {m.effectiveShares.toFixed(2)}x
                </td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#f87171', textAlign: 'right', fontStyle: m.losses > 0 ? 'normal' : 'italic' }}>
                  {m.losses > 0 ? m.losses : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/AttacksTable.tsx
git commit -m "feat(war): add AttacksTable with Rank and Effective Shares columns"
```

---

## Task 9: Create `RevivesTable` Component

**Files:**
- Create: `src/components/war/RevivesTable.tsx`

(Unchanged from original plan.)

- [ ] **Step 1: Create RevivesTable.tsx**

```tsx
// src/components/war/RevivesTable.tsx
import type { MemberReviveMetrics } from './types';

interface Props {
  members: MemberReviveMetrics[];
  onExportCsv: () => void;
}

export function RevivesTable({ members, onExportCsv }: Props) {
  const columns = ['Member', 'Total', 'Successful', 'Offensive', 'Defensive', 'Failed (Unsuccessful)', 'Avg Chance %'];

  return (
    <div className="stat-card rounded-lg p-4">
      <div className="flex justify-between items-center mb-4">
        <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '0.8rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)' }}>
          Revives Report
        </h3>
        <button onClick={onExportCsv} className="px-3 py-1.5 rounded flex items-center gap-2 transition-all bg-emerald-900/30 hover:bg-emerald-800/50 text-emerald-300 border border-emerald-800/50 shadow-sm">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span className="text-xs font-medium uppercase tracking-wider">Export CSV</span>
        </button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <thead>
            <tr>
              {columns.map(col => (
                <th key={col} style={{ fontFamily: "'Cinzel', serif", fontSize: '0.65rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)', borderBottom: '2px solid var(--bronze-frame)', padding: '0.5rem 0.75rem', textAlign: col === 'Member' ? 'left' : 'right', whiteSpace: 'nowrap' }}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map(m => (
              <tr key={m.memberId} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', whiteSpace: 'nowrap' }}>{m.member}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right' }}>{m.totalRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#34d399', textAlign: 'right' }}>{m.successfulRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#fb923c', textAlign: 'right' }}>{m.offensiveRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#38bdf8', textAlign: 'right' }}>{m.defensiveRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#f87171', textAlign: 'right' }}>{m.failedRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-mid)', textAlign: 'right' }}>{m.avgChancePct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/RevivesTable.tsx
git commit -m "feat(war): add RevivesTable with offensive/defensive split and unsuccessful count"
```

---

## Task 10: Create `DeviationChart` Component

**Files:**
- Create: `src/components/war/DeviationChart.tsx`

(Unchanged from original plan — 3 stacked colors, ReferenceLine at 0.)

- [ ] **Step 1: Create DeviationChart.tsx**

```tsx
// src/components/war/DeviationChart.tsx
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid, ReferenceLine,
} from 'recharts';
import type { MemberAttackMetrics, ReportMeta } from './types';

interface Props {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
}

const WEIGHTS = { inside: 1, validOutside: 1, defensiveRevive: 1, offensiveRevive: 3 };

export function DeviationChart({ members, meta }: Props) {
  const mean = meta.factionMeanValidScore;

  const data = members.map(m => {
    const insideScore = m.inside * WEIGHTS.inside;
    const validHitsScore = m.validOutside * WEIGHTS.validOutside;
    const reviveScore = m.defensiveRevives * WEIGHTS.defensiveRevive + m.offensiveRevives * WEIGHTS.offensiveRevive;
    const totalScore = insideScore + validHitsScore + reviveScore;

    const proportionalMean = totalScore > 0
      ? { inside: mean * (insideScore / totalScore), validHits: mean * (validHitsScore / totalScore), revive: mean * (reviveScore / totalScore) }
      : { inside: mean / 3, validHits: mean / 3, revive: mean / 3 };

    return {
      member: m.member,
      insideDeviation: parseFloat((insideScore - proportionalMean.inside).toFixed(2)),
      validHitsDeviation: parseFloat((validHitsScore - proportionalMean.validHits).toFixed(2)),
      reviveDeviation: parseFloat((reviveScore - proportionalMean.revive).toFixed(2)),
    };
  }).sort((a, b) => (b.insideDeviation + b.validHitsDeviation + b.reviveDeviation) - (a.insideDeviation + a.validHitsDeviation + a.reviveDeviation));

  const height = Math.max(300, data.length * 36);

  return (
    <div className="stat-card rounded-lg p-4">
      <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '0.8rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)', marginBottom: '0.5rem' }}>
        Score Deviation from Faction Mean
      </h3>
      <p style={{ fontSize: '0.72rem', color: 'var(--parchment-mid)', marginBottom: '1rem' }}>
        Mean valid score: <strong style={{ color: 'var(--gold-shine)' }}>{mean.toFixed(1)}</strong>. Bars show each member's distance above or below.
      </p>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ left: 110, right: 30, top: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(92,61,30,0.2)" horizontal={false} />
          <XAxis type="number" tick={{ fill: 'var(--parchment-mid)', fontSize: 11 }} tickFormatter={v => v >= 0 ? `+${v}` : `${v}`} />
          <YAxis type="category" dataKey="member" tick={{ fill: 'var(--parchment-bright)', fontSize: 11 }} width={105} />
          <ReferenceLine x={0} stroke="var(--gold-bright)" strokeWidth={1.5} strokeDasharray="4 2" />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const total = payload.reduce((s, p) => s + (p.value as number), 0);
              return (
                <div style={{ background: 'var(--stone-mid)', border: '1px solid var(--bronze-frame)', borderRadius: '6px', padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}>
                  <p style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)', marginBottom: '0.25rem', fontSize: '0.75rem' }}>{label}</p>
                  {payload.map((p, i) => (
                    <p key={i} style={{ color: p.fill as string }}>{p.name}: {(p.value as number) >= 0 ? '+' : ''}{(p.value as number).toFixed(1)}</p>
                  ))}
                  <p style={{ color: 'var(--gold-shine)', marginTop: '0.2rem', borderTop: '1px solid rgba(92,61,30,0.3)', paddingTop: '0.2rem' }}>
                    Total: {total >= 0 ? '+' : ''}{total.toFixed(1)}
                  </p>
                </div>
              );
            }}
          />
          <Legend wrapperStyle={{ fontSize: '0.75rem', color: 'var(--parchment-mid)' }} />
          <Bar dataKey="insideDeviation" name="Inside Hits" fill="#f59e0b" stackId="dev" />
          <Bar dataKey="validHitsDeviation" name="Valid Hits" fill="#38bdf8" stackId="dev" />
          <Bar dataKey="reviveDeviation" name="Revive Points" fill="#34d399" stackId="dev" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/DeviationChart.tsx
git commit -m "feat(war): add DeviationChart with 3-color stacked bars and mean reference line"
```

---

## Task 11: Create `LossesChart` Component

**Files:**
- Create: `src/components/war/LossesChart.tsx`

(Unchanged from original plan.)

- [ ] **Step 1: Create LossesChart.tsx**

```tsx
// src/components/war/LossesChart.tsx
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import type { MemberAttackMetrics } from './types';

interface Props { members: MemberAttackMetrics[]; }

export function LossesChart({ members }: Props) {
  const data = members
    .filter(m => m.losses > 0)
    .sort((a, b) => b.losses - a.losses)
    .map(m => ({ member: m.member, losses: m.losses }));

  if (data.length === 0) {
    return (
      <div className="stat-card rounded-lg p-4" style={{ textAlign: 'center', color: 'var(--parchment-mid)', fontStyle: 'italic', fontSize: '0.9rem', padding: '2rem' }}>
        No losses recorded for this period.
      </div>
    );
  }

  const height = Math.max(200, data.length * 36);

  return (
    <div className="stat-card rounded-lg p-4">
      <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '0.8rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#f87171', marginBottom: '0.5rem' }}>
        Hits Given Up
      </h3>
      <p style={{ fontSize: '0.72rem', color: 'var(--parchment-mid)', marginBottom: '1rem' }}>
        Incoming war hits absorbed by our members. These do <strong>not</strong> affect Valid Score.
      </p>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ left: 100, right: 20, top: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(92,61,30,0.2)" horizontal={false} />
          <XAxis type="number" tick={{ fill: 'var(--parchment-mid)', fontSize: 11 }} allowDecimals={false} />
          <YAxis type="category" dataKey="member" tick={{ fill: 'var(--parchment-bright)', fontSize: 11 }} width={95} />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div style={{ background: 'var(--stone-mid)', border: '1px solid var(--bronze-frame)', borderRadius: '6px', padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}>
                  <p style={{ fontFamily: "'Cinzel', serif", color: '#f87171', marginBottom: '0.25rem', fontSize: '0.75rem' }}>{label}</p>
                  <p style={{ color: '#f87171' }}>Losses: {payload[0].value}</p>
                </div>
              );
            }}
          />
          <Bar dataKey="losses" name="Hits Fed" fill="#f87171" radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/LossesChart.tsx
git commit -m "feat(war): add LossesChart for hits-given-up visualization"
```

---

## Task 12: Create `PayoutPanel` Component

**Files:**
- Create: `src/components/war/PayoutPanel.tsx`

This is the new payout execution UI. It is hidden until the "Execute Payouts" button is clicked. Once revealed, it shows:

1. **Budget input** — leadership enters the total payout budget.
2. **Editable distribution table** — each member's effective shares pre-populated from `MemberAttackMetrics.effectiveShares`, individually editable. Amounts computed as `Math.round(budget * memberShares / totalShares)`.
3. **Recalculate button** — recomputes amounts after manual share edits.
4. **Payment URL column** — each row has an action button linking to the Torn faction controls pre-filled payment URL.
5. **Accept Payout button** — calls `POST /api/war/payouts` to persist the finalized distribution.

> **Torn payment URL format:**
> `https://www.torn.com/factions.php?step=profile&ID=[FACTION_ID]#/tab=controls&addMoneyTo=[USER_ID]&money=[PAYOUT_AMOUNT]`
> - `FACTION_ID` = `meta.ourFactionId`
> - `USER_ID` = `member.memberId`
> - `PAYOUT_AMOUNT` = `Math.round(amount)` (always an integer)

- [ ] **Step 1: Create PayoutPanel.tsx**

```tsx
// src/components/war/PayoutPanel.tsx
import { useState, useCallback } from 'react';
import { apiFetch } from '../../lib/api-client';
import type { MemberAttackMetrics, ReportMeta, PayoutRow } from './types';

interface Props {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
  reportName: string | null;
}

/**
 * Payout execution panel.
 * Shown/hidden by an "Execute Payouts" button.
 * Allows leadership to set a budget, adjust individual shares, recalculate,
 * and generate per-member payment URLs. Persists finalized distributions.
 */
export function PayoutPanel({ members, meta, reportName }: Props) {
  const [showPanel, setShowPanel] = useState(false);
  const [budget, setBudget] = useState('');
  const [rows, setRows] = useState<PayoutRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  /** Initializes the rows from effective shares and recalculates amounts. */
  const initRows = useCallback((budgetVal: number) => {
    const initial: PayoutRow[] = members.map(m => ({
      memberId: m.memberId,
      member: m.member,
      shares: m.effectiveShares,
      amount: 0,
    }));
    return recalculate(initial, budgetVal);
  }, [members]);

  function recalculate(currentRows: PayoutRow[], budgetVal: number): PayoutRow[] {
    const totalShares = currentRows.reduce((s, r) => s + r.shares, 0);
    if (totalShares === 0 || budgetVal <= 0) return currentRows.map(r => ({ ...r, amount: 0 }));
    return currentRows.map(r => ({
      ...r,
      amount: Math.round(budgetVal * r.shares / totalShares),
    }));
  }

  function handleReveal() {
    setShowPanel(true);
    const budgetVal = parseFloat(budget) || 0;
    setRows(initRows(budgetVal));
  }

  function handleBudgetChange(e: React.ChangeEvent<HTMLInputElement>) {
    setBudget(e.target.value);
  }

  function handleRecalculate() {
    const budgetVal = parseFloat(budget) || 0;
    setRows(prev => recalculate(prev, budgetVal));
  }

  function handleShareChange(memberId: number, value: string) {
    const parsed = parseFloat(value);
    if (isNaN(parsed) || parsed < 0) return;
    setRows(prev => prev.map(r => r.memberId === memberId ? { ...r, shares: parsed } : r));
  }

  function buildPaymentUrl(memberId: number, amount: number): string {
    const factionId = meta.ourFactionId;
    return `https://www.torn.com/factions.php?step=profile&ID=${factionId}#/tab=controls&addMoneyTo=${memberId}&money=${Math.round(amount)}`;
  }

  async function handleAcceptPayout() {
    if (!rows.length) return;
    setIsSaving(true);
    setSaveMsg('');
    try {
      const name = reportName ?? `War ${new Date().toISOString().slice(0, 10)}`;
      const res = await apiFetch('/api/war/payouts', {
        method: 'POST',
        body: JSON.stringify({
          name,
          budget: parseFloat(budget) || 0,
          distribution: rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setSaveMsg(`✓ Payout saved as '${data.savedAs}'`);
    } catch (err) {
      setSaveMsg(`✗ ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  }

  const totalShares = rows.reduce((s, r) => s + r.shares, 0);
  const totalAmount = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <div>
      {/* Trigger button */}
      {!showPanel && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <input
            type="number"
            placeholder="Payout Budget (e.g. 5000000000)"
            value={budget}
            onChange={handleBudgetChange}
            className="parchment-input rounded px-3 py-2 text-sm"
            style={{ width: '280px' }}
            min="0"
          />
          <button
            onClick={handleReveal}
            disabled={!budget || parseFloat(budget) <= 0}
            className="btn-gold rounded px-4 py-2"
            style={{ opacity: !budget || parseFloat(budget) <= 0 ? 0.5 : 1 }}
          >
            💰 Execute Payouts
          </button>
        </div>
      )}

      {/* Payout Panel */}
      {showPanel && (
        <div className="stat-card rounded-lg p-6 space-y-6">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '1rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)' }}>
              💰 Payout Distribution
            </h3>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="number"
                value={budget}
                onChange={handleBudgetChange}
                className="parchment-input rounded px-3 py-1.5 text-sm"
                style={{ width: '200px' }}
                placeholder="Budget"
                min="0"
              />
              <button onClick={handleRecalculate} className="btn-gold rounded px-3 py-1.5 text-sm">
                🔄 Recalculate
              </button>
              <button
                onClick={handleAcceptPayout}
                disabled={isSaving}
                className="btn-gold rounded px-3 py-1.5 text-sm"
                style={{ background: 'rgba(13,74,52,0.4)', borderColor: 'var(--gem-mid)', color: '#34d399', opacity: isSaving ? 0.5 : 1 }}
              >
                {isSaving ? '⏳ Saving...' : '✅ Accept Payout'}
              </button>
            </div>
          </div>

          {saveMsg && (
            <div style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              background: saveMsg.startsWith('✓') ? 'rgba(13,74,52,0.3)' : 'rgba(139,26,26,0.3)',
              border: `1px solid ${saveMsg.startsWith('✓') ? 'var(--gem-mid)' : 'var(--crimson)'}`,
              fontSize: '0.85rem',
              color: 'var(--parchment-bright)',
            }}>
              {saveMsg}
            </div>
          )}

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr>
                  {['Member', 'Shares (Editable)', 'Amount (₮)', 'Pay Link'].map(col => (
                    <th key={col} style={{ fontFamily: "'Cinzel', serif", fontSize: '0.65rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)', borderBottom: '2px solid var(--bronze-frame)', padding: '0.5rem 0.75rem', textAlign: col === 'Member' ? 'left' : 'right', whiteSpace: 'nowrap' }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.memberId} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', whiteSpace: 'nowrap' }}>
                      {row.member}
                    </td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                      <input
                        type="number"
                        value={row.shares}
                        onChange={e => handleShareChange(row.memberId, e.target.value)}
                        className="parchment-input rounded px-2 py-0.5 text-sm"
                        style={{ width: '70px', textAlign: 'right' }}
                        min="0"
                        step="0.25"
                      />
                    </td>
                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--gold-shine)', textAlign: 'right', fontWeight: 700 }}>
                      {row.amount.toLocaleString()}
                    </td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                      {row.amount > 0 ? (
                        <a
                          href={buildPaymentUrl(row.memberId, row.amount)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded text-xs"
                          style={{ background: 'rgba(92,61,30,0.3)', color: 'var(--gold-bright)', border: '1px solid var(--bronze-frame)', textDecoration: 'none', display: 'inline-block' }}
                        >
                          💳 Pay
                        </a>
                      ) : (
                        <span style={{ color: 'var(--parchment-mid)', fontStyle: 'italic', fontSize: '0.75rem' }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '2px solid var(--bronze-frame)' }}>
                  <td style={{ padding: '0.5rem 0.75rem', color: 'var(--gold-bright)', fontFamily: "'Cinzel', serif", fontSize: '0.7rem', textTransform: 'uppercase' }}>Totals</td>
                  <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-mid)', textAlign: 'right' }}>{totalShares.toFixed(2)}x</td>
                  <td style={{ padding: '0.5rem 0.75rem', color: 'var(--gold-shine)', textAlign: 'right', fontWeight: 700 }}>{totalAmount.toLocaleString()}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/PayoutPanel.tsx
git commit -m "feat(war): add PayoutPanel with budget input, editable shares, payment URL generation, and persistence"
```

---

## Task 13: Create `WarReportSummary` — Compose Layout

**Files:**
- Create: `src/components/war/WarReportSummary.tsx`

Layout order: KPI Tile → Deviation Chart → Attacks Table → **Payout Panel** → Revives Table → Losses Chart.

- [ ] **Step 1: Create WarReportSummary.tsx**

```tsx
// src/components/war/WarReportSummary.tsx
import { KpiTile } from './KpiTile';
import { AttacksTable } from './AttacksTable';
import { RevivesTable } from './RevivesTable';
import { DeviationChart } from './DeviationChart';
import { LossesChart } from './LossesChart';
import { PayoutPanel } from './PayoutPanel';
import type { ReportData } from './types';

interface Props {
  report: ReportData;
  reportName: string | null;
}

function exportToCsv(columns: { key: string; label: string }[], rows: Record<string, unknown>[], filename: string) {
  if (!rows.length) return;
  const header = columns.map(c => `"${c.label}"`).join(',');
  const body = rows.map(row => columns.map(c => `"${row[c.key] !== undefined ? row[c.key] : ''}"`).join(',')).join('\n');
  const blob = new Blob([header + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.setAttribute('href', URL.createObjectURL(blob));
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const ATTACK_CSV_COLS = [
  { key: 'member', label: 'Member' },
  { key: 'rank', label: 'Rank' },
  { key: 'total', label: 'Overall Total' },
  { key: 'inside', label: 'Inside' },
  { key: 'validOutside', label: 'Valid Outside' },
  { key: 'invalidOutside', label: 'Invalid Outside' },
  { key: 'defensiveHosps', label: 'Def. Hosps' },
  { key: 'defensiveRevives', label: 'Def. Revives' },
  { key: 'offensiveRevives', label: 'Off. Revives' },
  { key: 'validScore', label: 'Valid Score' },
  { key: 'shareTier', label: 'Share Tier' },
  { key: 'deviationPct', label: 'Deviation %' },
  { key: 'effectiveShares', label: 'Effective Shares' },
  { key: 'losses', label: 'Hits Fed' },
];

const REVIVE_CSV_COLS = [
  { key: 'member', label: 'Member' },
  { key: 'totalRevives', label: 'Total' },
  { key: 'successfulRevives', label: 'Successful' },
  { key: 'offensiveRevives', label: 'Offensive' },
  { key: 'defensiveRevives', label: 'Defensive' },
  { key: 'failedRevives', label: 'Failed' },
  { key: 'avgChancePct', label: 'Avg Chance %' },
];

const sectionTitle = (text: string, color = 'var(--gold-bright)') => (
  <div className="gem-divider px-2 mb-6">
    <span style={{ fontFamily: "'Cinzel Decorative', 'Cinzel', serif", fontSize: '1.2rem', letterSpacing: '0.1em', color, padding: '0 1rem', whiteSpace: 'nowrap' }}>
      {text}
    </span>
  </div>
);

/**
 * Full summary layout in spec order:
 * 1. KPI Tile
 * 2. Deviation Chart
 * 3. Attacks section + Table
 * 4. Payout Panel (below attacks table, above revives)
 * 5. Revives section + Table
 * 6. Losses section + Chart
 */
export function WarReportSummary({ report, reportName }: Props) {
  return (
    <div className="space-y-8">
      {/* 1. KPI Tile */}
      <KpiTile meta={report.meta} />

      {/* 2. Deviation Chart */}
      {report.attacks.members.length > 0 && (
        <DeviationChart members={report.attacks.members} meta={report.meta} />
      )}

      {/* 3. Attacks Section */}
      <div>
        {sectionTitle('⚔️ Attacks')}
        <AttacksTable
          members={report.attacks.members}
          onExportCsv={() => exportToCsv(ATTACK_CSV_COLS, report.attacks.members as unknown as Record<string, unknown>[], 'attacks_report.csv')}
        />
      </div>

      {/* 4. Payout Panel */}
      <div>
        {sectionTitle('💰 Payouts')}
        <PayoutPanel
          members={report.attacks.members}
          meta={report.meta}
          reportName={reportName}
        />
      </div>

      {/* 5. Revives Section */}
      <div>
        {sectionTitle('💉 Revives')}
        <RevivesTable
          members={report.revives.members}
          onExportCsv={() => exportToCsv(REVIVE_CSV_COLS, report.revives.members as unknown as Record<string, unknown>[], 'revives_report.csv')}
        />
      </div>

      {/* 6. Losses Section — isolated below revives */}
      <div>
        {sectionTitle('☠️ Losses', '#f87171')}
        <LossesChart members={report.attacks.members} />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/war/WarReportSummary.tsx
git commit -m "feat(war): add WarReportSummary with PayoutPanel integrated between attacks and revives"
```

---

## Task 14: Wire Up `WarReport.tsx`

**Files:**
- Modify: `src/components/WarReport.tsx`

- [ ] **Step 1: Update imports**

At the top of `WarReport.tsx`, remove the local `MemberAttack`, `MemberRevive`, and `ReportData` interface declarations. Add:

```tsx
import type { ReportData } from './war/types';
import { WarReportSummary } from './war/WarReportSummary';
```

- [ ] **Step 2: Replace summary view JSX**

Find `viewMode === 'raw' ? (` (approx. line 584). Replace the entire summary `<>...</>` else branch (~lines 643-790) with:

```tsx
) : (
  <WarReportSummary report={report} reportName={currentReportName} />
)}
```

The raw view and its `DataTable` calls are **unchanged**.

- [ ] **Step 3: Remove `direction` from fetch callbacks**

In `fetchAttacks` callback (approx. line 209) — the body no longer needs `direction`:
```tsx
body: JSON.stringify({ from: fromTs, to: toTs }),
```

In `fetchRevives` callback (approx. line 232):
```tsx
body: JSON.stringify({ from: fromTs, to: toTs }),
```

- [ ] **Step 4: Verify TypeScript**

```bash
cd /Users/epeat/Documents/repos/rosharan-palanaeum
npx tsc --noEmit
```

Expected: No errors. If `report.meta` is missing fields in legacy saved reports, add optional chaining (`?.`) and nullish fallbacks at the usage sites in the new components (e.g. `meta?.factionMeanValidScore ?? 0`).

- [ ] **Step 5: Commit**

```bash
git add src/components/WarReport.tsx
git commit -m "feat(war): wire WarReport to WarReportSummary; pass reportName to PayoutPanel"
```

---

## Task 15: Smoke Test in Dev Server

- [ ] **Step 1: Start dev server (background mode per AGENTS.md)**

```bash
cd /Users/epeat/Documents/repos/rosharan-palanaeum
astro dev --background
```

- [ ] **Step 2: Open war page**

Navigate to `http://localhost:4321/war`. Check browser console for red errors.

- [ ] **Step 3: Fetch data + Load Report**

Click "Fetch Attacks" → wait. Click "Fetch Revives" → wait. Click "Load Report".

**Expected:**
- KPI tile shows faction average valid score
- Deviation bar chart renders with amber/sky/emerald bars
- Attack table shows all 13 columns including Rank, Effective Shares, Share Tier, and Hits Fed
- Payout section is visible with budget input and "Execute Payouts" button
- Revives table shows Offensive and Defensive columns
- Losses section appears below revives with red bars

- [ ] **Step 4: Test Payout Panel**

Enter a budget (e.g. `1000000000`). Click "Execute Payouts".

**Expected:**
- Distribution table appears with pre-populated shares from `effectiveShares`
- Amount column shows integers summing approximately to budget
- Each row has a "💳 Pay" link
- Clicking "💳 Pay" opens `https://www.torn.com/factions.php?step=profile&ID=...#/tab=controls&addMoneyTo=...&money=...`

- [ ] **Step 5: Test share editing + recalculate**

Edit one member's shares. Click "🔄 Recalculate". Verify amounts redistribute proportionally.

- [ ] **Step 6: Test Accept Payout**

Click "✅ Accept Payout". Verify success message appears and record is saved (check DB or `GET /api/war/reports`).

- [ ] **Step 7: CSV export**

Export CSV on attack table. Verify it includes columns: `Member, Rank, Overall Total, ..., Effective Shares, Hits Fed`.

- [ ] **Step 8: Stop dev server**

```bash
astro dev stop
```

- [ ] **Step 9: Final commit**

```bash
git add -A
git commit -m "feat(war): war page payout refactor v2 complete — smoke tested"
```

---

## Self-Review: Spec Coverage Matrix

| Requirement | Implementing Task |
|---|---|
| Remove `filters=outgoing` — use API default | Task 3 |
| Fetch member names and roles before scoring | Task 4 `report.ts` — `GET /v2/faction/members` |
| Rank-based share floors (Recruit 1, Squire 0.75, Knight 0.5, Cmdr 0.25, LC 0) | Task 1 `warConfig.rankFloors`, Task 2 `computeEffectiveShares` |
| Effective shares = max(tierMultiplier, rankFloor) | Task 2 `computeEffectiveShares` |
| Losses (Hits Fed) = incoming `mod_war === 2` attacks | Task 2 `computeLosses` |
| Defensive Hospitalizations | Task 2 `computeDefensiveHosps` |
| Offensive Revives (vs enemy) | Task 2 `classifyRevives` |
| Defensive Revives (vs own faction) | Task 2 `classifyRevives` |
| Valid Score formula (configurable weights) | Task 1 `warConfig.weights`, Task 2 `computeValidScore` |
| Mean deviation & Share Tier (max 2x) | Task 2 `computeShareTier` |
| Hits Fed isolated — NOT subtracted from Valid Score | `computeValidScore` receives no `losses` param |
| Attack table: all columns incl. Rank + Eff. Shares | Task 8 `AttacksTable` |
| Revives table: Offensive/Defensive + Unsuccessful | Task 9 `RevivesTable` |
| KPI tile: faction avg valid score | Task 7 `KpiTile` |
| Deviation chart: 3 colors, pos/neg values | Task 10 `DeviationChart` |
| Losses chart positioned below revives | Task 13 `WarReportSummary` layout |
| "Execute Payouts" button reveals payout section | Task 12 `PayoutPanel` |
| Budget input field | Task 12 `PayoutPanel` budget input |
| Proportional distribution logic | Task 12 `recalculate()` function |
| Editable individual shares | Task 12 `handleShareChange()` + editable input |
| "Recalculate" button | Task 12 "🔄 Recalculate" button |
| Payment URL per member (rounded integer amount) | Task 12 `buildPaymentUrl()` — `Math.round(amount)` |
| "Accept Payout" persists to backend | Task 5 `payouts.ts` + Task 12 `handleAcceptPayout()` |

**Placeholder scan:** No TBD, TODO, or similar patterns present.

**Type consistency:** `MemberAttackMetrics` (has `rank`, `effectiveShares`) consistent across `warMetrics.ts`, `types.ts`, `AttacksTable.tsx`, `DeviationChart.tsx`, `LossesChart.tsx`, `PayoutPanel.tsx`, `WarReportSummary.tsx`. `PayoutRow` defined in `types.ts` and used exclusively in `PayoutPanel.tsx`. All consistent.
