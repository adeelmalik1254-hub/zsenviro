// ZSEnviro: Regulatory readiness as its own section: summary, all-clients overview, full checklist and CBAM tools
import { viewCbam, viewCbamRole } from './cbam.js';
import { viewCbamImp } from './cbam-importer.js';
import { viewCbamInst } from './cbam-installations.js';
import { S, h, sb } from './core.js';
import { COUNTRIES } from './org.js';
import { loadOrgData } from './data.js';
import { viewPeriods } from './inventory.js';
import { LEVEL, REGS, regLevels } from './regulations.js';
import { upgradeCard, proPlus, isoBasic, isoNotice } from './plans.js';
import { regChecklist, viewRegulatory } from './regulatory.js';
import { render } from './render.js';
import { foldable, part } from './fold.js';
import { run } from './run.js';
import { SECTOR } from './sectors.js';
import { viewBuyerPack } from './buyer-export.js';
import { viewClimate } from './climate-narrative.js';
import { viewQuestionnaire } from './questionnaire-v2.js';
import { viewVsme } from './vsme.js';
import { viewPcf, viewEudr } from './pcf-eudr.js';
import { viewLimits } from './limits.js';
import { viewEmsFacility } from './ems-facility.js';
import { viewEmsSystem } from './ems-system.js';
import { viewEnergyManagement } from './energy-management.js';
import { viewComplianceCenter } from './compliance-center.js';
import { canManage, isMarket } from './util.js';

const curOrg = () => S.orgs.find((o) => o.id === S.orgId);
const groups = () => { const org = curOrg(); return org && S.periodId && regLevels(org.industry, org.id) ? regChecklist(org.industry, S.periods.find((p) => p.id === S.periodId), S.activities, isMarket) : []; };
// automatic checks are worked out from the data; manual items are things the app does not capture
const count = (g) => { const a = g.items.filter((i) => i.kind === 'auto'); return { done: a.filter((i) => i.ok).length, missing: a.filter((i) => !i.ok).length, manual: g.items.length - a.length }; };
// only clients the user belongs to (or all, for administrators); clients the user only verifies are not listed here
const mine = () => S.orgs.filter((o) => S.isAdmin || S.roles?.has(o.id));
const applies = (org) => { const lv = regLevels(org.industry, org.id); return lv ? Object.keys(REGS).filter((k) => lv[k] && lv[k] !== 'N').map((k) => ({ k, name: REGS[k].name, level: LEVEL[lv[k]] })) : []; };

// small card shown in the client view: one-line status and a button that opens the section
export function viewRegulatoryLink() {
  if (!curOrg()) return null;
  const gs = groups(), t = gs.map(count).reduce((n, c) => ({ done: n.done + c.done, missing: n.missing + c.missing, manual: n.manual + c.manual }), { done: 0, missing: 0, manual: 0 });
  return h('div', { class: 'card', style: 'display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center' },
    h('strong', {}, 'Sustainability & Compliance Management'),
    h('span', { class: 'muted' }, gs.length ? `${gs.length} regulations or buyer requests apply. Automatic checks: ${t.done} done, ${t.missing} missing; ${t.manual} manual.` : 'See which regulations and buyer requests apply to this client, and the CBAM tools.'),
    h('button', { class: 'primary', onclick: () => { S.regulatory = true; render(); } }, 'Open'));
}


