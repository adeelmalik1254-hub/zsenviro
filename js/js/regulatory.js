// ZSEnviro: Regulatory checklist screen
import { cbCalc, cbLoad } from './cbam.js';
import { S, h } from './core.js';
import { energyItem } from './energy.js';
import { ifrsProgress } from './ifrs-narrative.js';
import { HOME_NOTES, HOME_REGS, LEVEL, MARKETS, REGS, baseSet, bndGet, coGet, empGet, listedGet, mkGet, mkSave, regLevels, sizeNotes } from './regulations.js';
import { render } from './render.js';
import { csdddProgress } from './supplier-questionnaire.js';
import { regNote } from './report.js';
import { SECTOR } from './sectors.js';
import { ssave } from './settings.js';
import { factorOf, isMarket } from './util.js';

// Checklist items. kind: 'auto' = worked out from the period data, 'manual' = the app does not capture it yet
export function regChecklist(key, p, acts, isMkt) {
  const lv = regLevels(key, S.orgId); if (!lv) return [];
  const real = acts.filter((a) => !isMkt(a));
  const n = (sc) => real.filter((a) => a.scope === sc).length;
  const rated = acts.filter((a) => a.data_quality != null).length;
  const auto = (label, ok, note) => ({ label, kind: 'auto', ok, note });
  const manual = (label, note) => ({ label, kind: 'manual', ok: null, note });
  const out = [];
  const core = [
    auto('Scope 1 entries recorded', n(1) > 0),
    auto('Scope 2 (location-based) entries recorded', n(2) > 0),
    auto('Scope 2 market-based figure recorded', acts.some((a) => isMkt(a)), 'Needed where a buyer asks for market-based Scope 2.'),
    auto('Emission factor source stated for every entry', acts.length > 0 && acts.every((a) => a.factor_id), ''),
    auto('Data quality rated on all entries', acts.length > 0 && rated === acts.length, `${rated} of ${acts.length} rated.`),
    auto('GWP set stated (' + (p?.gwp_version || 'AR5') + ')', !!p, ''),
    auto('Period locked (figures final)', p?.status === 'locked', ''),
    auto('Organizational boundary stated (consolidation approach)', !!bndGet(S.orgId), 'Set in "Inventory boundary and base year" below; GHG Protocol and ISO 14064-1 require it.'),
    auto('Base year and recalculation policy stated', baseSet(S.orgId), 'Base year and a significance threshold for recalculation.'),
    auto('GWP set is AR6 (latest IPCC values)', p?.gwp_version === 'AR6', 'IFRS S2 expects the latest IPCC assessment values; many buyers do too.'),
    auto('Emission factor year recorded for every factor used', acts.length > 0 && acts.every((a) => factorOf(a)?.published_year), 'Add the publication year (and version) to each factor so reports can state it.'),
    auto('Supporting evidence attached to entries', real.length > 0 && real.every((a) => S.evidence?.get(String(a.id))?.length), `${real.filter((a) => S.evidence?.get(String(a.id))?.length).length} of ${real.length} entries have a file. Verifiers ask for invoices or meter records.`),
  ];
  if (lv.csrd !== 'N') out.push({ reg: 'csrd', items: [
    core[0], core[1], core[3], core[5], core[7], core[10],
    energyItem(acts, isMkt),
    auto('Scope 3 screening started (optional for protected suppliers)', n(3) > 0, 'Suppliers under 1,000 employees can decline Scope 3 requests beyond the voluntary standard.'),
  ] });
  if (lv.cbam !== 'N') out.push({ reg: 'cbam', items: [
    core[0], core[1],
    auto('Production output for the product (tonnes) entered', +cbLoad().tonnes > 0, 'Entered in the CBAM estimator; installation-level detail is still needed for a declaration.'),
    auto('Embedded emissions per tonne estimated', !!cbCalc(acts, isMkt, cbLoad()), 'Unverified estimate; precursors and installation data are not included.'),
    auto('Installation data entered (site, products and tonnes)', (cbLoad().inst || []).some((i) => (i.products || []).some((p) => +p.tonnes > 0)), 'Entered in "CBAM installation data"; purchased precursors and verification are still needed for a declaration.'),
    manual('Third-party verification of actual emissions', 'Actual data is accepted only if verified by an accredited verifier.'),
    manual('Carbon price paid in country of origin (if claiming a deduction)', 'Must also be verified.'),
  ] });
  if (lv.buyer !== 'N') out.push({ reg: 'buyer', items: [
    core[0], core[1], core[2], core[4], core[6], core[7], core[8], core[10], core[11],
    auto('Scope 3 screening started', n(3) > 0, ''),
  ] });
  if (lv.eudr !== 'N') out.push({ reg: 'eudr', items: [
    manual('Confirm which products contain in-scope commodities (check customs codes)', 'Derived products and leather scope were being revised; confirm the final list.'),
    manual('Origin of each in-scope input (country and plot geolocation)', 'Plot coordinates are needed for the EU operator\'s due diligence statement.'),
    manual('Evidence the input was produced legally and without deforestation after 31 Dec 2020', 'Permits, land-title or supplier declarations.'),
    manual('Traceability from supplier to finished product (batch or lot records)', 'EU buyers will ask how inputs are kept separate from non-compliant material.'),
    manual('Agree who submits the due diligence statement with the EU buyer', 'Usually the EU operator, supported by this client\'s data.'),
  ] });
  if (lv.ukcbam !== 'N') out.push({ reg: 'ukcbam', items: [
    core[0],
    auto('Production output for the product (tonnes) entered', +cbLoad().tonnes > 0, 'Entered in the CBAM estimator.'),
    auto('Embedded emissions per tonne estimated', !!cbCalc(acts, isMkt, cbLoad()), 'Unverified estimate; the UK will publish its own default values and methodology.'),
    manual('Verification of actual emissions by an independent verifier', 'Otherwise the UK importer uses a default value.'),
    manual('Confirm the products and commodity codes are in the UK CBAM goods list', 'Only specified goods are covered.'),
  ] });
  if (lv.ca253 !== 'N') out.push({ reg: 'ca253', items: [
    core[0], core[1], core[2], core[5], core[6],
    auto('Scope 3 screening started', n(3) > 0, 'US buyers may still ask for supplier data for their own Scope 3, although California\'s Scope 3 requirement is currently blocked in court.'),
  ] });
  if (lv.dpp !== 'N') out.push({ reg: 'dpp', items: [
    core[0], core[1],
    manual('Product identification and fibre composition per product line', 'Likely data requirement; the delegated act is not yet adopted.'),
    manual('Country and site of production for each product', 'Origin information.'),
    manual('Repair, reuse and recycling information', ''),
  ] });
  if (lv.csddd !== 'N') out.push({ reg: 'csddd', items: [
    auto('Risk review of own operations (human rights and environment) done', csdddProgress().yes('gov_risk'), 'Answered in "Supplier due-diligence questionnaire".'),
    auto('Supplier code of conduct in place', csdddProgress().yes('pol_code'), 'Buyers may send these even below the legal threshold.'),
    auto('Questionnaire answered', csdddProgress().answered === csdddProgress().total, `${csdddProgress().answered} of ${csdddProgress().total} standard questions answered.`),
    auto('Grievance channel for workers', csdddProgress().yes('gr_channel'), 'Complaints received are kept in the grievance log.'),
  ] });
  for (const hk of ['pksecp', 'issb']) if (lv[hk] !== 'N') out.push({ reg: hk, items: [
    core[0], core[1], core[2], core[3], core[4], core[6], core[7], core[8], core[9], core[10], core[11],
    auto('Scope 3 screening started', n(3) > 0, 'IFRS S2 expects Scope 3 disclosure.'),
    auto('Climate risks, opportunities and governance statements drafted', ifrsProgress().filled === ifrsProgress().total, `${ifrsProgress().filled} of ${ifrsProgress().total} narrative sections have text (Climate disclosure narrative below).`),
  ] });
  return out;
}

