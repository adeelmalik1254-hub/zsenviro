// ZSEnviro: fills the reduction target from the client's own data, and tracks every reporting period against it
import { S, fmt, h, today } from './core.js';
import { sget } from './settings.js';
import { proPlus } from './plans.js';
import { upgradeNote } from './planning-ui.js';
import { benchmarkOf, checkBaseYears } from './target-guide.js';

const s12 = (t) => (+t?.scope1_tco2e || 0) + (+t?.scope2_location_tco2e || 0), s3 = (t) => +t?.scope3_tco2e || 0;
const small = 'margin:0 0 6px;font-size:13px';
// SBTi asks for a separate Scope 3 target when Scope 3 is at least this share of the total
const S3_SHARE = 0.4;

export function proposeTarget(periods, totals, tg, now) {
  const { rows, best } = checkBaseYears(periods, totals, now);
  const chosen = rows.find((r) => r.period.id === tg.base && !r.problems.length);
  const pick = chosen ?? best;
  if (!pick) return null;
  const t = totals.find((x) => x.period_id === pick.period.id), by = +pick.period.end_date.slice(0, 4);
  const share = s3(t) / (s12(t) + s3(t) || 1), scope = share >= S3_SHARE ? 'split' : '12';
  const year = Math.max(2030, by + 5), rate = benchmarkOf(tg).rate(by, tg.benchRate) || 4.2;
  const cut = (r) => String(+Math.min(90, r * (year - by)).toFixed(1));
  return { base: pick.period.id, label: pick.period.label, scope, share, year: String(year), rate, pct: cut(rate), ...(scope === 'split' ? { pct3: cut(2.5) } : {}) };
}

export function autoTarget(tg, totals, save) {
  if (!proPlus()) return upgradeNote('Pro and Consultant / Enterprise fill your target automatically from your data and track every period against it.');
  const p = proposeTarget(S.periods, totals, tg, today());
  if (!p) return h('p', { class: 'muted', style: small }, 'The target can be filled automatically once one full 12-month period with Scope 1 or 2 data has ended.');
  const keys = ['scope', 'base', 'pct', 'year', ...(p.scope === 'split' ? ['pct3'] : [])];
  const same = keys.every((k) => String(tg[k] ?? (k === 'scope' ? '12' : '')) === String(p[k]));
  const what = `${p.scope === 'split' ? `Scope 1 + 2 down ${p.pct}% and Scope 3 down ${p.pct3}%` : `Scope 1 + 2 down ${p.pct}%`} by ${p.year}, from ${p.label}`;
  return h('div', { style: 'margin:0 0 10px;padding:10px 12px;border:1px solid var(--line);border-radius:8px' },
    h('p', { style: small }, h('strong', {}, 'Automatic target from your data: '), what + '.'),
    h('p', { class: 'muted', style: small }, `Pace: about ${fmt(p.rate, 1)}% a year. Scope 3 is ${fmt(p.share * 100, 0)}% of that year's emissions, so it ${p.scope === 'split' ? 'gets its own target' : 'is left out (a separate target is expected from 40%)'}.`),
    same ? h('p', { class: 'muted', style: 'margin:0;font-size:13px' }, 'Your target matches this.')
      : h('button', { type: 'button', onclick: () => { for (const k of keys) tg[k] = p[k]; save(); } }, tg.pct ? 'Replace my target with this' : 'Fill my target automatically'));
}

// one row for every reporting period, oldest first
export function progressRows(periods, totals, tg, inputs, now) {
  const scope = ['123', 'split'].includes(tg.scope) ? tg.scope : '12';
  const base = periods.find((p) => p.id === tg.base), by = base ? +base.end_date.slice(0, 4) : 0, year = +tg.year;
  const picks = scope === '123' ? [[(t) => s12(t) + s3(t), +tg.pct]] : scope === 'split' ? [[s12, +tg.pct], [s3, +tg.pct3]] : [[s12, +tg.pct]];
  const bt = totals.find((t) => t.period_id === base?.id);
  const ready = bt && year > by && picks.every(([, pct]) => pct > 0);
  return [...periods].sort((a, b) => String(a.end_date).localeCompare(String(b.end_date))).map((p) => {
    const t = totals.find((x) => x.period_id === p.id), it = inputs(p.id), y = +p.end_date.slice(0, 4);
    const emitted = picks[0][0](t), days = (Date.parse(p.end_date) - Date.parse(p.start_date)) / 864e5 + 1;
    const share = ready ? Math.min(1, Math.max(0, (y - by) / (year - by))) : 0;
    const limits = ready ? picks.map(([pick, pct]) => pick(bt) * (1 - (pct / 100) * share)) : [];
    let status = '';
    if (!(s12(t) + s3(t) > 0)) status = 'No data yet';
    else if (ready) status = p.id === base.id ? 'Base year' : y <= by ? 'Before base year' : String(p.end_date) >= now ? 'Year not finished'
      : !(days >= 364 && days <= 372) ? 'Not a 12-month period' : picks.every(([pick], i) => pick(t) <= limits[i] + 1e-9) ? 'On track' : 'Behind';
    return { label: p.label, emitted, limit: ready && y >= by ? limits[0] : null, status,
      perUnit: +it.output > 0 && it.unit ? { v: emitted / +it.output, unit: it.unit } : null, perRev: +it.revenue > 0 ? emitted / +it.revenue : null };
  });
}

export function progressTable(tg, totals) {
  if (!proPlus()) return ''; // the one upgrade note above covers both
  const rows = progressRows(S.periods, totals, tg, (pid) => sget(S.orgId, 'intensity', pid), today());
  const dash = (v, d) => (v == null ? '-' : fmt(v, d));
  const boundary = tg.scope === '123' ? 'Scope 1 + 2 + 3' : 'Scope 1 + 2';
  return h('div', { style: 'margin:12px 0' }, h('p', { style: small }, h('strong', {}, 'All your periods')),
    h('div', { style: 'overflow-x:auto' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Period', `${boundary} (tCO2e)`, 'Target limit', 'Per unit', 'Per million revenue', 'Status'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.label), h('td', {}, fmt(r.emitted, 3)), h('td', {}, dash(r.limit, 2)),
        h('td', {}, r.perUnit ? `${fmt(r.perUnit.v, 4)} per ${r.perUnit.unit}` : '-'), h('td', {}, dash(r.perRev, 3)), h('td', {}, r.status)))))),
    h('p', { class: 'muted', style: small }, `${tg.scope === 'split' ? 'The limit shown is for Scope 1 + 2; status also checks Scope 3. ' : ''}A dash in an intensity column means output or revenue is not entered: switch to that period to add it.`));
}
