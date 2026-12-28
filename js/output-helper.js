// ZSEnviro: guided input for intensity figures (output unit, output quantity, revenue)
import { S, fmt, h } from './core.js';
import { empGet } from './regulations.js';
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

// purchased electricity already entered for the current period, in the chosen unit; market-based twins are not counted again
export function electricityUsed(activities, factors, unit) {
  const per = { kWh: { kWh: 1, MWh: 1000 }, MWh: { kWh: 0.001, MWh: 1 } }[unit];
  if (!per) return '';
  const total = activities.reduce((sum, a) => {
    const f = factors.find((x) => x.id === a.factor_id);
    return f?.category === 'purchased_electricity' && f.scope2_method === 'location' ? sum + (+a.quantity || 0) * (per[a.unit] || 0) : sum;
  }, 0);
  return total > 0 ? +total.toFixed(6) : '';
}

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
      it.unit = custom ? '' : e.target.value;
      save(); draw();
    } },
    h('option', { value: '' }, 'Choose what you count…'),
    suggested.length ? h('optgroup', { label: 'Suggested for your sector' }, suggested.map(opt)) : null,
    UNIT_GROUPS.map(([g, list]) => h('optgroup', { label: g }, list.filter((v) => !suggested.includes(v)).map(opt))),
    h('option', { value: '__other', selected: custom || (!!u && !known.includes(u)) }, 'Other (type your own)'));
    const isOther = custom || (!!u && !known.includes(u));

    const total = h('input', { type: 'number', step: 'any', min: '0', value: it.output ?? '', placeholder: 'Total for the year',
      oninput: (e) => { it.output = e.target.value; if (!it.unit && proposed) it.unit = proposed; save(); warn(); },
      // clearing the box and leaving it goes back to the automatic figure
      onchange: (e) => { if (e.target.value === '' && used !== '') { manual = false; it.method = 'entries'; draw(); } } });

    // one-click values from data already entered elsewhere in the app
    const use = (value, text) => h('button', { type: 'button', class: 'link', onclick: () => { it.output = String(value); if (u) it.unit = u; it.method = 'total'; delete it.months; delete it.inputs; save(); draw(); } }, text);
    const cbam = sget(S.orgId, 'cbam', cur.id);
    const made = (cbam.inst || []).flatMap((i) => i.products || []).reduce((n, p) => n + (+p.tonnes || 0), 0) || +cbam.tonnes || 0;
    const used = cur.id === S.periodId ? electricityUsed(S.activities, S.factors, u) : '';
    const fills = [
      used !== '' && it.method !== 'entries' ? h('button', { type: 'button', class: 'link', onclick: () => { it.method = 'entries'; delete it.months; delete it.inputs; draw(); } }, `Use ${fmt(used, 3)} ${u} from your electricity entries`) : null,
      u === 'tonne' && made > 0 ? use(made, `Use ${fmt(made, 3)} tonnes from your CBAM inputs`) : null,
      u === 'employee' && empGet(S.orgId) ? use(empGet(S.orgId), `Use ${fmt(empGet(S.orgId))} employees from your company details`) : null,
    ].filter(Boolean);

    const months = monthsOf(cur.start_date, cur.end_date);
    const methods = methodsFor(u).filter((m) => m.id !== 'monthly' || months.length);
    if (u === 'kWh' || u === 'MWh') methods.unshift({ id: 'entries', label: 'Automatic: from my electricity entries' });
    // an empty box fills from the entries, unless the user has just chosen to type
    if (!manual && (!it.method || it.method === 'total') && !hasOutput() && used !== '') it.method = 'entries';
    // the automatic figure means nothing once the unit is no longer energy
    if (it.method === 'entries' && !methods.some((m) => m.id === 'entries')) { delete it.method; it.output = ''; total.value = ''; save(); }
    const method = methods.find((m) => m.id === it.method) || methods.find((m) => m.id === 'total');
    total.readOnly = method.id !== 'total';
    const setOutput = (value) => { it.output = String(value); total.value = it.output; if (!it.unit && proposed) it.unit = proposed; save(); warn(); };
    const methodSel = h('select', { onchange: (e) => { it.method = e.target.value; manual = it.method === 'total'; delete it.inputs; if (it.method !== 'monthly') delete it.months; draw(); } },
      methods.map((m) => h('option', { value: m.id, selected: m.id === method.id }, m.label)));
    const number = (label, value, onInput) => h('div', {}, h('label', {}, label), h('input', { type: 'number', step: 'any', min: '0', value: value ?? '', oninput: (e) => onInput(e.target.value) }));
    let panel = null;
    if (method.id === 'entries') {
      total.value = String(used);
      if (String(it.output ?? '') !== String(used) || it.unit !== u) {
        it.output = String(used); it.unit = u;
        queueMicrotask(save); // after the results area exists
      }
      panel = hint(used === '' ? `No electricity entries in ${cur.label} yet. Add them above and this fills itself.`
        : `${fmt(used, 3)} ${u} added up from your purchased electricity entries. It updates when you add or delete entries. This is energy you used: if you sell energy, type the amount delivered instead.`);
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
  draw();
  return root;
}
