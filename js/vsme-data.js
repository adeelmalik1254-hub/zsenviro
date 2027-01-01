// ZSEnviro: EU Voluntary Standard (VS, formerly VSME), Basic Module B1 to B11: fields, automatic values and readiness (pure logic)
// Standard: Commission Delegated Regulation (EU) 2026/1560, Annex I. micro = voluntary for undertakings with 10 employees or fewer.

const CATS = ['Purchased goods and services', 'Capital goods', 'Fuel- and energy-related activities', 'Upstream transportation and distribution', 'Waste generated in operations', 'Business travel', 'Employee commuting', 'Upstream leased assets',
  'Downstream transportation and distribution', 'Processing of sold products', 'Use of sold products', 'End-of-life treatment of sold products', 'Downstream leased assets', 'Franchises', 'Investments'];
export const catName = (n) => (CATS[n - 1] ? `Cat. ${n}: ${CATS[n - 1]}` : 'Not categorised');

export function emissions(acts, isMkt) {
  const sum = (f) => acts.filter(f).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const cats = new Map();
  for (const a of acts) if (a.scope === 3) { const k = +a.scope3_category || 99; cats.set(k, (cats.get(k) || 0) + (+a.co2e_kg || 0) / 1000); }
  return { s1: sum((a) => a.scope === 1), s2l: sum((a) => a.scope === 2 && !isMkt(a)), s2m: sum(isMkt), s3: sum((a) => a.scope === 3),
    cats: [...cats].sort((x, y) => x[0] - y[0]).map(([k, v]) => [catName(k), v]) };
}

// total waste and the share recycled or composted, from the waste entries of the inventory
export function waste(acts, factorOf) {
  const TONNES = { tonne: 1, kg: 0.001, short_ton: 0.907185 };
  let total = 0, recycled = 0;
  for (const a of acts) {
    const f = factorOf(a), t = (+a.quantity || 0) * (TONNES[a.unit] || 0);
    if (!/^waste(_generated)?$/.test(f?.category ?? '')) continue;
    total += t; if (/_(recycled|composted)$/.test(f.activity_type)) recycled += t;
  }
  return { total, share: total ? (recycled / total) * 100 : null };
}

// NACE divisions usually used for each sector: a suggestion for the client to check
const NACE = { textile_apparel: '13, 14', dyeing_finishing: '13.30', home_textiles: '13.92', leather_footwear: '15', food_beverage: '10, 11', packaging_paper_printing: '17, 18', plastics_chemicals: '20, 22',
  metal_auto_engineering: '24, 25', iron_steel: '24', aluminium: '24.42', cement_clinker: '23.51', fertilisers: '20.15', furniture_wood: '16, 31', logistics_freight: '49, 52' };
const LEGAL = [[/\((pvt|private)\.?\)\s*(ltd|limited)|\b(pvt|private)\.? (ltd|limited)\b/i, 'Private limited company'], [/\bgmbh\b/i, 'GmbH'], [/\bplc\b/i, 'Public limited company'], [/\bllc\b/i, 'Limited liability company']];

// wastewater parameters that can be turned into a yearly amount: kg = mg/l x m3 / 1000
const LOADS = ['BOD5 (mg/l)', 'COD (mg/l)', 'Total suspended solids (mg/l)', 'Oil and grease (mg/l)'];
export const POLLUTANTS = ['COD', 'BOD5', 'Total suspended solids', 'Oil and grease', 'NOx', 'SOx', 'Dust (particulate matter)', 'VOC', 'Other'];

// where each pollutant is normally released; wastewater measures cannot be released to air
const IN_WATER = ['COD', 'BOD5', 'Total suspended solids', 'Oil and grease'], IN_AIR = ['NOx', 'SOx', 'Dust (particulate matter)', 'VOC'];
export const usualMedium = (p) => (IN_WATER.includes(p) ? 'Water' : IN_AIR.includes(p) ? 'Air' : null);
export const mediumOf = (r) => (IN_WATER.includes(r.p) && r.to === 'Air' ? 'Water' : r.to);

// things the client should look at before using the rows
export function pollutionWarnings(rows, own) {
  const seen = new Set(), twice = new Set();
  for (const r of rows) { const k = `${r.p} to ${r.to.toLowerCase()}`; if (seen.has(k) && r.p !== 'Other') twice.add(k); seen.add(k); }
  const out = [...twice].map((k) => `${k} is listed twice: remove one row.`);
  const empty = (own || []).filter((r) => r.p && (r.kg === '' || r.kg == null)).map((r) => r.p);
  if (empty.length) out.push(`Not counted until you enter kg: ${empty.join(', ')}.`);
  return out;
}

