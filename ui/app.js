// ui/app.js
import { ZONES } from '../scripts/sim/zones-data.js';
import { createPolicy } from '../scripts/sim/policy.js';
import { createInitialState, tick, zoneSurge } from '../scripts/sim/engine.js';
import { createRng } from '../scripts/sim/rng.js';
import { createMetricsTracker, recordTick, computeMetrics } from '../scripts/sim/metrics.js';
import { applyScenario } from '../scripts/sim/scenarios.js';
import { renderZoneGrid, renderMetrics } from './render.js';

const PARTNERS_PER_ZONE = ZONES.map(z => Math.max(2, Math.round(z.pop * 10 + 2)));

function makeLane(prefix, policyOverrides) {
  return {
    prefix,
    policy: createPolicy(policyOverrides),
    state: createInitialState(ZONES, PARTNERS_PER_ZONE),
    demandRng: createRng(42),
    decisionRng: createRng(42),
    metrics: createMetricsTracker(),
    selected: null
  };
}

const lanes = {
  control: makeLane('ctrl-', { flatPricing: true }),
  treatment: makeLane('treat-', { flatPricing: false })
};

let activeSvc = 'all';
let activeEventKey = null;
let activeScenario = null;
let scenarioStartTick = 0;
let playing = true;
let speed = 2;

function stepLane(lane) {
  let policy = lane.policy;
  let eventKey = activeEventKey;
  let demandOverride = null;

  if (activeScenario) {
    const applied = applyScenario(activeScenario, lane.policy, lane.state.tick, scenarioStartTick);
    policy = applied.policy;
    if (applied.eventKey) eventKey = applied.eventKey;
    demandOverride = applied.demandOverride;
  }

  const result = tick(lane.state, policy, activeSvc, eventKey, lane.demandRng, lane.decisionRng, demandOverride);
  lane.state = result.state;
  recordTick(lane.metrics, { events: result.events, snapshot: result.snapshot });
}

function renderLane(lane) {
  const surgeFn = zi => zoneSurge(lane.state, zi, lane.policy);
  const grid = document.getElementById(lane.prefix + 'cityGrid');
  renderZoneGrid(grid, lane.state, surgeFn, lane.selected);
  const metrics = computeMetrics(lane.metrics, lane.policy);
  renderMetrics(document, lane.prefix, metrics);
}

function renderClock() {
  const simMin = lanes.control.state.simMin; // both lanes tick in lockstep, so either is fine
  const h = Math.floor(simMin / 60) % 24;
  const m = simMin % 60;
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 || 12;
  document.getElementById('simTime').textContent = `${hh}:${String(m).padStart(2, '0')} ${ap}`;
}

function simulate() {
  for (let i = 0; i < speed; i++) {
    stepLane(lanes.control);
    stepLane(lanes.treatment);
  }
  renderClock();
  renderLane(lanes.control);
  renderLane(lanes.treatment);
}

document.getElementById('ppBtn').addEventListener('click', () => {
  playing = !playing;
  document.getElementById('ppBtn').textContent = playing ? '⏸ Pause' : '▶ Resume';
});

document.getElementById('speedRange').addEventListener('input', e => {
  speed = +e.target.value;
  document.getElementById('spdLbl').textContent = speed + 'x';
});

document.getElementById('scenarioSelect').addEventListener('change', e => {
  activeScenario = e.target.value || null;
  scenarioStartTick = lanes.control.state.tick;
});

