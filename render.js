// ZSEnviro: render(): chooses which screen to show
import { viewAuth } from './auth.js';
import { S, SUPABASE_URL, app, configured, h, isSecretKey, msgBox, say } from './core.js';
import { viewHeader } from './header.js';
import { viewHistory } from './history.js';
import { viewImport } from './import.js';
import { group } from './layout.js';
import { viewPlanning } from './planning-card.js';
import { viewActivities, viewBreakdown, viewEntryForm, viewPeriods, viewTotals } from './inventory.js';
import { viewDataIssues } from './data-checks-view.js';
import { viewCreateOrg } from './org.js';
import { viewPlanBar, viewPlans } from './plans.js';
import { viewPortfolio } from './portfolio.js';
import { viewRegulatoryLink, viewRegulatoryPage } from './regulatory-page.js';
import { viewReport } from './report-view.js';
import { viewRequests } from './requests.js';
import { isVerifierOnly } from './util.js';
import { viewVerification } from './verification.js';
import { viewVerifier, viewVerifierAccess } from './verifier.js';

export function render() {
  app.replaceChildren();
  if (!configured) {
    const url = h('input', { value: SUPABASE_URL.startsWith('PASTE') ? '' : SUPABASE_URL, placeholder: 'https://xxxx.supabase.co', required: true });
    const key = h('input', { placeholder: 'sb_publishable_...', required: true, autocomplete: 'off' });
    app.append(h('div', { class: 'card center' },
      h('h1', {}, 'Connect to Supabase'),
      h('p', { class: 'muted' }, 'In Supabase, click the green Connect button and copy your Project URL and your Publishable key. They are saved only in this browser.'),
      msgBox(),
      h('form', { onsubmit: (e) => {
        e.preventDefault();
        const k = key.value.trim();
        if (isSecretKey(k)) { say('That looks like a secret key. Use the Publishable (anon) key instead - secret keys must never go in a web page.'); render(); return; }
        try { localStorage.setItem('ghg_connection', JSON.stringify({ url: url.value.trim(), key: k })); } catch {}
        location.reload();
      } },
        h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Project URL'), url),
        h('div', { style: 'margin-bottom:14px' }, h('label', {}, 'Publishable key'), key),
        h('button', { class: 'primary', style: 'width:100%' }, 'Connect'))));
    return;
  }
  if (!S.session) { S.regulatory = false; app.append(viewAuth()); return; }
  app.append(viewHeader(), msgBox() ?? '');
  if (isVerifierOnly()) { app.append(viewVerifier()); return; }
  if (S.plans || S.requests || S.portfolio || !S.orgId || S.addingClient) S.regulatory = false;
  if (S.plans) { app.append(viewPlans()); return; }
  if (S.requests) { app.append(viewRequests()); return; }
  if (S.portfolio) { app.append(viewPortfolio()); return; }
  if (!S.orgId || S.addingClient) { app.append(viewCreateOrg()); return; }
  if (S.regulatory) { app.append(viewRegulatoryPage()); return; }
  app.append(viewPlanBar() ?? '',
    group('setup', 'Your reporting period', 'Choose the period and check which rules apply', [
      ['set-period', 'Sector, dates and GWP set', viewPeriods()],
      ['set-rules', 'Regulations and buyer requests for this client', S.periodId ? viewRegulatoryLink() : null, 'Regulatory readiness']]) ?? '');
  if (!S.periodId) { app.append(h('p', { class: 'muted' }, 'Add a reporting period to start recording data.')); return; }
  app.append(
    group('results', 'Your results', 'Your total emissions and where they come from', [
      ['res-totals', 'Totals for this period, by scope', viewTotals(), 'Emissions totals'],
      ['res-sources', 'Your largest sources first', viewBreakdown()]]) ?? '',
    group('data', 'Your activity data', 'Add, import and check your records', [
      ['data-add', 'Enter one bill, meter reading or trip', viewEntryForm()],
      ['data-import', 'Add many entries from a CSV file', viewImport(), 'Import a client file'],
      ['data-entries', 'Everything recorded for this period', viewActivities()],
      ['data-checks', 'Missing months, duplicates and unusual values', viewDataIssues()],
      ['data-history', 'Who changed what, and when', viewHistory(), 'Change history']]) ?? '',
    viewPlanning() ?? '',
    group('report', 'Verification and report', 'Have your inventory checked and share it', [
      ['rep-access', 'Invite a verifier to view your records', viewVerifierAccess(), 'Verifier access'],
      ['rep-verification', 'Record who verified your inventory', viewVerification(), 'Third-party verification'],
      ['rep-report', 'Download your report as PDF or HTML', viewReport()]]) ?? '');
}
