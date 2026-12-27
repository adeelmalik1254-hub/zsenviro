// ZSEnviro: plain-language directions for the base year and reduction target
import { S, fmt, h, sb, today } from './core.js';
import { proPlus } from './plans.js';
import { upgradeNote } from './planning-ui.js';

const small = 'margin:0 0 6px;font-size:13px';
// straight-line cuts, percent of the base year per year. Guides only: none of these validates a target.
export const BENCHMARKS = [
  { id: 'sbti15', label: '1.5°C company pace (SBTi)', rate: () => 4.2, about: 'SBTi minimum for Scope 1 and 2 near-term targets.' },
  { id: 'ipcc15', label: '1.5°C global average (IPCC)', rate: () => 43 / 11, about: 'IPCC AR6: world greenhouse gases 43% below 2019 by 2030, spread evenly. A global figure, not a company rule.' },
  { id: 'wb2c', label: 'Well-below 2°C (SBTi)', rate: () => 2.5, about: 'SBTi minimum for Scope 3 near-term targets. Not enough for SBTi Scope 1 and 2.' },
  { id: 'nz2050', label: 'Net zero by 2050 (90% cut)', rate: (base) => (base < 2050 ? 90 / (2050 - base) : 0), about: 'A straight line from your base year to a 90% cut in 2050.' },
  { id: 'custom', label: 'My own rate (buyer or other requirement)', rate: (base, own) => (+own > 0 ? +own : 0), about: 'Enter the yearly cut your buyer, lender or group asks for.' },
];
// choosing a benchmark is Pro and above; other plans compare with the first (1.5°C) and any saved choice is kept for an upgrade
export const benchmarkOf = (tg) => (proPlus() && BENCHMARKS.find((b) => b.id === tg.bench)) || BENCHMARKS[0];
// total cut a pace implies between two years
export const cutFor = (rate, base, target) => +Math.min(100, Math.max(0, rate * (target - base))).toFixed(1);

