// ZSEnviro: CSV import
import { S, h, say, sb } from './core.js';
import { loadPeriodData } from './data.js';
import { can, upgradeCard } from './plans.js';
import { run } from './run.js';
import { defaultMarket, isLocationFactor, isMarketFactor } from './scope2.js';
import { download, period, toCsv } from './util.js';

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const COLS = ['factor_id', 'activity_type', 'unit', 'source', 'quantity', 'date', 'description', 'quality'];

const template = () => download('client-data-template.csv',
  toCsv([COLS, ...S.factors.filter((f) => !f.retired).map((f) => [f.id, f.activity_type, f.unit, f.source, '', '', '', ''])]), 'text/csv');

const readFile = (file) => run(async () => {
  S.imp = null;
  const [head, ...lines] = parseCsv(await file.text());
  const names = (head ?? []).map((x) => x.trim().toLowerCase());
  if (!names.includes('factor_id') || !names.includes('quantity')) throw new Error('This file does not match the template. Download the template and use its columns.');
  const p = period(), good = [], bad = [];
  lines.forEach((line, i) => {
    const r = Object.fromEntries(names.map((n, j) => [n, (line[j] ?? '').trim()]));
    if (!r.quantity) return;
    const f = S.factors.find((x) => String(x.id) === r.factor_id);
    const q = Number(r.quantity), d = r.date || null, dq = r.quality ? Number(r.quality) : null;
    const why = !f ? 'unknown factor_id'
      : r.unit && r.unit !== f.unit ? `unit must be ${f.unit}`
      : !(Number.isFinite(q) && q >= 0) ? 'quantity must be a plain number, 0 or more'
      : d && !(/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= p.start_date && d <= p.end_date) ? 'date must be YYYY-MM-DD and inside the period'
      : dq !== null && ![1, 2, 3, 4, 5].includes(dq) ? 'quality must be 1 to 5' : null;
    if (why) bad.push(`Row ${i + 2}: ${why}`);
    else good.push({ org_id: S.orgId, period_id: p.id, factor_id: f.id, quantity: q, unit: f.unit, activity_date: d, description: r.description || null, data_quality: dq });
  });
  const dup = good.filter((g) => S.activities.some((a) => a.factor_id === g.factor_id && +a.quantity === g.quantity && a.activity_date === g.activity_date)).length;
  S.imp = { periodId: p.id, name: file.name, good, bad, dup };
});

// Scope 2 rows with no market-based row for the same date and quantity in the file get the default one
function addMarketRecords(good, factors) {
  const factor = (r) => factors.find((f) => f.id === r.factor_id);
  const unused = good.filter((r) => isMarketFactor(factor(r)));
  return good.flatMap((r) => {
    const f = factor(r);
    if (!isLocationFactor(f)) return [{ ...r, pair_id: null }];
    const own = unused.findIndex((m) => m.quantity === r.quantity && m.activity_date === r.activity_date && m.unit === r.unit);
    if (own >= 0) { unused.splice(own, 1); return [{ ...r, pair_id: null }]; }
    const market = defaultMarket(factors, f);
    if (!market) return [{ ...r, pair_id: null }];
    const pair_id = crypto.randomUUID();
    return [{ ...r, pair_id }, { ...r, factor_id: market.id, pair_id }];
  });
}

const doImport = () => run(async () => {
  const rows = addMarketRecords(S.imp.good, S.factors);
  const { error } = await sb.from('activity_data').insert(rows);
  if (error) throw error;
  const n = rows.length; S.imp = null;
  await loadPeriodData(); say(`${n} entries imported.`, 'ok');
});

export function viewImport() {
  if (!can('csv_import')) return upgradeCard('CSV import', 'Standard');
  if (period()?.status === 'locked') return h('div', {});
  const m = S.imp?.periodId === S.periodId ? S.imp : null;
  return h('div', { class: 'card' },
    h('h2', {}, 'Import a client file'),
    h('p', { class: 'muted' }, 'Send the client the template. They fill in quantities and send it back as CSV. Then choose that file here.'),
    h('div', { class: 'row' }, h('button', { onclick: template }, 'Download template'),
      h('div', { class: 'grow' }, h('input', { type: 'file', accept: '.csv', onchange: (e) => e.target.files[0] && readFile(e.target.files[0]) }))),
    m ? h('div', {},
      h('p', {}, `${m.name}: ${m.good.length} rows ready, ${m.bad.length} rejected.`),
      m.dup ? h('p', { class: 'msg error' }, `${m.dup} rows look like entries already recorded. Check before importing.`) : null,
      m.bad.slice(0, 10).map((t) => h('div', { class: 'muted' }, t)),
      m.good.length ? h('button', { class: 'primary', onclick: doImport }, `Import ${m.good.length} rows`) : null) : null);
}