// rows worked out from the lab results (average of the samples), followed by the rows the client typed
export function pollutionRows(results, volume, own) {
  const rows = [];
  if (+volume > 0) for (const param of LOADS) {
    const got = results.filter((r) => r.param === param && r.value !== '' && r.value != null && +r.value >= 0);
    if (got.length) rows.push({ p: param.replace(' (mg/l)', ''), to: 'Water', kg: +((got.reduce((n, r) => n + +r.value, 0) / got.length) * volume / 1000).toFixed(1), from: `average of ${got.length} lab result${got.length > 1 ? 's' : ''}` });
  }
  return [...rows, ...(own || []).filter((r) => r.p && r.kg !== '' && r.kg != null).map((r) => ({ ...r, to: mediumOf(r), from: 'entered' }))];
}
export const pollutionText = (rows) => rows.map((r) => `${r.p} to ${r.to.toLowerCase()}: ${r.kg} kg (${r.from})`).join('; ');

// statements a client can confirm together instead of answering one by one; nothing is ticked for them
export const CONFIRM = [
  ['B4', 'We do not have to report pollutants to any authority, and do not report them under an environmental management system', { pollution: 'No' }],
  ['B5', 'None of our sites is in or near a biodiversity-sensitive area', { bio: 'No' }],
  ['B6', 'Our processes do not use significant amounts of water', { waterproc: 'No' }],
  ['B9', 'We had no recordable work accidents and no work-related deaths in this period', { accidents: '0', fatal: '0' }],
  ['B11', 'We had no convictions or fines for corruption or bribery in this period', { convicted: 'No' }],
];

// answers from an uploaded form: only known, editable fields with values of the right kind are accepted
export function readAnswers(rows) {
  const defs = new Map(SECTIONS.flatMap(([, , list]) => list).filter((f) => !f.locked).map((f) => [f.id, f]));
  const good = {}, bad = [];
  const head = rows[0]?.map((c) => c.trim().toLowerCase()) ?? [], id = head.indexOf('field'), ans = head.indexOf('answer');
  if (id < 0 || ans < 0) return null;
  for (const row of rows.slice(1)) {
    const f = defs.get(row[id]?.trim()); let v = (row[ans] ?? '').trim();
    if (!f || !v) continue;
    if (f.type === 'num') { v = v.replaceAll(',', ''); if (!Number.isFinite(+v) || (+v < 0 && f.min !== null) || (f.max && +v > f.max)) { bad.push(f.label); continue; } }
    if (f.type === 'select') { const hit = f.options.find((o) => o.toLowerCase() === v.toLowerCase()); if (!hit) { bad.push(f.label); continue; } v = hit; }
    good[f.id] = v.slice(0, 1000);
  }
  return { good, bad };
}

const num = (id, label, more = {}) => ({ id, label, type: 'num', ...more });
const pick = (id, label, options, more = {}) => ({ id, label, type: 'select', options, ...more });
const text = (id, label, more = {}) => ({ id, label, type: 'text', ...more });
const YN = ['Yes', 'No'];