function bindPolicyControls(prefix, lane) {
  const capSlider = document.getElementById(prefix + 'surgeCap');
  const capVal = document.getElementById(prefix + 'cap-val');
  capSlider.addEventListener('input', e => {
    const v = +e.target.value;
    lane.policy = { ...lane.policy, surgeCap: v };
    capVal.textContent = v.toFixed(1) + 'x';
  });

  document.getElementById(prefix + 'thresholdScale').addEventListener('input', e => {
    lane.policy = { ...lane.policy, thresholdScale: +e.target.value };
  });

  const relocSlider = document.getElementById(prefix + 'relocationStrength');
  const relocVal = document.getElementById(prefix + 'reloc-val');
  relocSlider.addEventListener('input', e => {
    const v = +e.target.value;
    lane.policy = { ...lane.policy, relocationStrength: v };
    relocVal.textContent = v.toFixed(2);
  });

  const flatCb = document.getElementById(prefix + 'flatPricing');
  const surgeRows = [
    document.getElementById(prefix + 'row-cap'),
    document.getElementById(prefix + 'row-thresh'),
    document.getElementById(prefix + 'row-reloc')
  ];
  const mutedNote = document.getElementById(prefix + 'muted-note');

  function applyMuting(flat) {
    surgeRows.forEach(r => r.classList.toggle('muted', flat));
    mutedNote.classList.toggle('visible', flat);
  }

  flatCb.addEventListener('change', e => {
    lane.policy = { ...lane.policy, flatPricing: e.target.checked };
    applyMuting(e.target.checked);
  });

  // Apply initial muted state (control lane starts with flatPricing: true)
  applyMuting(flatCb.checked);
}
bindPolicyControls('ctrl-', lanes.control);
bindPolicyControls('treat-', lanes.treatment);

function bindSecToggle(prefix) {
  const btn = document.getElementById(prefix + 'sec-toggle');
  const section = document.getElementById(prefix + 'secondary');
  btn.addEventListener('click', () => {
    const isOpen = section.classList.toggle('open');
    btn.classList.toggle('open', isOpen);
  });
}
bindSecToggle('ctrl-');
bindSecToggle('treat-');

document.querySelectorAll('.stab').forEach(btn => {
  btn.addEventListener('click', () => {
    activeSvc = btn.dataset.svc;
    document.querySelectorAll('.stab').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
  });
});

document.querySelectorAll('.ebtn[data-event]').forEach(btn => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.event;
    if (activeEventKey === key) {
      activeEventKey = null;
      btn.classList.remove('on');
    } else {
      activeEventKey = key;
      document.querySelectorAll('.ebtn[data-event]').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
    }
  });
});

document.getElementById('snapshotBtn').addEventListener('click', () => {
  const c = computeMetrics(lanes.control.metrics, lanes.control.policy);
  const t = computeMetrics(lanes.treatment.metrics, lanes.treatment.policy);
  const pct = (a, b) => (b === 0 ? 'n/a' : (((a - b) / Math.abs(b)) * 100).toFixed(0) + '%');
  const fmtPct = v => v === null ? 'N/A' : Math.round(v * 100) + '%';
  document.getElementById('compareCard').innerHTML = `
    <div class="drow"><span class="dk">GMV</span><span class="dv">Control ₹${Math.round(c.gmv)} vs Treatment ₹${Math.round(t.gmv)} (${pct(t.gmv, c.gmv)})</span></div>
    <div class="drow"><span class="dk">Liquidity</span><span class="dv">${fmtPct(c.liquidity)} vs ${fmtPct(t.liquidity)}</span></div>
    <div class="drow"><span class="dk">Conversion (surge zones)</span><span class="dv">${fmtPct(c.conversion)} vs ${fmtPct(t.conversion)}</span></div>
    <div class="drow"><span class="dk">Partner acceptance</span><span class="dv">${fmtPct(c.partnerAcceptance)} vs ${fmtPct(t.partnerAcceptance)}</span></div>
    <div class="drow"><span class="dk">Partner earnings (modeled)</span><span class="dv">₹${Math.round(c.partnerEarnings)} vs ₹${Math.round(t.partnerEarnings)}</span></div>
  `;
});

renderClock();
renderLane(lanes.control);
renderLane(lanes.treatment);
setInterval(() => { if (playing) simulate(); }, 1000);
