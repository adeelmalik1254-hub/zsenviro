// ZSEnviro: Climate-related disclosure narrative (IFRS S2 structure, also useful for Pakistan SECP): governance, strategy, risk management, metrics and targets
// The text is saved inside the client's existing 'questionnaire' setting (key ifrs), so no database change is needed.
import { S, h } from './core.js';
import { upgradeCard } from './plans.js';
import { regLevels } from './regulations.js';
import { sget, ssave } from './settings.js';
import { canManage, download, isMarket } from './util.js';
import { allActivities } from './data.js';
import { buildClimate, climateChart, climateCss, climateReportHtml, periodNarrative } from './climate-model.js';

export const F = [
  ['Governance', [['gov1', 'Board oversight', 'Which body or person oversees climate-related risks and opportunities? How often are they informed, and how are targets and performance reviewed?'],
    ['gov2', 'Management\'s role', 'Which managers are responsible, and how do they report to the board or owners?']]],
  ['Strategy', [['str1', 'Risks and opportunities', 'List the climate-related risks (physical: heat, floods, water stress; transition: carbon pricing, buyer requirements, new technology) and the opportunities you see.'],
    ['str2', 'Time horizons', 'Which are short, medium and long term for your business, and what dates do you use?'],
    ['str3', 'Effect on your business', 'How do they affect your business model, value chain, costs, revenue, investments and financing?'],
    ['str4', 'Resilience', 'How resilient is your strategy to different climate outcomes? Describe any scenario analysis, even a simple one.'],
    ['str5', 'Transition plan', 'What are you doing to cut emissions or adapt, and how will you pay for it?']]],
  ['Risk management', [['rm1', 'Process', 'How do you identify, assess, prioritise and monitor climate risks and opportunities?'],
    ['rm2', 'Integration', 'How does this fit into your overall risk management?']]],
  ['Metrics and targets', [['mt1', 'Targets', 'What emission or other climate targets have you set, for what period, and how do you track progress?'],
    ['mt2', 'Other metrics', 'Internal carbon price, climate-linked pay, money spent on climate, and any sector metrics.']]],
];
const ALL = F.flatMap(([, q]) => q);


