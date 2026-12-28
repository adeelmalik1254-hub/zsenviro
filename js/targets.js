// ZSEnviro: Intensity metrics and reduction targets
import { S, fmt, h, say, sb } from './core.js';
import { outputFields } from './output-helper.js';
import { render } from './render.js';
import { targetTools } from './target-tools.js';
import { sget, ssave } from './settings.js';
import { period } from './util.js';
import { part } from './fold.js';
import { autoTarget, progressTable } from './target-auto.js';
import { baseGuide, benchmarkPicker, howToRead, planTable } from './target-guide.js';

// ── Intensity metrics and reduction target (inputs saved per client in the database)
// a setting address is [kind, periodId]; values live in client_settings
const jget = ([kind, pid]) => sget(S.orgId, kind, pid);

const jset = ([kind, pid], v) => ssave(S.orgId, kind, pid, v);

const itKey = (pid) => ['intensity', pid], tgKey = () => ['reduction_target', null];

// straight-line path from the baseline to the target year; returns where the client should be by curYear
function tgCalc(base, now, baseYear, curYear, tgtYear, pct) {
  const target = base * (1 - pct / 100), t = tgtYear > baseYear ? Math.min(1, Math.max(0, (curYear - baseYear) / (tgtYear - baseYear))) : 1;
  const path = base + (target - base) * t;
  return { target, path, change: base > 0 ? ((now - base) / base) * 100 : null, ahead: now <= path };
}

// shared by the settings card and the client report: totals, intensity and target progress for the current period
export async function targetModel(cur) {
  const it = jget(itKey(cur.id)), tg = jget(tgKey());
  // boundary: '12' = Scope 1+2 (location), '123' = Scope 1+2+3 combined, 'split' = Scope 1+2 and Scope 3 as separate targets (SBTi style)
  const bound = ['12', '123', 'split'].includes(tg.scope) ? tg.scope : '12';
  const parts = (t) => { const s12 = (+t?.scope1_tco2e || 0) + (+t?.scope2_location_tco2e || 0), s3 = +t?.scope3_tco2e || 0; return { s12, s3, all: s12 + s3 }; };
  const defs = bound === '123' ? [{ label: 'Scope 1 + 2 + 3', pick: (x) => x.all, pct: +tg.pct }]
    : bound === 'split' ? [{ label: 'Scope 1 + 2', pick: (x) => x.s12, pct: +tg.pct }, { label: 'Scope 3', pick: (x) => x.s3, pct: +tg.pct3 }]
    : [{ label: 'Scope 1 + 2 (location-based)', pick: (x) => x.s12, pct: +tg.pct }];
  const a = parts(S.totals), o = +it.output > 0 ? +it.output : 0, rv = +it.revenue > 0 ? +it.revenue : 0;
  const m = { a, unit: it.unit || 'unit', bound, notes: [], targets: [], baseLabel: '', year: +tg.year, intensityChange: null,
    intensity: [['Scope 1 + 2 (location-based)', a.s12], ['Scope 3', a.s3], ['Total S1 + 2 + 3', a.all]].map(([label, v]) => ({ label, v, perUnit: o ? v / o : null, perRev: rv ? v / rv : null })) };
  if (a.s3 === 0) m.notes.push('No Scope 3 entries recorded for this period, so any total or target that includes Scope 3 is incomplete.');
  const bp = S.periods.find((x) => x.id === tg.base);
  m.plan = [];
  if (bp && defs.every((d) => d.pct > 0) && m.year > 0) {
    m.baseLabel = bp.label;
    let bpts = a;
    if (bp.id !== cur.id) bpts = parts((await sb.from('v_period_totals').select('*').eq('period_id', bp.id).maybeSingle()).data);
    // the most a client can emit in each year to stay on the straight line to the target
    const first = +bp.end_date.slice(0, 4);
    if (m.year > first && m.year - first <= 40) m.plan = defs.map((d) => ({ label: d.label, pct: d.pct, yearly: d.pct / (m.year - first),
      rows: Array.from({ length: m.year - first + 1 }, (_, i) => ({ year: first + i, max: tgCalc(d.pick(bpts), 0, first, first + i, m.year, d.pct).path })) }));
    if (bp.id === cur.id) m.notes.push('You are viewing the base year. Add the next year, then switch to it to see your progress.');
    else {
      const by = +bp.end_date.slice(0, 4), cy = +cur.end_date.slice(0, 4);
      for (const d of defs) {
        const base = d.pick(bpts), now = d.pick(a), c = tgCalc(base, now, by, cy, m.year, d.pct);
        m.targets.push({ label: d.label, pct: d.pct, base, now, target: c.target, path: c.path, change: c.change, ahead: c.ahead });
      }
      if (bound !== '12' && ((bpts.s3 > 0) !== (a.s3 > 0)))
        m.notes.push('Scope 3 was recorded in only one of the two periods, so the comparison is not like-for-like. Complete Scope 3 for both periods before relying on it.');
      const before = jget(itKey(bp.id)), bo = before.unit === it.unit ? +before.output : 0, k = defs[0].pick;
      if (o > 0 && bo > 0) m.intensityChange = `${defs[0].label} intensity per ${m.unit} changed from ${fmt(k(bpts) / bo, 4)} to ${fmt(k(a) / o, 4)}.`;
    }
  }
  return m;
}

