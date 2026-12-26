// ZSEnviro: Data quality checks on one period's entries (pure logic, no page or database code)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SPIKE = 3; // a month is unusual when it is over 3 times, or under a third of, the typical month

export const monthName = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

// months from the period start up to the period end, leaving out the month still in progress and later ones
function monthsDue(period, todayStr) {
  const out = [], now = todayStr.slice(0, 7), end = period.end_date.slice(0, 7);
  let y = +period.start_date.slice(0, 4), m = +period.start_date.slice(5, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > end || key >= now) return out;
    out.push(key);
    if (++m > 12) { m = 1; y++; }
  }
}

const median = (list) => {
  const s = [...list].sort((a, b) => a - b), i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
};

export function findIssues({ period, activities, factors, evidence, todayStr }) {
  if (!period) return [];
  const issues = [], due = monthsDue(period, todayStr), factor = new Map(factors.map((f) => [f.id, f]));
  // the market-based twin of a purchase is checked through its location-based record
  activities = activities.filter((a) => !(a.pair_id && /market/i.test(factor.get(a.factor_id)?.scope2_method ?? '')));
  const name = (id) => { const f = factor.get(id); return f ? `${f.activity_type.replaceAll('_', ' ')} (${f.unit})` : 'unknown source'; };
  const label = (a) => `${name(a.factor_id)}, ${a.activity_date || 'no date'}, ${+a.quantity} ${a.unit}`;

  const bySource = new Map();
  for (const a of activities) {
    if (!bySource.has(a.factor_id)) bySource.set(a.factor_id, []);
    bySource.get(a.factor_id).push(a);
  }

  // dates
  for (const a of activities) {
    if (!a.activity_date) issues.push({ type: 'date', text: `No date: ${label(a)}`, entryId: a.id });
    else if (a.activity_date < period.start_date || a.activity_date > period.end_date)
      issues.push({ type: 'date', text: `Date outside the period: ${label(a)}`, entryId: a.id });
  }

  // duplicates: same source, date and quantity
  const seen = new Set();
  for (const a of activities) {
    const key = [a.factor_id, a.activity_date, +a.quantity].join('|');
    if (seen.has(key)) issues.push({ type: 'duplicate', text: `Possible duplicate: ${label(a)}`, entryId: a.id });
    seen.add(key);
  }

  for (const [id, list] of bySource) {
    const inPeriod = list.filter((a) => a.activity_date && a.activity_date >= period.start_date && a.activity_date <= period.end_date);
    const totals = new Map();
    for (const a of inPeriod) { const m = a.activity_date.slice(0, 7); totals.set(m, (totals.get(m) || 0) + +a.quantity); }

    // missing months, for fuel and electricity only (Scope 1 and 2)
    const scope = factor.get(id)?.scope;
    if ((scope === 1 || scope === 2) && totals.size && due.length >= 3) {
      const missing = due.filter((m) => !totals.has(m));
      if (missing.length) issues.push({
        type: 'missing', factorId: id, scope, month: missing[0],
        text: `${name(id)}: no entry for ${missing.map(monthName).join(', ')}` + (totals.size === 1 ? '. Only one month is recorded; ignore this if it is an annual total.' : ''),
      });
    }

    // unusual months, once there are enough months to compare
    if (totals.size >= 4) {
      for (const [m, v] of totals) {
        const typical = median([...totals].filter(([k]) => k !== m).map(([, x]) => x));
        if (typical > 0 && (v > typical * SPIKE || v < typical / SPIKE)) issues.push({
          type: 'unusual', entryId: inPeriod.find((a) => a.activity_date.startsWith(m)).id,
          text: `${name(id)}: ${monthName(m)} is ${+v.toFixed(2)}, typical month is ${+typical.toFixed(2)}. Check the unit and quantity.`,
        });
      }
    }
  }

  // one entry that dwarfs the rest usually means a wrong unit or quantity (works with a single month of data)
  const counted = activities.filter((a) => !/market/i.test(factor.get(a.factor_id)?.scope2_method ?? ''));
  const total = counted.reduce((s, a) => s + (+a.co2e_kg || 0), 0);
  if (counted.length >= 3) for (const a of counted) {
    const share = (+a.co2e_kg || 0) / total;
    if (share > 0.75) issues.push({ type: 'unusual', entryId: a.id, text: `${label(a)} is ${Math.floor(share * 100)}% of all emissions in this period. Check the unit and quantity.` });
  }

  // evidence
  for (const a of activities)
    if (+a.quantity > 0 && !evidence?.get(String(a.id))?.length) issues.push({ type: 'evidence', text: `No evidence file: ${label(a)}`, entryId: a.id });

  return issues;
}
