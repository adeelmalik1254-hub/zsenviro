// ZSEnviro: Buyer data packs. Emissions data and practices arranged in the order buyers usually ask (CDP-style and EcoVadis-style requests).
// These are not the platforms' own templates: CDP and EcoVadis are answered inside their portals. The packs help you copy the right figures across.
import { S, fmt, h } from './core.js';
import { upgradeCard } from './plans.js';
import { empGet, regLevels } from './regulations.js';
import { SECTOR } from './sectors.js';
import { sget } from './settings.js';
import { download, factorOf, isMarket, toCsv } from './util.js';

// same questions and ids as the supplier questionnaire card (kept in step by hand)
const Q = [['p1', 'Written supplier or business code of conduct'], ['p2', 'Written human-rights policy'], ['p3', 'Written environmental policy'],
  ['l1', 'No child labour, ages checked at hiring'], ['l2', 'No forced, bonded or prison labour'], ['l3', 'Legal minimum wage paid on time, written contracts'], ['l4', 'Working hours and overtime within legal limits'],
  ['l5', 'Right to join a union or worker representation'], ['l6', 'Policy against discrimination, harassment and abuse'], ['h1', 'Workplace risk assessments and accident records'], ['h2', 'Safety training and protective equipment'],
  ['e1', 'Greenhouse-gas emissions measured (Scope 1 and 2)'], ['e2', 'Waste, wastewater and chemicals managed to local law'], ['e3', 'Environmental permits held'],
  ['b1', 'Anti-bribery and anti-corruption policy'], ['b2', 'Convicted or fined for corruption or bribery in the last 5 years'], ['s1', 'Main subcontractors and suppliers known and told your standards'], ['s2', 'Complaints channel with no retaliation']];
const THEME = { p: 'General policies', l: 'Labour and human rights', h: 'Labour and human rights (health and safety)', e: 'Environment', b: 'Ethics', s: 'Sustainable procurement' };
const ANS = { yes: 'Yes', partly: 'Partly', no: 'No', na: 'Not applicable' };

export function viewBuyerPack() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || lv.buyer === 'N' || !S.periodId) return null;
  if (S.plan && !S.isAdmin && S.plan.limits?.allow_questionnaire === false) return upgradeCard('The buyer data packs', 'Pro');
  const p = S.periods.find((x) => x.id === S.periodId), acts = S.activities, real = acts.filter((a) => !isMarket(a));
  const tco2e = (f) => acts.filter(f).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000, r3 = (x) => +x.toFixed(3);
  const rec = (S.verifRecs || []).find((x) => x.period_id === S.periodId) || (S.verifRecs || []).find((x) => !x.period_id);
  const ver = rec ? `Statement recorded: ${rec.verifier_name} (${rec.standard}${rec.assurance_level ? ', ' + rec.assurance_level + ' assurance' : ''})${rec.verified_on ? ' ' + rec.verified_on : ''}` : 'Not verified';
  const name = (org.name || 'client').replace(/\W+/g, '_'), qd = sget(S.orgId, 'questionnaire', null), ans = qd.ans || {};
  const cdp = () => {
    const cats = new Map(), src = new Map(), srcs = new Set();
    acts.forEach((a) => { const t = (+a.co2e_kg || 0) / 1000, sc = isMarket(a) ? 'Scope 2 (market-based)' : 'Scope ' + a.scope, c = factorOf(a)?.category || 'Not stated';
      src.set(sc + '|' + c, (src.get(sc + '|' + c) || 0) + t); if (a.scope === 3) { const k = a.scope3_category ? 'Category ' + a.scope3_category : 'Not categorised'; cats.set(k, (cats.get(k) || 0) + t); }
      const f = factorOf(a); if (f) srcs.add(`${f.source || 'source not stated'}${f.published_year ? ' ' + f.published_year : ''}`); });
    const rated = acts.filter((a) => a.data_quality != null).length, ev = real.filter((a) => S.evidence?.get(String(a.id))?.length).length;
    download(`buyer_pack_cdp_style_${name}.csv`, toCsv([['Section', 'Item', 'Value', 'Unit'],
      ['Organisation', 'Name', org.name, ''], ['Organisation', 'Country', org.country_code || '', ''], ['Organisation', 'Sector', org.industry ? SECTOR(org.industry)[1] : '', ''], ['Organisation', 'Employees', empGet(org.id) || '', ''],
      ['Reporting', 'Period', `${p?.label ?? ''} (${p?.start_date ?? ''} to ${p?.end_date ?? ''})`, ''], ['Reporting', 'Period status', p?.status || '', ''], ['Reporting', 'GWP set (100-year)', p?.gwp_version || '', ''],
      ['Emissions', 'Scope 1', r3(tco2e((a) => a.scope === 1)), 'tCO2e'], ['Emissions', 'Scope 2, location-based', r3(tco2e((a) => a.scope === 2 && !isMarket(a))), 'tCO2e'], ['Emissions', 'Scope 2, market-based', r3(tco2e(isMarket)), 'tCO2e'],
      ['Emissions', 'Scope 3 total', r3(tco2e((a) => a.scope === 3)), 'tCO2e'], ...[...cats].map(([k, x]) => ['Emissions: Scope 3 by category', k, r3(x), 'tCO2e']),
      ...[...src].map(([k, x]) => ['Emissions by source', k.replace('|', ': '), r3(x), 'tCO2e']),
      ['Method', 'Emission factor sources', [...srcs].join('; '), ''], ['Method', 'Entries with data quality rated', `${rated} of ${acts.length}`, ''], ['Method', 'Entries with evidence files', `${ev} of ${real.length}`, ''],
      ['Verification', 'Third-party verification', ver, '']]), 'text/csv');
  };
  const eco = () => {
    const files = (id) => (ans[id]?.files || []).map((f) => f.name).join('; '), n = Q.filter(([id]) => ans[id]?.a).length, written = Object.values(qd.ifrs || {}).filter((v) => String(v).trim()).length;
    download(`buyer_pack_ecovadis_style_${name}.csv`, toCsv([['Theme', 'Practice', 'Answer', 'Evidence or note', 'Attached files'],
      ...Q.map(([id, q]) => [THEME[id[0]], q, ANS[ans[id]?.a] || 'Not answered', ans[id]?.n ?? '', files(id)]),
      ['Environment', 'Greenhouse-gas emissions, Scope 1 + 2 location-based (tCO2e)', r3(tco2e((a) => a.scope === 1) + tco2e((a) => a.scope === 2 && !isMarket(a))), '', ''],
      ['Environment', 'Climate disclosure narrative sections written', `${written} of 11`, '', ''], ['General', 'Third-party verification', ver, '', ''], ['General', 'Questions answered', `${n} of ${Q.length}`, '', '']]), 'text/csv');
  };
  return h('div', { class: 'card' }, h('h2', {}, 'Buyer data packs (CDP-style and EcoVadis-style requests)'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'CDP and EcoVadis are answered inside their own portals. These packs arrange your data in the order buyers usually ask, so you can copy figures across. They are not the platforms\' own templates. Prepared from this period\'s inventory, your verification record, and the questionnaire answers.'),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: cdp }, 'Download emissions pack (CDP-style, CSV)'), h('button', { class: 'primary', onclick: eco }, 'Download practices pack (EcoVadis-style, CSV)')));
}