// x: { org, period, c (emissions), e (energy), w (waste), emp, country, sector, ans (questionnaire answers), target, hasData }
export const SECTIONS = [
  ['B1', 'Basis for preparation', [
    pick('option', 'Module option', ['Option A: Basic Module', 'Option B: Basic and Comprehensive'], { auto: () => 'Option A: Basic Module' }),
    pick('basis', 'Report covers', ['Individual company', 'Consolidated group'], { auto: () => 'Individual company' }),
    text('subs', 'Subsidiaries and their registered addresses', { when: (v) => v('basis') === 'Consolidated group' }),
    text('legal', 'Legal form (for example private limited)', { auto: (x) => LEGAL.find(([re]) => re.test(x.name))?.[1] ?? null, hint: 'Suggested from the company name. Please check it.' }),
    text('nace', 'NACE sector code(s)', { auto: (x) => NACE[x.sector] ?? null, hint: 'Usual codes for your sector. Please check them.' }),
    num('assets', 'Total assets (EUR)'),
    num('turnover', 'Turnover (EUR)'),
    num('emp', 'Number of employees', { auto: (x) => x.emp || null, shared: 'emp' }),
    text('country', 'Main country of operations', { auto: (x) => x.country || null }),
    text('sites', 'Sites: location or map coordinates', { auto: (x) => x.sites || null, hint: 'From your facility list. Add the address or coordinates.' }),
    text('certs', 'Sustainability certificates or labels', { optional: true }),
    text('omitted', 'Disclosures left out, and why', { optional: true }),
  ]],
  ['B2', 'Practices, policies and future initiatives', [
    text('practices', 'Policies, practices, plans and targets you have', { auto: (x) => [x.ans.p1?.a === 'yes' && 'Supplier code of conduct', x.ans.p2?.a === 'yes' && 'Human-rights policy',
      x.ans.p3?.a === 'yes' && 'Environmental policy', x.target && 'Emission reduction target'].filter(Boolean).join('; ') || null }),
  ]],
  ['B3', 'Energy and greenhouse-gas emissions', [
    num('energy', 'Total energy consumption (MWh)', { micro: true, auto: (x) => (x.e.total ? +(x.e.total / 1000).toFixed(3) : null),
      warn: (x, typed) => (!typed && x.e.unconverted ? `Not in this total (${x.e.unconverted}): ${x.e.skipped.join(', ')}. Type the full figure if needed.` : null) }),
    num('renewable', 'of which renewable (MWh), if you can obtain it', { optional: true, auto: (x) => (x.e.biofuel + x.e.renewableElec ? +((x.e.biofuel + x.e.renewableElec) / 1000).toFixed(3) : null),
      hint: 'Automatic figure counts biofuels and certificate or PPA electricity only. Add your own solar.' }),
    num('s1', 'Scope 1 emissions (tCO2e)', { micro: true, locked: true, auto: (x) => (x.scopes.includes(1) ? +x.c.s1.toFixed(3) : null) }),
    num('s2', 'Scope 2 emissions, location-based (tCO2e)', { micro: true, locked: true, auto: (x) => (x.scopes.includes(2) ? +x.c.s2l.toFixed(3) : null) }),
  ]],
  ['B4', 'Pollution of air, water and soil', [
    pick('pollution', 'Must you report pollutants to an authority, or do you report them under an EMS?', ['No', 'Yes']),
    num('wwm3', 'Wastewater discharged in the year (m3)', { optional: true, when: (v) => v('pollution') === 'Yes', hint: 'Turns your lab results into yearly amounts.' }),
    text('pollutants', 'Pollutants, amounts and medium (or a web link)', { when: (v) => v('pollution') === 'Yes', auto: (x, v) => pollutionText(pollutionRows(x.results, v('wwm3'), x.pollrows)) || null }),
  ]],
  ['B5', 'Biodiversity', [
    pick('bio', 'Any site in or near a biodiversity-sensitive area?', ['No', 'Yes']),
    text('bioarea', 'Site and name of the area', { when: (v) => v('bio') === 'Yes' }),
  ]],
  ['B6', 'Water', [
    num('water', 'Total water withdrawal (m3)', { micro: true }),
    pick('waterproc', 'Do your processes use significant amounts of water?', YN, { micro: true }),
    num('consumed', 'Water consumption: withdrawal minus discharge (m3)', { micro: true, when: (v) => v('waterproc') === 'Yes' }),
    num('stress', 'Water consumed at sites in water-stress areas (m3)', { micro: true, hint: 'Enter 0 if no site is in such an area.' }),
  ]],
  ['B7', 'Resources, circular economy and waste', [
    text('circular', 'Do you apply circular-economy principles, and how?', { micro: true, auto: (x) => (x.w.share > 0 ? `Yes: ${+x.w.share.toFixed(1)}% of recorded waste is recycled or composted` : null) }),
    num('waste', 'Total waste (tonnes)', { micro: true, auto: (x) => (x.w.total ? +x.w.total.toFixed(3) : null), hint: 'Automatic figure comes from your waste entries.' }),
    num('hazard', 'of which hazardous waste (tonnes)', { micro: true }),
    num('recycled', 'Share sent to recycling or reuse (%)', { micro: true, max: 100, auto: (x) => (x.w.share == null ? null : +x.w.share.toFixed(1)) }),
    text('massflow', 'Yearly mass of main materials (material-heavy sectors)', { micro: true, optional: true }),
  ]],
  ['B8', 'Workforce: general', [
    num('perm', 'Permanent employees'), num('temp', 'Temporary employees'),
    num('female', 'Female'), num('male', 'Male'), num('othergender', 'Other or not reported', { optional: true }),
    text('bycountry', 'Employees by contract country (only if more than one)', { optional: true }),
  ]],
  ['B9', 'Health and safety', [
    num('accidents', 'Recordable work-related accidents'),
    num('hours', 'Total hours worked in the year', { when: (v) => !(v('accidents') !== '' && +v('accidents') === 0) }),
    num('rate', 'Accident rate per 200,000 hours', { locked: true, auto: (x, v) => (v('accidents') === '' ? null : +v('accidents') === 0 ? 0 : v('hours') > 0 ? +((v('accidents') / v('hours')) * 200000).toFixed(2) : null) }),
    num('fatal', 'Deaths from work accidents and work-related ill health'),
  ]],
  ['B10', 'Pay, collective bargaining and training', [
    pick('minwage', 'Is everyone paid at least the minimum wage?', YN, { auto: (x) => ({ yes: 'Yes', no: 'No' })[x.ans.l3?.a] || null }),
    num('paygap', 'Gender pay gap (%), only if the law already requires it', { optional: true, min: null }),
    num('bargain', 'Employees covered by collective agreements (%)', { max: 100 }),
    num('training', 'Average training hours per employee'),
  ]],
  ['B11', 'Corruption and bribery', [
    pick('convicted', 'Any convictions or fines in this period?', ['No', 'Yes'], { auto: (x) => (x.ans.b2?.a === 'no' ? 'No' : null) }),
    num('convictions', 'Number of convictions', { when: (v) => v('convicted') === 'Yes' }),
    num('fines', 'Total fines (EUR)', { when: (v) => v('convicted') === 'Yes' }),
  ]],
];

