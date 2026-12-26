// ZSEnviro: product carbon footprint (ISO 14067 / PAS 2050 data) and EUDR traceability records. Neither certifies compliance or files anything.
import { S, fmt, h, sb } from './core.js';
import { regLevels } from './regulations.js';
import { sget, ssave } from './settings.js';
import { download, toCsv } from './util.js';
import { allFactors } from './data.js';

const STAGES = ['Raw materials', 'Manufacturing', 'Transport', 'Use', 'End of life'];
const GOODS = ['Cattle (incl. leather)', 'Cocoa', 'Coffee', 'Oil palm', 'Rubber', 'Soya', 'Wood'];

const field = (label, value, set, opts) => {
  const el = opts ? h('select', {}, opts.map((o) => h('option', { value: o }, o))) : h('input', {});
  el.value = value ?? (opts ? opts[0] : '');
  el.onchange = () => set(el.value);
  return h('div', { class: 'grow' }, h('label', {}, label), el);
};

// one card per client and period, holding a list of records
function card(kind, title, note, blank, draw) {
  const org = S.orgId, per = S.periodId, v = sget(org, kind, per), box = h('div', { class: 'card' });
  v.list ||= [];
  const save = () => { ssave(org, kind, per, v); paint(); };
  const paint = () => box.replaceChildren(h('h3', {}, title), h('p', { class: 'muted' }, note), ...draw(v.list, save),
    h('button', { onclick: () => { v.list.push(blank()); save(); } }, 'Add'));
  paint();
  return box;
}

const csv = (name, rows) => h('button', { onclick: () => download(name, toCsv(rows), 'text/csv') }, 'Download CSV');
const remove = (list, i, save) => h('button', { onclick: () => { list.splice(i, 1); save(); } }, 'Remove');

const total = (l) => (+l.qty || 0) * (+l.factor || 0) * (l.share === '' ? 1 : Math.min(100, Math.max(0, +l.share)) / 100);

// database factors, loaded once; the person picks an input and only types the quantity
let factors;
const stageOf = (t) => (/^freight/.test(t) ? 'Transport' : /^(eol|waste)/.test(t) ? 'End of life' : 'Manufacturing');
const nice = (t) => t.replace(/^eol_/, 'end of life: ').replace(/_/g, ' ');

function picker(p, save) {
  const el = h('select', {}, h('option', { value: '' }, 'Loading factors...'));
  factors ||= allFactors('activity_type,unit,country_code,kg_co2e_per_unit,source,valid_year,retired').then(({ data, error }) => { if (error) factors = null; return data || []; });
  factors.then((all) => {
    const country = S.orgs.find((o) => o.id === S.orgId)?.country_code;
    const use = all.filter((x) => !x.retired && /^(grid_elec|diesel|natural_gas|freight|waste|eol)/.test(x.activity_type) && (!x.country_code || x.country_code === country))
      .sort((a, b) => a.activity_type.localeCompare(b.activity_type));
    el.replaceChildren(h('option', { value: '' }, 'Choose an input to add its factor automatically'),
      ...use.map((x, i) => h('option', { value: i }, `${nice(x.activity_type)} (per ${x.unit}, ${x.valid_year || 'year not set'})`)));
    el.onchange = () => {
      const x = use[el.value]; if (!x) return;
      p.lines.push({ stage: stageOf(x.activity_type), item: `${nice(x.activity_type)} (${x.unit})`, factor: x.kg_co2e_per_unit, source: x.source, share: '' });
      save();
    };
  });
  return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Quick add'), el));
}

