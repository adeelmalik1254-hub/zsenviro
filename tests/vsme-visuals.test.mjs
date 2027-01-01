// Run with: node --experimental-default-type=module --test tests/vsme-visuals.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../js/vsme-data.js';
import { sustainabilityVisuals } from '../js/vsme-visuals.js';

const context = () => ({
  c: { s1: 10, s2l: 20, s2m: 12, s3: 70, cats: [['Cat. 1', 70]] },
  scopes: [1, 2, 3], e: { total: 1000, unconverted: 0, skipped: [], biofuel: 0, renewableElec: 0 },
  w: { total: 10, share: 30 }, emp: 20, country: 'Germany', name: 'Example',
  sector: 'aluminium', ans: {}, results: [], pollrows: [], sites: '', target: false, hasData: true,
});

test('visuals show recorded scopes, comparable periods and calculated intensity', () => {
  const x = context(), r = evaluate(x, { turnover: '1000000', water: '100', waste: '10' });
  const html = sustainabilityVisuals(x, r, { label: 'FY <2025>', s1: 12, s2l: 25, s3: 60, scopes: [1, 2] });
  assert.match(html, /Period comparison/);
  assert.match(html, /FY &lt;2025&gt;/);
  assert.match(html, /per EUR million/);
  assert.match(html, /Water indicators/);
  assert.match(html, /Waste indicators/);
});

test('missing scopes remain blank and are not plotted as zero', () => {
  const x = { ...context(), scopes: [], hasData: false, c: { s1: 0, s2l: 0, s2m: 0, s3: 0, cats: [] } };
  const r = evaluate(x, {});
  assert.equal(r.val('s1'), '');
  assert.equal(r.val('s2'), '');
  assert.doesNotMatch(sustainabilityVisuals(x, r), /Emissions by scope/);
});

test('inconsistent values and unsupported comprehensive export are flagged', () => {
  const r = evaluate(context(), {
    option: 'Option B: Basic and Comprehensive', water: '100', waterproc: 'Yes',
    consumed: '120', stress: '130', waste: '10', hazard: '12', energy: '1', renewable: '2',
  });
  for (const code of ['B1', 'B3', 'B6', 'B7']) {
    assert.ok(r.sections.find((s) => s.code === code).checks > 0, code);
  }
});

test('zero remains a valid value and missing data remains absent', () => {
  const x = { ...context(), scopes: [1], c: { s1: 0, s2l: 0, s2m: 0, s3: 0, cats: [] } };
  const r = evaluate(x, { water: '0', waste: '' });
  assert.equal(r.val('s1'), 0);
  assert.equal(r.val('s2'), '');
  assert.match(sustainabilityVisuals(x, r), /Water indicators/);
  assert.doesNotMatch(sustainabilityVisuals(x, r), /Waste indicators/);
});
