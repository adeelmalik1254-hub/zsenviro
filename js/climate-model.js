// Climate disclosure calculations and draft suggestions. No narrative is approved automatically.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n, d = 2) => Number(n).toLocaleString('en', { maximumFractionDigits: d });
const positive = (v) => v != null && String(v).trim() !== '' && Number.isFinite(+v) && +v > 0;
const scopeLabels = ['Scope 1', 'Scope 2 (location-based)', 'Scope 3'];

export function climateMetrics(activities = [], isMarket = () => false) {
  const values = [0, 0, 0], present = [false, false, false];
  let market = 0, hasMarket = false;
  for (const a of activities) {
    if (a.co2e_kg == null || a.co2e_kg === '' || !Number.isFinite(+a.co2e_kg)) continue;
    if (isMarket(a)) { market += +a.co2e_kg / 1000; hasMarket = true; continue; }
    if ([1, 2, 3].includes(a.scope)) { values[a.scope - 1] += +a.co2e_kg / 1000; present[a.scope - 1] = true; }
  }
  return { values, present, market, hasMarket, total: values.reduce((n, v) => n + v, 0) };
}

export function periodNarrative(data, periodId) {
  data.ifrsPeriods ||= {};
  return (data.ifrsPeriods[periodId] ||= { answers: {}, reviewed: {}, sources: {} });
}

export function buildClimate({ org, period, activities = [], isMarket, target = {}, basePeriod = null,
  baseActivities = null, previousPeriod = null, previousActivities = null, intensity = {} }) {
  const m = climateMetrics(activities, isMarket), base = baseActivities && climateMetrics(baseActivities, isMarket);
  const previous = previousActivities && climateMetrics(previousActivities, isMarket);
  const lines = m.values.flatMap((v, i) => m.present[i] ? [scopeLabels[i] + ': ' + fmt(v, 3) + ' tCO2e'] : []);
  if (m.hasMarket) lines.push('Scope 2 (market-based, alternative): ' + fmt(m.market, 3) + ' tCO2e');
  const comparison = previous && previousPeriod ? m.values.flatMap((v, i) => {
    if (!m.present[i] || !previous.present[i] || previous.values[i] <= 0) return [];
    const change = (v - previous.values[i]) / previous.values[i] * 100;
    return [scopeLabels[i] + ' changed ' + (change > 0 ? '+' : '') + fmt(change, 1) + '% from ' + previousPeriod.label + '.'];
  }) : [];
  const targetLines = [];
  if (base && basePeriod && positive(target.year) && positive(target.pct) && +target.pct <= 100) {
    const bound = ['12', '123', 'split'].includes(target.scope) ? target.scope : '12';
    const sets = bound === '123' ? [[0, 1, 2]] : bound === 'split' ? [[0, 1], [2]] : [[0, 1]];
    for (let i = 0; i < sets.length; i++) {
      const ids = sets[i], pct = +(i ? target.pct3 : target.pct);
      if (!(pct > 0 && pct <= 100) || !ids.every((k) => base.present[k])) continue;
      const label = ids.map((k) => 'Scope ' + (k + 1)).join(' + ');
      const baseline = ids.reduce((n, k) => n + base.values[k], 0);
      targetLines.push(label + ' reduction target: ' + fmt(pct, 1) + '% by ' + target.year + ' from ' + basePeriod.label +
        ' (' + fmt(baseline, 3) + ' tCO2e baseline; ' + fmt(baseline * (1 - pct / 100), 3) + ' tCO2e target).' +
        (baseline > 0 && ids.every((k) => m.present[k]) ? ' Recorded current emissions: ' + fmt(ids.reduce((n, k) => n + m.values[k], 0), 3) +
          ' tCO2e (' + fmt((ids.reduce((n, k) => n + m.values[k], 0) - baseline) / baseline * 100, 1) + '% change from baseline).' : ''));
    }
  }
  const metrics = lines.length ? 'The recorded inventory for ' + period.label + ' contains the following emissions. ' + lines.join('; ') + '. ' +
    'Confirm the organizational boundary, calculation methods and completeness before publication.' : '';
  const extra = [];
  if (positive(intensity.output) && intensity.unit && m.present[0] && m.present[1])
    extra.push('Scope 1 + 2 intensity: ' + fmt((m.values[0] + m.values[1]) / +intensity.output, 4) + ' tCO2e per ' + intensity.unit + '.');
  if (positive(intensity.revenue) && m.present[0] && m.present[1])
    extra.push('Scope 1 + 2 intensity: ' + fmt((m.values[0] + m.values[1]) / +intensity.revenue, 3) + ' tCO2e per million in the reporting currency. [Confirm currency.]');
  const suggestions = {
    gov1: '[Identify the board, committee or individual responsible for oversight.] [Describe reporting frequency, information received and how performance is reviewed.]',
    gov2: '[Identify responsible managers.] [Describe their responsibilities, reporting lines and controls.]',
    str1: '[Confirm material physical and transition risks and opportunities.] ' +
      (m.present[1] ? 'Purchased energy is recorded in the inventory. Assess exposure to energy prices and electricity decarbonisation. ' : '') +
      '[Describe actual exposures, affected locations and opportunities.]',
    str2: '[Define short-, medium- and long-term horizons and explain how they align with business planning.]',
    str3: '[Describe actual and anticipated effects on operations, value chain, costs, revenue, investment and financing.]',
    str4: '[Describe the climate scenarios assessed, assumptions, time horizons and implications for resilience.] [If no analysis is available, explain the gap.]',
    str5: targetLines.length ? targetLines.join(' ') + ' [Confirm transition actions, funding, owners and milestones.]' :
      '[Describe approved transition actions, funding, owners and milestones, or explain if no transition plan exists.]',
    rm1: '[Describe how climate risks and opportunities are identified, assessed, prioritised and monitored, including data sources and review frequency.]',
    rm2: '[Explain how climate risk processes connect to enterprise risk management and decision-making.]',
    mt1: targetLines.length ? targetLines.join(' ') + ' [Confirm target ownership, scope, methodology and tracking.]' :
      '[Confirm whether climate targets exist. If set, record the baseline, scope, target year, percentage and progress.]',
    mt2: [metrics, ...extra, ...comparison, '[Confirm other material metrics, internal carbon prices, remuneration and climate expenditure where applicable.]'].filter(Boolean).join(' '),
  };
  return { metrics: m, suggestions, lines, comparison, targetLines };
}