export function viewTargets() {
  const cur = period(); if (!cur) return null;
  const it = jget(itKey(cur.id)), tg = jget(tgKey());
  const out = h('div', {});
  let tools, timer;
  // the chart and plan follow changes to the inputs above, once typing pauses
  const later = () => { clearTimeout(timer); timer = setTimeout(() => tools?.refresh?.(), 700); };
  const bound = () => (['12', '123', 'split'].includes(tg.scope) ? tg.scope : '12');
  // every period's totals, read once; used by the automatic target and the all-periods table
  const totals = sb.from('v_period_totals').select('*').in('period_id', S.periods.map((p) => p.id)).then((r) => r.data || []);
  const auto = h('div', {});
  const showAuto = async () => auto.replaceChildren(autoTarget(tg, await totals, () => { jset(tgKey(), tg); render(); }));
  const draw = async () => {
    const m = await targetModel(cur), a = m.a, lines = [];
    lines.push(h('p', {}, h('strong', {}, `Scope 1 + 2 (location-based): ${fmt(a.s12, 3)} tCO2e`), '  |  ',
      h('strong', {}, `Scope 3: ${fmt(a.s3, 3)} tCO2e`), '  |  ', h('strong', {}, `Total S1 + 2 + 3: ${fmt(a.all, 3)} tCO2e`)));
    const hasU = m.intensity[0].perUnit != null, hasR = m.intensity[0].perRev != null;
    if (hasU) lines.push(h('p', {}, `Per ${m.unit}: Scope 1 + 2 ${fmt(m.intensity[0].perUnit, 4)}, Scope 3 ${fmt(m.intensity[1].perUnit, 4)}, total ${fmt(m.intensity[2].perUnit, 4)} tCO2e`));
    if (hasR) lines.push(h('p', {}, `Per million revenue: Scope 1 + 2 ${fmt(m.intensity[0].perRev, 3)}, Scope 3 ${fmt(m.intensity[1].perRev, 3)}, total ${fmt(m.intensity[2].perRev, 3)} tCO2e`));
    for (const n of m.notes) lines.push(h('p', { class: 'muted' }, n));
    for (const t of m.targets)
      lines.push(h('p', {}, h('strong', {}, t.label + ': '), `baseline ${m.baseLabel} ${fmt(t.base, 3)} tCO2e, target ${fmt(t.target, 3)} tCO2e by ${m.year} (-${t.pct}%). Change so far: ${t.change == null ? 'no baseline data' : fmt(t.change, 1) + '%'}. `,
        h('strong', {}, t.ahead ? 'On or ahead of' : 'Behind'), ` the straight-line path (about ${fmt(t.path, 3)} tCO2e expected for ${cur.label}).`));
    if (m.intensityChange) lines.push(h('p', { class: 'muted' }, m.intensityChange));
    for (const p of m.plan) lines.push(planTable(p, +cur.end_date.slice(0, 4), m.baseLabel, tg));
    lines.push(progressTable(tg, await totals));
    out.replaceChildren(...lines);
    await showAuto();
  };
  const fld = (label, store, key, k, props) => h('div', {}, h('label', {}, label),
    h('input', { ...props, value: store[k] ?? '', oninput: (e) => { store[k] = e.target.value; jset(key, store); later(); draw().catch((x) => say(x.message || String(x))); } }));
  const baseSel = h('select', { onchange: (e) => { tg.base = e.target.value; jset(tgKey(), tg); later(); draw().catch(() => {}); } },
    h('option', { value: '' }, 'Choose base year…'), S.periods.map((x) => h('option', { value: x.id, selected: x.id === tg.base }, x.label)));
  const scopeSel = h('select', { onchange: (e) => { tg.scope = e.target.value; jset(tgKey(), tg); render(); } },
    [['12', 'Scope 1 + 2 (location-based)'], ['123', 'Scope 1 + 2 + 3 combined'], ['split', 'Scope 1 + 2 and Scope 3 separately']]
      .map(([v, l]) => h('option', { value: v, selected: v === bound() }, l)));
  draw().catch(() => {});
  tools = targetTools(cur);
  return h('div', { class: 'card' }, h('h2', {}, 'Intensity and reduction target'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, `Inputs for ${cur.label} and the target are saved to the database. Intensity is shown for Scope 1 + 2 (location-based), Scope 3 and the total. Choose the target boundary below.`),
    part('tg-output', 'Tell us what you deliver', 'Steps 1 and 2: your output and sales for the year',
      outputFields(cur, it, () => { jset(itKey(cur.id), it); later(); draw().catch((x) => say(x.message || String(x))); })),
    part('tg-target', 'Set your reduction goal', 'Step 3: base year, how much to cut and by when',
    baseGuide(cur, tg, () => { jset(tgKey(), tg); render(); }),
    auto,
    h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Target boundary'), scopeSel), h('div', {}, h('label', {}, 'Base year'), baseSel),
      fld(bound() === 'split' ? 'Scope 1 + 2 reduction target (%)' : 'Reduction target (%)', tg, tgKey(), 'pct', { type: 'number', step: 'any', min: '0', max: '100' }),
      bound() === 'split' ? fld('Scope 3 reduction target (%)', tg, tgKey(), 'pct3', { type: 'number', step: 'any', min: '0', max: '100' }) : null,
      fld('Target year', tg, tgKey(), 'year', { type: 'number', step: '1', min: '2000' })),
    benchmarkPicker(tg, () => { jset(tgKey(), tg); render(); }, () => { jset(tgKey(), tg); draw().catch(() => {}); })),
    part('tg-results', 'How are you doing?', 'Results, intensity and year-by-year progress', out, howToRead()),
    part('tg-tools', 'Your path to the goal', 'Chart and action plan', tools));
}
