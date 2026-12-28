// ZSEnviro: guided input for intensity figures (output unit, output quantity, revenue)
import { S, fmt, h } from './core.js';
import { parseCsv } from './import.js';
import { COUNT_ROWS, appValue, fileTotal, guessColumns } from './output-sources.js';
import { download, toCsv } from './util.js';
import { sget } from './settings.js';

export const UNIT_GROUPS = [
  ['Weight', ['tonne', 'kg', 'bale']],
  ['Pieces and textiles', ['piece', 'garment', 'dozen', 'pair', 'set', 'metre', 'square metre', 'square foot']],
  ['Liquids and volume', ['litre', 'kilolitre', 'cubic metre']],
  ['Energy', ['MWh', 'kWh']],
  ['Transport and logistics', ['tonne-km', 'shipment', 'container (TEU)', 'delivery', 'km driven']],
  ['Services', ['employee', 'square metre of floor area', 'room-night', 'meal served', 'customer', 'project', 'hour worked', 'user']],
  ['Farming and construction', ['hectare', 'head of livestock', 'square metre built']],
];
const BY_SECTOR = {
  textile_apparel: ['garment', 'tonne', 'metre'], dyeing_finishing: ['tonne', 'metre', 'kg'], home_textiles: ['piece', 'tonne', 'metre'],
  leather_footwear: ['pair', 'square foot', 'piece'], garment_accessories: ['piece', 'dozen', 'kg'], food_beverage: ['tonne', 'litre', 'kg'],
  packaging_paper_printing: ['tonne', 'piece', 'square metre'], plastics_chemicals: ['tonne', 'kg', 'litre'], metal_auto_engineering: ['tonne', 'piece', 'kg'],
  furniture_wood: ['piece', 'cubic metre', 'set'], sports_surgical_light: ['piece', 'dozen', 'set'], iron_steel: ['tonne'], aluminium: ['tonne'],
  cement_clinker: ['tonne'], fertilisers: ['tonne'], logistics_freight: ['tonne-km', 'shipment', 'km driven'], hospitality_retail: ['room-night', 'meal served', 'square metre of floor area'],
  agriculture_agri: ['tonne', 'hectare', 'head of livestock'], construction_real_estate: ['square metre built', 'project', 'hour worked'],
  it_offices: ['employee', 'square metre of floor area', 'user'], energy_env_services: ['project', 'employee', 'MWh'],
};
// a head count or a floor area is not added up month by month
const NOT_ADDITIVE = ['employee', 'square metre of floor area', 'hectare', 'head of livestock', 'user'];

// ways to work out the yearly quantity; each returns '' until every figure is in
const n = (v) => (v === '' || v == null || !(Number(v) >= 0) ? null : Number(v));
const calc = (fn) => (v) => { const x = v.map(n); if (x.includes(null)) return ''; const r = fn(...x); return r >= 0 ? +r.toFixed(6) : ''; };
export function methodsFor(unit) {
  const additive = !NOT_ADDITIVE.includes(unit);
  return [
    { id: 'total', label: 'I already know the yearly total' },
    additive && { id: 'monthly', label: 'Add up monthly figures' },
    additive && { id: 'stock', label: 'From sales and stock', fields: ['Sold in the year', 'Stock at end of year', 'Stock at start of year'], formula: 'sold + end stock - start stock', run: calc((a, b, c) => a + b - c) },
    additive && { id: 'daily', label: 'Average per day x working days', fields: ['Average per working day', 'Working days in the year'], formula: 'per day x days', run: calc((a, b) => a * b) },
    additive && { id: 'batch', label: 'Number of batches x size of each', fields: ['Number of batches, loads or lots', `Average ${unit || 'quantity'} in each`], formula: 'batches x size', run: calc((a, b) => a * b) },
    unit === 'tonne' && { id: 'weight', label: 'From number of items x weight of each', fields: ['Number of items', 'Average weight of one item (kg)'], formula: 'items x kg / 1000', run: calc((a, b) => (a * b) / 1000) },
    unit === 'tonne-km' && { id: 'trips', label: 'Trips x load x distance', fields: ['Number of trips', 'Average load (tonnes)', 'Average distance (km)'], formula: 'trips x tonnes x km', run: calc((a, b, c) => a * b * c) },
    !additive && { id: 'average', label: 'Average of start and end of year', fields: ['At start of year', 'At end of year'], formula: '(start + end) / 2', run: calc((a, b) => (a + b) / 2) },
  ].filter(Boolean);
}