export function benchmarkPicker(tg, save, redraw) {
  if (!proPlus()) return upgradeNote('Pro and Consultant / Enterprise let you compare your target with other benchmarks, including net zero by 2050 and your buyer\'s own rate.');
  const extra = h('div', {});
  const draw = () => {
    const b = benchmarkOf(tg), base = S.periods.find((p) => p.id === tg.base), by = base ? +base.end_date.slice(0, 4) : 0, year = +tg.year;
    const rate = by ? b.rate(by, tg.benchRate) : 0, cut = rate && year > by ? cutFor(rate, by, year) : 0;
    extra.replaceChildren(...[
      h('p', { class: 'muted', style: small }, b.about),
      cut ? h('button', { type: 'button', class: 'link', onclick: () => { tg.pct = String(cut); save(); } }, `Use this as my target: ${fmt(cut, 1)}% by ${year}`) : null,
    ].filter(Boolean));
  };
  const own = h('div', {}, h('label', {}, 'My yearly cut (% of base year)'), h('input', { type: 'number', step: 'any', min: '0', max: '100', value: tg.benchRate ?? '',
    oninput: (e) => { tg.benchRate = e.target.value; redraw(); draw(); } }));
  own.hidden = benchmarkOf(tg).id !== 'custom';
  const sel = h('select', { onchange: (e) => { tg.bench = e.target.value; own.hidden = tg.bench !== 'custom'; redraw(); draw(); } },
    BENCHMARKS.map((b) => h('option', { value: b.id, selected: b === benchmarkOf(tg) }, b.label)));
  draw();
  return h('div', { style: 'margin:0 0 8px' }, h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Compare my target with'), sel), own), extra);
}

// checks each period as a base year, oldest first; the recommended one is the oldest that passes
export function checkBaseYears(periods, totals, now) {
  const rows = [...periods].sort((a, b) => String(a.end_date).localeCompare(String(b.end_date))).map((p) => {
    const t = totals.find((x) => x.period_id === p.id);
    const s1 = +t?.scope1_tco2e || 0, s2 = +t?.scope2_location_tco2e || 0;
    const days = (Date.parse(p.end_date) - Date.parse(p.start_date)) / 864e5 + 1;
    const problems = [], cautions = [];
    if (!(days >= 364 && days <= 372)) problems.push('it is not a 12-month period');
    if (String(p.end_date) >= now) problems.push(`it has not ended yet (ends ${p.end_date})`);
    if (s1 + s2 <= 0) problems.push('it has no Scope 1 or 2 entries');
    else if (!s1) cautions.push('No Scope 1 entries: confirm the business burns no fuel and uses no refrigerants.');
    else if (!s2) cautions.push('No Scope 2 entries: confirm that electricity bills are not missing.');
    return { period: p, problems, cautions };
  });
  return { rows, best: rows.find((r) => !r.problems.length) ?? null };
}

function baseAdvice(tg, save) {
  const box = h('div', { style: 'margin:0 0 8px' }, h('p', { class: 'muted', style: small }, 'Checking your years…'));
  const say = (...kids) => box.replaceChildren(...kids.filter(Boolean));
  const line = (text) => h('p', { class: 'muted', style: small }, text);
  (async () => {
    const { data, error } = await sb.from('v_period_totals').select('*').in('period_id', S.periods.map((p) => p.id));
    if (error) return say(line('Could not check your years. Choose the base year yourself.'));
    const { rows, best } = checkBaseYears(S.periods, data || [], today());
    const chosen = rows.find((r) => r.period.id === tg.base);
    const lastYear = Number(today().slice(0, 4)) - 1;
    say(
      best
        ? h('p', { style: small }, h('strong', {}, `Recommended base year: ${best.period.label}. `), 'It is your oldest finished 12-month period with Scope 1 or 2 data.')
        : h('p', { style: small }, h('strong', {}, 'No year is ready to be a base year yet. '), `Complete a full 12 months first, for example ${lastYear}.`),
      ...(best ? best.cautions.map(line) : []),
      best && best.period.id !== tg.base ? h('button', { type: 'button', class: 'link', onclick: () => { tg.base = best.period.id; save(); } }, `Use ${best.period.label} as my base year`) : null,
      chosen && chosen.problems.length ? line(`Check your choice: ${chosen.period.label} is a weak base year because ${chosen.problems.join(' and ')}.`) : null,
      rows.length > 1 || !best ? h('details', {}, h('summary', { class: 'link', style: 'cursor:pointer;font-size:13px' }, 'Why this year?'),
        h('ul', { class: 'muted', style: 'padding-left:18px;font-size:13px' }, rows.map((r) => h('li', {},
          `${r.period.label}: ${r.problems.length ? 'not suitable, ' + r.problems.join(' and ') : r === best ? 'recommended' : 'suitable, but newer than the recommended year'}`)))) : null);
  })().catch(() => say(line('Could not check your years. Choose the base year yourself.')));
  return box;
}

export function baseGuide(cur, tg, save) {
  return h('div', { style: 'margin:0 0 10px' },
    h('p', { class: 'muted', style: small }, 'The base year is the year you measure your cuts from. Pick a year with a full 12 months of records that is normal for your business (no long shutdown or unusual orders).'),
    h('ol', { class: 'muted', style: 'margin:0 0 8px;padding-left:18px;font-size:13px' },
      ['Choose what the target covers. Most businesses start with Scope 1 + 2.', 'Choose the base year.', 'Enter how much you want to cut (%) and by which year.', 'Each new year: add the period, enter your data, and switch to it to check progress.']
        .map((t) => h('li', {}, t))),
    baseAdvice(tg, save));
}

export function planTable(plan, curYear, baseLabel, tg) {
  const b = benchmarkOf(tg), first = plan.rows[0].year, base = plan.rows[0].max, rate = b.rate(first, tg.benchRate);
  const pace = plan.yearly > rate + 0.05 ? 'This is faster than' : plan.yearly < rate - 0.05 ? 'This is slower than' : 'This matches';
  return h('div', { style: 'margin:10px 0' },
    h('p', { style: small }, h('strong', {}, `${plan.label}: your year-by-year limit`), ` (base year ${baseLabel}, -${fmt(plan.pct, 1)}%)`),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Year'), h('th', { class: 'num' }, 'Your target: no more than (tCO2e)'), rate ? h('th', { class: 'num' }, 'Benchmark (tCO2e)') : null)),
      h('tbody', {}, plan.rows.map((r) => h('tr', { style: r.year === curYear ? 'font-weight:600' : '' }, h('td', {}, r.year), h('td', { class: 'num' }, fmt(r.max, 2)),
        rate ? h('td', { class: 'num' }, fmt(base * (1 - cutFor(rate, first, r.year) / 100), 2)) : null)))),
    h('p', { class: 'muted', style: small }, `You need to cut about ${fmt(plan.yearly, 1)}% of the base year each year.`,
      rate ? ` ${pace} the benchmark "${b.label}" at about ${fmt(rate, 1)}% a year.` : ' Enter your own yearly rate to compare.'));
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
