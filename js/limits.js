// ZSEnviro: environmental test results against limits (wastewater, air, noise). A screening aid, not a legal determination.
import { S, fmt, h } from './core.js';
import { sget, ssave } from './settings.js';
import { download, toCsv } from './util.js';

const CUSTOM = 'Other (enter your own limit)';
// SEQS 2016 effluent limits (Sindh Gazette, 28 January 2016). [min, max] for: inland waters, sewage treatment, sea
const SEQS = { pH: [[6, 9], [6, 9], [6, 9]], 'BOD5 (mg/l)': [[null, 80], [null, 250], [null, 80]], 'COD (mg/l)': [[null, 150], [null, 400], [null, 400]],
  'Total suspended solids (mg/l)': [[null, 200], [null, 400], [null, 200]], 'Oil and grease (mg/l)': [[null, 10], [null, 10], [null, 10]] };
const TO = ['Inland waters', 'Sewage treatment', 'Sea'];
// US federal pH only; all other US limits come from the facility's own permit
const US = { 'US: public sewer': [[5, null], '40 CFR 403.5(b)(2)'], 'US: textile mill, direct discharge': [[6, 9], '40 CFR 410'] };
const preset = (r) => (r.param === CUSTOM ? null : US[r.to] ? (r.param === 'pH' ? US[r.to][0] : null) : SEQS[r.param][TO.indexOf(r.to)]);
const sourceOf = (r) => (!preset(r) ? r.source || '' : US[r.to] ? US[r.to][1] : 'SEQS 2016');

function check(r) {
  const own = r.param === CUSTOM, [min, max] = preset(r) || [r.min, r.max];
  const has = (x) => x !== '' && x != null, v = +r.value;
  const range = has(min) && has(max) ? `${min} to ${max}` : has(max) ? `max ${max}` : has(min) ? `min ${min}` : 'no limit';
  const status = !has(r.value) || Number.isNaN(v) || range === 'no limit' ? 'Not assessed' : (has(min) && v < +min) || (has(max) && v > +max) ? 'Breach' : 'Within limit';
  return { name: own ? r.name || 'Unnamed' : r.param, range, status };
}

export function viewLimits() {
  if (!S.orgId || !S.periodId) return null;
  const org = S.orgId, per = S.periodId, data = sget(org, 'limits', per), box = h('div', { class: 'card' });
  data.list ||= [];
  const save = () => { ssave(org, 'limits', per, data); paint(); };
  const paint = () => {
    const rows = data.list.map((r) => ({ r, ...check(r) }));
    const n = (s) => rows.filter((x) => x.status === s).length, done = n('Within limit') + n('Breach');
    const field = (r, k, label, opts, type) => {
      const el = opts ? h('select', {}, opts.map((o) => h('option', { value: o }, o))) : h('input', { type: type || 'text', step: 'any' });
      el.value = r[k] ?? ''; el.onchange = () => { r[k] = el.value; save(); };
      return h('div', { class: 'grow' }, h('label', {}, label), el);
    };
    box.replaceChildren(h('h3', {}, 'Environmental limits and test results'),
      h('p', { class: 'muted' }, 'US presets cover pH only; enter other limits from the facility permit, which may also be stricter on pH (as may state or local rules). Sindh presets are from SEQS 2016. Confirm every limit against the official text.'),
      h('p', {}, done ? `${fmt(100 * n('Within limit') / done, 1)}% of assessed results within limit, ${n('Breach')} breach(es), ${n('Not assessed')} not assessed.` : 'No results assessed yet.'),
      ...rows.map(({ r, range, status }, i) => h('div', {}, h('div', { class: 'row' }, field(r, 'date', 'Sample date', null, 'date'), field(r, 'param', 'Parameter', [...Object.keys(SEQS), CUSTOM]),
        ...(r.param === CUSTOM ? [field(r, 'name', 'Name and unit')] : [field(r, 'to', 'Discharged to', [...TO, ...Object.keys(US)])]),
        ...(preset(r) ? [] : [field(r, 'min', 'Minimum', null, 'number'), field(r, 'max', 'Maximum', null, 'number'), field(r, 'source', 'Permit or legal source')]),
        field(r, 'value', 'Result', null, 'number'), field(r, 'report', 'Lab report reference'), h('button', { onclick: () => { data.list.splice(i, 1); save(); } }, 'Remove')),
        h('p', { class: 'muted' }, `${status} (${range})`))),
      h('button', { onclick: () => { data.list.push({ param: 'pH', to: S.orgs.find((o) => o.id === org)?.country_code === 'US' ? 'US: public sewer' : TO[0] }); save(); } }, 'Add result'),
      h('button', { onclick: () => download('limit_results.csv', toCsv([['Date', 'Parameter', 'Discharged to', 'Result', 'Limit', 'Status', 'Source', 'Lab report'],
        ...rows.map(({ r, name, range, status }) => [r.date, name, r.param === CUSTOM ? '' : r.to, r.value, range, status, sourceOf(r), r.report])]), 'text/csv') }, 'Download CSV'));
  };
  paint();
  return box;
}
