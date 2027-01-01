// ZSEnviro: visual summaries for the voluntary sustainability report.
// All quantities are derived from the current period or explicitly supplied prior period.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n, d = 2) => Number(n).toLocaleString('en', { maximumFractionDigits: d });
const number = (v) => v == null || String(v).trim() === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v);
const colors = ['#187b59', '#356cb0', '#bd781c', '#7756a1'];
const card = (title, body, note = '') => '<section class="vs-chart"><h3>' + esc(title) + '</h3>' + body + (note ? '<p class="vs-note">' + esc(note) + '</p>' : '') + '</section>';

function bars(rows, unit) {
  const max = Math.max(0, ...rows.map((r) => r[1])) || 1;
  return '<div class="vs-bars">' + rows.map(([label, value, color], i) =>
    '<div class="vs-bar-row"><div class="vs-bar-label"><span>' + esc(label) + '</span><b>' + fmt(value) + ' ' + esc(unit) +
    '</b></div><div class="vs-track"><span style="width:' + (value / max * 100).toFixed(3) + '%;background:' + (color || colors[i % colors.length]) + '"></span></div></div>').join('') + '</div>';
}

function donut(rows) {
  const total = rows.reduce((sum, r) => sum + r[1], 0);
  if (!total) return bars(rows, 'tCO2e');
  const circumference = 2 * Math.PI * 43;
  let offset = 0;
  const arcs = rows.map(([, value], i) => {
    const length = value / total * circumference;
    const arc = '<circle cx="55" cy="55" r="43" fill="none" stroke="' + colors[i] + '" stroke-width="19" stroke-dasharray="' + length + ' ' + (circumference - length) + '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 55 55)"/>';
    offset += length;
    return arc;
  }).join('');
  return '<div class="vs-donut"><svg viewBox="0 0 110 110" role="img" aria-label="Emissions share by recorded scope"><circle cx="55" cy="55" r="43" fill="none" stroke="#e4ebe7" stroke-width="19"/>' + arcs + '</svg><div class="vs-legend">' +
    rows.map(([label, value], i) => '<div><i style="background:' + colors[i] + '"></i><span>' + esc(label) + '</span><b>' + fmt(value) + ' · ' + fmt(value / total * 100, 1) + '%</b></div>').join('') + '</div></div>';
}

