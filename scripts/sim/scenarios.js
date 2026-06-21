// scripts/sim/scenarios.js
//
// Named, multi-effect presets layered on top of the existing EV_CFG event
// system, applied identically to both Control and Treatment lanes so the
// A/B comparison stays valid. Parameters are modeled, not measured (see
// DATASETS.md) — chosen to be visually demonstrable within a short demo,
// not derived from any real monsoon/event dataset.

export const SCENARIOS = {
  monsoon: {
    label: 'Monsoon Downpour',
    eventKey: 'rain',
    relocationStrengthMultiplier: 0.5,
    durationTicks: 60
  },
  concert: {
    label: 'Midnight Concert',
    spikeZoneIdx: 10, // Yelahanka: a peripheral zone, to test relocation speed
    spikeBoost: 0.95,
    startTick: 0, // caller passes the actual start as scenarioStartTick
    durationTicks: 40
  }
};

export function applyScenario(scenarioKey, policy, simTick, scenarioStartTick) {
  const scenario = SCENARIOS[scenarioKey];
  if (!scenario) return { policy, eventKey: null, demandOverride: null };

  const elapsed = simTick - scenarioStartTick;
  if (elapsed < 0 || elapsed >= scenario.durationTicks) {
    return { policy, eventKey: null, demandOverride: null };
  }

  if (scenarioKey === 'monsoon') {
    return {
      policy: { ...policy, relocationStrength: policy.relocationStrength * scenario.relocationStrengthMultiplier },
      eventKey: scenario.eventKey,
      demandOverride: null
    };
  }

  if (scenarioKey === 'concert') {
    return {
      policy,
      eventKey: null,
      demandOverride: { zoneIdx: scenario.spikeZoneIdx, boost: scenario.spikeBoost }
    };
  }

  return { policy, eventKey: null, demandOverride: null };
}
