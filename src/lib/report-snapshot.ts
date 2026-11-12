import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { buildWarMetrics, type RawAttack, type RawRevive, type WarMetricsResult } from './warMetrics';
import { WAR_CONFIG } from './warConfig';
import { assignAccolades } from './accolades';
import { isFactionName } from './report-faction';

export class ReportError extends Error { constructor(public status: number, message: string, public existing?: {id:string;name:string;revision:number}) { super(message); } }
export type WarOutcome = 'unknown' | 'victory' | 'defeat';
export interface SnapshotSource {
  factionId: number; factionName?: string; from: number; to: number; warId: number | null;
  outcome: WarOutcome; outcomeSource: 'torn-rankedwarreport' | 'unspecified' | 'leadership-override';
  generatedAt: number; rosterAt: number; roster: {id: number; name: string; role: string}[];
  coverage: {status: 'unknown' | 'partial' | 'complete'; attacks: number; revives: number};
}
export type Snapshot = WarMetricsResult & {
  warResult: WarOutcome;
  provenance: SnapshotSource & {version: 1; trust: 'server-generated' | 'legacy-unverified'; scoring: {version: string; hash: string; config: any}};
  accolades: {victory: ReturnType<typeof assignAccolades>; defeat: ReturnType<typeof assignAccolades>};
};
const canonical = (value: any): string => JSON.stringify(value, (_key, v) => object(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const fail = (): never => { throw new ReportError(422, 'Saved report is malformed; restore an earlier revision or regenerate it.'); };
const object = (v: any): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: any) => typeof v === 'number' && Number.isFinite(v);
const integer = (v: any) => Number.isSafeInteger(v) && v >= 0;
export const isOutcome = (v: any): v is WarOutcome => ['unknown', 'victory', 'defeat'].includes(v);

function frozenAccolades(metrics: WarMetricsResult, victory: boolean) {
  return JSON.parse(JSON.stringify(assignAccolades(metrics, victory).map(member => ({...member,
    assigned: member.assigned.map(award => ({...award, title:award.titles[0], description:award.descriptions[0], icon:award.icons[0]})),
    applicable: member.applicable.map(award => ({...award, title:award.titles[0], description:award.descriptions[0], icon:award.icons[0]})),
  }))));
}

export function generateSnapshot(attacks: RawAttack[], revives: RawRevive[], source: SnapshotSource): Snapshot {
  const metrics = buildWarMetrics(attacks, revives, source.factionId,
    new Map(source.roster.map(m => [m.id, m.role])), new Map(source.roster.map(m => [m.id, m.name])));
  if (source.factionName !== undefined) metrics.meta.ourFactionName = source.factionName;
  const rosterNames = new Map(source.roster.map(m => [m.id, m.name]));
  for (const member of metrics.attacks.members) member.member = rosterNames.get(member.attackerId) ?? member.member;
  for (const member of metrics.revives.members) member.member = rosterNames.get(member.reviverId) ?? member.member;
  metrics.attacks.raw = []; metrics.revives.raw = [];
  // JSON-safe -Infinity threshold is represented by null in the frozen config.
  const config = JSON.parse(JSON.stringify(WAR_CONFIG));
  const result: Snapshot = { ...metrics, warResult: source.outcome,
    provenance: { ...structuredClone(source), version: 1, trust: 'server-generated',
      scoring: { version: 'war-metrics-v3', hash: createHash('sha256').update(canonical(config)).digest('hex'), config } },
    accolades: { victory: frozenAccolades(metrics, true), defeat: frozenAccolades(metrics, false) } };
  return readSnapshot(JSON.parse(JSON.stringify(result)), source.factionId);
}

/** Deep read boundary, including legacy rows. Never infer trust solely from old client JSON. */
export function readSnapshot(value: unknown, factionId: number, trusted?: boolean): Snapshot {
  if (!object(value) || !object(value.meta) || value.meta.ourFactionId !== factionId
    || (value.meta.ourFactionName !== undefined && !isFactionName(value.meta.ourFactionName))
    || typeof value.meta.opposingFactionName !== 'string' || value.meta.opposingFactionName.length > 200
    || ['factionMeanValidScore','totalDefensiveHosps','totalDefensiveRevives','totalOffensiveRevives'].some(k => !finite(value.meta[k]) || value.meta[k] < 0)) return fail();
  const v = structuredClone(value);
  for (const [key, idField] of [['attacks', 'attackerId'], ['revives', 'reviverId']] as const) {
    const group = v[key];
    const groupFields = key === 'attacks' ? ['total','totalValid','totalInvalid','inside','validOutside','invalidOutside','uniqueAttackers'] : ['total','successful','failed','uniqueRevivers'];
    if (!object(group) || groupFields.some(k => !integer(group[k])) || !Array.isArray(group.members) || group.members.length > 1000 || !integer(group.total)) return fail();
    const seen = new Set();
    for (const member of group.members) {
      if (!object(member) || !integer(member[idField]) || member[idField] === 0 || seen.has(member[idField]) || typeof member.member !== 'string' || member.member.length > 200) return fail();
      seen.add(member[idField]);
      const required = key === 'attacks' ? ['total', 'totalValid', 'totalInvalid', 'inside', 'validOutside', 'invalidOutside', 'validScore', 'effectiveShares', 'deviationPct', 'losses'] : ['total', 'successful', 'failed', 'offensive', 'defensive', 'avgChancePct'];
      if (required.some(field => !finite(member[field]))) return fail();
      if (key === 'attacks' && (typeof member.rank !== 'string' || typeof member.shareTier !== 'string')) return fail();
      // Missing loss breakdowns in older snapshots are unknown, not zero.
      if (key === 'attacks' && (member.lostWarAttacks !== undefined || member.lostWarScore !== undefined)) {
        if (!integer(member.lostWarAttacks) || member.lostWarAttacks > member.inside
          || !finite(member.lostWarScore) || member.lostWarScore < 0 || member.lostWarScore > member.validScore) return fail();
      }
      // Older legitimate snapshots predate accolade aggregations.
      for (const field of ['defensiveHosps', 'defensiveRevives', 'offensiveRevives', 'avgFairFight', 'avgFairFightLosses', 'retaliationHits', 'groupAttacks', 'overseasAttacks', 'chainBonusHits', 'mugs', 'stalemates']) {
        if (key === 'attacks') {
          if (member[field] === undefined) member[field] = 0;
          if (!finite(member[field])) return fail();
        }
      }
      if (Object.values(member).some(x => typeof x === 'number' && !Number.isFinite(x))) return fail();
    }
    group.raw = []; // Raw exports are separate bounded endpoints.
    for (const [field, n] of Object.entries(group)) if (!['members', 'raw'].includes(field) && !finite(n)) return fail();
  }
  const p = v.provenance;
  if (trusted === false || !p || p.trust !== 'server-generated') {
    v.provenance = { version: 1, trust: 'legacy-unverified' };
    v.warResult = isOutcome(v.warResult) ? v.warResult : 'unknown';
    v.accolades = JSON.parse(JSON.stringify({ victory: frozenAccolades(v as Snapshot, true), defeat: frozenAccolades(v as Snapshot, false) }));
  } else {
    if (!object(p) || p.version !== 1 || p.factionId !== factionId
      || (p.factionName !== undefined && !isFactionName(p.factionName)) || p.factionName !== v.meta.ourFactionName
      || !integer(p.from) || !integer(p.to) || p.to < p.from || p.to - p.from > 31 * 86400
      || !integer(p.generatedAt) || !integer(p.rosterAt) || !(p.warId === null || (integer(p.warId) && p.warId > 0))
      || !isOutcome(p.outcome) || p.outcome !== v.warResult || !['unspecified', 'torn-rankedwarreport', 'leadership-override'].includes(p.outcomeSource)
      || !Array.isArray(p.roster) || p.roster.length > 1000 || p.roster.some((m: any) => !object(m) || !integer(m.id) || !m.id || typeof m.name !== 'string' || typeof m.role !== 'string')
      || !object(p.coverage) || !['unknown', 'partial', 'complete'].includes(p.coverage.status) || !integer(p.coverage.attacks) || !integer(p.coverage.revives)
      || !object(p.scoring) || typeof p.scoring.version !== 'string' || !object(p.scoring.config) || p.scoring.hash !== createHash('sha256').update(canonical(p.scoring.config)).digest('hex')
      || !object(v.accolades)) return fail();
    for (const outcome of ['victory', 'defeat']) {
      const awards = v.accolades[outcome];
      if (!Array.isArray(awards) || awards.length > 1000) return fail();
      for (const m of awards) {
        if (!object(m) || !integer(m.memberId) || m.memberId === 0 || typeof m.memberName !== 'string' || !Array.isArray(m.assigned) || !Array.isArray(m.applicable)) return fail();
        for (const a of [...m.assigned, ...m.applicable]) if (!object(a) || ['title','description','metric','icon'].some(k => typeof a[k] !== 'string') || !finite(a.prestige)) return fail();
      }
    }
  }
  return v as Snapshot;
}

export function overrideOutcome(snapshot: Snapshot, outcome: WarOutcome): Snapshot {
  return { ...snapshot, warResult: outcome, provenance: { ...snapshot.provenance, outcome, outcomeSource: 'leadership-override' } };
}
export async function sealSnapshot(snapshot: Snapshot, secret: Uint8Array, ttl = 7200): Promise<string> {
  const token = await new SignJWT({snapshot}).setProtectedHeader({alg: 'HS256'}).setAudience('war-report-snapshot-v1').setIssuedAt().setExpirationTime(Math.floor(Date.now()/1000)+ttl).sign(secret);
  if (token.length > 1_500_000) throw new ReportError(413, 'Snapshot is too large to save. Choose a narrower range.');
  return token;
}
export async function openSnapshot(token: string, factionId: number, secret: Uint8Array): Promise<Snapshot> {
  try {
    if (typeof token !== 'string' || token.length > 1_500_000) throw new Error();
    const {payload} = await jwtVerify(token, secret, {algorithms: ['HS256'], audience: 'war-report-snapshot-v1'});
    const snapshot = readSnapshot(payload.snapshot, factionId);
    if (snapshot.provenance.trust !== 'server-generated' || (snapshot as any).payout) throw new Error();
    return snapshot;
  } catch { throw new ReportError(400, 'Snapshot is invalid or expired. Load the live report again.'); }
}
