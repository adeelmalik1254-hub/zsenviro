// ZSEnviro: Climate-related disclosure narrative (IFRS S2 structure, also useful for Pakistan SECP): governance, strategy, risk management, metrics and targets
// The text is saved inside the client's existing 'questionnaire' setting (key ifrs), so no database change is needed.
import { S, fmt, h } from './core.js';
import { upgradeCard } from './plans.js';
import { regLevels } from './regulations.js';
import { sget, ssave } from './settings.js';
import { download } from './util.js';

const F = [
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
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || (lv.issb === 'N' && lv.pksecp === 'N')) return null;
  // shown unless the plan flag allow_ifrs is explicitly false (administrators always see it)
  if (S.plan && !S.isAdmin && S.plan.limits?.allow_ifrs === false) return upgradeCard('The climate disclosure narrative', 'Pro');
  const data = sget(S.orgId, 'questionnaire', null); data.ifrs = data.ifrs || {};
  const save = () => ssave(S.orgId, 'questionnaire', null, data), sum = h('p', { style: 'margin:0 0 6px' });
  const upd = () => sum.replaceChildren(h('strong', {}, `${ALL.filter(([id]) => (data.ifrs[id] || '').trim()).length} of ${ALL.length} sections written`), '. The greenhouse-gas figures are added from the inventory when you download the draft.');
  const dl = () => {
    const p = S.periods.find((x) => x.id === S.periodId), t = (f) => S.activities.filter(f).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
    const L = [`Climate-related disclosure draft: ${org.name}`, p ? `Reporting period: ${p.label} (GWP set ${p.gwp_version || 'not stated'})` : '', '',
      'Draft prepared with ZSEnviro. It is not a complete IFRS S2 report until the client reviews, completes and approves it.', ''];
    F.forEach(([grp, qs]) => { L.push(grp.toUpperCase(), ''); qs.forEach(([id, name]) => L.push(name, (data.ifrs[id] || '').trim() || '(not written yet)', '')); });
    if (p) {
      const cats = new Map(); S.activities.filter((a) => a.scope === 3).forEach((a) => { const k = a.scope3_category ? 'Category ' + a.scope3_category : 'Not categorised'; cats.set(k, (cats.get(k) || 0) + (+a.co2e_kg || 0) / 1000); });
      L.push('GREENHOUSE GAS EMISSIONS (from the ZSEnviro inventory)', '', `Scope 1: ${fmt(t((a) => a.scope === 1), 3)} tCO2e`, `Scope 2, location-based: ${fmt(t((a) => a.scope === 2 && !/market/i.test(String(a.scope2_method ?? ''))), 3)} tCO2e`,
        `Scope 2, market-based: ${fmt(t((a) => a.scope === 2 && /market/i.test(String(a.scope2_method ?? ''))), 3)} tCO2e`, `Scope 3: ${fmt(t((a) => a.scope === 3), 3)} tCO2e`, ...[...cats].map(([k, x]) => `  ${k}: ${fmt(x, 3)} tCO2e`), '');
    }
    download(`climate_disclosure_draft_${(org.name || 'client').replace(/\W+/g, '_')}.txt`, L.join('\n'), 'text/plain');
  };
  upd();
  return h('div', { class: 'card' }, h('h2', {}, 'Climate-related disclosure narrative (IFRS S2 / SECP)'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'The four-part structure of IFRS S2: governance, strategy, risk management, metrics and targets. Used by listed companies, banks and some buyers: check which version your regulator or buyer requires. The text is saved for this client and applies to every period, so update it each year. This is not legal advice.'),
    sum, ...F.map(([grp, qs]) => h('div', {}, h('h3', { style: 'margin:12px 0 6px;font-size:14px' }, grp),
      ...qs.map(([id, name, help]) => h('div', { style: 'margin-bottom:10px' }, h('label', {}, `${name}: ${help}`), h('textarea', { rows: 3, maxlength: 3000, oninput: (e) => { data.ifrs[id] = e.target.value; save(); upd(); } }, data.ifrs[id] || ''))))),
    h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'primary', onclick: dl }, 'Download draft (TXT)')));
}
