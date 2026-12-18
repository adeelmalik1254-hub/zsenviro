// ZSEnviro: CBAM embedded-emissions estimator
import { S, fmt, h } from './core.js';
import { render } from './render.js';
import { regLevels } from './regulations.js';
import { sget, ssave } from './settings.js';
import { isMarket } from './util.js';

// ── CBAM embedded-emissions estimator (inputs are saved per client and period in the database)
export const cbLoad = () => sget(S.orgId, 'cbam', S.periodId);

export const cbSave = (v) => ssave(S.orgId, 'cbam', S.periodId, v);

export function cbCalc(acts, isMkt, inp) {
  const t = +inp.tonnes; if (!(t > 0)) return null;
  const share = (inp.share === '' || inp.share == null ? 100 : Math.min(100, Math.max(0, +inp.share))) / 100;
  const tco2e = (sc) => acts.filter((a) => a.scope === sc && !isMkt(a)).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const direct = tco2e(1) * share, indirect = tco2e(2) * share;
  // goods: 'metals' = iron, steel, aluminium (indirect not counted for the certificate obligation); 'cement' = cement or fertilisers (indirect counted); otherwise unknown: show both
  const inc = inp.goods === 'metals' ? 0 : 1, counted = direct + indirect * inc;
  return { direct, indirect, dPer: direct / t, iPer: indirect / t, total: (direct + indirect) / t, counted, cPer: counted / t, goods: inp.goods || '' };
}

// CBAM role of the client: '' (not set), 'exporter', 'importer' or 'both'. Saved with the period; the latest period that has one is used.
export const cbRole = () => cbLoad().role || S.periods.map((p) => sget(S.orgId, 'cbam', p.id).role).find(Boolean) || '';

export function viewCbamRole() {
  if (!S.orgs.find((o) => o.id === S.orgId)) return null;
  return h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'CBAM role of this client'),
    h('select', { onchange: (e) => { const v = cbLoad(); v.role = e.target.value; cbSave(v); render(); } },
      [['', 'Not set (supplier / exporter tools shown if CBAM is likely)'], ['exporter', 'Exporter or supplier outside the EU'], ['importer', 'EU importer (authorised CBAM declarant)'], ['both', 'Both']].map(([v, t]) => h('option', { value: v, selected: cbRole() === v }, t))))));
}

export function viewCbam() {
  const org = S.orgs.find((o) => o.id === S.orgId);
  const lv = org && regLevels(org.industry, org.id);
  const rl = cbRole(); if (!lv || rl === 'importer' || (lv.cbam === 'N' && rl !== 'exporter' && rl !== 'both')) return null;
  const inp = cbLoad();
  if (!inp.goods) { const g = { iron_steel: 'metals', aluminium: 'metals', cement_clinker: 'cement', fertilisers: 'cement' }[org.industry]; if (g) inp.goods = g; }
  const out = h('div', {});
  const draw = () => {
    const r = cbCalc(S.activities, isMarket, inp);
    out.replaceChildren(r
      ? h('div', {},
        h('p', {}, h('strong', {}, `${fmt(r.cPer, 3)} tCO2e per tonne`), ` of ${inp.product || 'product'} counted for CBAM (direct ${fmt(r.dPer, 3)}${r.goods === 'metals' ? '; indirect ' + fmt(r.iPer, 3) + ' shown but not counted for these goods' : ' + indirect ' + fmt(r.iPer, 3)}). Based on ${fmt(r.direct, 2)} t Scope 1 and ${fmt(r.indirect, 2)} t location-based Scope 2 for this period.`),
        r.goods ? null : h('p', { class: 'muted', style: 'font-size:13px' }, 'Choose the goods type: whether indirect emissions count depends on it. Until then both are added together.'),
        h('p', { class: 'muted', style: 'font-size:13px' }, 'Rule on indirect emissions as understood in Dec 2026: counted for cement and fertilisers, not for iron, steel or aluminium. Verify against the current CBAM implementing rules.'))
      : h('p', { class: 'muted' }, 'Enter tonnes produced to see the estimate.'));
  };
  const field = (label, k, props) => h('div', {}, h('label', {}, label),
    h('input', { ...props, value: inp[k] ?? '', oninput: (e) => { inp[k] = e.target.value; cbSave(inp); draw(); } }));
  draw();
  return h('div', { class: 'card' },
    h('h2', {}, 'CBAM embedded-emissions estimator'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' },
      'Gives the importer a first estimate of emissions per tonne for one CBAM product. It is not a CBAM declaration: it leaves out purchased precursors, uses period totals rather than installation data, and is not verified. Inputs are saved for this client and period.'),
    h('div', { class: 'row' },
      field('Product (e.g. steel bar)', 'product', { placeholder: 'Product name' }),
      h('div', {}, h('label', {}, 'Goods type'),
        h('select', { onchange: (e) => { inp.goods = e.target.value; cbSave(inp); draw(); } },
          [['', 'Not set'], ['metals', 'Iron, steel or aluminium'], ['cement', 'Cement or fertilisers'], ['other', 'Other CBAM goods']].map(([v, t]) => h('option', { value: v, selected: (inp.goods || '') === v }, t)))),
      field('Tonnes produced in period', 'tonnes', { type: 'number', step: 'any', min: '0' }),
      field('Share of site emissions for this product (%)', 'share', { type: 'number', step: 'any', min: '0', max: '100', placeholder: '100' })),
    out);
}
