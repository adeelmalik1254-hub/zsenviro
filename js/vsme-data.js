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
    text('legal', 'Legal form (for example private limited)'),
    text('nace', 'NACE sector code(s)'),
    num('assets', 'Total assets (EUR)'),
    num('turnover', 'Turnover (EUR)'),
    num('emp', 'Number of employees', { auto: (x) => x.emp || null, shared: 'emp' }),
    text('country', 'Main country of operations', { auto: (x) => x.country || null }),
    text('sites', 'Sites: location or map coordinates'),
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
    num('s1', 'Scope 1 emissions (tCO2e)', { micro: true, locked: true, auto: (x) => (x.hasData ? +x.c.s1.toFixed(3) : null) }),
    num('s2', 'Scope 2 emissions, location-based (tCO2e)', { micro: true, locked: true, auto: (x) => (x.hasData ? +x.c.s2l.toFixed(3) : null) }),
  ]],
  ['B4', 'Pollution of air, water and soil', [
    pick('pollution', 'Must you report pollutants to an authority, or do you report them under an EMS?', ['No', 'Yes']),
    text('pollutants', 'Pollutants, amounts and medium (or a web link)', { when: (v) => v('pollution') === 'Yes' }),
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
    text('circular', 'Do you apply circular-economy principles, and how?', { micro: true }),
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
    num('hours', 'Total hours worked in the year'),
    num('rate', 'Accident rate per 200,000 hours', { locked: true, auto: (x, v) => (v('hours') > 0 && v('accidents') !== '' ? +((v('accidents') / v('hours')) * 200000).toFixed(2) : null) }),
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
      if (f.type === 'num' && value !== '' && (+value < 0 && f.min !== null || (f.max && +value > f.max))) warn = f.max ? `Must be between 0 and ${f.max}.` : 'Cannot be negative.';
      return { ...f, value, required, warn, auto: auto(f), typed };
    });
    // cross-checks
    const get = (id) => fields.find((f) => f.id === id), sumIs = (ids, what) => {
      const parts = ids.map(val); if (!x.emp || parts.slice(0, 2).some((p) => p === '')) return;
      const total = parts.reduce((n, p) => n + (+p || 0), 0); if (Math.abs(total - x.emp) > 0.5) get(ids[0]).warn = `${what} adds up to ${total}, but B1 says ${x.emp} employees.`;
    };
    if (code === 'B8') { sumIs(['perm', 'temp'], 'Permanent plus temporary'); sumIs(['female', 'male', 'othergender'], 'The gender split'); }
    if (code === 'B3' && get('renewable').value !== '' && +get('renewable').value > +val('energy')) get('renewable').warn = 'Renewable energy is more than the total.';
    if (code === 'B7' && get('hazard').value !== '' && +get('hazard').value > +val('waste')) get('hazard').warn = 'Hazardous waste is more than the total.';
    const missing = fields.filter((f) => f.required && f.value === '').length, checks = fields.filter((f) => f.warn).length;
    const voluntary = micro && fields.every((f) => f.micro) && fields.every((f) => f.value === '');
    return { code, title, fields, missing, checks, status: voluntary ? 'Voluntary' : missing ? 'Missing' : checks ? 'Check' : 'Ready' };
  });
  return { sections, val, micro, ready: sections.filter((s) => s.status === 'Ready' || s.status === 'Voluntary').length };
}
