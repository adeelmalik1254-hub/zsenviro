// ZSEnviro: product carbon footprint (ISO 14067 / PAS 2050 data) and EUDR traceability records. Neither certifies compliance or files anything.
import { S, fmt, h, sb } from './core.js';
import { regLevels } from './regulations.js';
import { sget, ssave } from './settings.js';
import { download, esc, factorOf, isMarket, toCsv } from './util.js';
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
function card(kind, title, note, blank, draw, addLabel = 'Add') {
  const org = S.orgId, per = S.periodId, v = sget(org, kind, per), box = h('div', { class: 'card' });
  v.list ||= [];
  const save = () => { ssave(org, kind, per, v); paint(); };
  const paint = () => box.replaceChildren(h('h3', {}, title), h('p', { class: 'muted' }, note), ...draw(v.list, save),
    h('button', { onclick: () => { v.list.push(blank()); save(); } }, addLabel));
  paint();
  return box;
}

const csv = (name, rows) => h('button', { onclick: () => download(name, toCsv(rows), 'text/csv') }, 'Download CSV');
const remove = (list, i, save) => h('button', { onclick: () => { list.splice(i, 1); save(); } }, 'Remove');

const total = (l) => (+l.qty || 0) * (+l.factor || 0) * (l.share === '' ? 1 : Math.min(100, Math.max(0, +l.share)) / 100);

// database factors, loaded once; the person picks an input and only types the quantity
let factors;
const nice = (t) => t.replace(/^material_(.*)_(primary|reused|recycled_closed_loop)$/, '$1, $2').replace(/^sold_use_/, '').replace(/^spend_\d+_/, '').replace(/^eol_/, 'end of life: ').replace(/_/g, ' ');
const GROUPS = [
  ['Raw materials by weight (UK DESNZ, cradle-to-gate)', 'Raw materials'],
  ['Raw materials by spend (US averages, quantity = 2022 US dollars)', 'Raw materials spend'],
  ['Manufacturing: fuel and energy', 'Manufacturing'],
  ['Transport', 'Transport'],
  ['Use: electricity, fuel and refrigerant leaks', 'Use'],
  ['End of life and waste', 'End of life'],
];
// which stages a factor is offered for; country limits own-site energy only, since a product may be used anywhere
function stagesFor(x, country) {
  const t = x.activity_type;
  if (x.category === 'purchased_goods_and_services' && /^spend_(11|21|3[123])/.test(t)) return ['Raw materials spend'];
  if (t.startsWith('material_')) return ['Raw materials'];
  if (t.startsWith('sold_use_')) return ['Use'];
  if (t.startsWith('refrigerant_')) return ['Use'];
  if (t.startsWith('freight')) return ['Transport'];
  if (/^(eol|waste)/.test(t)) return ['End of life'];
  if (/^(grid_elec|diesel|natural_gas)/.test(t) && (!x.country_code || x.country_code === country)) return ['Manufacturing'];
  return [];
}

function picker(p, save) {
  const el = h('select', {}, h('option', { value: '' }, 'Loading factors...'));
  const search = h('input', { placeholder: 'Search, e.g. cotton, aluminum, electricity pakistan' });
  factors ||= allFactors('activity_type,category,unit,country_code,kg_co2e_per_unit,source,valid_year,retired').then(({ data, error }) => { if (error) factors = null; return data || []; });
  factors.then((all) => {
    const country = S.orgs.find((o) => o.id === S.orgId)?.country_code;
    const use = all.filter((x) => !x.retired)
      // material factors are published per tonne; materials lists are usually in kg
      .map((x) => (x.activity_type.startsWith('material_') && x.unit === 'tonne' ? { ...x, unit: 'kg', kg_co2e_per_unit: +(x.kg_co2e_per_unit / 1000).toFixed(8) } : x))
      .flatMap((x) => stagesFor(x, country).map((stage) => ({ ...x, stage })))
      .sort((a, b) => nice(a.activity_type).localeCompare(nice(b.activity_type)));
    const show = () => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (x) => { const t = `${nice(x.activity_type)} ${x.unit}`.toLowerCase(); return words.every((w) => t.includes(w)); };
      el.replaceChildren(h('option', { value: '' }, 'Choose an input to add its factor automatically'),
        ...GROUPS.map(([label, stage]) => {
          const items = use.map((x, i) => [x, i]).filter(([x]) => x.stage === stage && hit(x));
          return items.length ? h('optgroup', { label }, items.map(([x, i]) => h('option', { value: i }, `${nice(x.activity_type)} (per ${x.unit}, ${x.valid_year || 'year not set'})`))) : null;
        }).filter(Boolean));
    };
    show();
    search.oninput = show;
    el.onchange = () => {
      const x = use[el.value]; if (!x) return;
      p.lines.push({ stage: x.stage.replace(' spend', ''), item: `${nice(x.activity_type)} (${x.unit})`, factor: x.kg_co2e_per_unit, source: x.source, share: '',
        quality: /^(spend|material)_/.test(x.activity_type) ? 'Estimate' : 'Not stated' });
      save();
    };
  });
  return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Quick add'), search, el));
}

