import { isCashInteger, PayoutCalculationError } from './payout-financial-input';

export interface PayoutRosterMember { attackerId: number; member: string; effectiveShares: number }
export interface FinancialRecipientInput {
  memberId: number;
  shares: number;
  enabled: boolean;
  receivesBonus: boolean;
  bonusCash: number;
  /** Explicit leader adjustment to the share-derived base, before bonus. */
  baseAmountOverrideCash?: number;
}
export interface FinancialRecipient extends FinancialRecipientInput {
  member: string;
  calculatedBaseCash: number;
  baseAmountCash: number;
  amount: number;
}
export interface ShareAllocation {
  distribution: FinancialRecipient[];
  totalBonusCash: number;
  totalBaseCash: number;
  totalDistributedCash: number;
  totalShares: string;
  /** Whole cents, rounded down, for display only; allocation never uses this. */
  perShareCash: string | null;
  remainderCash: number;
  roundingRemainderCash: number;
}
const invalid = (message: string): never => { throw new PayoutCalculationError(message); };
const cash = (value: unknown, label: string): number => isCashInteger(value) ? value : invalid(`${label} must be nonnegative safe whole dollars.`);
const MAX_CASH = BigInt(Number.MAX_SAFE_INTEGER);
const safeCash = (value: bigint, label: string): number => value >= 0n && value <= MAX_CASH ? Number(value) : invalid(`${label} exceeds safe whole dollar limits.`);

// Convert the canonical decimal spelling of a finite share number into integer
// units. This also handles tiny exponent forms without cash float arithmetic.
function shareDecimal(value: number): { units: bigint; places: number } {
  const [coefficient, exponent = '0'] = value.toString().split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  const places = fraction.length - Number(exponent);
  const units = BigInt(whole + fraction);
  return places < 0 ? { units: units * 10n ** BigInt(-places), places: 0 } : { units, places };
}
function decimalText(units: bigint, places: number): string {
  if (places === 0) return units.toString();
  const padded = units.toString().padStart(places + 1, '0');
  return `${padded.slice(0, -places)}.${padded.slice(-places)}`.replace(/\.?0+$/, '');
}

/** Allocate an already-reserved share pool; bonuses are added, never deducted here. */
export function allocateSharePool(sharePoolCash: number, roster: PayoutRosterMember[], recipients: FinancialRecipientInput[]): ShareAllocation {
  cash(sharePoolCash, 'Share pool');
  if (!Array.isArray(roster) || !Array.isArray(recipients)) invalid('Roster and recipients must be arrays.');
  const known = new Map<number, PayoutRosterMember>();
  for (const member of roster) {
    if (!member || !isCashInteger(member.attackerId) || known.has(member.attackerId) || typeof member.member !== 'string') invalid('Authoritative report roster contains invalid or duplicate members.');
    known.set(member.attackerId, member);
  }
  const seen = new Set<number>();
  let bonusSum = 0n;
  const validated = recipients.map(row => {
    if (!row || !isCashInteger(row.memberId) || !known.has(row.memberId) || seen.has(row.memberId)) invalid('Recipients must be unique authoritative report roster members.');
    seen.add(row.memberId);
    if (typeof row.enabled !== 'boolean' || typeof row.receivesBonus !== 'boolean') invalid('Member enabled and bonus flags must be booleans.');
    if (typeof row.shares !== 'number' || !Number.isFinite(row.shares) || row.shares < 0 || row.shares > 2) invalid('Shares must be finite numbers between 0 and 2.');
    cash(row.bonusCash, 'Member bonus');
    if (!row.receivesBonus && row.bonusCash !== 0) invalid('A bonus amount requires the receives bonus flag.');
    if (!row.enabled && (row.receivesBonus || row.bonusCash !== 0 || (row.baseAmountOverrideCash !== undefined && row.baseAmountOverrideCash !== 0))) invalid('Disabled members cannot receive a base payout or bonus.');
    if (row.baseAmountOverrideCash !== undefined) cash(row.baseAmountOverrideCash, 'Base override');
    bonusSum += BigInt(row.bonusCash);
    return { memberId: row.memberId, member: known.get(row.memberId)!.member, shares: row.shares, enabled: row.enabled,
      receivesBonus: row.receivesBonus, bonusCash: row.bonusCash,
      ...(row.baseAmountOverrideCash !== undefined ? { baseAmountOverrideCash: row.baseAmountOverrideCash } : {}),
      decimal: shareDecimal(row.enabled ? row.shares : 0) };
  });
  const totalBonusCash = safeCash(bonusSum, 'Total bonuses');
  const places = Math.max(0, ...validated.map(row => row.decimal.places));
  const weights = validated.map(row => row.decimal.units * 10n ** BigInt(places - row.decimal.places));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  let totalBase = 0n; let calculatedTotal = 0n;
  const distribution = validated.map(({ decimal: _decimal, ...row }, index) => {
    const calculated = totalWeight > 0n ? BigInt(sharePoolCash) * weights[index] / totalWeight : 0n;
    const base = row.enabled ? BigInt(row.baseAmountOverrideCash ?? Number(calculated)) : 0n;
    totalBase += base; calculatedTotal += calculated;
    return { ...row, calculatedBaseCash: Number(calculated), baseAmountCash: Number(base), amount: safeCash(base + BigInt(row.bonusCash), 'Member total') };
  });
  if (totalBase > BigInt(sharePoolCash)) invalid('Base allocations exceed the share pool.');
  const perShareCents = totalWeight > 0n ? BigInt(sharePoolCash) * 10n ** BigInt(places) * 100n / totalWeight : null;
  return { distribution, totalBonusCash, totalBaseCash: Number(totalBase),
    totalDistributedCash: safeCash(totalBase + bonusSum, 'Total distribution'),
    totalShares: totalWeight === 0n ? '0' : decimalText(totalWeight, places),
    perShareCash: perShareCents === null ? null : `${perShareCents / 100n}.${(perShareCents % 100n).toString().padStart(2, '0')}`,
    remainderCash: sharePoolCash - Number(totalBase), roundingRemainderCash: sharePoolCash - Number(calculatedTotal) };
}