// scopes lists only scopes with location-based inventory entries. Market-based
// Scope 2 is shown separately and never added to the location-based total.
export function sustainabilityVisuals(x, r, previous = null) {
  const val = (key) => number(r.val(key));
  const scopes = [1, 2, 3].filter((s) => (x.scopes || []).includes(s));
  const amounts = { 1: x.c.s1, 2: x.c.s2l, 3: x.c.s3 };
  const scopeRows = scopes.map((s) => ['Scope ' + s + (s === 2 ? ' (location)' : ''), amounts[s]]);
  const total = scopeRows.reduce((sum, row) => sum + row[1], 0);
  const energy = val('energy'), renewable = val('renewable'), waste = val('waste');
  const water = val('water'), consumed = val('consumed'), stress = val('stress');
  const turnover = val('turnover');
  const kpis = [];
  if (scopes.length) kpis.push(['Recorded emissions', fmt(total) + ' tCO2e']);
  if (energy !== null) kpis.push(['Energy', fmt(energy) + ' MWh']);
  if (water !== null) kpis.push(['Water withdrawal', fmt(water) + ' m³']);
  if (waste !== null) kpis.push(['Waste', fmt(waste) + ' t']);
  const figures = [], insights = [];
  if (scopeRows.length) {
    figures.push(card('Emissions by scope · tCO2e', donut(scopeRows), 'Only scopes with inventory entries are included. Scope 2 uses location-based figures.'));
    const largest = [...scopeRows].sort((a, b) => b[1] - a[1])[0];
    if (total > 0) insights.push(largest[0] + ' is the largest recorded source at ' + fmt(largest[1] / total * 100, 1) + '% of recorded emissions.');
  }
  if (x.c.cats?.length) figures.push(card('Scope 3 categories · tCO2e', bars([...x.c.cats].sort((a, b) => b[1] - a[1]).slice(0, 8), 'tCO2e'), 'Up to eight largest recorded categories.'));
  if (energy !== null && renewable !== null && renewable <= energy) {
    figures.push(card('Energy composition · MWh', bars([['Renewable', renewable], ['Other energy', energy - renewable]], 'MWh')));
    if (energy > 0) insights.push('Renewable energy represents ' + fmt(renewable / energy * 100, 1) + '% of reported energy.');
  }
  if (waste !== null) {
    const hazard = val('hazard'), recycled = val('recycled');
    const rows = [['Total waste', waste]];
    if (hazard !== null && hazard <= waste) rows.push(['Hazardous waste', hazard]);
    if (recycled !== null && recycled <= 100) rows.push(['Recycled or reused', waste * recycled / 100]);
    figures.push(card('Waste indicators · tonnes', bars(rows, 't'), 'Hazardous and recycled quantities can overlap.'));
  }
  if (water !== null) {
    const rows = [['Withdrawal', water]];
    if (r.val('waterproc') === 'Yes' && consumed !== null) rows.push(['Consumption', consumed]);
    if (stress !== null) rows.push(['Consumption in water-stress areas', stress]);
    figures.push(card('Water indicators · m³', bars(rows, 'm³')));
  }
  const workforce = [['Permanent', val('perm')], ['Temporary', val('temp')]].filter((row) => row[1] !== null);
  if (workforce.length) figures.push(card('Workforce by contract', bars(workforce, 'employees')));
  if (scopes.includes(1) && scopes.includes(2) && turnover > 0) {
    insights.push('Scope 1 and location-based Scope 2 intensity is ' + fmt((x.c.s1 + x.c.s2l) / (turnover / 1e6)) + ' tCO2e per EUR million of turnover.');
  }
  if (previous?.scopes?.length) {
    const common = scopes.filter((s) => previous.scopes.includes(s));
    if (common.length) {
      const prior = { 1: previous.s1, 2: previous.s2l, 3: previous.s3 };
      const rows = common.flatMap((s) => [[previous.label + ' · Scope ' + s, prior[s], '#81928a'], ['Current · Scope ' + s, amounts[s], colors[s - 1]]]);
      figures.push(card('Period comparison · tCO2e', bars(rows, 'tCO2e'), 'Common recorded scopes only. Check period length and inventory coverage before comparing.'));
    }
  }
  const missing = r.sections.filter((s) => s.status === 'Missing');
  const checks = r.sections.filter((s) => s.checks > 0);
  const actions = [];
  if (missing.length) actions.push('Complete missing disclosures: ' + missing.map((s) => s.code).join(', ') + '.');
  if (checks.length) actions.push('Review flagged values in ' + checks.map((s) => s.code).join(', ') + '.');
  if (x.e.unconverted) actions.push(x.e.unconverted + ' energy entries could not be converted. Supply the full energy total or review the entries.');
  if (!scopes.includes(1) || !scopes.includes(2)) actions.push('Confirm whether unrecorded Scope 1 or location-based Scope 2 emissions are zero or missing.');
  if (energy !== null && renewable !== null && renewable > energy) actions.push('Renewable energy exceeds total energy.');
  if (waste !== null && val('hazard') !== null && val('hazard') > waste) actions.push('Hazardous waste exceeds total waste.');
  const summary = '<div class="vs-kpis">' + kpis.map(([label, value]) => '<div><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>').join('') + '</div>';
  const list = (title, items) => items.length ? '<div class="vs-list"><h3>' + esc(title) + '</h3><ul>' + items.map((v) => '<li>' + esc(v) + '</li>').join('') + '</ul></div>' : '';
  return '<div class="vs-analytics">' + summary + '<div class="vs-grid">' + figures.join('') + '</div>' +
    list('Key observations', insights) + list('Review before publishing', actions) + '</div>';
}

export const visualCss = `
.vs-analytics{color:#1c2a24;font:14px/1.5 system-ui,sans-serif}
.vs-kpis,.vs-grid{display:grid;gap:12px;margin:14px 0}
.vs-kpis{grid-template-columns:repeat(auto-fit,minmax(135px,1fr))}
.vs-kpis>div,.vs-chart,.vs-list{border:1px solid #d5e2db;background:#fff;border-radius:10px;padding:14px;break-inside:avoid}
.vs-kpis>div{border-top:4px solid #187b59}
.vs-kpis span,.vs-kpis b{display:block}.vs-kpis span,.vs-note{color:#52665c;font-size:12px}.vs-kpis b{font-size:19px}
.vs-grid{grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr))}
.vs-analytics h3{font-size:15px;margin:0 0 10px;color:#185e45}
.vs-donut{display:flex;align-items:center;gap:12px}.vs-donut svg{width:32%;max-width:140px;flex-shrink:0}
.vs-legend{flex:1;min-width:0}.vs-legend>div{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;margin:4px 0}
.vs-legend i{width:10px;height:10px;border-radius:2px}.vs-legend b{margin-left:auto}
.vs-bar-row{margin:10px 0}.vs-bar-label{display:flex;justify-content:space-between;gap:8px;font-size:12px}
.vs-track{height:9px;background:#e4ebe7;border-radius:5px;overflow:hidden}.vs-track span{height:100%;display:block;border-radius:5px}
.vs-list{margin:10px 0}.vs-list ul{margin:0;padding-left:20px}.vs-note{margin:8px 0 0}
@media print{.vs-analytics *{-webkit-print-color-adjust:exact;print-color-adjust:exact}.vs-grid{grid-template-columns:1fr 1fr}}
`;