export function viewClimate() {
  const org = S.orgs.find((o) => o.id === S.orgId), p = S.periods.find((x) => x.id === S.periodId);
  const lv = org && regLevels(org.industry, org.id);
  if (!lv || !p || (lv.issb === 'N' && lv.pksecp === 'N')) return null;
  if (S.plan && S.plan.limits?.allow_ifrs === false) return upgradeCard('The climate disclosure narrative', 'Pro');
  const orgId = org.id, edit = canManage(), data = sget(orgId, 'questionnaire', null);
  const saved = periodNarrative(data, p.id), target = sget(orgId, 'reduction_target', null);
  saved.answers ||= {}; saved.reviewed ||= {}; saved.sources ||= {};
  const args = { org, period: p, activities: S.activities, isMarket, target, intensity: sget(orgId, 'intensity', p.id) };
  let model = buildClimate(args);
  const save = () => ssave(orgId, 'questionnaire', null, data);
  const chart = h('div', {}), status = h('p', { role: 'status' }), note = h('p', { class: 'muted', role: 'status' });
  const fields = {};
  const hasText = (id) => !!saved.answers[id]?.trim();
  const canReview = (id) => hasText(id) && !/\[[^\]]+\]/.test(saved.answers[id]);
  const updateStatus = () => {
    const written = ALL.filter(([id]) => hasText(id)).length;
    const reviewed = ALL.filter(([id]) => saved.reviewed[id] && canReview(id)).length;
    status.textContent = written + ' of ' + ALL.length + ' sections drafted · ' + reviewed + ' marked reviewed';
    for (const [id] of ALL) {
      if (!fields[id]) continue;
      const f = fields[id];
      f.state.textContent = saved.reviewed[id] && canReview(id) ? 'Reviewed' : hasText(id) ? 'Draft · review required' : 'Not drafted';
      f.check.checked = !!saved.reviewed[id] && canReview(id);
      f.check.disabled = !edit || !canReview(id);
    }
  };
  const useSuggestion = (id) => {
    if (!edit || !model.suggestions[id]) return false;
    // Keep manually edited and reviewed text intact.
    if (hasText(id) && (saved.sources[id] !== 'generated' || saved.reviewed[id])) return false;
    saved.answers[id] = model.suggestions[id]; saved.sources[id] = 'generated'; saved.reviewed[id] = false;
    fields[id].input.value = saved.answers[id];
    return true;
  };
  const fill = () => {
    let count = 0;
    for (const [id] of ALL) if (useSuggestion(id)) count++;
    if (count) save();
    updateStatus();
    note.textContent = count + ' draft sections filled. Review and replace every bracketed prompt before marking a section reviewed.';
  };
  const generate = h('button', { class: 'primary', disabled: true, onclick: fill }, 'Generate / refresh unedited draft sections');
  const legacy = data.ifrs || {};
  const legacyCopy = () => {
    let count = 0;
    for (const [id] of ALL) if (!hasText(id) && typeof legacy[id] === 'string' && legacy[id].trim()) {
      saved.answers[id] = legacy[id]; saved.sources[id] = 'legacy'; saved.reviewed[id] = false;
      fields[id].input.value = legacy[id]; count++;
    }
    if (count) save();
    updateStatus(); note.textContent = count + ' previous shared sections copied into this period for review.';
  };
  const txt = () => {
    const lines = ['Climate-related disclosure draft: ' + org.name, 'Reporting period: ' + p.label,
      'Draft for review. This does not establish IFRS S2 or SECP compliance.', ''];
    for (const [group, qs] of F) {
      lines.push(group.toUpperCase(), '');
      for (const [id, name] of qs) lines.push(name + (saved.reviewed[id] && canReview(id) ? ' [reviewed]' : ' [review required]'),
        saved.answers[id]?.trim() || '(not completed)', '');
    }
    lines.push('RECORDED INVENTORY', ...model.lines, '', 'Check boundary, methods, materiality and all statements before publication.');
    download('climate_disclosure_' + org.name.replace(/\W+/g, '_') + '_' + p.label.replace(/\W+/g, '_') + '.txt', lines.join('\n'), 'text/plain');
  };
  const html = () => download('climate_disclosure_' + org.name.replace(/\W+/g, '_') + '_' + p.label.replace(/\W+/g, '_') + '.html',
    climateReportHtml(org, p, F, saved, model), 'text/html');
  const drawChart = () => { chart.innerHTML = climateChart(model.metrics); };
  drawChart();
  // Load only periods belonging to the selected organization.
  (async () => {
    const base = S.periods.find((x) => x.id === target.base);
    const earlier = S.periods.filter((x) => x.end_date < p.start_date).sort((a, b) => b.end_date.localeCompare(a.end_date));
    if (base) {
      const res = base.id === p.id ? { data: S.activities } : await allActivities(base.id);
      if (!res.error) { args.basePeriod = base; args.baseActivities = res.data; }
    }
    for (const prior of earlier) {
      const res = await allActivities(prior.id);
      if (res.error) break;
      if (res.data?.length) { args.previousPeriod = prior; args.previousActivities = res.data; break; }
    }
    model = buildClimate(args); drawChart();
    for (const [id] of ALL) if (fields[id]) fields[id].preview.textContent = model.suggestions[id] || 'No suggestion available.';
  })().catch(() => { note.textContent = 'Some historical data could not be loaded. Check comparisons and targets manually.'; })
    .finally(() => { generate.disabled = !edit; });
  const groups = F.map(([group, qs]) => h('details', { class: 'fold fold-3' },
    h('summary', {}, h('span', { class: 'fold-title' }, group)),
    h('div', { style: 'padding:8px 2px' }, ...qs.map(([id, name, help]) => {
      const state = h('small', { class: 'muted' });
      const input = h('textarea', { rows: 4, maxlength: 5000, disabled: !edit, oninput: (e) => {
        saved.answers[id] = e.target.value; saved.sources[id] = 'edited'; saved.reviewed[id] = false; save(); updateStatus();
      } }, saved.answers[id] || '');
      const preview = h('p', { style: 'white-space:pre-wrap' }, model.suggestions[id] || 'No suggestion available.');
      const check = h('input', { type: 'checkbox', style: 'width:auto', onchange: (e) => {
        if (!edit || !canReview(id)) return;
        saved.reviewed[id] = e.target.checked; save(); updateStatus();
      } });
      fields[id] = { input, state, preview, check };
      return h('div', { style: 'margin-bottom:14px' }, h('label', {}, h('strong', {}, name), ' · ', state),
        h('p', { class: 'muted', style: 'font-size:12px' }, help), input,
        h('details', {}, h('summary', {}, 'Suggested draft and evidence needed'), preview,
          edit ? h('button', { type: 'button', onclick: () => { if (useSuggestion(id)) { save(); updateStatus(); } else note.textContent = 'Existing edits or reviewed text were preserved.'; } }, 'Use suggestion if unedited') : null),
        h('label', { class: 'agree' }, check, 'I have checked this section and removed all placeholders'));
    }))));
  updateStatus();
  return h('div', { class: 'card' }, h('style', {}, climateCss), h('h2', {}, 'Climate-related disclosure narrative (IFRS S2 / SECP)'),
    h('p', {}, h('strong', {}, org.name + ' · ' + p.label), ' · ' + p.start_date + ' to ' + p.end_date),
    h('p', { class: 'muted' }, 'Drafts use the selected client and period. Governance, risks, scenarios and financial effects need confirmation. This tool does not establish compliance.'),
    chart, status, h('div', { class: 'row' },
      edit ? generate : null,
      edit && Object.values(legacy).some((v) => typeof v === 'string' && v.trim()) ? h('button', { onclick: legacyCopy }, 'Copy earlier shared text into empty sections') : null,
      h('button', { onclick: html }, 'Download printable report (HTML)'), h('button', { onclick: txt }, 'Download draft (TXT)')),
    note, ...groups);
}
