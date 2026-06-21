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
let p3CountdownId = null;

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

function pct(a, b) {
  if (b === 0) return 'n/a';
  const delta = ((a - b) / Math.abs(b)) * 100;
  return (delta >= 0 ? '+' : '') + Math.round(delta) + '%';
}
function fmtPct(v) { return v === null ? 'N/A' : Math.round(v * 100) + '%'; }
function fmtRupee(v) { return '₹' + Math.round(v).toLocaleString('en-IN'); }

function surgeExposure(metrics) {
  const d = metrics.distribution;
  const total = Object.values(d).reduce((a, b) => a + b, 0);
  return total === 0 ? 0 : (d['2.2x+'] || 0) / total;
}

function recommendationFor(cGmv, tGmv, cLiq, tLiq, cEarn, tEarn, cExp, tExp) {
  const gmvUp = tGmv > cGmv * 1.10;
  const liqUp = tLiq > cLiq;
  const liqDown = tLiq < cLiq * 0.95;
  const earnUp = tEarn > cEarn;
  const expUp = tExp > cExp * 1.30;
  const noSignal = Math.abs(tGmv - cGmv) / Math.max(cGmv, 1) < 0.05
                && Math.abs(tLiq - cLiq) < 0.05;

  if (noSignal) return 'No significant difference at this setting. Increase scenario intensity or widen the policy gap between lanes to see differentiation.';
  if (gmvUp && liqUp && earnUp && !expUp) return 'Treatment wins cleanly — deploy surge pricing to all high-demand zones.';
  if (gmvUp && liqDown) return 'Revenue up but fulfillment suffers. Deploy to high-income zones only; add a customer-facing price timer to preserve conversion intent.';
  if (expUp && !liqUp) return 'Surge cap too aggressive — customer trust at risk. Reduce max multiplier to 1.8x and re-test.';
  return 'Mixed results — Treatment improves revenue but watch fulfillment. Start deployment at 1.5x cap and step up gradually.';
}

function deltaClass(pctStr) {
  if (pctStr === 'n/a') return '';
  const n = parseInt(pctStr);
  return n > 0 ? 'up' : n < 0 ? 'down' : '';
}

function generateVerdict(c, t) {
  const cExp = surgeExposure(c);
  const tExp = surgeExposure(t);
  const gmvD = pct(t.gmv, c.gmv);
  const liqD = pct(t.liquidity, c.liquidity);
  const earnD = pct(t.partnerEarnings, c.partnerEarnings);
  const expD  = pct(tExp, cExp);
  const rec = recommendationFor(c.gmv, t.gmv, c.liquidity, t.liquidity, c.partnerEarnings, t.partnerEarnings, cExp, tExp);

  return `
    <div class="verdict-header">Policy Verdict — Treatment vs Control</div>
    <div class="verdict-delta-row"><span class="vdk">GMV</span><span class="vdv ${deltaClass(gmvD)}">${gmvD}</span></div>
    <div class="verdict-delta-row"><span class="vdk">Fulfillment rate</span><span class="vdv ${deltaClass(liqD)}">${liqD}</span></div>
    <div class="verdict-delta-row"><span class="vdk">Partner earnings</span><span class="vdv ${deltaClass(earnD)}">${earnD}</span></div>
    <div class="verdict-delta-row"><span class="vdk">Surge exposure (>2.2x)</span><span class="vdv ${deltaClass(expD)} ${parseInt(expD) > 30 ? 'warn' : ''}">${expD}</span></div>
    <div class="verdict-rec">${rec}</div>
    <details class="verdict-details">
      <summary>Raw metrics ▾</summary>
      <div class="drow"><span class="dk">GMV</span><span class="dv">Control ${fmtRupee(c.gmv)} · Treatment ${fmtRupee(t.gmv)}</span></div>
      <div class="drow"><span class="dk">Fulfillment</span><span class="dv">${fmtPct(c.liquidity)} · ${fmtPct(t.liquidity)}</span></div>
      <div class="drow"><span class="dk">Conversion (surge zones)</span><span class="dv">${fmtPct(c.conversion)} · ${fmtPct(t.conversion)}</span></div>
      <div class="drow"><span class="dk">Partner acceptance</span><span class="dv">${fmtPct(c.partnerAcceptance)} · ${fmtPct(t.partnerAcceptance)}</span></div>
      <div class="drow"><span class="dk">Partner earnings</span><span class="dv">${fmtRupee(c.partnerEarnings)} · ${fmtRupee(t.partnerEarnings)}</span></div>
    </details>
  `;
}

