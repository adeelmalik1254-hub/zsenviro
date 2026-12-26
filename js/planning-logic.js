// ZSEnviro: boundary and target calculations (pure logic, no page or database code)
export const SOURCE_KINDS = [['electricity', 'Electricity'], ['fuel', 'Fuel burning (boiler, generator)'], ['vehicles', 'Vehicles'],
  ['refrigerants', 'Refrigerants / cooling'], ['heat', 'Purchased steam or heat']];

// which activity categories show that a source has been recorded
const PROOF = { electricity: ['purchased_electricity'], heat: ['purchased_heat'], refrigerants: ['fugitive_emissions'],
  fuel: ['stationary_combustion', 'fuel_combustion'], vehicles: ['mobile_combustion', 'fuel_combustion'] };
const kindName = (k) => (SOURCE_KINDS.find((x) => x[0] === k)?.[1] ?? k).toLowerCase();

export function completeness(items, categories) {
  const has = new Set(categories), out = [], covered = new Set();
  for (const it of items) {
    if (it.excluded) { if (!it.reason?.trim()) out.push(`${it.name || 'Unnamed item'} is excluded without a reason.`); continue; }
    for (const k of it.kinds ?? []) {
      PROOF[k]?.forEach((c) => covered.add(c));
      if (!PROOF[k]?.some((c) => has.has(c))) out.push(`${it.name || 'Unnamed item'}: ${kindName(k)} is listed, but this period has no matching entry.`);
    }
  }
  if (items.length) for (const [k, cats] of Object.entries(PROOF))
    if (cats.some((c) => has.has(c) && !covered.has(c))) out.push(`There are entries for ${kindName(k)}, but no included site or source in the register covers it.`);
  return [...new Set(out)];
}

export function draftBoundary({ company, approach, items, categories }) {
  const words = (c) => c.replaceAll('_', ' ');
  const list = (excluded) => items.filter((i) => !!i.excluded === excluded && i.name?.trim());
  const lines = [`${company} reports its greenhouse gas emissions using the ${approach ? approach.toLowerCase() : '[choose a consolidation approach]'} approach.`];
  if (list(false).length) lines.push(`Included: ${list(false).map((i) => i.name + ((i.kinds ?? []).length ? ` (${i.kinds.map(kindName).join(', ')})` : '')).join('; ')}.`);
  else lines.push('Included sites and vehicles: [list them].');
  if (categories.length) lines.push(`Emission sources recorded this period: ${[...new Set(categories)].map(words).sort().join(', ')}.`);
  lines.push(list(true).length ? `Excluded: ${list(true).map((i) => `${i.name} (${i.reason?.trim() || '[give the reason]'})`).join('; ')}.` : 'Exclusions: [none, or list each with its reason].');
  return lines.join('\n');
}

export const readyPolicy = (threshold) => `Base-year emissions are recalculated when acquisitions, disposals, outsourcing or insourcing, changes in calculation method or emission factors, or significant errors change base-year emissions by ${threshold || 5}% or more, individually or combined. Organic growth or decline does not trigger recalculation. Each recalculation is recorded with its date and reason.`;

export function recalcCheck(before, after, threshold) {
  if (!(before > 0)) return null;
  const pct = ((after - before) / before) * 100;
  return { pct, exceeds: threshold > 0 && Math.abs(pct) >= threshold };
}

// indicative SBTi floor: linear cut per year from the base year (Corporate Net-Zero Standard V1.3.1)
export const SBTI_RATE = { s12: 4.2, s3: 2.5 };
export const sbtiMinimum = (baseYear, targetYear, rate) => Math.min(100, Math.max(0, targetYear - baseYear) * rate);

// straight line from the base figure down to the target
export function pathPoints(base, baseYear, targetYear, pct) {
  const out = [];
  for (let y = baseYear; y <= targetYear && out.length < 60; y++)
    out.push({ year: y, value: base * (1 - (pct / 100) * (targetYear > baseYear ? (y - baseYear) / (targetYear - baseYear) : 1)) });
  return out;
}

export function actionSummary(actions, scope, needed) {
  const planned = actions.filter((a) => a.scope === scope && a.status !== 'dropped').reduce((n, a) => n + Math.max(0, Number(a.saving) || 0), 0);
  return { planned, needed, share: needed > 0 ? (planned / needed) * 100 : null };
}

export const SCOPE3_CATEGORIES = ['Purchased goods and services', 'Capital goods', 'Fuel and energy related activities', 'Upstream transport and distribution',
  'Waste generated in operations', 'Business travel', 'Employee commuting', 'Upstream leased assets', 'Downstream transport and distribution',
  'Processing of sold products', 'Use of sold products', 'End-of-life treatment of sold products', 'Downstream leased assets', 'Franchises', 'Investments'];

export const SUGGESTIONS = {
  purchased_electricity: 'Cut electricity use (LED lighting, efficient motors, controls) and consider rooftop solar or a renewable contract',
  purchased_heat: 'Recover waste heat, insulate steam lines and fix steam trap leaks',
  stationary_combustion: 'Tune and maintain boilers and generators, and consider electric or lower-carbon fuel options',
  fuel_combustion: 'Cut fuel use through route planning, idling rules and maintenance',
  mobile_combustion: 'Plan routes, reduce idling and replace the oldest vehicles with hybrid or electric ones',
  fugitive_emissions: 'Run leak checks on cooling equipment and move to lower-GWP refrigerants at replacement',
  purchased_goods_and_services: 'Ask the largest suppliers for their emissions data and prefer lower-carbon materials',
  capital_goods: 'Extend equipment life and include emissions in purchasing decisions',
  downstream_transport: 'Consolidate loads and shift freight to rail or sea where possible',
  upstream_transport: 'Consolidate loads and shift freight to rail or sea where possible',
  business_travel: 'Replace short trips with video calls and set a travel policy',
  employee_commuting: 'Offer shared transport or remote work days',
  waste_generated: 'Reduce waste at source and send less to landfill',
  end_of_life: 'Design products and packaging that can be reused or recycled',
};
