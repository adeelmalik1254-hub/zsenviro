// ZSEnviro: CBAM importer workings for EU authorised declarants (estimate only, not the declaration filed in the CBAM Registry)
import { cbLoad, cbRole, cbSave } from './cbam.js';
import { S, fmt, h, say } from './core.js';
import { render } from './render.js';
import { download, toCsv } from './util.js';

export function ciImpCalc(imp) {
  const L = imp.lines || [], n = (x) => +x || 0, price = n(imp.price);
  const tons = L.reduce((a, l) => a + n(l.tonnes), 0), emb = L.reduce((a, l) => a + n(l.tonnes) * n(l.see), 0), fa = L.reduce((a, l) => a + n(l.tonnes) * n(l.fa), 0);
  const dflt = L.filter((l) => l.basis === 'default').reduce((a, l) => a + n(l.tonnes) * n(l.see), 0), paid = L.reduce((a, l) => a + n(l.cp), 0);
  const gross = Math.max(0, emb - fa), ded = price > 0 ? paid / price : 0, net = Math.max(0, gross - ded);
  return { tons, emb, fa, gross, paid, ded, net, cost: price > 0 ? net * price : null, dShare: emb > 0 ? dflt / emb : 0 };
}
export function viewCbamImp() {
  const org = S.orgs.find((o) => o.id === S.orgId); if (!org || !['importer', 'both'].includes(cbRole())) return null;
  const inp = cbLoad(); inp.imp = inp.imp || { lines: [] }; const imp = inp.imp; imp.lines = imp.lines || [];
  const root = h('div', { class: 'card' }), res = h('div', {}); const num = { type: 'number', step: 'any', min: '0' };
  const save = () => cbSave(inp), btn = (t, fn, c = '') => h('button', { type: 'button', class: c, onclick: fn }, t);
  const f = (o, k, l, p = {}) => h('div', { class: 'grow' }, h('label', {}, l), h('input', { ...p, value: o[k] ?? '', oninput: (e) => { o[k] = e.target.value; save(); calc(); } }));
  const calc = () => { const r = ciImpCalc(imp), e = (x) => fmt(x, 2);
    res.replaceChildren(h('p', { style: 'margin:8px 0 2px' }, h('strong', {}, `${e(r.tons)} t imported`), r.tons > 50 ? ': above the 50 t threshold, so authorised-declarant status, the annual declaration and certificates apply.' : r.tons > 0 ? ': below the 50 t threshold this period. Keep monitoring cumulative imports across the year.' : ''),
      h('p', { class: 'muted', style: 'font-size:13px;margin:2px 0' }, `Embedded emissions ${e(r.emb)} tCO2e (${fmt(r.dShare * 100, 0)}% rely on default values). Less free-allocation adjustment ${e(r.fa)} and carbon price paid abroad ${e(r.ded)} tCO2e-equivalent. Certificates to surrender (estimate): `, h('strong', {}, e(r.net)), r.cost == null ? '. Enter the certificate price to see the cost.' : `. Estimated cost EUR ${e(r.cost)}.`)); };
  const dl = () => { const r = ciImpCalc(imp), rows = [['Supplier / installation', 'Country of origin', 'CN code', 'Goods', 'Tonnes imported', 'Embedded emissions (tCO2e/t)', 'Basis', 'Free-allocation adjustment (tCO2e/t)', 'Carbon price paid abroad (EUR)', 'Verification (from supplier)']];
    imp.lines.forEach((l) => rows.push([l.supplier, l.origin, l.cn, l.goods, l.tonnes, l.see, l.basis || 'actual', l.fa, l.cp, l.ver]));
    rows.push([], ['Total tonnes', r.tons], ['Embedded emissions (tCO2e)', +r.emb.toFixed(3)], ['Certificates to surrender (estimate)', +r.net.toFixed(3)], ['Certificate price (EUR/t)', imp.price], ['Estimated cost (EUR)', r.cost == null ? '' : +r.cost.toFixed(2)], ['Status', 'Estimate: not the declaration filed in the CBAM Registry']);
    download(`cbam_importer_workings_${(org.name || 'client').replace(/\W+/g, '_')}.csv`, toCsv(rows), 'text/csv'); };
  const readCsv = (text) => { const rows = []; let row = [], c = '', q = false;
    for (let i = 0; i < text.length; i++) { const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(c); c = ''; } else if (ch === '\n') { row.push(c.replace(/\r$/, '')); rows.push(row); row = []; c = ''; } else c += ch; }
    if (c || row.length) { row.push(c); rows.push(row); } const hd = rows.shift() || [], ix = (n) => hd.indexOf(n);
    const need = ['Installation', 'Country', 'CN code', 'Product', 'Total SEE counted (tCO2e/t)']; if (need.some((n) => ix(n) < 0)) throw new Error('This is not a ZSEnviro supplier data CSV.');
    rows.filter((r) => r.length > 4).forEach((r) => imp.lines.push({ supplier: r[ix('Installation')], origin: r[ix('Country')], cn: r[ix('CN code')], goods: r[ix('Product')], see: r[ix('Total SEE counted (tCO2e/t)')], basis: 'actual', ver: r[ix('Verification status')] })); };
  function draw() {
    const rows = imp.lines.map((l, i) => h('div', { class: 'row', style: 'margin-bottom:6px' }, f(l, 'supplier', 'Supplier / installation'), f(l, 'origin', 'Country of origin'), f(l, 'cn', 'CN code'), f(l, 'goods', 'Goods'), f(l, 'tonnes', 'Tonnes imported', num), f(l, 'see', 'Embedded emissions (tCO2e/t)', num),
      h('div', {}, h('label', {}, 'Basis'), h('select', { onchange: (e) => { l.basis = e.target.value; save(); calc(); } }, [['actual', 'Actual (supplier data)'], ['default', 'Default value']].map(([v, t]) => h('option', { value: v, selected: (l.basis || 'actual') === v }, t)))),
      f(l, 'fa', 'Free-allocation adjustment (tCO2e/t)', num), f(l, 'cp', 'Carbon price paid abroad (EUR)', num), f(l, 'ver', 'Verification (from supplier)'), btn('Remove', () => { imp.lines.splice(i, 1); save(); draw(); }, 'link')));
    root.replaceChildren(h('h2', {}, 'CBAM importer workings (EU authorised declarant)'),
      h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'One line per supplier and product imported in this period. Use the supplier\'s actual embedded emissions where you have them, otherwise the Commission default value for the CN code and country (not included here: look it up in the Commission\'s default values file). The free-allocation adjustment and certificate price also come from Commission publications. The first annual declaration covers 2026 imports and is due 30 September 2027; certificate prices are quarterly averages in 2026 and weekly from 2027. This is an estimate, not the declaration.'),
      ...rows, h('div', { class: 'row', style: 'margin-top:8px' }, btn('Add import line', () => { imp.lines.push({ basis: 'actual' }); save(); draw(); }, 'primary'),
        h('div', {}, h('label', {}, 'Import supplier data CSV'), h('input', { type: 'file', accept: '.csv', onchange: async (e) => { try { readCsv((await e.target.files[0].text()).replace(/^\ufeff/, '')); save(); draw(); } catch (err) { say(err.message); render(); } } })),
        f(imp, 'price', 'Certificate price (EUR per tCO2e)', num), imp.lines.length ? btn('Download workings (CSV)', dl) : null), res);
    calc();
  }
  draw(); return root;
}