export function viewRegulatory() {
  const org = S.orgs.find((o) => o.id === S.orgId);
  const cur = S.periods.find((x) => x.id === S.periodId);
  const lv = org && regLevels(org.industry, org.id);
  if (!lv) return h('div', { class: 'card' }, h('h2', {}, 'Regulatory readiness'),
    h('p', { class: 'muted' }, 'Choose a sector for this client to see which regulations and buyer requests are likely to apply. Sector is set when a client is added.'));
  const groups = regChecklist(org.industry, cur, S.activities, isMarket);
  const mark = (it) => it.kind === 'manual' ? 'Manual' : it.ok ? 'Done' : 'Missing';
  return h('div', { class: 'card' },
    h('h2', {}, 'Regulatory readiness'),
    h('p', { class: 'muted', style: 'margin:0 0 10px' }, `Sector: ${SECTOR(org.industry)[1]}. Regulation status was researched on 15 Dec 2026 and changes often, so verify before advising a client.`),
    h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Where does this client sell or export?'),
      h('div', { class: 'checks' }, MARKETS.map(([k, t]) => h('label', {},
        h('input', { type: 'checkbox', checked: mkGet(org.id).includes(k), onchange: (e) => { const st = new Set(mkGet(org.id)); if (e.target.checked) st.add(k); else st.delete(k); mkSave(org.id, [...st]); } }), t))),
      h('p', { class: 'muted', style: 'font-size:12px;margin:4px 0 0' }, 'Leave all unticked if you are not sure: the sector estimate is used. More markets are added as their rules are built in.')),
    h('div', { style: 'margin-bottom:10px;display:flex;gap:16px;flex-wrap:wrap' },
      h('div', {}, h('label', {}, 'Number of employees'),
        h('input', { type: 'number', min: '0', step: '1', placeholder: 'e.g. 250', value: empGet(org.id) || '', onchange: (e) => { const n = Math.round(Number(e.target.value)); ssave(org.id, 'eu_exports', null, { ...coGet(org.id), emp: n > 0 ? n : '' }); render(); } })),
      h('div', {}, h('label', {}, 'Listed company?'),
        h('select', { onchange: (e) => { ssave(org.id, 'eu_exports', null, { ...coGet(org.id), listed: e.target.value }); render(); } },
          [['', 'Not set'], ['yes', 'Yes'], ['no', 'No']].map(([v, t]) => h('option', { value: v, selected: listedGet(org.id) === v }, t))))),
    sizeNotes(org.id).map((t) => h('p', { class: 'muted', style: 'font-size:13px;margin:0 0 6px' }, t)),
    listedGet(org.id) === 'yes' && !(HOME_REGS[org.country_code] || []).length ? h('p', { class: 'muted', style: 'font-size:13px;margin:0 0 6px' }, 'No home-country disclosure rule is built in for this client\'s country yet. Banks, investors and listed customers may still ask for IFRS S2-style data.') : null,
    groups.map((g) => h('div', { style: 'margin-bottom:14px' },
      h('h3', { style: 'margin:0 0 4px;font-size:15px' }, `${REGS[g.reg].name} - ${LEVEL[lv[g.reg]]}`),
      h('p', { class: 'muted', style: 'margin:0 0 4px;font-size:13px' }, REGS[g.reg].status),
      g.reg === 'issb' && HOME_NOTES[org.country_code] ? h('p', { class: 'muted', style: 'margin:0 0 4px;font-size:13px' }, HOME_NOTES[org.country_code]) : null,
      regNote(g.reg),
      h('p', { style: 'margin:0 0 6px;font-size:13px' }, REGS[g.reg].meaning),
      h('ul', { style: 'margin:0;padding-left:18px' }, g.items.map((it) =>
        h('li', {}, h('strong', {}, `${mark(it)}: `), it.label, it.note ? h('span', { class: 'muted' }, ` - ${it.note}`) : null))))),
    lv.cbam === 'N' ? h('p', { class: 'muted', style: 'font-size:13px' }, 'CBAM is unlikely for this client: its sector products are not in the current CBAM goods list, or it has no EU exports. Check for scope extensions.') : null);
}
