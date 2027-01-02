// Energy management preparation and performance tracking.
import { S, h, fmt } from './core.js';
import { energySummary } from './energy.js';
import { isMarket } from './util.js';
import { sget, ssave } from './settings.js';

const num = (v) => v === '' || v == null || !Number.isFinite(+v) || +v < 0 ? null : +v;
export function energyPerformance(d) {
  const energy = num(d.energy), output = num(d.output), base = num(d.baseEnergy), baseOutput = num(d.baseOutput);
  const intensity = energy != null && output > 0 ? energy * 1000 / output : null;
  const baseline = base != null && baseOutput > 0 ? base * 1000 / baseOutput : null;
  const change = baseline > 0 && intensity != null ? (intensity - baseline) / baseline * 100 : null;
  return { intensity, baseline, change };
}

export function viewEnergyManagement() {
  const org = S.orgs.find((o) => o.id === S.orgId), p = S.periods.find((x) => x.id === S.periodId);
  if (!org || !p) return null;
  const settings = sget(org.id, 'questionnaire', null);
  settings.energyManagement ||= {};
  const data = (settings.energyManagement[p.id] ||= {});
  const edit = S.isAdmin || ['owner','admin','member'].includes(S.roles?.get(org.id));
  const inventory = energySummary(S.activities, isMarket);
  const result = h('div', {}), fields = {};
  const save = () => ssave(org.id, 'questionnaire', null, settings);
  const draw = () => {
    const m = energyPerformance(data);
    const show = (n) => n == null ? 'Not available' : fmt(n, 2);
    result.replaceChildren(h('div', { class: 'tiles' },
      ...[['Current intensity', show(m.intensity)], ['Baseline intensity', show(m.baseline)],
        ['Change vs baseline', m.change == null ? 'Not available' : fmt(m.change, 1) + '%']].map(([k,v]) =>
        h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)))),
      ...[['Baseline', m.baseline], ['Current', m.intensity]].filter(([,v]) => v != null).map(([label, v]) =>
        h('div', {}, h('p', {}, label + ': ' + show(v) + ' kWh per unit'), h('progress', { max: Math.max(m.baseline || 0, m.intensity || 0, 1), value: v, style: 'width:100%;accent-color:var(--brand)' }))),
      h('p', { class: 'muted' }, 'Intensity is kWh per ' + (data.unit || 'output unit') + '. Compare equivalent boundaries and relevant variables.'));
  };
  const field = (key, label, type = 'text', placeholder = '') => {
    const el = h(type === 'textarea' ? 'textarea' : 'input', { ...(type === 'textarea' ? { rows: 3 } : { type, step: 'any', min: type === 'number' ? '0' : null }), placeholder, disabled: !edit });
    el.value = data[key] ?? ''; fields[key] = el;
    el.addEventListener('input', () => { data[key] = el.value; save(); draw(); });
    return h('div', { style: 'margin-bottom:10px' }, h('label', {}, label), el);
  };
  draw();
  return h('div', { class: 'card' }, h('h2', {}, 'ISO 50001 Energy Management'),
    h('p', {}, h('strong', {}, org.name + ' · ' + p.label)),
    h('p', { class: 'muted' }, 'Energy management workspace for the selected client and period. Inputs below use the scope you define.'),
    h('h3', {}, 'Inventory energy reference'),
    h('p', {}, inventory.total > 0 ? fmt(inventory.total / 1000, 2) + ' MWh recorded across this client’s inventory.' : 'No convertible energy recorded for this period.'),
    inventory.unconverted ? h('p', { class: 'warn' }, inventory.unconverted + ' entries could not be converted.') : null,
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Source'), h('th', {}, 'MWh'))),
      h('tbody', {}, ...Object.entries(inventory.by).map(([k,v]) => h('tr', {}, h('td', {}, k), h('td', {}, fmt(v / 1000, 3))))))),
    h('p', { class: 'muted' }, 'Inventory totals cover the selected organization. Confirm the energy management boundary before entering comparable figures below.'),
    h('details', { class: 'fold' }, h('summary', {}, '1. Energy review and significant energy uses'),
      field('scope', 'Management system scope and facilities', 'textarea'),
      field('seu', 'Significant energy uses and selection criteria', 'textarea'),
      field('review', 'Energy review findings and improvement opportunities', 'textarea')),
    h('details', { class: 'fold' }, h('summary', {}, '2. Baseline and performance indicators'),
      field('unit', 'Production output unit', 'text', 'e.g. tonne'),
      field('energy', 'Current energy (MWh)', 'number'),
      field('output', 'Current production output', 'number'),
      field('baseLabel', 'Baseline period and boundary', 'text'),
      field('baseEnergy', 'Baseline energy (MWh)', 'number'),
      field('baseOutput', 'Baseline production output', 'number'),
      field('variables', 'Relevant variables and baseline adjustments', 'textarea'),
      edit && inventory.total > 0 ? h('button', { type: 'button', onclick: () => {
        if (String(data.energy ?? '').trim()) return;
        data.energy = String(+(inventory.total / 1000).toFixed(3)); fields.energy.value = data.energy; save(); draw();
      } }, 'Copy organization inventory total into empty current energy') : null),
    result,
    h('details', { class: 'fold' }, h('summary', {}, '3. Improvement and review plan'),
      field('objective', 'Energy objective and target', 'textarea'),
      field('actions', 'Actions, owners, due dates and expected savings', 'textarea'),
      field('verification', 'Method for evaluating improvement', 'textarea'),
      field('audit', 'Internal audit findings and follow-up', 'textarea'),
      field('management', 'Management review decisions and dates', 'textarea')),
    h('p', { class: 'muted' }, 'This is a preparation workspace. Confirm scope, significant uses and performance methodology with your energy team before external assessment.'));
}
