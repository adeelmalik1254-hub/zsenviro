// ZSEnviro: plain-language directions for the base year and reduction target
import { S, fmt, h } from './core.js';

const small = 'margin:0 0 6px;font-size:13px';
// SBTi's common 1.5°C near-term rate for Scope 1 and 2, percent of the base year per year; a guide, not a validation
const BENCHMARK = 4.2;

export const earliestPeriod = (periods) => [...periods].sort((a, b) => String(a.end_date).localeCompare(String(b.end_date)))[0];

export function baseGuide(cur, tg, save) {
  const first = earliestPeriod(S.periods), chosen = S.periods.find((p) => p.id === tg.base);
  return h('div', { style: 'margin:0 0 10px' },
    h('p', { class: 'muted', style: small }, 'The base year is the year you measure your cuts from. Pick a year with a full 12 months of records that is normal for your business (no long shutdown or unusual orders).'),
    h('ol', { class: 'muted', style: 'margin:0 0 8px;padding-left:18px;font-size:13px' },
      ['Choose what the target covers. Most businesses start with Scope 1 + 2.', 'Choose the base year.', 'Enter how much you want to cut (%) and by which year.', 'Each new year: add the period, enter your data, and switch to it to check progress.']
        .map((t) => h('li', {}, t))),
    !chosen && first ? h('button', { type: 'button', class: 'link', onclick: () => { tg.base = first.id; save(); } }, `Use ${first.label} as my base year (your earliest period)`) : null);
}

export function planTable(plan, curYear, baseLabel) {
  const pace = plan.yearly > BENCHMARK ? 'This is faster than' : plan.yearly < BENCHMARK ? 'This is slower than' : 'This matches';
  return h('div', { style: 'margin:10px 0' },
    h('p', { style: small }, h('strong', {}, `${plan.label}: your year-by-year limit`), ` (base year ${baseLabel}, -${fmt(plan.pct, 1)}%)`),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Year'), h('th', { class: 'num' }, 'Emit no more than (tCO2e)'))),
      h('tbody', {}, plan.rows.map((r) => h('tr', { style: r.year === curYear ? 'font-weight:600' : '' }, h('td', {}, r.year), h('td', { class: 'num' }, fmt(r.max, 2)))))),
    h('p', { class: 'muted', style: small }, `You need to cut about ${fmt(plan.yearly, 1)}% of the base year each year. ${pace} the common 1.5°C benchmark of about ${BENCHMARK}% a year (set for Scope 1 and 2).`));
}

export function howToRead() {
  return h('details', { style: 'margin:8px 0' }, h('summary', { class: 'link', style: 'cursor:pointer' }, 'How to read these results'),
    h('ul', { style: 'padding-left:18px;font-size:13px' }, [
      'At or below the yearly limit means you are on or ahead of your target. Above it means you are behind.',
      'Per unit (intensity) shows efficiency. If total emissions rise but emissions per unit fall, you grew more efficiently, but you can still miss a total target.',
      'Compare years only when they use the same unit, currency and boundary.',
      'Revenue figures can look better just because prices rose. Output figures are usually the better measure.',
      'If Scope 3 looks very small, check that the other categories are recorded before quoting a total.',
      'Set a target you have actions for, such as efficient boilers and motors, solar power or less diesel.',
    ].map((t) => h('li', {}, t))));
}