document.getElementById('snapshotBtn').addEventListener('click', () => {
  const c = computeMetrics(lanes.control.metrics, lanes.control.policy);
  const t = computeMetrics(lanes.treatment.metrics, lanes.treatment.policy);
  document.getElementById('compareCard').innerHTML = generateVerdict(c, t);
});

function pulseElement(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('pulse');
  void el.offsetWidth; // force reflow to restart animation
  el.classList.add('pulse');
}

function showReset() {
  document.getElementById('pReset').hidden = false;
}

function resetPrompts() {
  // Clear p3 countdown if running
  if (p3CountdownId) { clearInterval(p3CountdownId); p3CountdownId = null; }

  // Clear heatwave event
  activeEventKey = null;
  document.querySelectorAll('.ebtn[data-event]').forEach(b => b.classList.remove('on'));

  // Reset treatment surge cap to default
  const capSlider = document.getElementById('treat-surgeCap');
  const capVal = document.getElementById('treat-cap-val');
  capSlider.value = '2.0';
  capVal.textContent = '2.0x';
  lanes.treatment.policy = { ...lanes.treatment.policy, surgeCap: 2.0 };

  // Collapse treatment secondary if open
  const sec = document.getElementById('treat-secondary');
  const toggle = document.getElementById('treat-sec-toggle');
  sec.classList.remove('open');
  toggle.classList.remove('open');

  // Reset p3 chip text
  document.getElementById('p3').textContent = '→ Run 30 seconds · Snapshot to compare GMV vs fulfillment';
  document.getElementById('p3').disabled = false;

  document.getElementById('pReset').hidden = true;
}

document.getElementById('p1').addEventListener('click', () => {
  activeEventKey = 'heat';
  document.querySelectorAll('.ebtn[data-event]').forEach(b => b.classList.remove('on'));
  const heatBtn = document.querySelector('.ebtn[data-event="heat"]');
  if (heatBtn) heatBtn.classList.add('on');
  playing = true;
  document.getElementById('ppBtn').textContent = '⏸ Pause';
  pulseElement('ctrl-spot-liq');
  pulseElement('treat-spot-liq');
  showReset();
});

document.getElementById('p2').addEventListener('click', () => {
  const capSlider = document.getElementById('treat-surgeCap');
  const capVal = document.getElementById('treat-cap-val');
  capSlider.value = '2.0';
  capVal.textContent = '2.0x';
  lanes.treatment.policy = { ...lanes.treatment.policy, surgeCap: 2.0 };

  // Auto-expand treatment secondary to reveal conversion metric
  const sec = document.getElementById('treat-secondary');
  const toggle = document.getElementById('treat-sec-toggle');
  sec.classList.add('open');
  toggle.classList.add('open');

  showReset();
});

document.getElementById('p3').addEventListener('click', () => {
  playing = true;
  speed = 2;
  document.getElementById('ppBtn').textContent = '⏸ Pause';
  document.getElementById('speedRange').value = '2';
  document.getElementById('spdLbl').textContent = '2x';

  let remaining = 30;
  const p3 = document.getElementById('p3');
  p3.disabled = true;
  p3.classList.add('running');

  p3CountdownId = setInterval(() => {
    remaining -= 1;
    p3.textContent = `Comparing… ${remaining}s`;
    if (remaining <= 0) {
      clearInterval(p3CountdownId);
      p3CountdownId = null;
      document.getElementById('snapshotBtn').click();
      document.getElementById('compareCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      p3.textContent = '→ Run 30 seconds · Snapshot to compare GMV vs fulfillment';
      p3.disabled = false;
      p3.classList.remove('running');
      showReset();
    }
  }, 1000);
});

document.getElementById('pReset').addEventListener('click', resetPrompts);

renderClock();
renderLane(lanes.control);
renderLane(lanes.treatment);
setInterval(() => { if (playing) simulate(); }, 1000);
