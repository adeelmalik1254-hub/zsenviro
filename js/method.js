// ZSEnviro: Inventory boundary and base-year policy
import { S, h } from './core.js';
import { BOUNDARIES, baseYearGet, bndGet, coGet } from './regulations.js';
import { boundaryHelpers, boundaryTools } from './boundary-tools.js';
import { part } from './fold.js';
import { render } from './render.js';
import { ssave } from './settings.js';

// ── Inventory boundary and base-year policy (GHG Protocol Corporate Standard; ISO 14064-1)
export function viewMethod() {
  const org = S.orgs.find((o) => o.id === S.orgId); if (!org) return null;
  const c = coGet(org.id), save = (patch) => { ssave(org.id, 'eu_exports', null, { ...coGet(org.id), ...patch }); render(); };
  return h('div', { class: 'card' },
    h('h2', {}, 'Inventory boundary and base year'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'Auditors, banks and buyers expect these to be stated. They are saved for the client and shown in the report.'),
    part('bnd-details', 'What your footprint includes', 'Boundary, base year and recalculation policy for your report',
    h('div', { style: 'display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px' },
      h('div', {}, h('label', {}, 'Consolidation approach'),
        h('select', { onchange: (e) => save({ bnd: e.target.value }) }, BOUNDARIES.map(([v, t]) => h('option', { value: v, selected: bndGet(org.id) === v }, t)))),
      h('div', {}, h('label', {}, 'Base year'),
        h('input', { type: 'number', min: '1990', max: '2100', step: '1', placeholder: 'e.g. 2024', value: baseYearGet(org.id) || '', onchange: (e) => { const n = Math.round(Number(e.target.value)); save({ baseYear: n > 0 ? n : '' }); } })),
      h('div', {}, h('label', {}, 'Recalculation threshold (%)'),
        h('input', { type: 'number', min: '0', max: '100', step: '0.5', placeholder: 'e.g. 5', value: Number(c.thr) || '', onchange: (e) => { const n = Number(e.target.value); save({ thr: n > 0 ? n : '' }); } }))),
    h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Sites, entities and sources included, and any exclusions (with reasons)'),
      h('textarea', { rows: 3, onchange: (e) => save({ bndNote: e.target.value }) }, c.bndNote || '')),
    h('div', {}, h('label', {}, 'Recalculation policy (when the base year is restated)'),
      h('textarea', { rows: 3, placeholder: 'e.g. Base-year emissions are recalculated when acquisitions, disposals, method changes or errors change the total by more than the threshold.', onchange: (e) => save({ recalc: e.target.value }) }, c.recalc || '')),
      boundaryHelpers(org)),
    boundaryTools(org));
}
