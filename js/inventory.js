// ZSEnviro: Reporting periods, totals, breakdown, entry form and activity list
import { addActivity, attachEvidence, createPeriod, deleteActivity, deletePeriod, lockPeriod, openEvidence, removeEvidence, setGwp, setSector, unlockPeriod } from './actions.js';
import { S, fmt, h } from './core.js';
import { loadPeriodData } from './data.js';
import { render } from './render.js';
import { run } from './run.js';
import { SECTOR, sectorNote, sectorSelect } from './sectors.js';
import { canManage, isMarket } from './util.js';

export function viewPeriods() {
  const cur = S.periods.find((p) => p.id === S.periodId);
  const sel = h('select', { onchange: (e) => run(async () => { S.periodId = e.target.value; await loadPeriodData(); }) },
    S.periods.map((p) => h('option', { value: p.id, selected: p.id === S.periodId }, p.label)));
  const y = new Date().getFullYear();
  const label = h('input', { required: true, value: `FY${y}` });
  const start = h('input', { type: 'date', required: true, value: `${y}-01-01` });
  const end = h('input', { type: 'date', required: true, value: `${y}-12-31` });
  const curOrg = S.orgs.find((o) => o.id === S.orgId);
  const secEl = !curOrg ? null : canManage()
    ? h('div', { style: 'margin:0 0 12px' }, h('label', {}, 'Sector'),
        sectorSelect({ onchange: (e) => setSector(e.target.value) }, SECTOR(curOrg.industry) ? curOrg.industry : ''),
        sectorNote(curOrg.industry))
    : (curOrg.industry && SECTOR(curOrg.industry)
      ? h('p', { class: 'muted', style: 'margin:0 0 10px' }, h('strong', {}, 'Sector: '), SECTOR(curOrg.industry)[1]) : null);
  return h('div', { class: 'card' },
    h('h2', {}, 'Reporting period'), secEl,
    h('div', { class: 'row', style: 'margin-bottom:12px' },
      S.periods.length ? h('div', { class: 'grow' }, h('label', {}, 'Period'), sel) : null,
      cur ? h('span', { class: `pill ${cur.status}` }, cur.status) : null,
      cur ? h('div', {}, h('label', {}, 'GWP set (100-year)'),
        h('select', { disabled: cur.status === 'locked', onchange: (e) => setGwp(e.target.value) },
          ['AR4', 'AR5', 'AR6'].map((v) => h('option', { value: v, selected: (cur.gwp_version || 'AR5') === v }, v)))) : null,
      cur && (cur.gwp_version || 'AR5') !== 'AR6' ? h('span', { class: 'muted', style: 'font-size:12px;max-width:260px' }, 'AR6 is the latest IPCC set. IFRS S2 (SECP) and many buyers expect it.') : null,
      canManage() && cur && cur.status === 'open' ? h('button', { onclick: lockPeriod }, 'Lock period') : null,
      canManage() && cur && cur.status === 'locked' ? h('button', { onclick: unlockPeriod }, 'Unlock period') : null,
      S.isAdmin && cur ? h('button', { style: 'color:var(--err)', onclick: deletePeriod }, 'Delete period') : null),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); createPeriod(label.value.trim(), start.value, end.value); } },
      h('div', { class: 'grow' }, h('label', {}, 'New period label'), label),
      h('div', {}, h('label', {}, 'Start'), start),
      h('div', {}, h('label', {}, 'End'), end),
      h('button', {}, 'Add period')));
}

export function viewTotals(totals = S.totals) {
  const t = totals ?? {};
  const s1 = +t.scope1_tco2e || 0, s2l = +t.scope2_location_tco2e || 0, s2m = +t.scope2_market_tco2e || 0, s3 = +t.scope3_tco2e || 0;
  const total = s1 + s2l + s3;
  const tile = (k, v, u = 'tCO2e') => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, fmt(v, 3)), h('div', { class: 'u' }, u));
  return h('div', { class: 'tiles' },
    tile('Scope 1 (direct)', s1), tile('Scope 2 (location-based)', s2l),
    tile('Scope 3 (value chain)', s3), tile('Total (S1 + S2 location + S3)', total),
    s2m ? tile('Scope 2 (market-based)', s2m) : null);
}

