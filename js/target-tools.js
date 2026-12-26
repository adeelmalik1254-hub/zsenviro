// ZSEnviro: target tools. Standard and above: path chart. Pro and above: SBTi pace check, intensity target, reduction action plan
import { S, fmt, h, sb } from './core.js';
import { isoBasic, proPlus } from './plans.js';
import { SBTI_RATE, SUGGESTIONS, actionSummary, pathPoints, sbtiMinimum } from './planning-logic.js';
import { button, listGet, listSave, note, pick, sub, table, text, upgradeNote, warn } from './planning-ui.js';
import { sget, ssave } from './settings.js';

const svg = (tag, attrs, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };

function chart(title, points, actuals) {
  const W = 640, H = 240, L = 60, R = 16, T = 14, B = 28;
  const first = points[0].year, last = points.at(-1).year, shown = actuals.filter((a) => a.year >= first && a.year <= last);
  const max = Math.max(...points.map((p) => p.value), ...shown.map((a) => a.value)) * 1.1 || 1;
  const x = (y) => L + ((y - first) / Math.max(1, last - first)) * (W - L - R), yy = (v) => H - B - (v / max) * (H - T - B);
  const label = (tx, ty, s, anchor = 'middle') => svg('text', { x: tx, y: ty, 'text-anchor': anchor, 'font-size': 11, fill: 'var(--muted)' }, s);
  return h('div', {}, h('p', { style: 'margin:8px 0 2px;font-size:13px' }, h('strong', {}, title)),
    svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': `${title}: target path and actual emissions` },
      ...[0, 0.5, 1].flatMap((f) => [svg('line', { x1: L, x2: W - R, y1: yy(max * f), y2: yy(max * f), stroke: 'var(--line)' }), label(L - 6, yy(max * f) + 4, fmt(max * f, 1), 'end')]),
      svg('polyline', { points: points.map((p) => `${x(p.year)},${yy(p.value)}`).join(' '), fill: 'none', stroke: 'var(--muted)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }),
      ...points.map((p) => label(x(p.year), H - 8, String(p.year))),
      shown.length > 1 ? svg('polyline', { points: shown.map((a) => `${x(a.year)},${yy(a.value)}`).join(' '), fill: 'none', stroke: 'var(--brand)', 'stroke-width': 2 }) : '',
      ...shown.map((a) => svg('circle', { cx: x(a.year), cy: yy(a.value), r: 4, fill: 'var(--brand)' }, svg('title', {}, `${a.year}: ${fmt(a.value, 3)} tCO2e`)))),
    note('Dashed line: target path (tCO2e). Green: actual, by the year each reporting period ends.'));
}

function actionPlan(needs) {
  const out = h('div', {});
  const scopes = needs.length ? needs : [{ scope: 's12', label: 'Scope 1 + 2', needed: 0 }, { scope: 's3', label: 'Scope 3', needed: 0 }];
  const draw = () => {
    const items = listGet('actions');
    const set = (i, patch) => { listSave('actions', listGet('actions').map((x, j) => (j === i ? { ...x, ...patch } : x))); draw(); };
    const add = (a) => { listSave('actions', [...listGet('actions'), { scope: 's12', status: 'planned', ...a }]); draw(); };
    const sources = new Map();
    for (const a of S.activities) {
      const f = S.factors.find((x) => x.id === a.factor_id);
      if (!f || (a.scope === 2 && /market/i.test(f.scope2_method ?? ''))) continue;
      const s = sources.get(f.category) ?? { kg: 0, scope: a.scope === 3 ? 's3' : 's12' }; s.kg += +a.co2e_kg || 0; sources.set(f.category, s);
    }
    const ideas = [...sources].sort((a, b) => b[1].kg - a[1].kg).filter(([c]) => SUGGESTIONS[c] && !items.some((i) => i.name === SUGGESTIONS[c])).slice(0, 3);
    out.replaceChildren(sub('Reduction action plan'),
      items.length ? table(['Action', 'Covers', 'Saving tCO2e/yr', 'Cost', 'Owner', 'Due', 'Status', ''], items.map((it, i) => [
        text(it.name, (v) => set(i, { name: v })),
        pick(it.scope, [['s12', 'Scope 1 + 2'], ['s3', 'Scope 3']], (v) => set(i, { scope: v })),
        text(it.saving, (v) => set(i, { saving: v }), { type: 'number', step: 'any', min: '0', style: 'min-width:80px' }),
        text(it.cost, (v) => set(i, { cost: v }), { placeholder: 'with currency' }),
        text(it.owner, (v) => set(i, { owner: v })),
        text(it.due, (v) => set(i, { due: v }), { type: 'date' }),
        pick(it.status, [['planned', 'Planned'], ['doing', 'In progress'], ['done', 'Done'], ['dropped', 'Dropped']], (v) => set(i, { status: v })),
        button('remove', () => { listSave('actions', listGet('actions').filter((_, j) => j !== i)); draw(); })])) : note('No actions yet.'),
      button('Add action', () => add({ name: '' })),
      ...scopes.map((n) => {
        const s = actionSummary(items, n.scope, n.needed);
        return s.share == null ? note(`${n.label}: planned savings ${fmt(s.planned, 3)} tCO2e a year.`)
          : (s.share >= 100 ? note : warn)(`${n.label}: actions save ${fmt(s.planned, 3)} of the ${fmt(s.needed, 3)} tCO2e needed (${fmt(s.share, 0)}%).`);
      }),
      ...(ideas.length ? [note('Ideas from your biggest sources. Add one, then enter your own saving estimate:'),
        ...ideas.map(([c, s]) => h('div', { style: 'display:flex;gap:8px;align-items:center;margin:4px 0;font-size:13px' },
          button('Add', () => add({ name: SUGGESTIONS[c], scope: s.scope })), h('span', {}, `${SUGGESTIONS[c]} (${c.replaceAll('_', ' ')}: ${fmt(s.kg / 1000, 3)} t)`)))] : []));
  };
  draw(); return out;
}

export function targetTools(cur) {
  if (!isoBasic()) return upgradeNote('Standard adds a chart of your emissions against the target path. Pro and Consultant / Enterprise add an SBTi pace check, intensity targets and a reduction action plan.');
  const out = h('div', {}, note('Loading target tools...'));
  const draw = async () => {
    const tg = sget(S.orgId, 'reduction_target', null), split = tg.scope === 'split';
    const base = S.periods.find((p) => p.id === tg.base), year = +tg.year;
    const { data, error } = await sb.from('v_period_totals').select('*').in('period_id', S.periods.map((p) => p.id));
    if (error) throw error;
    const s12 = (t) => (+t?.scope1_tco2e || 0) + (+t?.scope2_location_tco2e || 0), s3 = (t) => +t?.scope3_tco2e || 0;
    const defs = tg.scope === '123' ? [{ label: 'Scope 1 + 2 + 3', pick: (t) => s12(t) + s3(t), pct: +tg.pct, scope: null }]
      : [{ label: 'Scope 1 + 2', pick: s12, pct: +tg.pct, scope: 's12' }, ...(split ? [{ label: 'Scope 3', pick: s3, pct: +tg.pct3, scope: 's3' }] : [])];
    const by = base ? +base.end_date.slice(0, 4) : 0, ready = base && year > by && defs.every((d) => d.pct > 0);
    const kids = [], needs = [];
    if (!ready) kids.push(note('Choose a baseline period, a reduction percentage and a later target year to see the chart.'));
    else for (const d of defs) {
      const baseValue = d.pick(data.find((t) => t.period_id === base.id));
      const actuals = S.periods.map((p) => ({ year: +p.end_date.slice(0, 4), t: data.find((t) => t.period_id === p.id) })).filter((a) => a.t)
        .map((a) => ({ year: a.year, value: d.pick(a.t) })).sort((a, b) => a.year - b.year);
      if (!(baseValue > 0)) { kids.push(note(`${d.label}: the baseline period has no emissions yet.`)); continue; }
      kids.push(chart(`${d.label}: ${d.pct}% cut by ${year}`, pathPoints(baseValue, by, year, d.pct), actuals));
      if (d.scope) needs.push({ scope: d.scope, label: d.label, needed: (baseValue * d.pct) / 100 });
      if (proPlus() && d.scope) {
        const min = sbtiMinimum(by, year, SBTI_RATE[d.scope]);
        kids.push((d.pct >= min ? note : warn)(`SBTi guide for ${d.label}: at least ${fmt(min, 1)}% by ${year} (${SBTI_RATE[d.scope]}% a year from ${by}). Your target of ${d.pct}% ${d.pct >= min ? 'meets' : 'is below'} it.`));
      }
    }
    if (!proPlus()) kids.push(upgradeNote('Pro and Consultant / Enterprise add an SBTi pace check, intensity targets and a reduction action plan.'));
    else {
      if (ready) kids.push(note('The SBTi check is a guide only, not a validation. It uses the V1.3.1 minimum rates; version 2.0 changes the rules from 2027.'));
      const result = h('div', {});
      const intensity = () => {
        const pct = +sget(S.orgId, 'reduction_target', null).ipct, a = base && sget(S.orgId, 'intensity', base.id), b = sget(S.orgId, 'intensity', cur.id);
        if (!base || !(pct > 0) || !(+a.output > 0)) return result.replaceChildren(note('Needs a baseline period with its output entered, and a percentage.'));
        if (a.unit !== b.unit) return result.replaceChildren(warn('The output unit differs between the baseline and this period.'));
        const i0 = s12(data.find((t) => t.period_id === base.id)) / +a.output, i1 = +b.output > 0 ? s12(data.find((t) => t.period_id === cur.id)) / +b.output : null;
        result.replaceChildren(note(`Scope 1 + 2 per ${a.unit || 'unit'}: baseline ${fmt(i0, 4)}, target ${fmt(i0 * (1 - pct / 100), 4)} tCO2e${i1 == null ? '.' : `, this period ${fmt(i1, 4)} (${fmt(((i1 - i0) / (i0 || 1)) * 100, 1)}%).`}`));
      };
      kids.push(sub('Intensity target'), h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Cut in Scope 1 + 2 per unit of output (%)'),
        text(tg.ipct, (v) => { ssave(S.orgId, 'reduction_target', null, Object.assign(sget(S.orgId, 'reduction_target', null), { ipct: v })); intensity(); }, { type: 'number', step: 'any', min: '0', max: '100' }))), result, actionPlan(needs));
      intensity();
    }
    out.replaceChildren(...kids);
  };
  const run = () => draw().catch((e) => out.replaceChildren(warn(e.message || String(e))));
  run();
  out.refresh = run;
  return out;
}
