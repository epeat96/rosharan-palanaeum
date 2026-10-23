/** Strict boundary parsing: never strip signs, fractions, or exponent notation. */
export class PayoutCalculationError extends Error {}

export const isCashInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function parseCashInput(input: string): number {
  if (!/^\d+$/.test(input) || !isCashInteger(Number(input))) {
    throw new PayoutCalculationError('Cash must be whole dollars from 0 to 9,007,199,254,740,991.');
  }
  return Number(input);
}

export function parsePercentInput(input: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) {
    throw new PayoutCalculationError('Percent must have at most two decimal places and be between 0 and 100.');
  }
  const [whole, decimals = ''] = input.split('.');
  const basisPoints = Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) {
    throw new PayoutCalculationError('Percent must be between 0 and 100.');
  }
  return basisPoints;
}

/** Send inputs only: names, amounts and breakdowns remain server-derived. */
export function financialAcceptanceInput(calculation: import('./payout-calculation').PayoutFinancialBreakdown) {
  const { version, grossCash, expensesCash, raBasisPoints, factionBasisPoints } = calculation;
  return {
    financial: { version, grossCash, expensesCash, raBasisPoints, factionBasisPoints },
    budget: calculation.budgetCash,
    remainder: calculation.remainderCash,
    distribution: calculation.distribution.map(({ memberId, shares, enabled, receivesBonus, bonusCash, baseAmountOverrideCash }) => ({
      memberId, shares, enabled, receivesBonus, bonusCash,
      ...(baseAmountOverrideCash !== undefined ? { baseAmountOverrideCash } : {}),
    })),
  };
}