// the client's home country decides which national disclosure rules apply (e.g. Pakistan SECP, IFRS S2 countries)
function viewCountry() {
  const org = curOrg(); if (!org) return '';
  const sel = h('select', { disabled: !canManage() }, h('option', { value: '' }, 'Not set'), COUNTRIES.map(([code, label]) => h('option', { value: code, selected: code === org.country_code }, `${label} (${code})`))),
    msg = h('span', { class: 'muted', style: 'font-size:13px' });
  sel.onchange = async () => {
    msg.textContent = 'Saving...';
    const { error } = await sb.from('organizations').update({ country_code: sel.value || null }).eq('id', org.id);
    if (error) { msg.textContent = 'Could not save: ' + error.message; sel.value = org.country_code || ''; return; }
    org.country_code = sel.value || null; render();
  };
  return h('div', { class: 'card' }, h('h2', {}, 'Client country'),
    h('p', { class: 'muted', style: 'margin-top:0;font-size:13px' }, 'The home country decides which national climate disclosure rules apply (for example Pakistan SECP or IFRS S2 countries). It is also used in reports and exports.'),
    h('div', { class: 'row' }, sel, msg),
    !canManage() ? h('p', { class: 'muted', style: 'font-size:13px;margin:6px 0 0' }, 'Only an owner or administrator can change this.') : null);
}

// one part under its own heading; the section's own heading and box are not shown twice
function item(id, about, el, title) {
  if (!el || !el.childNodes.length) return null;
  title = el.querySelector(':scope > h2, :scope > h3')?.textContent || title;
  el.classList.remove('card');
  el.classList.add('sec');
  el.style.marginBottom = '0';
  el.style.padding = '0';
  return part(id, title, about, el);
}

// a light green heading with its parts; hidden if none of them apply
function section(id, title, about, items) {
  const parts = items.map((i) => item(...i)).filter(Boolean);
  return parts.length ? foldable(id, title, about, h('div', {}, parts), 2) : null;
}

// inside the checklist, each regulation gets its own heading too
function splitChecklist(card) {
  const top = card.querySelector(':scope > h2'); if (top) top.textContent = 'Rules checklist';
  for (const box of [...card.children]) {
    const h3 = box.querySelector(':scope > h3'), reg = h3 && Object.keys(REGS).find((k) => h3.textContent.startsWith(REGS[k].name));
    if (!reg) continue;
    const mark = document.createComment(''), [name, ...level] = h3.textContent.split(' - ');
    box.replaceWith(mark);
    h3.remove();
    mark.replaceWith(part(`reg-item-${reg}`, name, level.join(' - ') || 'Status and checks', box));
  }
  return card;
}

