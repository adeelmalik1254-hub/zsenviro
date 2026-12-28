// ZSEnviro: boundary tools. Free: drafted text and ready policy. Pro and above: register, completeness check, Scope 3 screening, recalculation check
import { S, fmt, h, say, sb } from './core.js';
import { part } from './fold.js';
import { proPlus } from './plans.js';
import { SCOPE3_CATEGORIES, SOURCE_KINDS, completeness, draftBoundary, readyPolicy, recalcCheck } from './planning-logic.js';
import { button, listGet, listSave, note, pick, table, text, upgradeNote, warn } from './planning-ui.js';
import { render } from './render.js';
import { baseYearGet, bndGet, bndName, coGet } from './regulations.js';
import { sget, ssave } from './settings.js';

const categories = () => S.activities.map((a) => S.factors.find((f) => f.id === a.factor_id)?.category).filter(Boolean);

export function boundaryHelpers(org) {
  const c = coGet(org.id), save = (patch) => { ssave(org.id, 'eu_exports', null, { ...coGet(org.id), ...patch }); render(); };
  const replace = (field, value) => { if (!c[field]?.trim() || confirm('Replace the text already there?')) save({ [field]: value }); };
  return h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' },
    button('Draft the boundary text', () => replace('bndNote', draftBoundary({ company: org.name, approach: bndGet(org.id) ? bndName(org.id) : '',
      items: proPlus() ? listGet('register') : [], categories: categories() }))),
    button('Use the ready recalculation policy', () => replace('recalc', readyPolicy(Number(c.thr)))));
}

function register() {
  const out = h('div', {});
  const draw = () => {
    const items = listGet('register');
    const set = (i, patch, redraw) => { const next = listGet('register').map((x, j) => (j === i ? { ...x, ...patch } : x)); listSave('register', next); if (redraw) draw(); };
    const kinds = (it, i) => h('div', { class: 'checks' }, SOURCE_KINDS.map(([k, t]) => {
      const box = h('input', { type: 'checkbox', checked: (it.kinds ?? []).includes(k), onchange: (e) => {
        const now = listGet('register')[i].kinds ?? [];
        set(i, { kinds: e.target.checked ? [...now, k] : now.filter((x) => x !== k) }, true); } });
      return h('label', { style: 'font-size:12px' }, box, t);
    }));
    const issues = completeness(items, categories());
    out.replaceChildren(
      items.length ? table(['Name', 'What it uses', 'In or out', 'Reason if excluded', ''], items.map((it, i) => [
        text(it.name, (v) => set(i, { name: v }), { placeholder: 'e.g. Head office, 20 patrol cars' }),
        kinds(it, i),
        pick(it.excluded ? 'out' : 'in', [['in', 'Included'], ['out', 'Excluded']], (v) => set(i, { excluded: v === 'out' }, true)),
        text(it.reason, (v) => set(i, { reason: v }, true)),
        button('remove', () => { listSave('register', listGet('register').filter((_, j) => j !== i)); draw(); })])) : note('Nothing listed yet. Add each site, vehicle group or major source.'),
      button('Add item', () => { listSave('register', [...listGet('register'), { name: '', kinds: [] }]); draw(); }),
      ...(items.length ? (issues.length ? issues.map(warn) : [note('Completeness check: the register and this period\'s entries match.')]) : []));
  };
  draw(); return out;
}

function screening() {
  const out = h('div', {});
  const draw = () => {
    const saved = sget(S.orgId, 'scope3_screen', null).rows ?? {};
    const set = (n, patch) => { const rows = sget(S.orgId, 'scope3_screen', null).rows ?? {};
      ssave(S.orgId, 'scope3_screen', null, { rows: { ...rows, [n]: { ...rows[n], ...patch } } }); draw(); };
    const count = (n) => S.activities.filter((a) => a.scope === 3 && a.scope3_category === n).length;
    const open = SCOPE3_CATEGORIES.filter((_, i) => !saved[i + 1]?.status && !count(i + 1)).length;
    out.replaceChildren(
      note(open ? `${open} categories still to assess.` : 'All categories have been assessed.'),
      table(['Category', 'Entries', 'Assessment', 'Reason / note'], SCOPE3_CATEGORIES.map((name, i) => {
        const n = i + 1, r = saved[n] ?? {};
        return [`${n}. ${name}`, String(count(n)),
          pick(r.status ?? '', [['', count(n) ? 'Relevant, measured (has entries)' : 'Not assessed'], ['measured', 'Relevant, measured'], ['todo', 'Relevant, not yet measured'], ['no', 'Not relevant']], (v) => set(n, { status: v })),
          h('div', {}, text(r.note, (v) => set(n, { note: v })),
            r.status === 'no' && count(n) ? warn('Marked not relevant, but it has entries.') : null,
            r.status === 'no' && !r.note?.trim() ? warn('Give a reason.') : null,
            r.status === 'measured' && !count(n) ? warn('No entries in this period.') : null)];
      })));
  };
  draw(); return out;
}

