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