export function monthsOf(start, end) {
  const out = [];
  let [y, m] = String(start).split('-').map(Number);
  const last = String(end).slice(0, 7);
  while (y && m && out.length < 24) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > last) break;
    out.push(key);
    if (++m > 12) { m = 1; y += 1; }
  }
  return out;
}
export const sumMonths = (months) => {
  const nums = Object.values(months || {}).filter((v) => v !== '' && Number(v) >= 0).map(Number);
  return nums.length ? +nums.reduce((a, b) => a + b, 0).toFixed(6) : '';
};

const hint = (text) => h('p', { class: 'muted', style: 'margin:4px 0 0;font-size:12px' }, text);

// records files the client has opened in this visit, so a redraw keeps the column choices
const opened = new Map();

// it: this period's saved inputs; save(): stores them and refreshes the results
export function outputFields(cur, it, save) {
  const sector = S.orgs.find((o) => o.id === S.orgId)?.industry;
  const suggested = BY_SECTOR[sector] || [];
  const others = S.periods.filter((p) => p.id !== cur.id).map((p) => ({ label: p.label, ...sget(S.orgId, 'intensity', p.id) })).filter((x) => x.unit);
  const hasOutput = () => it.output !== undefined && it.output !== '';
  // shown before the user chooses; stored only once an output is entered
  const proposed = it.unit || hasOutput() ? '' : others[0]?.unit || suggested[0] || '';
  let custom = false;
  let manual = false; // the user has just chosen to type the total
  // records saved with monthly figures before there was a method list
  if (!it.method && it.months) it.method = 'monthly';
  const unit = () => it.unit || (custom ? '' : proposed);
  const root = h('div', {});

  function draw() {
    const u = unit();
    const known = [...suggested, ...UNIT_GROUPS.flatMap((g) => g[1])];
    const opt = (v) => h('option', { value: v, selected: v === u && !custom }, v);
    const sel = h('select', { onchange: (e) => {
      custom = e.target.value === '__other';
      // a figure worked out for the old unit means nothing for the new one
      if (it.method === 'entries' || it.method === 'file') { delete it.method; delete it.file; it.output = ''; }
      manual = false;
      it.unit = custom ? '' : e.target.value;
      save(); draw();
    } },
    h('option', { value: '' }, 'Choose what you count…'),
    suggested.length ? h('optgroup', { label: 'Suggested for your sector' }, suggested.map(opt)) : null,
    UNIT_GROUPS.map(([g, list]) => h('optgroup', { label: g }, list.filter((v) => !suggested.includes(v)).map(opt))),
    h('option', { value: '__other', selected: custom || (!!u && !known.includes(u)) }, 'Other (type your own)'));
    const isOther = custom || (!!u && !known.includes(u));

    const held = u ? appValue(S, cur, u) : null;
    const total = h('input', { type: 'number', step: 'any', min: '0', value: it.output ?? '', placeholder: 'Total for the year',
      oninput: (e) => { it.output = e.target.value; if (it.method === 'file') it.method = 'total'; if (!it.unit && proposed) it.unit = proposed; save(); warn(); },
      // clearing the box and leaving it goes back to the automatic figure
      onchange: (e) => { if (e.target.value === '' && held) { manual = false; it.method = 'entries'; draw(); } } });

    const fills = [
      held && it.method !== 'entries' ? h('button', { type: 'button', class: 'link', onclick: () => { it.method = 'entries'; delete it.months; delete it.inputs; draw(); } }, `Use ${fmt(held.value, 3)} ${u} from ${held.from}`) : null,
    ].filter(Boolean);

    const months = monthsOf(cur.start_date, cur.end_date);
    const methods = methodsFor(u).filter((m) => m.id !== 'monthly' || months.length);
    const additive = !!u && !NOT_ADDITIVE.includes(u);
    if (additive) methods.unshift({ id: 'file', label: 'Automatic: from my records file' });
    if (held) methods.unshift({ id: 'entries', label: 'Automatic: from data already in the app' });
    // an empty box fills itself from the app's data, unless the user has just chosen to type
    if (!manual && (!it.method || it.method === 'total') && !hasOutput() && held) it.method = 'entries';
    if (it.method === 'entries' && !held) { delete it.method; it.output = ''; total.value = ''; save(); }
    const method = methods.find((m) => m.id === it.method)
      // the app holds no figure for this unit: offer the file straight away
      || methods.find((m) => m.id === (!manual && additive && !hasOutput() ? 'file' : 'total'));
    total.readOnly = !!method.run || method.id === 'monthly' || method.id === 'entries';
    const setOutput = (value) => { it.output = String(value); total.value = it.output; if (!it.unit && proposed) it.unit = proposed; save(); warn(); };
    const methodSel = h('select', { onchange: (e) => { it.method = e.target.value; manual = it.method === 'total'; delete it.inputs; if (it.method !== 'monthly') delete it.months; draw(); } },
      methods.map((m) => h('option', { value: m.id, selected: m.id === method.id }, m.label)));
    const number = (label, value, onInput) => h('div', {}, h('label', {}, label), h('input', { type: 'number', step: 'any', min: '0', value: value ?? '', oninput: (e) => onInput(e.target.value) }));
    let panel = null;
    if (method.id === 'entries') {
      total.value = String(held.value);
      if (String(it.output ?? '') !== String(held.value) || it.unit !== u) {
        it.output = String(held.value); it.unit = u;
        queueMicrotask(save); // after the results area exists
      }
      panel = hint(`${fmt(held.value, 3)} ${u} from ${held.from}. It updates when that data changes. If you make or deliver something else, change what you count above.`);
    } else if (method.id === 'file') {
      panel = filePanel(u, (value, info) => { it.output = String(value); total.value = it.output; it.unit = u; it.method = 'file'; it.file = info; save(); warn(); });
    } else if (method.id === 'monthly') {
      panel = h('div', {},
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px' },
          months.map((m) => number(new Date(`${m}-15`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }), it.months?.[m],
            (v) => { (it.months ??= {})[m] = v; setOutput(sumMonths(it.months)); }))),
        hint('The total updates as you type. Fill every month, or the total will be too low.'));
    } else if (method.run) {
      const result = hint('');
      const show = () => { const v = method.run(method.fields.map((_, i) => it.inputs?.[i])); result.textContent = v === '' ? `Fill every box. Calculation: ${method.formula}.` : `${method.formula} = ${fmt(v, 3)} ${u}`; return v; };
      panel = h('div', {}, h('div', { class: 'row' }, method.fields.map((label, i) => number(label, it.inputs?.[i], (x) => { (it.inputs ??= [])[i] = x; setOutput(show()); }))), result);
      show();
    }

    const warnings = h('div', {});
    function warn() {
      const lines = [];
      if (hasOutput() && !unit()) lines.push(`Choose what your ${it.output} counts, for example tonne or piece.`);
      const diff = others.find((x) => unit() && x.unit !== unit());
      if (diff) lines.push(`${diff.label} uses "${diff.unit}". Use the same unit every year, or the years cannot be compared.`);
      const filled = method.id === 'monthly' ? Object.values(it.months || {}).filter((v) => v !== '').length : 0;
      if (filled && filled < months.length) lines.push(`${filled} of ${months.length} months entered.`);
      if (sector === 'logistics_freight' && (unit() === 'kWh' || unit() === 'MWh')) lines.push('For a transport business, tonne-km or shipments measure your work better than electricity used.');
      warnings.replaceChildren(...lines.map(hint));
    }
    warn();

    const revenue = h('input', { type: 'number', step: 'any', min: '0', placeholder: 'e.g. 25000000',
      value: it.revenue === undefined || it.revenue === '' ? '' : +(Number(it.revenue) * 1e6).toFixed(2),
      oninput: (e) => { it.revenue = e.target.value === '' ? '' : String(Number(e.target.value) / 1e6); showRev(); save(); } });
    const revNote = hint('');
    function showRev() {
      revNote.textContent = +it.revenue > 0 ? `= ${fmt(+it.revenue, 6)} million` : 'Type the full sales amount in your own currency. Use the same currency every year.';
    }
    showRev();

    root.replaceChildren(
      h('p', { style: 'margin:0 0 4px' }, h('strong', {}, `1. What did you make or deliver in ${cur.label}?`)),
      hint('Pick the one thing that best measures your work, then enter the yearly total. Example: a garment factory picks "garment" and enters the number of garments made.'),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('div', {}, h('label', {}, 'What do you count?'), sel),
        isOther ? h('div', {}, h('label', {}, 'Your unit'), h('input', { value: it.unit ?? '', placeholder: 'e.g. carton', oninput: (e) => { it.unit = e.target.value.trim(); save(); warn(); } })) : null,
        h('div', {}, h('label', {}, 'How do you want to work it out?'), methodSel),
        h('div', {}, h('label', {}, u ? `How many (${u}) in the year?` : 'How many in the year?'), total)),
      ...(panel ? [panel] : []), ...fills, warnings,
      h('p', { style: 'margin:12px 0 4px' }, h('strong', {}, '2. Sales (optional)')),
      h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Revenue in period (full amount)'), revenue, revNote)),
      h('p', { style: 'margin:12px 0 4px' }, h('strong', {}, '3. Your reduction target')));
  }
  // upload the client's own production, sales or delivery list and add up the year
  function filePanel(u, apply) {
    const key = `${S.orgId}|${cur.id}|${u}`;
    const box = h('div', {});
    const show = () => {
      const f = opened.get(key);
      const picker = h('input', { type: 'file', accept: '.csv', onchange: async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const all = parseCsv(await file.text()).filter((r) => r.some((c) => c.trim()));
        if (all.length < 2) { box.replaceChildren(picker, hint('That file has no rows under its headings. Save it as CSV (comma separated) and try again.')); return; }
        const [head, ...rows] = all;
        opened.set(key, { name: file.name, head, rows, cols: guessColumns(head, rows, u) });
        show();
      } });
      if (!f) {
        const sample = h('button', { type: 'button', class: 'link', onclick: () => download('records-sample.csv',
          toCsv(u === 'tonne-km' ? [['Date', 'Tonnes', 'Distance km'], [cur.start_date, 12, 350]] : [['Date', `Quantity (${u})`], [cur.start_date, 100]]), 'text/csv') }, 'Download a sample file');
        box.replaceChildren(...[
          hint(`Upload your list for ${cur.label} (one row per order, trip, batch or month) with a date column. From Excel, use Save As, CSV. The file is read on your computer; only the total and file name are saved.`),
          picker, sample,
          it.method === 'file' && it.file ? hint(`The current figure came from ${it.file.name}: ${it.file.note}. Choose the file again to recalculate.`) : null,
        ].filter(Boolean));
        return;
      }
      const column = (label, k, extra) => h('div', {}, h('label', {}, label), h('select', { onchange: (e) => { f.cols[k] = e.target.value === COUNT_ROWS ? COUNT_ROWS : Number(e.target.value); show(); } },
        extra.map(([v, t]) => h('option', { value: v, selected: f.cols[k] === v }, t)),
        f.head.map((name, i) => h('option', { value: i, selected: f.cols[k] === i }, name || `Column ${i + 1}`))));
      const ready = f.cols.qty === COUNT_ROWS || f.cols.qty >= 0;
      const result = ready ? fileTotal(f.head, f.rows, f.cols, u, cur.start_date, cur.end_date) : null;
      box.replaceChildren(...[hint(`File: ${f.name}. Check that the columns are right.`),
        h('div', { class: 'row' },
          column('Date column', 'date', [[-1, 'No date column']]),
          column(`Quantity column (${u})`, 'qty', [[-1, 'Choose a column…'], [COUNT_ROWS, `Count rows (1 row = 1 ${u})`]]),
          u === 'tonne-km' ? column('Multiply by (distance in km)', 'times', [[-1, 'Nothing']]) : null),
        hint(!ready ? 'Choose the column that holds the quantity.' : result.value === '' ? `No usable rows: ${result.note}.` : `${fmt(result.value, 3)} ${u}. ${result.note}.`),
        picker].filter(Boolean));
      // the figure is replaced only when the file gives one
      if (result && result.value !== '') apply(result.value, { name: f.name, note: result.note });
    };
    show();
    return box;
  }
  draw();
  return root;
}
