// ZSEnviro: IFRS S2 / SECP climate disclosure narrative (module 5)
// Text sections for governance, strategy, risk management and metrics/targets, saved per client and period in the
// existing settings store (key 'ifrs_s2'). A drafting aid only: the judgements are management's, nothing is filed.
import { S, fmt, h } from './core.js';
import { regLevels } from './regulations.js';
import { render } from './render.js';
import { sget, ssave } from './settings.js';
import { download, isMarket } from './util.js';

export const IFRS_KEY = 'ifrs_s2';

// [pillar, [[field key, label, hint], ...]]
export const IFRS_SECTIONS = [
  ['Governance', [
    ['gov_board', 'Board or senior body overseeing climate-related risks and opportunities', 'Who oversees it, how often it is discussed, and how skills for the role are ensured.'],
    ['gov_mgmt', "Management's role", 'Which roles are responsible, how they report to the board, and how controls and procedures are used.'],
  ]],
  ['Strategy', [
    ['str_physical', 'Physical climate risks', 'For example heat, flooding and water stress at sites or in the supply chain; time horizons (short, medium, long term).'],
    ['str_transition', 'Transition risks', 'For example carbon pricing, buyer requirements, energy costs, technology and market shifts.'],
    ['str_opps', 'Climate-related opportunities', 'For example efficiency savings, renewable energy, lower-carbon products, access to buyers and finance.'],
    ['str_effects', 'Effects on business model, value chain and financial position', 'Describe current and expected effects, qualitatively where figures are not available.'],
    ['str_plan', 'Transition plan and climate resilience (scenario analysis)', 'Plans to reach targets, how resilience was assessed and which scenarios were considered.'],
  ]],
  ['Risk management', [
    ['rm_process', 'Process to identify, assess, prioritise and monitor climate risks and opportunities', 'Inputs used, how likelihood and size are judged, and how often the process is reviewed.'],
    ['rm_integration', 'Integration into overall risk management', 'How these risks fit into the existing enterprise risk process.'],
  ]],
  ['Metrics and targets', [
    ['mt_targets', 'Climate targets and progress', 'Targets set, base year, scope covered and progress made. The targets section of this app can be used as the source.'],
    ['mt_other', 'Other metrics: internal carbon price, remuneration link, capital deployed', 'Say "not applicable" where none is used.'],
  ]],
];
const ALL = IFRS_SECTIONS.flatMap(([, fs]) => fs);

export const ifrsData = (periodId = S.periodId) => sget(S.orgId, IFRS_KEY, periodId);
export function ifrsProgress() {
  const d = ifrsData();
  return { filled: ALL.filter(([k]) => String(d[k] || '').trim()).length, total: ALL.length };
}

const scopeTotals = () => {
  const t = (sc, mk) => S.activities.filter((a) => a.scope === sc && isMarket(a) === mk).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  return { s1: t(1, false), s2: t(2, false), s2m: t(2, true), s3: t(3, false), hasMkt: S.activities.some((a) => isMarket(a)), gwp: S.periods.find((p) => p.id === S.periodId)?.gwp_version || 'AR5' };
};

export function ifrsMarkdown(org, period) {
  const d = ifrsData(), m = scopeTotals(), e = (x) => fmt(x, 2);
  const out = [`# Climate-related disclosure draft: ${org.name}, ${period?.label || ''}`, '',
    '_Draft for management review. It is not an IFRS S2 or SECP filing, has not been assured, and must be checked against the current official texts before use._', '',
    '## Metrics from the inventory', '',
    `- Scope 1: ${e(m.s1)} tCO2e`, `- Scope 2 (location-based): ${e(m.s2)} tCO2e`, m.hasMkt ? `- Scope 2 (market-based): ${e(m.s2m)} tCO2e` : null,
    `- Scope 3: ${e(m.s3)} tCO2e`, `- GWP values: ${m.gwp}`, ''].filter((x) => x !== null);
  for (const [pillar, fs] of IFRS_SECTIONS) {
    out.push(`## ${pillar}`, '');
    for (const [k, label] of fs) out.push(`### ${label}`, '', String(d[k] || '').trim() || '_Not yet drafted._', '');
  }
  return out.join('\n');
}

export function viewIfrsNarrative() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || !S.periodId || !['issb', 'pksecp'].some((k) => lv[k] && lv[k] !== 'N')) return null;
  const period = S.periods.find((p) => p.id === S.periodId), d = ifrsData();
  let timer = null, dirty = false;
  const flush = () => { clearTimeout(timer); if (dirty) { dirty = false; ssave(S.orgId, IFRS_KEY, S.periodId, d); } };
  const queue = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 800); };
  const prog = h('span', { class: 'muted' }), upd = () => { const p = ifrsProgress(); prog.textContent = `${p.filled} of ${p.total} sections drafted`; };
  const m = scopeTotals();
  const others = S.periods.filter((p) => p.id !== S.periodId && Object.keys(ifrsData(p.id)).length);
  const field = ([k, label, hint]) => h('div', { style: 'margin-bottom:12px' }, h('label', {}, label),
    h('textarea', { rows: 4, placeholder: hint, oninput: (e) => { d[k] = e.target.value; queue(); upd(); }, onblur: flush }, d[k] || ''));
  const root = h('div', { class: 'card' },
    h('h2', {}, 'Climate disclosure narrative (IFRS S2 / SECP)'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'Text sections that sit beside the inventory figures in a climate-related disclosure. The app stores and organises your drafting; the judgements are management\'s and nothing is filed or assured. Check the current ISSB and SECP texts before use.'),
    h('p', { style: 'font-size:13px;margin:0 0 12px' }, h('strong', {}, 'Metrics taken from this period\'s inventory: '),
      `Scope 1 ${fmt(m.s1, 2)}; Scope 2 location-based ${fmt(m.s2, 2)}${m.hasMkt ? `, market-based ${fmt(m.s2m, 2)}` : ''}; Scope 3 ${fmt(m.s3, 2)} tCO2e; GWP ${m.gwp}.`),
    ...IFRS_SECTIONS.flatMap(([pillar, fs]) => [h('h3', { style: 'margin:14px 0 8px;font-size:14px' }, pillar), ...fs.map(field)]),
    h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { type: 'button', class: 'primary', onclick: () => { flush(); download(`climate_disclosure_draft_${(org.name || 'client').replace(/\W+/g, '_')}_${(period?.label || 'period').replace(/\W+/g, '_')}.md`, ifrsMarkdown(org, period), 'text/markdown'); } }, 'Download draft (Markdown)'),
      others.length ? h('div', {}, h('select', { id: 'ifrscopy' }, others.map((p) => h('option', { value: p.id }, 'Copy text from ' + p.label))),
        h('button', { type: 'button', onclick: () => { const src = ifrsData(document.getElementById('ifrscopy').value); ALL.forEach(([k]) => { if (!String(d[k] || '').trim() && src[k]) d[k] = src[k]; }); ssave(S.orgId, IFRS_KEY, S.periodId, d); render(); } }, 'Fill empty sections')) : null,
      prog));
  upd();
  return root;
}