// saved answers win over automatic values; returns every field with its value and each section's status
export function evaluate(x, saved) {
  const defs = new Map(SECTIONS.flatMap(([, , fields]) => fields.map((f) => [f.id, f])));
  const auto = (f) => f.auto?.(x, val) ?? null;
  const val = (id) => { const f = defs.get(id); if (!f.locked) { if (f.shared === 'emp') return x.emp || ''; if (saved[id] != null && saved[id] !== '') return saved[id]; } return auto(f) ?? ''; };
  const micro = x.emp > 0 && x.emp <= 10;
  const sections = SECTIONS.map(([code, title, list]) => {
    const fields = list.filter((f) => !f.when || f.when(val)).map((f) => {
      const typed = !f.locked && !f.shared && saved[f.id] != null && saved[f.id] !== '', value = val(f.id);
      const required = !f.optional && !(micro && f.micro);
      let warn = f.warn?.(x, typed) ?? null;
      if (f.type === 'num' && value !== '') {
        if (!Number.isFinite(Number(value))) warn = 'Enter a finite number.';
        else if ((+value < 0 && f.min !== null) || (f.max != null && +value > f.max)) warn = f.max != null ? `Must be between 0 and ${f.max}.` : 'Cannot be negative.';
      }
      return { ...f, value, required, warn, auto: auto(f), typed };
    });
    // cross-checks
    const get = (id) => fields.find((f) => f.id === id), sumIs = (ids, what) => {
      const parts = ids.map(val); if (!x.emp || parts.slice(0, 2).some((p) => p === '')) return;
      const total = parts.reduce((n, p) => n + (+p || 0), 0); if (Math.abs(total - x.emp) > 0.5) get(ids[0]).warn = `${what} adds up to ${total}, but B1 says ${x.emp} employees.`;
    };
    if (code === 'B1' && val('option') === 'Option B: Basic and Comprehensive') {
      get('option').warn = 'This export covers the Basic Module only. Prepare the Comprehensive Module separately.';
    }
    if (code === 'B8') { sumIs(['perm', 'temp'], 'Permanent plus temporary'); sumIs(['female', 'male', 'othergender'], 'The gender split'); }
    if (code === 'B3' && get('renewable').value !== '' && +get('renewable').value > +val('energy')) get('renewable').warn = 'Renewable energy is more than the total.';
    if (code === 'B6') {
      const present = (id) => get(id) && get(id).value !== '';
      if (present('consumed') && present('water') && +val('consumed') > +val('water')) get('consumed').warn = 'Water consumption exceeds withdrawal.';
      if (present('stress') && present('water') && +val('stress') > +val('water')) get('stress').warn = 'Water-stress consumption exceeds withdrawal.';
      if (present('stress') && present('consumed') && +val('stress') > +val('consumed')) get('stress').warn = 'Water-stress consumption exceeds total consumption.';
    }
    if (code === 'B7' && get('hazard').value !== '' && +get('hazard').value > +val('waste')) get('hazard').warn = 'Hazardous waste is more than the total.';
    if (code === 'B4' && val('pollution') === 'Yes') {
      const warn = pollutionWarnings(pollutionRows(x.results, val('wwm3'), x.pollrows), x.pollrows).filter((w) => w.includes('twice'));
      if (warn.length) get('pollutants').warn = warn.join(' ');
    }
    const missing = fields.filter((f) => f.required && f.value === '').length, checks = fields.filter((f) => f.warn).length;
    const voluntary = micro && fields.every((f) => f.micro) && fields.every((f) => f.value === '');
    return { code, title, fields, missing, checks, status: voluntary ? 'Voluntary' : missing ? 'Missing' : checks ? 'Check' : 'Ready' };
  });
  return { sections, val, micro, ready: sections.filter((s) => s.status === 'Ready' || s.status === 'Voluntary').length };
}
