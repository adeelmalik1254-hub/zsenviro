// ZSEnviro: Client report (printable HTML)
import { fig, svgColumns, svgDonut, svgHBars } from './charts.js';
import { S, fmt, h, say, sb, today } from './core.js';
import { allActivities } from './data.js';
import { COUNTRIES } from './org.js';
import { LEVEL, REGS, baseYearGet, bndGet, bndName, coGet, regLevels } from './regulations.js';
import { regChecklist } from './regulatory.js';
import { targetModel } from './targets.js';
import { download, factorOf, isMarket, period } from './util.js';

export async function report(mode = 'pdf') {
  const R = S.report, org = S.orgs.find((o) => o.id === S.orgId), p = period();
  const list = S.activities.filter((a) => !R.scope || a.scope === R.scope);
  const sum = (fn) => list.filter(fn).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const table = (head, rows) => {
    const num = head.map((_, i) => rows.length > 0 && rows.every((r) => /^[-+]?[\d,]*\.?\d+%?$/.test(String(r[i] ?? ''))));
    return h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', num[i] ? { class: 'n' } : {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => h('td', num[i] ? { class: 'n' } : {}, x))))));
  };
  const totals = [1, 2, 3].filter((n) => !R.scope || n === R.scope).map((n) => [n === 2 ? 'Scope 2 (location-based)' : `Scope ${n}`, fmt(sum((a) => a.scope === n && !isMarket(a)), 3)]);
  if (!R.scope) totals.push(['Total', fmt(sum((a) => !isMarket(a)), 3)]);
  if (list.some(isMarket)) totals.push(['Scope 2 (market-based, not in total)', fmt(sum(isMarket), 3)]);
  const cats = {};
  for (const a of list) if (!isMarket(a)) { const k = `Scope ${a.scope}: ${(factorOf(a)?.category ?? 'other').replaceAll('_', ' ')}`; cats[k] = (cats[k] || 0) + a.co2e_kg / 1000; }
  const gas = {};
  for (const a of list) if (!isMarket(a)) for (const g of a.gas_breakdown || []) {
    const e = (gas[g.gas] ||= { kg: 0, co2e: 0, gwp: g.gwp }); e.kg += +g.kg || 0; e.co2e += +g.co2e_kg || 0;
  }
  const gasRows = Object.entries(gas).sort((x, y) => y[1].co2e - x[1].co2e).map(([k, v]) => [k, fmt(v.kg, 3), fmt(v.gwp, 1), fmt(v.co2e / 1000, 3)]);
  const noSplit = list.filter((a) => !isMarket(a) && !a.gas_breakdown).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const weak = list.filter((a) => a.data_quality >= 4).length, unrated = list.filter((a) => !a.data_quality).length;
  const block = (title, ...body) => h('section', {}, h('h2', {}, title), body);
  let stats = null;
  if (R.stats) {
    const counted = list.filter((a) => !isMarket(a)), total = sum((a) => !isMarket(a));
    const pct = (v) => (total ? `${fmt((v / total) * 100, 1)}%` : '-');
    const months = {};
    for (const a of counted) { const m = a.activity_date?.slice(0, 7) ?? 'No date'; months[m] = (months[m] || 0) + a.co2e_kg / 1000; }
    const max = Math.max(...Object.values(months), 0) || 1;
    const dated = Object.keys(months).filter((m) => m !== 'No date').sort();
    const prev = S.periods.filter((x) => x.end_date < p.start_date).sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
    let change = 'No earlier period to compare with.';
    if (prev) {
      const res = await allActivities(prev.id);
      if (res.error) throw res.error;
      const old = res.data.filter((a) => (!R.scope || a.scope === R.scope) && !isMarket(a)).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
      if (old) change = `${prev.label} (${prev.start_date} to ${prev.end_date}): ${fmt(old, 3)} tCO2e. Change: ${total >= old ? '+' : ''}${fmt(((total - old) / old) * 100, 1)}%. Differences in period length or data coverage affect this comparison.`;
    }
    stats = block('Statistics',
      R.scope ? null : table(['Scope', 'Share of total'], [1, 2, 3].map((n) => [`Scope ${n}`, pct(sum((a) => a.scope === n && !isMarket(a)))])),
      dated.length > 1 ? fig('Monthly emissions (tCO2e)', svgColumns(dated.map((m) => [m, months[m]]))) : null,
      table(['Month', 'tCO2e'], [...dated, ...(months['No date'] != null ? ['No date'] : [])].map((m) => [m, fmt(months[m], 3)])),
      h('p', {}, `Average per month with data: ${dated.length ? fmt(dated.reduce((n, m) => n + months[m], 0) / dated.length, 3) + ' tCO2e' : '-'}.`),
      h('p', {}, change));
  }
  let tgtBlock = null;
  if (R.target && !R.scope) {
    const m = await targetModel(p), dash = (v, d) => (v == null ? '-' : fmt(v, d));
    const hasU = m.intensity[0].perUnit != null, hasR = m.intensity[0].perRev != null;
    const head = ['Boundary', 'tCO2e', ...(hasU ? [`tCO2e per ${m.unit}`] : []), ...(hasR ? ['tCO2e per million revenue'] : [])];
    const rows = m.intensity.map((r) => [r.label, fmt(r.v, 3), ...(hasU ? [dash(r.perUnit, 4)] : []), ...(hasR ? [dash(r.perRev, 3)] : [])]);
    tgtBlock = block('Intensity and reduction target',
      table(head, rows),
      m.targets.length ? table(['Target', `Baseline (${m.baseLabel}) tCO2e`, `Target by ${m.year} tCO2e`, `${p.label} tCO2e`, 'Change vs baseline', 'Status'],
        m.targets.map((t) => [`${t.label} (-${t.pct}%)`, fmt(t.base, 3), fmt(t.target, 3), fmt(t.now, 3), t.change == null ? '-' : `${t.change >= 0 ? '+' : ''}${fmt(t.change, 1)}%`, t.ahead ? 'On or ahead of path' : 'Behind path'])) : null,
      ...m.notes.map((n) => h('p', { class: 'muted' }, n)),
      m.intensityChange ? h('p', { class: 'muted' }, m.intensityChange) : null,
      h('p', { class: 'muted' }, 'Scope 2 is location-based. Scope 3 covers only the categories recorded for this client. The path to the target is a straight line from the baseline year to the target year.'));
  }
  const countryName = COUNTRIES.find(([c]) => c === org.country_code)?.[1] ?? org.country_code ?? 'Not specified';
  const SC = { 1: '#1f7a55', 2: '#2f6db5', 3: '#b7791f' };
  const placeholder = list.some((a) => /placeholder/i.test(factorOf(a)?.source ?? ''));
  const kpis = totals.filter((r) => !/market/i.test(r[0]));
  const scopeItems = [1, 2, 3].filter((n) => !R.scope || n === R.scope).map((n) => ({ label: `Scope ${n}`, value: sum((a) => a.scope === n && !isMarket(a)), color: SC[n] })).filter((i) => i.value > 0);
  const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, v, SC[(k.match(/^Scope (\d)/) || [])[1]] || '#1f7a55']);
  const gasChart = Object.entries(gas).sort((x, y) => y[1].co2e - x[1].co2e).map(([k, v]) => [k, v.co2e / 1000, '#1f7a55']);
  const figs = [
    (R.scope || scopeItems.length < 2) ? null : fig('Share by scope (tCO2e)', svgDonut(scopeItems)),
    R.cats && catRows.length ? fig('Largest sources (tCO2e)', svgHBars(catRows)) : null,
    gasChart.length ? fig('Emissions by gas (tCO2e)', svgHBars(gasChart)) : null,
  ].filter(Boolean);
  let auditLine = null;
  try {
    const au = await sb.from('audit_log').select('table_name,action,old_row,new_row').eq('period_id', p.id);
    if (!au.error && au.data) {
      const ch = au.data.filter((r) => r.table_name === 'activity_data' && r.action !== 'INSERT').length;
      const un = au.data.filter((r) => r.table_name === 'reporting_periods' && r.action === 'UPDATE' && r.old_row?.status === 'locked' && r.new_row?.status === 'open').length;
      auditLine = `Change history: ${au.data.length} changes recorded; ${ch} entries edited or deleted after being added; period unlocked ${un} time${un === 1 ? '' : 's'}.`;
    }
  } catch {}
  const body = h('body', {},
    h('div', { class: 'top' }, h('span', {}, 'ZSEnviro · GHG Inventories for SMEs'), h('span', {}, `Prepared ${today()}`)),
    h('h1', {}, 'SMEs Greenhouse Gas (GHGs) Emissions Report'),
    h('p', { class: 'co' }, org.name),
    h('table', { class: 'meta' }, [
      ['Country of origin', countryName],
      ['Reporting period', `${p.label} (${p.start_date} to ${p.end_date})`],
      ['Status', p.status === 'locked' ? 'Final (period locked)' : 'Draft (period still open)'],
      ['GWP set (per-gas entries)', `IPCC ${p.gwp_version || 'AR5'}, 100-year`],
      bndGet(org.id) ? ['Organizational boundary', bndName(org.id)] : null,
      baseYearGet(org.id) ? ['Base year', `${baseYearGet(org.id)}${Number(coGet(org.id).thr) > 0 ? ` (recalculated if changes exceed ${Number(coGet(org.id).thr)}%)` : ''}`] : null,
    ].filter(Boolean).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v)))),
    placeholder ? h('div', { class: 'warn' }, 'This draft uses placeholder emission factors. Replace them with a verified source before issuing the report as final.') : null,
    h('div', { class: 'kpis' }, kpis.map(([label, v], i) => h('div', { class: 'kpi', style: `border-top-color:${['#1f7a55', '#2f6db5', '#b7791f', '#1c2a24'][i % 4]}` }, h('b', {}, v), h('span', {}, `${label} · tCO2e`)))),
    figs.length ? h('div', { class: 'figs' }, figs) : null,
    R.query ? block('Your question', h('p', { class: 'pre' }, R.query)) : null,
    R.answer ? block('Our response', h('p', { class: 'pre' }, R.answer)) : null,
    block('Emissions summary', table(['Scope', 'tCO2e'], totals)),
    tgtBlock,
    gasRows.length ? block('Emissions by gas', table(['Gas', 'kg of gas', `GWP (100-year, ${p.gwp_version})`, 'tCO2e'], gasRows),
      h('p', {}, `Gases are converted to CO2e using IPCC ${p.gwp_version} 100-year GWPs.${noSplit ? ` A further ${fmt(noSplit, 3)} tCO2e comes from published CO2e factors that are not split by gas (GWP basis as stated by each factor source).` : ''}`)) : null,
    R.cats ? block('Sources, largest first', table(['Source', 'tCO2e'], Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, fmt(v, 3)]))) : null,
    R.detail ? block('Activity detail and factors', table(['Date', 'Description', 'Scope', 'Quantity', 'kg CO2e per unit', 'kg CO2e', 'Factor source'],
      list.map((a) => [a.activity_date ?? '', a.description ?? '', a.scope, `${fmt(a.quantity)} ${a.unit}`, fmt(a.factor_kg_co2e, 5), fmt(a.co2e_kg), (factorOf(a)?.source ?? '') + (factorOf(a)?.published_year ? ` (${factorOf(a).published_year}${factorOf(a).version ? ', ' + factorOf(a).version : ''})` : '')]))) : null,
    stats,
    R.regs && org.industry && regLevels(org.industry, org.id) ? block('Regulatory readiness',
      h('p', { class: 'muted' }, 'Indicative only. Regulation status as researched on 15 Dec 2026; confirm current requirements before relying on it.'),
      ...regChecklist(org.industry, p, S.activities, isMarket).flatMap((g) => [
        h('h3', { style: 'font-size:13px;margin:12px 0 4px' }, `${REGS[g.reg].name} - ${LEVEL[regLevels(org.industry, org.id)[g.reg]]}`),
        h('p', { class: 'muted' }, REGS[g.reg].meaning),
        REGS[g.reg].reviewDue && String(REGS[g.reg].reviewDue) < today() ? h('p', { class: 'muted' }, `Regulation text was due for review on ${REGS[g.reg].reviewDue}.`) : null,
        table(['Requirement', 'Status'], g.items.map((it) => [it.label + (it.note ? ' (' + it.note + ')' : ''), it.kind === 'manual' ? 'Manual input needed' : it.ok ? 'Done' : 'Missing'])),
      ])) : null,
    block('Data quality and method', h('p', {}, `${list.length} entries. ${weak} estimated or rough. ${unrated} not rated.`),
      h('p', { class: 'muted' }, 'Emissions are activity data multiplied by an emission factor. Scope 2 is location-based unless stated. Each factor and its source is listed in the activity detail when that section is included.'),
      coGet(org.id).bndNote ? h('p', {}, h('strong', {}, 'Boundary: '), coGet(org.id).bndNote) : null,
      coGet(org.id).recalc ? h('p', {}, h('strong', {}, 'Recalculation policy: '), coGet(org.id).recalc) : null,
      auditLine ? h('p', {}, auditLine) : null));
  const css = `@page{size:A4;margin:14mm 13mm 16mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:13px/1.5 "Segoe UI",Arial,sans-serif;color:#1c2a24;max-width:820px;margin:24px auto;padding:0 16px}
.top{border-top:6px solid #1f7a55;padding-top:10px;display:flex;justify-content:space-between;color:#62706a;font-size:11px;letter-spacing:.5px;text-transform:uppercase}
h1{font-size:26px;margin:14px 0 2px}
.co{font-size:20px;font-weight:700;color:#1f7a55;margin:0 0 12px}
h2{font-size:15px;color:#1f7a55;border-bottom:1px solid #dfe4de;padding-bottom:4px;margin:22px 0 10px;break-after:avoid}
table{width:100%;border-collapse:collapse;font-size:12px}
th{background:#eef4f0;text-align:left;padding:6px 8px;border-bottom:2px solid #1f7a55}
td{padding:6px 8px;border-bottom:1px solid #dfe4de;vertical-align:top}
th.n,td.n{text-align:right}
tr{break-inside:avoid}thead{display:table-header-group}
.meta{width:auto}.meta td{border:0;padding:2px 24px 2px 0}.meta td:first-child{color:#62706a}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}
.kpi{border:1px solid #dfe4de;border-top:4px solid #1f7a55;border-radius:8px;padding:10px 12px;break-inside:avoid}
.kpi b{display:block;font-size:22px}.kpi span{font-size:11px;color:#62706a}
.figs{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:6px 0}
.fig{border:1px solid #dfe4de;border-radius:8px;padding:10px;break-inside:avoid}
.fig svg{display:block;max-width:440px}
.fig h3{font-size:11px;margin:0 0 8px;color:#62706a;text-transform:uppercase;letter-spacing:.4px}
.warn{background:#fff4d6;border:1px solid #e0a84a;border-radius:8px;padding:8px 12px;margin:12px 0}
.pre{white-space:pre-wrap}.muted{color:#62706a}
@media (max-width:620px){.kpis,.figs{grid-template-columns:1fr 1fr}.figs{grid-template-columns:1fr}}`;
  const doc = h('html', { lang: 'en' }, h('head', {}, h('meta', { charset: 'utf-8' }), h('title', {}, `${org.name} - ${p.label} GHG report`), h('style', {}, css)), body);
  const html = '<!doctype html>' + doc.outerHTML;
  const fname = `${org.name}-${p.label}-report`.replace(/[^\w.-]+/g, '_');
  if (mode === 'html') { download(`${fname}.html`, html, 'text/html'); return; }
  const printable = html.replace('</body>', '<script>addEventListener("load",()=>setTimeout(()=>print(),500))<\/script></body>');
  const win = window.open(URL.createObjectURL(new Blob([printable], { type: 'text/html' })), '_blank');
  if (!win) { download(`${fname}.html`, html, 'text/html'); say('Your browser blocked the pop-up, so the report was downloaded as a file. Open it and press Ctrl+P, then choose Save as PDF.'); }
}

export function regNote(k) {
  const r = REGS[k]; if (!r || !r.reviewDue) return null;
  const late = String(r.reviewDue) < today();
  return h('p', { class: 'muted', style: `margin:0 0 4px;font-size:12px${late ? ';color:var(--err)' : ''}` },
    `Text as of ${r.asOf}. ` + (late ? `Review overdue since ${r.reviewDue}: check current rules before advising.` : `Next review due ${r.reviewDue}.`));
}
