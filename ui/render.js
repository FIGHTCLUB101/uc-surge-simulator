// ui/render.js
import { TILE_COLORS } from '../scripts/sim/zones-data.js';

export function tileColorFor(surge) {
  return TILE_COLORS.find(c => surge <= c.max);
}

export function renderZoneGrid(containerEl, state, zoneSurgeFn, selectedIdx) {
  containerEl.innerHTML = '';
  state.zones.forEach((zone, zi) => {
    const surge = zoneSurgeFn(zi);
    const c = tileColorFor(surge);
    const partnerCount = state.partners.filter(p => p.zoneIdx === zi).length;
    const queuedCount = state.requests.filter(r => r.zoneIdx === zi && r.status === 'queued').length;
    const div = document.createElement('div');
    div.className = 'tile' + (selectedIdx === zi ? ' sel' : '');
    div.style.background = c.bg;
    div.style.borderColor = selectedIdx === zi ? 'var(--accent2)' : 'transparent';
    div.dataset.zoneIdx = String(zi);
    const dots = Array.from({ length: Math.min(partnerCount, 8) }, () => '<div class="pd"></div>').join('');
    div.innerHTML = `<div class="tz" style="color:${c.sub}">${zone.name}</div><div class="ts" style="color:${c.txt}">${surge.toFixed(1)}x</div><div class="tr" style="color:${c.sub}">${queuedCount} req</div><div class="tdots">${dots}</div>`;
    containerEl.appendChild(div);
  });
}

export function renderMetrics(root, prefix, metrics) {
  const set = (id, txt) => {
    const el = root.querySelector('#' + prefix + id);
    if (el) el.textContent = txt;
  };
  set('m-liq', Math.round(metrics.liquidity * 100) + '%');
  set('m-conv', metrics.conversion === null ? 'N/A' : Math.round(metrics.conversion * 100) + '%');
  set('m-acc', Math.round(metrics.partnerAcceptance * 100) + '%');
  set('m-gmv', '₹' + Math.round(metrics.gmv).toLocaleString('en-IN'));
  set('m-earn', '₹' + Math.round(metrics.partnerEarnings).toLocaleString('en-IN'));
  set('m-util', Math.round(metrics.driverUtilization * 100) + '%');
  set('m-otb', metrics.offerToBookingRatio.toFixed(2) + 'x');
  set('m-loss', '₹' + Math.round(metrics.revenueLoss).toLocaleString('en-IN'));
}
