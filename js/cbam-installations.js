// ZSEnviro: CBAM installation-level data for exporters and suppliers (installations, products, precursors, supplier data export)
import { cbCalc, cbLoad, cbRole, cbSave } from './cbam.js';
import { S, fmt, h } from './core.js';
import { regLevels } from './regulations.js';
import { sget } from './settings.js';
import { download, isMarket, toCsv } from './util.js';

// ── CBAM installation-level data (module 7): installations, products, purchased precursors, specific embedded emissions, supplier data export
// Stored inside the existing per-period 'cbam' setting (inp.inst), so no database change is needed. Estimate only: not verified and not a CBAM declaration.
// Verification status comes from the client's "Third-party verification" records: the latest one for this period, else one not tied to a period
export function verStatus() {
  const recs = S.verifRecs || [], r = recs.find((x) => x.period_id === S.periodId) || recs.find((x) => !x.period_id);
  return r ? { rec: r, text: `Statement recorded: ${r.verifier_name} (${r.standard}${r.assurance_level ? ', ' + r.assurance_level + ' assurance' : ''})${r.verified_on ? ' ' + r.verified_on : ''}` } : { rec: null, text: 'Not verified' };
}
export function ciCalc(ins, acts, isMkt, goods) {
  const site = cbCalc(acts, isMkt, { tonnes: 1, goods }) || { direct: 0, indirect: 0 };
  const direct = ins.directMode === 'manual' ? +ins.direct || 0 : site.direct;
  const indirect = +ins.elecMWh > 0 ? (+ins.elecMWh * (+ins.elecEF || 0)) : (ins.directMode === 'manual' ? 0 : site.indirect);
  const counted = goods === 'metals' ? 0 : indirect;
  const prec = (ins.prec || []).reduce((n, p) => n + (+p.tonnes || 0) * (+p.see || 0), 0);
  const ps = ins.products || [], tons = ps.reduce((n, p) => n + (+p.tonnes || 0), 0);
  const useAlloc = ps.some((p) => +p.alloc > 0), wsum = ps.reduce((n, p) => n + (useAlloc ? +p.alloc || 0 : +p.tonnes || 0), 0);
  const rows = ps.map((p) => {
    const w = (useAlloc ? +p.alloc || 0 : +p.tonnes || 0) / (wsum || 1), t = +p.tonnes || 0;
    const sh = (x) => (t > 0 ? (x * w) / t : null);
    return { p, dir: sh(direct), ind: sh(indirect), pre: sh(prec), see: sh(direct + counted + prec) };
  });
  return { direct, indirect, counted, prec, tons, rows, useAlloc };
}
export function viewCbamInst() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  const rl = cbRole(); if (!lv || rl === 'importer' || (lv.cbam === 'N' && rl !== 'exporter' && rl !== 'both')) return null;
  const inp = cbLoad(); inp.inst = inp.inst || [];
  const goods = inp.goods || { iron_steel: 'metals', aluminium: 'metals', cement_clinker: 'cement', fertilisers: 'cement' }[org.industry] || '';
  const root = h('div', { class: 'card' }), outs = [];
  const save = () => cbSave(inp), upd = () => outs.forEach((f) => f());
  const f = (o, k, label, props = {}) => h('div', { class: 'grow' }, h('label', {}, label),
    h('input', { ...props, value: o[k] ?? '', oninput: (e) => { o[k] = e.target.value; save(); upd(); } }));
  const sel = (o, k, label, opts) => h('div', { class: 'grow' }, h('label', {}, label),
    h('select', { onchange: (e) => { o[k] = e.target.value; save(); draw(); } }, opts.map(([v, t]) => h('option', { value: v, selected: (o[k] || opts[0][0]) === v }, t))));
  const btn = (t, fn, cls = '') => h('button', { type: 'button', class: cls, onclick: fn }, t);
  const num = { type: 'number', step: 'any', min: '0' };
  const csvDl = () => {
    const rows = [['Installation', 'Country', 'Goods type', 'Production route', 'Monitoring method', 'CN code', 'Product', 'Tonnes produced', 'Tonnes exported to EU', 'Direct emissions of installation (tCO2e)', 'Indirect emissions of installation (tCO2e)', 'Indirect counted for CBAM (tCO2e)', 'Precursor embedded emissions (tCO2e)', 'Direct SEE (tCO2e/t)', 'Indirect SEE (tCO2e/t)', 'Precursor SEE (tCO2e/t)', 'Total SEE counted (tCO2e/t)', 'Verification status']];
    for (const ins of inp.inst) { const r = ciCalc(ins, S.activities, isMarket, goods); const v = verStatus().text;
      for (const x of r.rows) rows.push([ins.name, ins.country, goods, ins.route, ins.method === 'meas' ? 'Measurement' : 'Calculation', x.p.cn, x.p.name, x.p.tonnes, x.p.eu, r.direct, r.indirect, r.counted, r.prec, x.dir, x.ind, x.pre, x.see, v].map((c) => (typeof c === 'number' ? +c.toFixed(4) : c))); }
    download(`cbam_installation_data_${(org.name || 'client').replace(/\W+/g, '_')}.csv`, toCsv(rows), 'text/csv');
  };
  const rowsOf = (arr, defs, i, redraw) => arr.map((o, n) => h('div', { class: 'row', style: 'margin-bottom:6px' }, ...defs.map(([k, l, p]) => f(o, k, l, p)), btn('Remove', () => { arr.splice(n, 1); save(); redraw(); }, 'link')));
  function draw() {
    outs.length = 0;
    const kids = [h('h2', {}, 'CBAM installation data (supplier data for EU importers)'),
      h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'One block per production site. Emissions are split across its products by tonnes (or by the allocation % you enter). Results are estimates: they are not verified, not a CBAM declaration and not the EU Commission template. Share the CSV with the EU importer and the verifier.')];
    inp.inst.forEach((ins, i) => {
      ins.products = ins.products || []; ins.prec = ins.prec || [];
      const out = h('div', { class: 'scroll' });
      outs.push(() => {
        const r = ciCalc(ins, S.activities, isMarket, goods), fx = (x) => (x == null ? '-' : fmt(x, 3));
        out.replaceChildren(h('p', { class: 'muted', style: 'font-size:13px;margin:6px 0' }, `Direct ${fmt(r.direct, 2)} tCO2e; indirect ${fmt(r.indirect, 2)}${goods === 'metals' ? ' (not counted for these goods)' : ''}; purchased precursors ${fmt(r.prec, 2)} tCO2e; allocation by ${r.useAlloc ? 'your %' : 'tonnes'}.`),
          h('table', {}, h('thead', {}, h('tr', {}, ['Product', 'CN code', 'Direct', 'Indirect', 'Precursors', 'Total SEE counted (tCO2e/t)'].map((t, j) => h('th', { class: j > 1 ? 'n' : '' }, t)))),
            h('tbody', {}, r.rows.map((x) => h('tr', {}, h('td', {}, x.p.name || '-'), h('td', {}, x.p.cn || '-'), h('td', { class: 'n' }, fx(x.dir)), h('td', { class: 'n' }, fx(x.ind)), h('td', { class: 'n' }, fx(x.pre)), h('td', { class: 'n' }, h('strong', {}, fx(x.see))))))));
      });
      kids.push(h('div', { style: 'border-top:1px solid var(--line);padding-top:10px;margin-top:10px' },
        h('div', { class: 'row' }, f(ins, 'name', 'Installation name', { placeholder: 'Plant / site' }), f(ins, 'country', 'Country'), f(ins, 'route', 'Production route', { placeholder: 'e.g. electric arc furnace' }),
          sel(ins, 'method', 'Monitoring method', [['calc', 'Calculation-based'], ['meas', 'Measurement-based']]), btn('Remove installation', () => { inp.inst.splice(i, 1); save(); draw(); }, 'link')),
        h('div', { class: 'row', style: 'margin-top:8px' }, sel(ins, 'directMode', 'Direct emissions from', [['site', "This client's inventory (whole site, Scope 1)"], ['manual', 'Enter manually']]),
          ins.directMode === 'manual' ? f(ins, 'direct', 'Direct emissions (tCO2e)', num) : null, f(ins, 'elecMWh', 'Electricity used (MWh, optional)', num), f(ins, 'elecEF', 'Grid factor (tCO2/MWh)', num)),
        h('p', { style: 'margin:10px 0 4px;font-size:13px', class: 'muted' }, 'Products made'), ...rowsOf(ins.products, [['name', 'Product'], ['cn', 'CN code', { placeholder: '8 digits' }], ['tonnes', 'Tonnes produced', num], ['eu', 'Tonnes exported to EU', num], ['alloc', 'Allocation % (optional)', num]], i, draw),
        btn('Add product', () => { ins.products.push({}); save(); draw(); }),
        h('p', { style: 'margin:10px 0 4px;font-size:13px', class: 'muted' }, 'Purchased precursors (inputs bought from other suppliers)'), ...rowsOf(ins.prec, [['name', 'Precursor'], ['cn', 'CN code'], ['tonnes', 'Tonnes used', num], ['see', 'Embedded emissions (tCO2e/t)', num], ['src', 'Source (supplier data / default)']], i, draw),
        btn('Add precursor', () => { ins.prec.push({}); save(); draw(); }),
        h('p', { class: 'muted', style: 'font-size:13px;margin:8px 0 4px' }, 'Verification: ' + verStatus().text + (verStatus().rec ? '' : '. Record it under "Third-party verification" on the inventory screen; it then appears here and in the CSV.')), out));
    });
    const others = S.periods.filter((p) => p.id !== S.periodId && (sget(S.orgId, 'cbam', p.id).inst || []).length);
    kids.push(h('div', { class: 'row', style: 'margin-top:12px' }, btn('Add installation', () => { inp.inst.push({ directMode: 'site', products: [{}], prec: [] }); save(); draw(); }, 'primary'),
      inp.inst.length ? btn('Download supplier data (CSV)', csvDl) : null,
      others.length ? h('div', {}, h('select', { id: 'cbcopy' }, others.map((p) => h('option', { value: p.id }, 'Copy set-up from ' + p.label))),
        btn('Copy', () => { const src = sget(S.orgId, 'cbam', document.getElementById('cbcopy').value).inst || [];
          src.forEach((s) => inp.inst.push({ ...JSON.parse(JSON.stringify(s)), products: (s.products || []).map((p) => ({ name: p.name, cn: p.cn })), prec: (s.prec || []).map((p) => ({ name: p.name, cn: p.cn, src: p.src })), verBy: '', verDate: '' })); save(); draw(); })) : null));
    root.replaceChildren(...kids); upd();
  }
  draw(); return root;
}

