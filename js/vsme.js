// ZSEnviro: VSME Basic Module data sheet (B1 basis for preparation and the greenhouse-gas part of B3), filled from the period's inventory
import { S, fmt, h } from './core.js';
import { upgradeCard } from './plans.js';
import { empGet, regLevels } from './regulations.js';
import { SECTOR } from './sectors.js';
import { download, isMarket, toCsv } from './util.js';

const tco2e = (f) => S.activities.filter(f).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;

function calc() {
  const cats = new Map();
  S.activities.filter((a) => a.scope === 3).forEach((a) => { const k = a.scope3_category ? 'Category ' + a.scope3_category : 'Not categorised'; cats.set(k, (cats.get(k) || 0) + (+a.co2e_kg || 0) / 1000); });
  return { s1: tco2e((a) => a.scope === 1), s2l: tco2e((a) => a.scope === 2 && !isMarket(a)), s2m: tco2e(isMarket), s3: tco2e((a) => a.scope === 3), cats: [...cats] };
}

export function viewVsme() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || lv.csrd === 'N' || !S.periodId) return null;
  // shown unless the plan flag allow_vsme is explicitly false (administrators always see it)
  if (S.plan && !S.isAdmin && S.plan.limits?.allow_vsme === false) return upgradeCard('The VSME data sheet', 'Pro');
  const p = S.periods.find((x) => x.id === S.periodId), c = calc(), v = { turnover: '', energy: '' }, out = h('div', {});
  const gross = c.s1 + c.s2l, intensity = () => (+v.turnover > 0 ? gross / (+v.turnover / 1e6) : null);
  const draw = () => out.replaceChildren(h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Datapoint', 'Value', 'Unit'].map((t, i) => h('th', { class: i ? 'n' : '' }, t)))),
    h('tbody', {}, [
      ['B3 Scope 1 GHG emissions (required)', fmt(c.s1, 3), 'tCO2e'], ['B3 Scope 2 GHG emissions, location-based (required)', fmt(c.s2l, 3), 'tCO2e'], ['Gross Scope 1 + 2', fmt(gross, 3), 'tCO2e'],
      ['B3 GHG intensity (EFRAG version)', intensity() == null ? 'enter turnover below' : fmt(intensity(), 2), 'tCO2e per EUR million turnover'],
      ['Scope 2, market-based (optional)', fmt(c.s2m, 3), 'tCO2e'], ['Scope 3 (optional, entity-specific)', fmt(c.s3, 3), 'tCO2e'], ...c.cats.map(([k, x]) => ['   ' + k, fmt(x, 3), 'tCO2e']),
    ].map((r) => h('tr', {}, h('td', {}, r[0]), h('td', { class: 'n' }, r[1]), h('td', { class: 'n muted' }, r[2])))))));
  const dl = () => {
    const rows = [['Disclosure', 'Datapoint', 'Value', 'Unit', 'Status'],
      ['B1', 'Reporting entity', org.name, '', 'From ZSEnviro'], ['B1', 'Country', org.country_code || '', '', 'From ZSEnviro'], ['B1', 'Sector', org.industry ? SECTOR(org.industry)[1] : '', '', 'From ZSEnviro'],
      ['B1', 'Number of employees', empGet(org.id) || '', '', empGet(org.id) ? 'From ZSEnviro' : 'Complete'], ['B1', 'Turnover', v.turnover, 'EUR', v.turnover ? 'Entered' : 'Complete'],
      ['B1', 'Reporting period', `${p?.start_date ?? ''} to ${p?.end_date ?? ''}`, '', 'From ZSEnviro'], ['B1', 'Module option', 'Option A: Basic Module', '', 'Confirm'], ['B1', 'Basis for preparation', 'Individual (change if consolidated)', '', 'Confirm'],
      ['B3', 'Total energy consumption', v.energy, 'MWh', v.energy ? 'Entered' : 'Complete'],
      ['B3', 'Scope 1 GHG emissions', +c.s1.toFixed(3), 'tCO2e', 'From ZSEnviro'], ['B3', 'Scope 2 GHG emissions, location-based', +c.s2l.toFixed(3), 'tCO2e', 'From ZSEnviro'],
      ['B3', 'GHG intensity (EFRAG version)', intensity() == null ? '' : +intensity().toFixed(2), 'tCO2e per EUR million turnover', intensity() == null ? 'Complete' : 'Calculated'],
      ['B3', 'Scope 2, market-based (optional)', +c.s2m.toFixed(3), 'tCO2e', 'From ZSEnviro'], ['B3', 'Scope 3 (optional)', +c.s3.toFixed(3), 'tCO2e', 'From ZSEnviro'],
      ...c.cats.map(([k, x]) => ['B3', k, +x.toFixed(3), 'tCO2e', 'From ZSEnviro']),
      ...['B2 Practices, policies and future initiatives', 'B4 Pollution of air, water and soil', 'B5 Biodiversity', 'B6 Water', 'B7 Resource use, circular economy and waste', 'B8 Workforce: general characteristics', 'B9 Workforce: health and safety', 'B10 Workforce: remuneration, collective bargaining and training', 'B11 Convictions and fines for corruption and bribery']
        .map((t) => [t.split(' ')[0], t.slice(t.indexOf(' ') + 1), '', '', 'Not captured in ZSEnviro: complete']),
      ['', 'GWP set used', p?.gwp_version || '', '', 'From ZSEnviro']];
    download(`vsme_basic_module_${(org.name || 'client').replace(/\W+/g, '_')}.csv`, toCsv(rows), 'text/csv');
  };
  const num = (k, t) => h('div', { class: 'grow' }, h('label', {}, t), h('input', { type: 'number', min: '0', step: 'any', oninput: (e) => { v[k] = e.target.value; draw(); } }));
  draw();
  return h('div', { class: 'card' }, h('h2', {}, 'VSME report data (Basic Module: B1 and B3)'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'Filled from this period\'s inventory: the greenhouse-gas part of B3. The client completes B2 and B4 to B11, which ZSEnviro does not capture. Based on the EFRAG VSME standard; the European Commission\'s draft voluntary standard simplifies B3 (it drops the GHG intensity), so check which version your buyer asks for. The two boxes below are not saved: fill them before downloading.'),
    out, h('div', { class: 'row', style: 'margin-top:10px' }, num('turnover', 'Turnover for the period (EUR)'), num('energy', 'Total energy consumption (MWh)'), h('button', { class: 'primary', onclick: dl }, 'Download VSME data (CSV)')));
}