export const climateCss = `
.climate-visual{font:14px/1.5 system-ui,sans-serif;color:#20342b}
.climate-visual .cv-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:10px;margin:10px 0}
.climate-visual .cv-card{border:1px solid #d3e1d8;border-top:4px solid #187b59;border-radius:8px;padding:12px;background:#f7faf8;break-inside:avoid}
.climate-visual .cv-card b,.climate-visual .cv-card span{display:block}.climate-visual .cv-card b{font-size:20px}
.climate-visual .cv-track{height:10px;border-radius:5px;background:#e1e9e4;overflow:hidden;margin:5px 0 12px}
.climate-visual .cv-track i{display:block;height:100%;background:#187b59;border-radius:5px}
.climate-visual .cv-note{font-size:12px;color:#52665c}
@media print{.climate-visual *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

export function climateChart(m) {
  const rows = m.values.flatMap((v, i) => m.present[i] ? [[scopeLabels[i], v]] : []);
  const max = Math.max(0, ...rows.map((r) => r[1])) || 1;
  return '<div class="climate-visual"><div class="cv-grid">' +
    rows.map(([label, v]) => '<div class="cv-card"><span>' + esc(label) + '</span><b>' + fmt(v, 3) + ' tCO2e</b></div>').join('') +
    (m.hasMarket ? '<div class="cv-card"><span>Scope 2 (market-based)</span><b>' + fmt(m.market, 3) + ' tCO2e</b></div>' : '') +
    '</div>' + (rows.length ? '<div class="cv-card"><b>Recorded emissions by scope</b>' +
      rows.map(([label, v]) => '<div>' + esc(label) + ' · ' + fmt(v, 3) + ' tCO2e</div><div class="cv-track"><i style="width:' +
        Math.max(0, v / max * 100).toFixed(2) + '%"></i></div>').join('') + '</div>' :
      '<p>No emissions entries are available for this period.</p>') +
    '<p class="cv-note">Source: selected client and reporting period. Market-based Scope 2 is an alternative figure and is excluded from the location-based total.</p></div>';
}

export function climateReportHtml(org, period, groups, saved, model, css = climateCss) {
  const count = groups.flatMap(([, qs]) => qs).filter(([id]) => saved.reviewed?.[id] && saved.answers?.[id]?.trim()).length;
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Climate disclosure draft</title><style>' +
    'body{font:14px/1.55 system-ui,sans-serif;color:#20342b;max-width:960px;margin:28px auto;padding:0 18px}h1,h2{color:#187b59}h2{border-bottom:1px solid #d3e1d8;break-after:avoid}p{white-space:pre-wrap;overflow-wrap:anywhere}.note{background:#fff3d6;padding:10px}section{break-inside:avoid}@media print{button{display:none}body{margin:0;max-width:none}}' + css +
    '</style></head><body><div>ZSEnviro · Climate-related disclosure draft</div><h1>' + esc(org.name) + '</h1><p>' +
    esc(period.label) + ' · ' + esc(period.start_date) + ' to ' + esc(period.end_date) + '</p><p class="note">Draft for review. ' +
    count + ' sections marked reviewed. This draft does not establish IFRS S2 or SECP compliance.</p><button onclick="window.print()">Print / Save as PDF</button>' +
    '<h2>Emissions overview</h2>' + climateChart(model.metrics) +
    groups.map(([group, qs]) => '<h2>' + esc(group) + '</h2>' + qs.map(([id, name]) =>
      '<section><h3>' + esc(name) + '</h3><small>' + (saved.reviewed?.[id] ? 'Marked reviewed' : 'Review required') +
      '</small><p>' + esc(saved.answers?.[id]?.trim() || 'Not completed') + '</p></section>').join('')).join('') +
    '<h2>Source and limitations</h2><p>Emissions are calculated from the selected inventory. Targets and intensity use saved client settings where available. Confirm boundaries, materiality, financial effects, scenarios and all statements with the reporting entity.</p></body></html>';
}