export function viewBreakdown() {
  const byCat = new Map();
  for (const a of S.activities) {
    const f = S.factors.find((x) => x.id === a.factor_id);
    if (isMarket(a)) continue;
    const key = `S${a.scope} ${(f?.category ?? 'other').replaceAll('_', ' ')}`;
    const cur = byCat.get(key) ?? { scope: a.scope, kg: 0 };
    cur.kg += +a.co2e_kg || 0; byCat.set(key, cur);
  }
  const rows = [...byCat.entries()].sort((a, b) => b[1].kg - a[1].kg);
  const max = Math.max(1, ...rows.map(([, v]) => v.kg));
  const color = { 1: 'var(--s1)', 2: 'var(--s2)', 3: 'var(--s3)' };
  return h('div', { class: 'card' },
    h('h2', {}, 'Where emissions come from'),
    rows.length ? rows.map(([k, v]) => h('div', { class: 'bar' },
      h('span', {}, k),
      h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(v.kg / max) * 100}%;background:${color[v.scope]}` })),
      h('span', { class: 'num' }, `${fmt(v.kg / 1000, 3)} t`))) : h('p', { class: 'muted' }, 'No entries yet.'));
}

export function viewEntryForm() {
  const cur = S.periods.find((p) => p.id === S.periodId);
  const locked = cur?.status === 'locked';
  const F = S.form;
  const options = S.factors.filter((f) => f.scope === Number(F.scope));
  if (!options.find((f) => f.id === F.factorId)) F.factorId = options[0]?.id ?? '';
  const factor = options.find((f) => f.id === F.factorId);

  const scopeSel = h('select', { onchange: (e) => { F.scope = Number(e.target.value); F.factorId = ''; render(); } },
    [[1, 'Scope 1 - direct (fuel, vehicles)'], [2, 'Scope 2 - purchased electricity'], [3, 'Scope 3 - value chain']]
      .map(([v, t]) => { const off = v === 3 && S.plan?.limits?.allow_scope3 === false; return h('option', { value: v, selected: F.scope === v, disabled: off }, off ? t + ' (Standard plan)' : t); }));
  const facSel = h('select', { onchange: (e) => { F.factorId = e.target.value; render(); } },
    options.map((f) => h('option', { value: f.id, selected: f.id === F.factorId },
      `${f.activity_type.replaceAll('_', ' ')} (${f.unit})${f.scope2_method ? ' - ' + f.scope2_method : ''}${f.country_code ? ' - ' + f.country_code : ''} | ${fmt(f.kg_co2e_per_unit, 4)}${f.gwp_basis ? ' (' + f.gwp_basis + ')' : ''} | ${String(f.source).slice(0, 34)}`)));
  const qty = h('input', { type: 'number', step: 'any', min: '0', value: F.quantity, oninput: (e) => { F.quantity = e.target.value; } });
  const date = h('input', { type: 'date', value: F.date, oninput: (e) => { F.date = e.target.value; } });
  const desc = h('input', { value: F.description, placeholder: 'e.g. March gas bill', oninput: (e) => { F.description = e.target.value; } });
  const qual = h('select', { onchange: (e) => { F.quality = e.target.value; } },
    [['', 'Data quality (optional)'], [1, '1 - measured / metered'], [2, '2 - from bills / invoices'], [3, '3 - calculated'], [4, '4 - estimated'], [5, '5 - rough guess']]
      .map(([v, t]) => h('option', { value: v, selected: String(F.quality) === String(v) }, t)));

  return h('div', { class: 'card', id: 'entry-form' },
    h('h2', {}, 'Add activity data'),
    locked ? h('p', { class: 'muted' }, 'This period is locked.') :
    h('form', { onsubmit: (e) => { e.preventDefault(); addActivity(); } },
      h('div', { class: 'row', style: 'margin-bottom:10px' },
        h('div', { class: 'grow' }, h('label', {}, 'Scope'), scopeSel),
        h('div', { class: 'grow' }, h('label', {}, 'Activity / emission factor'), facSel)),
      factor ? h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:12px' },
        `Factor: ${fmt(factor.kg_co2e_per_unit, 5)} kg CO2e per ${factor.unit}. Source: ${factor.source}`) : null,
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('label', {}, `Quantity${factor ? ' (' + factor.unit + ')' : ''}`), qty),
        h('div', {}, h('label', {}, 'Date'), date),
        h('div', { class: 'grow' }, h('label', {}, 'Description'), desc),
        h('div', { class: 'grow' }, h('label', {}, 'Quality'), qual),
        h('button', { class: 'primary', disabled: !factor }, 'Add'))));
}

export function viewActivities(readOnly = false) {
  const cur = S.periods.find((p) => p.id === S.periodId);
  const locked = readOnly || cur?.status === 'locked';
  return h('div', { class: 'card' },
    h('h2', {}, `Entries (${S.activities.length})`),
    S.activities.length ? h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Date', 'Description', 'Scope', 'Quantity', 'Factor', 'kg CO2e', 'GWP', 'Evidence', ''].map((c, i) => h('th', { class: i >= 3 && i <= 5 ? 'n' : '' }, c)))),
      h('tbody', {}, S.activities.map((a) => {
        const f = S.factors.find((x) => x.id === a.factor_id);
        return h('tr', { id: `entry-${a.id}` },
          h('td', {}, a.activity_date ?? ''),
          h('td', {}, a.description || (f ? f.activity_type.replaceAll('_', ' ') : '')),
          h('td', {}, `S${a.scope}${a.scope3_category ? '.' + a.scope3_category : ''}`),
          h('td', { class: 'n' }, `${fmt(a.quantity)} ${a.unit}`),
          h('td', { class: 'n' }, fmt(a.factor_kg_co2e, 5)),
          h('td', { class: 'n' }, fmt(a.co2e_kg)),
          h('td', {}, a.gwp_version ?? ''),
          h('td', {}, (S.evidence?.get(String(a.id)) || []).map((e) => h('div', {},
              h('button', { class: 'link', onclick: () => openEvidence(e.path) }, e.file_name || 'file'),
              canManage() && !locked ? h('button', { class: 'link', style: 'margin-left:6px;color:var(--err)', onclick: () => removeEvidence(e) }, 'remove') : null)),
            locked ? null : h('label', { class: 'link', style: 'cursor:pointer;display:inline-block' }, '+ attach',
              h('input', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.webp,.csv', style: 'display:none', onchange: (e) => attachEvidence(a.id, e.target.files[0]) }))),
          h('td', { class: 'n' }, locked || !canManage() ? '' : h('button', { class: 'link', style: 'color:var(--err)', onclick: () => deleteActivity(a.id) }, 'delete')));
      })))) : h('p', { class: 'muted' }, 'Nothing recorded for this period yet.'));
}