// ── automation. Templates only name the usual inputs: quantities and factors always come from the client's own data.
const TEMPLATES = {
  'Cotton T-shirt': ['piece', ['Cotton fabric (kg)', 'Sewing thread (kg)', 'Labels and packaging (kg)'], ['Grid electricity (kWh)', 'Natural gas for steam', 'Inbound freight (tonne-km)', 'Cutting waste (kg)']],
  'Home textile / towel': ['piece', ['Cotton yarn (kg)', 'Dyes and chemicals (kg)', 'Packaging (kg)'], ['Grid electricity (kWh)', 'Natural gas for steam', 'Inbound freight (tonne-km)', 'Process waste (kg)']],
  'Steel product': ['tonne', ['Steel scrap or billet (tonne)', 'Alloys (kg)'], ['Grid electricity (kWh)', 'Furnace fuel', 'Inbound freight (tonne-km)', 'Slag and waste (kg)']],
  'Carton / packaging': ['piece', ['Paper or board (kg)', 'Ink and glue (kg)'], ['Grid electricity (kWh)', 'Boiler fuel', 'Inbound freight (tonne-km)', 'Trim waste (kg)']],
  'Food product': ['kg', ['Main ingredient (kg)', 'Other ingredients (kg)', 'Packaging (kg)'], ['Grid electricity (kWh)', 'Boiler fuel', 'Refrigerant top-up (kg)', 'Inbound freight (tonne-km)', 'Food waste (kg)']],
};
const QUALITY = ['Not stated', 'Measured', 'Supplier data', 'Estimate'];
const guessStage = (t) => (/freight|transport|tonne-km/i.test(t) ? 'Transport' : /electric|gas|steam|fuel|diesel|refrigerant|waste|slag/i.test(t) ? 'Manufacturing' : 'Raw materials');
const line = (item, extra = {}) => ({ stage: guessStage(item), item, qty: '', factor: '', source: '', share: '', quality: QUALITY[0], ...extra });
const key = (t) => String(t || '').trim().toLowerCase();

// a factor typed once for an input is filled in wherever the same input name appears
function reuseFactors(list) {
  const known = new Map();
  for (const p of list) for (const l of p.lines) if (+l.factor > 0 && key(l.item)) known.set(key(l.item), l);
  for (const p of list) for (const l of p.lines) {
    const k = known.get(key(l.item));
    if (k && !l.factor) { l.factor = k.factor; l.source = k.source; }
  }
}

// this period's fuel and energy (scope 1 and 2, location-based), one row per factor
function fromInventory(p) {
  const sums = new Map();
  for (const a of S.activities) {
    const f = factorOf(a);
    if (!f || (f.scope !== 1 && f.scope !== 2) || isMarket(a)) continue;
    sums.set(f, (sums.get(f) || 0) + Number(a.quantity));
  }
  p.lines = p.lines.filter((l) => !l.auto);
  for (const [f, q] of sums) {
    // drop an untouched template row that this real figure replaces
    const word = f.activity_type.startsWith('grid_elec') ? /electric/i : /fuel|gas/i;
    p.lines = p.lines.filter((l) => l.qty || l.factor || !word.test(l.item || ''));
    p.lines.push(line(`${nice(f.activity_type)} (${f.unit})`, { stage: 'Manufacturing', qty: +q.toFixed(3), factor: f.kg_co2e_per_unit, source: f.source, share: p.share ?? '', quality: 'Measured', auto: true }));
  }
}

function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const sep = text.split('\n')[0].includes(';') ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter((r) => r.some((v) => v.trim()));
}

