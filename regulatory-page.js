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
import { group } from './layout.js';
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

export function viewRegulatoryPage() {
  const org = curOrg(), gs = groups(), gm = new Map(gs.map((g) => [g.reg, count(g)])), rows = org ? applies(org) : [];
  const back = h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { onclick: () => { S.regulatory = false; render(); } }, 'Back to inventory'),
    h('h2', { style: 'margin:0' }, 'Regulatory readiness' + (org ? ' - ' + org.name : '')));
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
  return h('div', {}, back,
    group('reg-client', 'Your client and rules', 'Country, period and what applies', [
      ['reg-period', 'Sector, dates and GWP set', viewPeriods()],
      ['reg-country', 'Decides which national rules apply', viewCountry(), 'Client country'],
      ['reg-applies', 'Summary of regulations and buyer requests', applicable],
      ['reg-check', 'Markets, company size and checklist', viewRegulatory()],
      ['reg-all', 'Compare your clients', all]]) ?? '',
    group('reg-env', 'Environmental management', 'Facilities, records and limits',
      isoBasic() ? [
        ['env-facility', 'Legal duties for each facility', viewEmsFacility()],
        ['env-records', 'Policy, objectives, audits and actions', viewEmsSystem()],
        ['env-limits', 'Test results compared with limits', gate(viewLimits(), 'Environmental limits and test results'), 'Environmental limits and test results']]
        : [['env-iso', 'What your plan includes', isoNotice(), 'ISO 14001 features'],
          ['env-limits', 'Test results compared with limits', gate(viewLimits(), 'Environmental limits and test results'), 'Environmental limits and test results']]) ?? '',
    group('reg-supply', 'Products and buyers', 'Product footprints and buyer requests', [
      ['sup-pcf', 'Emissions for each product', gate(viewPcf(), 'Product carbon footprint'), 'Product carbon footprint'],
      ['sup-eudr', 'Traceability for deforestation rules', gate(viewEudr(), 'EUDR traceability records'), 'EUDR traceability records'],
      ['sup-questions', 'Answer buyer due-diligence questions', viewQuestionnaire(), 'Supplier due-diligence questionnaire'],
      ['sup-packs', 'Files to send to buyers', viewBuyerPack(), 'Buyer data packs']]) ?? '',
    group('reg-disclose', 'Disclosure reports', 'Data and wording for your reports', [
      ['dis-vsme', 'Basic Module data', viewVsme(), 'VSME report data'],
      ['dis-climate', 'IFRS S2 and SECP narrative', viewClimate(), 'Climate-related disclosure narrative']]) ?? '',
    cbam ? group('reg-cbam', 'EU carbon border charge (CBAM)', 'For exporters to the EU and EU importers', [
      ['cbam-role', 'Exporter, importer or both', viewCbamRole(), 'CBAM role'],
      ['cbam-estimate', 'Estimate embedded emissions', viewCbam(), 'CBAM estimator'],
      ...(allowed ? [['cbam-inst', 'Supplier data for EU importers', inst, 'CBAM installation data'],
        ['cbam-imp', 'Workings for EU declarants', imp, 'CBAM importer workings']]
        : [['cbam-more', 'Available from a higher plan', inst || imp ? upgradeCard('CBAM installation data and importer workings', 'Pro') : null, 'CBAM installation data']])]) ?? '' : '');
}
