// ZSEnviro: Portfolio dashboard across clients
import { S, fmt, h, sb } from './core.js';
import { loadOrgData } from './data.js';
import { regLevels } from './regulations.js';
import { render } from './render.js';
import { run } from './run.js';
import { SECTOR } from './sectors.js';
import { download, toCsv } from './util.js';

export const loadPortfolio_open = async () => { S.requests = null; S.plans = null; S.addingClient = false; await loadPortfolio(); };

// ── Portfolio dashboard (all clients you can access, latest period each)
async function loadPortfolio() {
  const [p, t] = await Promise.all([
    sb.from('reporting_periods').select('id,org_id,label,start_date,end_date,status'),
    sb.from('v_period_totals').select('*'),
  ]);
  if (p.error) throw p.error;
  if (t.error) throw t.error;
  const tot = new Map(t.data.map((x) => [x.period_id, x]));
  const nums = (per) => { const r = (per && tot.get(per.id)) || {}; return { s1: +r.scope1_tco2e || 0, s2: +r.scope2_location_tco2e || 0, s3: +r.scope3_tco2e || 0 }; };
  S.portfolio = S.orgs.map((o) => {
    const per = p.data.filter((x) => x.org_id === o.id).sort((a, b) => b.end_date.localeCompare(a.end_date));
    const cur = per[0], prev = per[1];
    const c = nums(cur), total = c.s1 + c.s2 + c.s3, pv = nums(prev), ptotal = pv.s1 + pv.s2 + pv.s3;
    const checks = cur ? [c.s1 > 0, c.s2 > 0, cur.status === 'locked'] : [false, false, false];
    return { org: o, cur, total, change: prev && ptotal > 0 ? ((total - ptotal) / ptotal) * 100 : null,
      s1: c.s1, s2: c.s2, s3: c.s3, ready: checks.filter(Boolean).length, lv: regLevels(o.industry, o.id) };
  });
}

export function viewPortfolio() {
  const rows = S.portfolio ?? [];
  const by = S.pfSort || 'ready';
  const sorted = [...rows].sort((a, b) => by === 'name' ? a.org.name.localeCompare(b.org.name) : by === 'total' ? b.total - a.total : a.ready - b.ready || a.org.name.localeCompare(b.org.name));
  const tile = (k, v, u = '') => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'u' }, u));
  const open = (r) => run(async () => { S.portfolio = null; S.orgId = r.org.id; S.periodId = r.cur?.id ?? null; await loadOrgData(); });
  const tag = (r) => r.lv ? [['CSRD', r.lv.csrd], ['CBAM', r.lv.cbam], ['UK CBAM', r.lv.ukcbam], ['EUDR', r.lv.eudr], ['Buyer', r.lv.buyer], ['US-CA', r.lv.ca253], ['DPP', r.lv.dpp], ['CSDDD', r.lv.csddd], ['PK', r.lv.pksecp], ['ISSB', r.lv.issb]].filter(([, l]) => l !== 'N').map(([n, l]) => `${n}${l === 'L' ? '' : '?'}`).join(', ') || '-' : '-';
  const exportCsv = () => download('zsenviro-portfolio.csv', toCsv([
    ['Client', 'Sector', 'Latest period', 'Status', 'Scope 1 tCO2e', 'Scope 2 (location) tCO2e', 'Scope 3 tCO2e', 'Total tCO2e', 'Change vs previous %', 'Readiness (of 3)'],
    ...sorted.map((r) => [r.org.name, SECTOR(r.org.industry)?.[1] ?? '', r.cur?.label ?? '', r.cur?.status ?? '', r.s1, r.s2, r.s3, r.total, r.change == null ? '' : r.change.toFixed(1), r.ready])]), 'text/csv');
  const th = (t) => h('th', { style: 'text-align:left;padding:6px 8px' }, t);
  const td = (t, st = '') => h('td', { style: `padding:6px 8px;${st}` }, t);
  return h('div', { class: 'card' },
    h('h2', {}, 'Portfolio'),
    h('div', { class: 'tiles' },
      tile('Clients', String(rows.length)),
      tile('Latest periods locked', `${rows.filter((r) => r.cur?.status === 'locked').length} of ${rows.filter((r) => r.cur).length}`),
      tile('Combined total', fmt(rows.reduce((n, r) => n + r.total, 0), 1), 'tCO2e, latest period per client'),
      tile('CBAM likely', String(rows.filter((r) => r.lv?.cbam === 'L').length), 'clients')),
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('select', { onchange: (e) => { S.pfSort = e.target.value; render(); } },
        [['ready', 'Needs attention first'], ['total', 'Largest footprint first'], ['name', 'Name']].map(([v, t]) => h('option', { value: v, selected: by === v }, t))),
      h('button', { onclick: exportCsv }, 'Export CSV'),
      h('button', { onclick: () => { S.portfolio = null; render(); } }, 'Back to client')),
    h('div', { style: 'overflow-x:auto' }, h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px' },
      h('thead', {}, h('tr', {}, ['Client', 'Sector', 'Period', 'Total tCO2e', 'vs previous', 'Readiness', 'Exposure', ''].map(th))),
      h('tbody', {}, sorted.map((r) => h('tr', { style: 'border-top:1px solid #0002' },
        td(r.org.name), td(SECTOR(r.org.industry)?.[1]?.split(' (')[0] ?? 'Not set'),
        td(r.cur ? `${r.cur.label} (${r.cur.status})` : 'No period'),
        td(r.cur ? fmt(r.total, 2) : '-', 'text-align:right'),
        td(r.change == null ? '-' : `${r.change > 0 ? '+' : ''}${fmt(r.change, 1)}%`, 'text-align:right'),
        td(`${r.ready}/3`, r.ready < 3 ? 'font-weight:600' : ''), td(tag(r)),
        td(h('button', { onclick: () => open(r) }, 'Open'))))))),
    h('p', { class: 'muted', style: 'font-size:13px' }, 'Readiness counts three checks on the latest period: Scope 1 recorded, Scope 2 recorded, period locked. Exposure comes from the sector (a ? means possible). Open a client for the full regulatory checklist.'));
}
