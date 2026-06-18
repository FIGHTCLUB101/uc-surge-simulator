// scripts/sim/policy.js
//
// PolicyConfig holds every "marketplace mechanics" constant. None of these are
// sourced from real data (see DATASETS.md / README "modeled, not measured") —
// they are designed assumptions, same status as the original surge thresholds.

export const BASE_THRESHOLDS = [0.55, 0.72, 0.90, 1.10, 1.35, 1.60];
export const BASE_MULTIPLIERS = [1.0, 1.2, 1.5, 1.8, 2.2, 2.5];

export function createPolicy(overrides = {}) {
  return {
    surgeCap: 3.0,
    thresholdScale: 1.0,
    flatPricing: false,
    relocationStrength: 0.5,
    relocationThreshold: 1.8,
    relocationCostRate: 0.05,
    maxOffersPerRequest: 3,
    maxWaitTicks: 3,
    spawnRate: 1.6,
    serviceDurationTicks: 4,
    basePrice: 599,
    payoutRate: 0.7,
    acceptBaseProb: 0.5,
    acceptSurgeBonus: 0.25,
    ...overrides
  };
}

export function validatePolicy(policy) {
  const errors = [];
  if (policy.surgeCap < 1.0 || policy.surgeCap > 5.0) errors.push('surgeCap must be between 1.0 and 5.0');
  if (policy.thresholdScale < 0.1 || policy.thresholdScale > 3.0) errors.push('thresholdScale must be between 0.1 and 3.0');
  if (policy.relocationStrength < 0 || policy.relocationStrength > 1) errors.push('relocationStrength must be between 0 and 1');
  if (policy.relocationCostRate < 0 || policy.relocationCostRate > 1) errors.push('relocationCostRate must be between 0 and 1');
  if (policy.maxOffersPerRequest < 1) errors.push('maxOffersPerRequest must be at least 1');
  return errors;
}

export function surgeMultiplier(ratio, policy) {
  if (policy.flatPricing) return 1.0;
  const scaled = BASE_THRESHOLDS.map(t => t * policy.thresholdScale);
  let mult;
  if (ratio < scaled[0]) mult = BASE_MULTIPLIERS[0];
  else if (ratio < scaled[1]) mult = BASE_MULTIPLIERS[1];
  else if (ratio < scaled[2]) mult = BASE_MULTIPLIERS[2];
  else if (ratio < scaled[3]) mult = BASE_MULTIPLIERS[3];
  else if (ratio < scaled[4]) mult = BASE_MULTIPLIERS[4];
  else if (ratio < scaled[5]) mult = BASE_MULTIPLIERS[5];
  else mult = 1.0 + ratio * 1.2;
  return Math.min(policy.surgeCap, mult);
}