const UP = ['input', 'quantity', 'kg_co2e_per_unit', 'source', 'allocation_percent'];
function uploader(p, save) {
  const el = h('input', { type: 'file', accept: '.csv' }), msg = h('p', { class: 'muted' });
  el.onchange = async () => {
    const rows = parseCsv((await el.files[0].text()).replace(/^\ufeff/, ''));
    const head = (rows.shift() || []).map(key), at = (r, k) => (r[head.indexOf(k)] ?? '').trim();
    if (!head.includes('input') || !head.includes('quantity')) { msg.textContent = 'The file needs the columns "input" and "quantity". Download the blank list and use it.'; return; }
    for (const r of rows) {
      if (!at(r, 'input')) continue;
      const found = { qty: at(r, 'quantity'), share: at(r, 'allocation_percent') };
      if (at(r, 'kg_co2e_per_unit')) Object.assign(found, { factor: at(r, 'kg_co2e_per_unit'), source: at(r, 'source') });
      // fill the waiting template row of the same name, otherwise add a row
      const waiting = p.lines.find((l) => !l.qty && key(l.item) === key(at(r, 'input')));
      if (waiting) Object.assign(waiting, found); else p.lines.push(line(at(r, 'input'), found));
    }
    save();
  };
  return h('div', {}, h('label', {}, 'Upload a materials list (CSV)'), el, msg,
    h('button', { onclick: () => download('materials_list.csv', toCsv([UP]), 'text/csv') }, 'Download blank list'));
}

// what still needs attention before the result can be used
function problems(p) {
  const out = [];
  if (!(+p.units > 0)) out.push('Enter the units produced.');
  if (!p.lines.length) out.push('Add at least one input.');
  p.lines.forEach((l, i) => {
    const miss = [!(+l.qty > 0) && 'quantity', !(+l.factor > 0) && 'factor'].filter(Boolean);
    if (miss.length) out.push(`${l.item || 'Input ' + (i + 1)}: add ${miss.join(' and ')}.`);
  });
  return out;
}
function warnings(p) {
  const out = [], n = (f) => p.lines.filter(f).length;
  const noSource = n((l) => +l.factor > 0 && !l.source), rough = n((l) => !l.quality || l.quality === QUALITY[0] || l.quality === 'Estimate');
  if (p.lines.length && !p.lines.some((l) => l.stage === 'Raw materials')) out.push('No raw materials are listed.');
  if (p.boundary === 'Cradle-to-grave') for (const s of ['Use', 'End of life']) if (!p.lines.some((l) => l.stage === s)) out.push(`Cradle-to-grave, but nothing is listed for "${s}".`);
  if (noSource) out.push(`${noSource} factor(s) have no source.`);
  if (rough) out.push(`${rough} input(s) are estimates or have no data quality stated.`);
  return out;
}

function report(p, per, sum) {
  const row = (cells, tag = 'td') => `<tr>${cells.map((c) => `<${tag}>${esc(c ?? '')}</${tag}>`).join('')}</tr>`;
  download('product_footprint_report.html', `<!doctype html><meta charset="utf-8"><title>Product carbon footprint</title>
<style>body{font-family:sans-serif;max-width:900px;margin:24px auto;padding:0 12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;text-align:left}</style>
<h1>Product carbon footprint: ${esc(p.name || 'Unnamed product')}</h1>
<p><b>${esc(fmt(per, 3))} kg CO2e per ${esc(p.unit)}</b> (total ${esc(fmt(sum, 2))} kg for ${esc(p.units)} units). Boundary: ${esc(p.boundary)}.</p>
<table>${row(['Stage', 'Input', 'Quantity', 'Factor', 'Source', 'Allocation %', 'Data quality', 'kg CO2e'], 'th')}${p.lines.map((l) => row([l.stage, l.item, l.qty, l.factor, l.source, l.share === '' ? 100 : l.share, l.quality || QUALITY[0], fmt(total(l), 2)])).join('')}</table>
<h2>Limitations</h2><ul>${[...warnings(p), 'Working estimate. Not verified or certified.', 'Inventory fuel and energy factors may leave out upstream emissions.'].map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`, 'text/html');
}

