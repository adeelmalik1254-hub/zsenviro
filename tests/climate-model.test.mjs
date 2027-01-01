// Run with: node --experimental-default-type=module --test tests/climate-model.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClimate, climateMetrics, climateReportHtml, periodNarrative } from '../js/climate-model.js';
const acts = [
  { scope: 1, co2e_kg: 10000 }, { scope: 2, co2e_kg: 20000 },
  { scope: 2, co2e_kg: 12000, market: true }, { scope: 3, co2e_kg: 30000 },
];
const isMarket = (a) => !!a.market;
const org = { name: 'Example <company>' }, period = { label: 'FY2026', start_date: '2026-01-01', end_date: '2026-12-31' };
test('market scope 2 remains separate and missing scopes are distinguishable', () => {
  const m = climateMetrics(acts, isMarket);
  assert.deepEqual(m.values, [10, 20, 30]); assert.equal(m.total, 60); assert.equal(m.market, 12);
  assert.deepEqual(climateMetrics([], isMarket).present, [false, false, false]);
});
test('draft uses recorded baselines and does not invent governance', () => {
  const m = buildClimate({ org, period, activities: acts, isMarket, target: { scope: '12', pct: 20, year: 2030 },
    basePeriod: { label: 'FY2025' }, baseActivities: acts, previousPeriod: { label: 'FY2025' }, previousActivities: acts });
  assert.match(m.suggestions.mt1, /24 tCO2e target/);
  assert.match(m.suggestions.gov1, /\[Identify/);
  assert.equal(m.comparison.length, 3);
  const html = climateReportHtml(org, period, [['Governance', [['gov1', 'Board']]]], { answers: { gov1: '<draft>' } }, m);
  assert.match(html, /Example &lt;company&gt;/); assert.match(html, /&lt;draft&gt;/);
});
test('period drafts remain separate and missing baselines do not generate targets', () => {
  const data = { ifrs: { gov1: 'Legacy' } };
  periodNarrative(data, 'one').answers.gov1 = 'First';
  assert.equal(periodNarrative(data, 'two').answers.gov1, undefined);
  assert.equal(data.ifrs.gov1, 'Legacy');
  const m = buildClimate({ org, period, activities: [], target: { pct: 20, year: 2030 } });
  assert.equal(m.targetLines.length, 0); assert.equal(m.lines.length, 0);
});