function recalculation(org) {
  const out = h('div', {}, note('Checking...'));
  const year = baseYearGet(org.id), thr = Number(coGet(org.id).thr) || 0;
  const per = S.periods.find((p) => +p.end_date.slice(0, 4) === year);
  const show = (...kids) => out.replaceChildren(...kids.filter(Boolean));
  if (!year || !thr || !per) { show(note('Set a base year and a threshold above, and add a reporting period for that year.')); return out; }
  (async () => {
    const { data, error } = await sb.from('v_period_totals').select('*').eq('period_id', per.id).maybeSingle();
    if (error) throw error;
    const now = (+data?.scope1_tco2e || 0) + (+data?.scope2_location_tco2e || 0) + (+data?.scope3_tco2e || 0);
    const draw = () => {
      const v = sget(S.orgId, 'restatements', null), log = v.items ?? [], fixed = v.base?.year === year ? v.base.total : null;
      const check = fixed == null ? null : recalcCheck(fixed, now, thr);
      const reason = h('input', { placeholder: 'e.g. bought a second factory' });
      const change = h('input', { type: 'number', step: 'any', placeholder: 'tCO2e added (+) or removed (-)' }), result = h('div', {});
      const record = () => { if (!reason.value.trim()) return say('Give the reason for the restatement.');
        ssave(S.orgId, 'restatements', null, { base: { year, total: now }, items: [...log, { date: new Date().toLocaleDateString('en-CA'), reason: reason.value.trim(), before: fixed, after: now }] }); draw(); };
      show(
        note(`Base year ${year} (${per.label}) now totals ${fmt(now, 3)} tCO2e. Threshold ${thr}%.`),
        fixed == null
          ? h('div', {}, note('When the base-year data is final, fix the figure. The app then warns you if later changes move it.'),
            button('Fix this as the base-year figure', () => { if (now > 0) { ssave(S.orgId, 'restatements', null, { base: { year, total: now }, items: log }); draw(); } else say('The base year has no emissions yet.'); }))
          : h('div', {}, check.exceeds ? warn(`Recalculation needed: the base year has moved ${fmt(check.pct, 1)}% from the fixed ${fmt(fixed, 3)} tCO2e.`)
              : note(`Fixed figure ${fmt(fixed, 3)} tCO2e. Change since then: ${fmt(check.pct, 1)}%, within the threshold.`),
            now !== fixed ? h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Reason'), reason), button('Record restatement', record)) : null,
            h('div', { class: 'row', style: 'margin-top:8px' }, h('div', { class: 'grow' }, h('label', {}, 'Test a planned change (acquisition, sale, method change)'), change),
              button('Check', () => { const c = recalcCheck(fixed, fixed + Number(change.value || 0), thr);
                result.replaceChildren((c.exceeds ? warn : note)(`${fmt(c.pct, 1)}%: ${c.exceeds ? 'the base year should be recalculated.' : 'below the threshold.'}`)); })), result),
        log.length ? table(['Restated on', 'Reason', 'Before (tCO2e)', 'After (tCO2e)'], log.map((r) => [r.date, r.reason, fmt(r.before, 3), fmt(r.after, 3)])) : null);
    };
    draw();
  })().catch((e) => show(warn(e.message || String(e))));
  return out;
}

export function boundaryTools(org) {
  return h('div', {}, ...(proPlus() ? [part('bnd-register', 'Your sites, vehicles and equipment', 'Register of emission sources, so nothing is missed', register()),
    part('bnd-scope3', 'Emissions across your value chain', 'Scope 3 screening of all 15 categories', screening()),
    part('bnd-recalc', 'Is your base year still a fair comparison?', 'Base-year recalculation check', recalculation(org))]
    : [upgradeNote('Pro and Consultant / Enterprise add a register of sites and sources with a completeness check, Scope 3 screening of all 15 categories, and an automatic base-year recalculation check with a restatement log.')]));
}