export function viewPcf() {
  if (!S.orgId || !S.periodId) return null;
  return card('pcf', 'Product carbon footprint (ISO 14067 / PAS 2050)',
    'Pick a template, pull in your inventory fuel and energy or upload a materials list, then fill the gaps. Check boundary, factors and allocation before using a result. Not verified.',
    () => ({ name: '', unit: 'piece', units: '', boundary: 'Cradle-to-gate', lines: [] }),
    (list, save) => list.map((p, i) => {
      const sum = p.lines.reduce((n, l) => n + total(l), 0), todo = problems(p), per = todo.length ? null : sum / +p.units;
      const f = (o, k, label, opts) => field(label, o[k], (x) => { o[k] = x; if (k === 'item' || k === 'factor') reuseFactors(list); save(); }, opts);
      const template = field('Start from a template', '', (name) => {
        const t = TEMPLATES[name]; if (!t) return;
        const [unit, materials, rest] = t, have = new Set(p.lines.map((l) => key(l.item)));
        p.name ||= name; p.unit = unit;
        p.lines.push(...[...materials.map((m) => line(m, { stage: 'Raw materials' })), ...rest.map((m) => line(m))].filter((l) => !have.has(key(l.item))));
        reuseFactors(list); save();
      }, ['Choose...', ...Object.keys(TEMPLATES)]);
      const share = field("This product's share of the site's fuel and energy (%)", p.share, (x) => { p.share = x; for (const l of p.lines) if (l.auto) l.share = x; save(); });
      return h('div', { style: 'border-bottom:1px solid var(--line, #ddd);padding-bottom:12px;margin-bottom:12px' },
        h('div', { class: 'row' }, f(p, 'name', 'Product'), f(p, 'unit', 'Declared unit'), f(p, 'units', 'Units produced (same period as the inputs)'),
          f(p, 'boundary', 'Boundary', ['Cradle-to-gate', 'Cradle-to-grave'])),
        h('div', { class: 'row' }, template, share),
        h('button', { onclick: () => {
          if (!(+p.share > 0 && +p.share <= 100)) { alert('First enter the share of fuel and energy (1 to 100).'); return; }
          if (!S.activities.some((a) => [1, 2].includes(factorOf(a)?.scope))) { alert('This period has no fuel or energy entries yet.'); return; }
          fromInventory(p); save();
        } }, 'Fill fuel and energy from inventory'),
        uploader(p, () => { reuseFactors(list); save(); }),
        ...p.lines.map((l, j) => h('div', { class: 'row' }, f(l, 'stage', 'Stage', STAGES), f(l, 'item', 'Input'), f(l, 'qty', 'Quantity (state unit in input)'),
          f(l, 'factor', 'kg CO2e per unit'), f(l, 'source', 'Factor source'), f(l, 'share', 'Allocation % (blank = 100)'), f(l, 'quality', 'Data quality', QUALITY), remove(p.lines, j, save))),
        picker(p, save),
        h('p', {}, h('strong', {}, per == null ? 'Incomplete' : `${fmt(per, 3)} kg CO2e per ${p.unit} (total ${fmt(sum, 2)} kg). `),
          per == null ? '' : STAGES.map((s) => [s, p.lines.filter((l) => l.stage === s).reduce((n, l) => n + total(l), 0)]).filter((x) => x[1]).map(([s, x]) => `${s} ${fmt(100 * x / sum, 1)}%`).join(', ')),
        h('ul', { class: 'muted' }, [...todo, ...warnings(p)].map((t) => h('li', {}, t))),
        h('button', { onclick: () => { p.lines.push({ stage: STAGES[0], share: '' }); save(); } }, 'Add input'),
        h('button', { onclick: () => { list.push({ ...structuredClone(p), name: `${p.name} (copy)` }); save(); } }, 'Copy product'),
        h('button', { onclick: () => { list.splice(i, 1); save(); } }, 'Remove product'),
        per == null ? null : h('button', { onclick: () => report(p, per, sum) }, 'Download report'),
        csv('product_footprint.csv', [['Product', p.name], ['Declared unit', p.unit], ['Units produced', p.units], ['Boundary', p.boundary], ['kg CO2e per unit', per ?? ''], [],
          ['Stage', 'Input', 'Quantity', 'Factor', 'Source', 'Allocation %', 'Data quality', 'kg CO2e'], ...p.lines.map((l) => [l.stage, l.item, l.qty, l.factor, l.source, l.share, l.quality, total(l)])]));
    }), 'Add product');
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
