// ZSEnviro: fill the yearly output automatically, from data in the app or from the client's own records file
import { fmt } from './core.js';
import { empGet } from './regulations.js';
import { sget } from './settings.js';

const KM_PER = { vehicle_km: 1, 'vehicle-km': 1, km: 1, vehicle_mile: 1.609344 };
const round = (v) => (v > 0 ? +v.toFixed(6) : '');

// purchased electricity, counted once (the market-based twin is skipped)
export function electricityUsed(activities, factors, unit) {
  const per = { kWh: { kWh: 1, MWh: 1000 }, MWh: { kWh: 0.001, MWh: 1 } }[unit];
  if (!per) return '';
  return round(activities.reduce((sum, a) => {
    const f = factors.find((x) => x.id === a.factor_id);
    return f?.category === 'purchased_electricity' && f.scope2_method === 'location' ? sum + (+a.quantity || 0) * (per[a.unit] || 0) : sum;
  }, 0));
}
// distance of the client's own vehicles (Scope 1 entries recorded by distance)
export function distanceDriven(activities, factors) {
  return round(activities.reduce((sum, a) => {
    const f = factors.find((x) => x.id === a.factor_id);
    return f?.scope === 1 && f.category === 'mobile_combustion' ? sum + (+a.quantity || 0) * (KM_PER[a.unit] || 0) : sum;
  }, 0));
}

// the figure the app already holds for this unit, with where it came from; null when it holds none
export function appValue(S, cur, unit) {
  const make = (value, from) => (value === '' || !value ? null : { value: round(+value), from });
  const open = cur.id === S.periodId;
  if (open && (unit === 'kWh' || unit === 'MWh')) return make(electricityUsed(S.activities, S.factors, unit), 'your purchased electricity entries');
  if (open && unit === 'km driven') return make(distanceDriven(S.activities, S.factors), 'your own-vehicle entries recorded by distance (vehicles recorded by fuel are not included)');
  if (unit === 'tonne') {
    const cbam = sget(S.orgId, 'cbam', cur.id);
    return make((cbam.inst || []).flatMap((i) => i.products || []).reduce((n, p) => n + (+p.tonnes || 0), 0) || +cbam.tonnes, 'your CBAM product tonnes');
  }
  if (unit === 'employee') return make(empGet(S.orgId), 'your company details');
  return null;
}

// ── records file
export const COUNT_ROWS = 'rows';

export function toNumber(v) {
  const t = String(v ?? '').replace(/[,\s]/g, '');
  return /^\d*\.?\d+$/.test(t) ? Number(t) : null;
}
// dates as 2025-03-31, 31/03/2025 or 03/31/2025; the order of day and month is read from the whole column
export function toDates(values) {
  const parts = values.map((v) => String(v ?? '').trim().match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/));
  const monthFirst = parts.some((p) => p && p[1].length < 4 && +p[2] > 12) && !parts.some((p) => p && p[1].length < 4 && +p[1] > 12);
  return parts.map((p) => {
    if (!p) return null;
    const [y, m, d] = p[1].length === 4 ? [p[1], p[2], p[3]] : monthFirst ? [p[3], p[1], p[2]] : [p[3], p[2], p[1]];
    if (y.length !== 4 || +m < 1 || +m > 12 || +d < 1 || +d > 31) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  });
}

const WORDS = { tonne: /tonne|ton\b|weight|\bkg\b/i, kg: /\bkg\b|weight/i, litre: /lit(re|er)|\bltr/i, kWh: /kwh/i, MWh: /mwh/i, 'km driven': /\bkm\b|distance/i,
  'tonne-km': /tonne.?km|\btkm\b/i };
const COUNTED = ['shipment', 'delivery', 'container (TEU)', 'project', 'customer'];

// best guess at which columns to use; the client can change every choice
export function guessColumns(head, rows, unit) {
  const find = (re) => head.findIndex((c) => re.test(c));
  let date = find(/date/i);
  if (date < 0) date = head.findIndex((_, i) => rows.length && toDates(rows.slice(0, 5).map((r) => r[i])).every(Boolean));
  let qty = find(WORDS[unit] ?? new RegExp(unit.replace(/[^\p{L} ]/gu, '').trim() || 'quantity', 'iu'));
  let times = -1;
  if (unit === 'tonne-km' && qty < 0) {
    qty = find(/tonne|weight|load|\bkg\b/i); times = find(/\bkm\b|distance/i);
    if (times < 0) qty = -1;
  }
  if (qty < 0) qty = find(/qty|quantity|amount|output|units?\b/i);
  if (qty < 0 && COUNTED.includes(unit)) qty = COUNT_ROWS;
  return { date, qty, times };
}

export function fileTotal(head, rows, cols, unit, start, end) {
  const dates = cols.date >= 0 ? toDates(rows.map((r) => r[cols.date])) : null;
  const kg = (unit === 'tonne' || unit === 'tonne-km') && cols.qty !== COUNT_ROWS && /\bkg\b/i.test(head[cols.qty] ?? '');
  let total = 0, used = 0, outside = 0, skipped = 0;
  rows.forEach((r, i) => {
    if (dates) {
      if (!dates[i]) { skipped += 1; return; }
      if (dates[i] < start || dates[i] > end) { outside += 1; return; }
    }
    let v = cols.qty === COUNT_ROWS ? 1 : toNumber(r[cols.qty]);
    if (v != null && cols.times >= 0) { const t = toNumber(r[cols.times]); v = t == null ? null : v * t; }
    if (v == null) { skipped += 1; return; }
    total += kg ? v / 1000 : v; used += 1;
  });
  const note = [`${fmt(used)} rows added up`, kg ? 'kg converted to tonnes' : '', outside ? `${fmt(outside)} outside the year left out` : '',
    skipped ? `${fmt(skipped)} rows without a readable date or number skipped` : '', dates ? '' : 'no date column, so every row is counted'].filter(Boolean).join('; ');
  return { value: used ? +total.toFixed(6) : '', note };
}