export function viewRegulatoryPage() {
  const org = curOrg(), gs = groups(), gm = new Map(gs.map((g) => [g.reg, count(g)])), rows = org ? applies(org) : [];
  const applicable = (h('div', { class: 'card' }, h('h2', {}, 'What applies to this client'),
    !S.periodId ? h('p', { class: 'muted', style: 'margin-top:0' }, 'Add a reporting period to run the checks. The likelihood below comes from sector and markets only.') : null,
    rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Regulation or request', 'Likelihood', 'Done', 'Missing', 'Manual'].map((t, i) => h('th', { class: i > 1 ? 'n' : '' }, t)))),
      h('tbody', {}, rows.map((r) => { const c = gm.get(r.k); return h('tr', {}, h('td', {}, r.name), h('td', {}, r.level), ...['done', 'missing', 'manual'].map((k) => h('td', { class: 'n' }, c ? c[k] : '-'))); }))))
      : h('p', { class: 'muted' }, 'Choose a sector for this client to see which regulations apply.')));
  const all = mine().length > 1 ? (h('div', { class: 'card' }, h('h2', {}, 'All clients'),
    h('p', { class: 'muted', style: 'margin-top:0;font-size:13px' }, 'Likelihood is based on each client\'s sector, markets and size. Open a client to see its checks.'),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Client', 'Sector', 'Regulations that apply', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, mine().map((o) => h('tr', {}, h('td', {}, o.id === S.orgId ? h('strong', {}, o.name) : o.name), h('td', { class: 'muted' }, o.industry ? SECTOR(o.industry)[1] : '-'),
        h('td', {}, applies(o).map((r) => `${r.name} (${r.level})`).join('; ') || '-'),
        h('td', {}, o.id === S.orgId ? null : h('button', { onclick: () => run(async () => { S.orgId = o.id; S.periodId = null; S.regulatory = true; await loadOrgData(); }) }, 'Open'))))))))) : null;
  const gate = (view, what) => (view && !proPlus() ? upgradeCard(what, 'Pro') : view);
  const cbam = !!S.periodId, allowed = !S.plan || S.isAdmin || S.plan.limits?.allow_cbam !== false;
  const inst = cbam ? viewCbamInst() : null, imp = cbam ? viewCbamImp() : null;
  const iso = isoBasic();
  const sections = [
    section('reg-client', 'Your client and what applies', 'Period, country and the rules this client is likely to face', [
      ['reg-period', 'Sector, dates and GWP set', viewPeriods(), 'Reporting period'],
      ['reg-country', 'Decides which national rules apply', viewCountry(), 'Client country'],
      ['reg-applies', 'Summary of regulations and buyer requests', applicable],
      ['reg-check', 'Markets, company size and what is done or missing', splitChecklist(viewRegulatory())],
      ['reg-all', 'Compare your clients', all]]),
    section('reg-env', 'Environmental management', 'Facilities, records and limits', [
      ['env-facility', 'Legal duties for each facility', iso ? viewEmsFacility() : null],
      ['env-records', 'Policy, objectives, audits and actions', iso ? viewEmsSystem() : null],
      ['env-iso', 'What your plan includes', iso ? null : isoNotice(), 'ISO 14001 features'],
      ['env-limits', 'Test results compared with limits', gate(viewLimits(), 'Environmental limits and test results'), 'Environmental limits and test results']]),
    section('reg-energy', 'Energy management', 'Energy reviews, baselines and performance', [
      ['energy-iso', 'Energy management and ISO 50001 preparation', iso ? viewEnergyManagement() : null]]),
    section('reg-supply', 'Products and buyers', 'Product footprints and buyer requests', [
      ['sup-pcf', 'Emissions for each product', gate(viewPcf(), 'Product carbon footprint'), 'Product carbon footprint'],
      ['sup-eudr', 'Traceability for deforestation rules', gate(viewEudr(), 'EUDR traceability records'), 'EUDR traceability records'],
      ['sup-questions', 'Answers to buyer due-diligence questions', viewQuestionnaire(), 'Supplier due-diligence questionnaire'],
      ['sup-packs', 'Files to send to buyers', viewBuyerPack(), 'Buyer data packs']]),
    section('reg-disclose', 'Disclosure reports', 'Data and wording for your reports', [
      ['dis-vsme', 'Filled from your data, B1 to B11', viewVsme(), 'EU Voluntary Standard report'],
      ['dis-climate', 'IFRS S2 and SECP narrative', viewClimate(), 'Climate-related disclosure narrative']]),
    cbam ? section('reg-cbam', 'EU carbon border charge (CBAM)', 'For exporters to the EU and EU importers', [
      ['cbam-role', 'Exporter, importer or both', viewCbamRole(), 'CBAM role'],
      ['cbam-estimate', 'Estimate embedded emissions', viewCbam(), 'CBAM estimator'],
      ['cbam-inst', 'Supplier data for EU importers', allowed ? inst : null, 'CBAM installation data'],
      ['cbam-imp', 'Workings for EU declarants', allowed ? imp : null, 'CBAM importer workings'],
      ['cbam-more', 'Available from a higher plan', !allowed && (inst || imp) ? upgradeCard('CBAM installation data and importer workings', 'Pro') : null, 'CBAM installation data']]) : null,
  ];
  return h('div', {},
    h('style', {}, '.sec > h2:first-child, .sec > h3:first-child { display: none; }'),
    h('div', { style: 'margin-bottom:12px' }, h('button', { onclick: () => { S.regulatory = false; render(); } }, 'Back to inventory')),
    h('div', { class: 'card' }, foldable('reg', 'Sustainability & Compliance Management System', org ? `Compliance and sustainability records for ${org.name}` : 'Compliance and sustainability records',
      h('div', {}, iso ? viewComplianceCenter() : null, sections), 1)));
}
