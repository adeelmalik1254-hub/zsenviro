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

// it: this period's saved inputs; save(): stores them and refreshes the results
export function outputFields(cur, it, save) {
  const sector = S.orgs.find((o) => o.id === S.orgId)?.industry;
  const suggested = BY_SECTOR[sector] || [];
  const others = S.periods.filter((p) => p.id !== cur.id).map((p) => ({ label: p.label, ...sget(S.orgId, 'intensity', p.id) })).filter((x) => x.unit);
  const hasOutput = () => it.output !== undefined && it.output !== '';
  // shown before the user chooses; stored only once an output is entered
  const proposed = it.unit || hasOutput() ? '' : others[0]?.unit || suggested[0] || '';
  let custom = false;
  const unit = () => it.unit || (custom ? '' : proposed);
  const root = h('div', {});
  let monthsOpen = false;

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
      oninput: (e) => { it.output = e.target.value; delete it.months; if (!it.unit && proposed) it.unit = proposed; save(); warn(); } });

    // one-click values from data already entered elsewhere in the app
    const use = (value, text) => h('button', { type: 'button', class: 'link', onclick: () => { it.output = String(value); if (u) it.unit = u; delete it.months; save(); draw(); } }, text);
    const cbam = sget(S.orgId, 'cbam', cur.id);
    const made = (cbam.inst || []).flatMap((i) => i.products || []).reduce((n, p) => n + (+p.tonnes || 0), 0) || +cbam.tonnes || 0;
    const fills = [
      u === 'tonne' && made > 0 ? use(made, `Use ${fmt(made, 3)} tonnes from your CBAM inputs`) : null,
      u === 'employee' && empGet(S.orgId) ? use(empGet(S.orgId), `Use ${fmt(empGet(S.orgId))} employees from your company details`) : null,
    ].filter(Boolean);

    const months = monthsOf(cur.start_date, cur.end_date);
    const monthly = !u || NOT_ADDITIVE.includes(u) || !months.length ? null
      : h('details', { style: 'margin-top:8px', ontoggle: (e) => { monthsOpen = e.target.open; } },
        h('summary', { class: 'link', style: 'cursor:pointer' }, 'I only have monthly figures: add them up for me'),
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin-top:6px' },
          months.map((m) => h('div', {}, h('label', {}, new Date(`${m}-15`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })),
            h('input', { type: 'number', step: 'any', min: '0', value: it.months?.[m] ?? '', oninput: (e) => {
              (it.months ??= {})[m] = e.target.value; it.output = String(sumMonths(it.months)); total.value = it.output;
              if (!it.unit && proposed) it.unit = proposed; save(); warn();
            } })))),
        hint('The total above updates as you type. Fill every month, or the total will be too low.'));
    if (monthly) monthly.open = monthsOpen;

    const warnings = h('div', {});
    function warn() {
      const lines = [];
      if (hasOutput() && !unit()) lines.push(`Choose what your ${it.output} counts, for example tonne or piece.`);
      const diff = others.find((x) => unit() && x.unit !== unit());
      if (diff) lines.push(`${diff.label} uses "${diff.unit}". Use the same unit every year, or the years cannot be compared.`);
      const filled = Object.values(it.months || {}).filter((v) => v !== '').length;
      if (filled && filled < months.length) lines.push(`${filled} of ${months.length} months entered.`);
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
        h('div', {}, h('label', {}, u ? `How many (${u}) in the year?` : 'How many in the year?'), total)),
      ...fills, ...(monthly ? [monthly] : []), warnings,
      h('p', { style: 'margin:12px 0 4px' }, h('strong', {}, '2. Sales (optional)')),
      h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Revenue in period (full amount)'), revenue, revNote)),
      h('p', { style: 'margin:12px 0 4px' }, h('strong', {}, '3. Your reduction target')));
  }
  draw();
  return root;
}