export function viewPcf() {
  if (!S.orgId || !S.periodId) return null;
  return card('pcf', 'Product carbon footprint (ISO 14067 / PAS 2050)',
    'Enter every input for the output quantity of one product. Check boundary, factors and allocation before using a result. Not verified.',
    () => ({ name: '', unit: 'piece', units: '', boundary: 'Cradle-to-gate', lines: [] }),
    (list, save) => list.map((p, i) => {
      const sum = p.lines.reduce((n, l) => n + total(l), 0), per = +p.units > 0 && p.lines.length ? sum / +p.units : null;
      const f = (o, k, label, opts) => field(label, o[k], (x) => { o[k] = x; save(); }, opts);
      return h('div', {}, h('div', { class: 'row' }, f(p, 'name', 'Product'), f(p, 'unit', 'Declared unit'), f(p, 'units', 'Units produced'),
          f(p, 'boundary', 'Boundary', ['Cradle-to-gate', 'Cradle-to-grave'])),
        ...p.lines.map((l, j) => h('div', { class: 'row' }, f(l, 'stage', 'Stage', STAGES), f(l, 'item', 'Input'), f(l, 'qty', 'Quantity (state unit in input)'),
          f(l, 'factor', 'kg CO2e per unit'), f(l, 'source', 'Factor source'), f(l, 'share', 'Allocation % (blank = 100)'), remove(p.lines, j, save))),
        picker(p, save),
        h('p', {}, per == null || p.lines.some((l) => !(+l.qty > 0) || !(+l.factor > 0)) ? 'Incomplete: enter units produced, and a quantity and factor for every input.' : `${fmt(per, 3)} kg CO2e per ${p.unit} (total ${fmt(sum, 2)} kg). ` +
          STAGES.map((s) => [s, p.lines.filter((l) => l.stage === s).reduce((n, l) => n + total(l), 0)]).filter((x) => x[1]).map(([s, x]) => `${s} ${fmt(100 * x / sum, 1)}%`).join(', ')),
        h('button', { onclick: () => { p.lines.push({ stage: STAGES[0], share: '' }); save(); } }, 'Add input'), remove(list, i, save),
        csv('product_footprint.csv', [['Product', p.name], ['Declared unit', p.unit], ['Units produced', p.units], ['Boundary', p.boundary], ['kg CO2e per unit', per ?? ''], [],
          ['Stage', 'Input', 'Quantity', 'Factor', 'Source', 'Allocation %', 'kg CO2e'], ...p.lines.map((l) => [l.stage, l.item, l.qty, l.factor, l.source, l.share, total(l)])]));
    }));
}

const COLS = [['commodity', 'Commodity', GOODS], ['product', 'Product and HS code'], ['lot', 'Lot and quantity'], ['supplier', 'Supplier'], ['country', 'Country of production'],
  ['geo', 'Plot coordinates (polygon if over 4 ha, except cattle)'], ['date', 'Production date or range'], ['deforestation', 'Deforestation-free after 31 Dec 2020', ['Not checked', 'Evidence held', 'Problem found']],
  ['legal', 'Legal production', ['Not checked', 'Evidence held', 'Problem found']], ['risk', 'Risk result', ['Not assessed', 'Negligible', 'Not negligible']], ['evidence', 'Evidence reference']];
const gaps = (r) => [...COLS.filter(([k, , o]) => !o && !r[k]).map((c) => c[1]), ...(r.deforestation === 'Evidence held' ? [] : ['deforestation check']),
  ...(r.legal === 'Evidence held' ? [] : ['legality check']), ...(r.risk === 'Negligible' ? [] : ['negligible risk'])];

export function viewEudr() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || lv.eudr === 'N' || !S.periodId) return null;
  return card('eudr', 'EUDR traceability records',
    'Applies from 30 December 2026 (most micro and small operators: 30 June 2027). Check product scope against the current Annex I. The due diligence statement is filed by the EU operator, outside this app.',
    () => ({ commodity: GOODS[0], deforestation: 'Not checked', legal: 'Not checked', risk: 'Not assessed' }),
    (list, save) => [h('p', {}, `${list.filter((r) => !gaps(r).length).length} of ${list.length} lots have complete records.`),
      ...list.map((r, i) => h('div', {}, h('div', { class: 'row' }, COLS.map(([k, label, o]) => field(label, r[k], (x) => { r[k] = x; save(); }, o)), remove(list, i, save)),
        h('p', { class: 'muted' }, gaps(r).length ? 'Missing: ' + gaps(r).join(', ') : 'Record complete'))),
      csv('eudr_records.csv', [[...COLS.map((c) => c[1]), 'Missing'], ...list.map((r) => [...COLS.map(([k]) => r[k] || ''), gaps(r).join('; ')])])]);
}
