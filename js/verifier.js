// ZSEnviro: Verifier access (module 1): invite a verifier, the read-only verifier screen, and the evidence pack
import { S, h, say, sb } from './core.js';
import { auditText, viewHistory } from './history.js';
import { viewActivities, viewTotals } from './inventory.js';
import { planAllows, upgradeCard } from './plans.js';
import { run } from './run.js';
import { canManage, factorOf, isMarket, period, toCsv } from './util.js';
import { loadPeriodData } from './data.js';import { viewVerifierExtras } from './verifier-extras.js';
import { viewVerifierExtras } from './verifier-extras.js';
import { viewVerification } from './verification.js';

export async function loadVerifiers() {
  S.verifiers = null;
  if (!S.orgId || !canManage()) return;
  try {
    const { data, error } = await sb.from('org_verifiers').select('id,email,expires_at,revoked_at,created_at')
      .eq('org_id', S.orgId).order('created_at', { ascending: false });
    if (!error) S.verifiers = data;
  } catch {}
}

const invite = (email, day) => run(async () => {
  const { error } = await sb.rpc('invite_verifier', { p_org: S.orgId, p_email: email.trim(), p_expires: day ? new Date(day + 'T23:59:59').toISOString() : null });
  if (error) throw error;
  await loadVerifiers();
  say(`${email.trim().toLowerCase()} can view this client read-only once they have registered, been approved and signed in with that email.`, 'ok');
});

const revoke = (v) => run(async () => {
  if (!confirm(`Remove ${v.email}'s access to this client?`)) return;
  const { error } = await sb.rpc('revoke_verifier', { p_org: S.orgId, p_email: v.email });
  if (error) throw error;
  await loadVerifiers(); say('Access removed.', 'ok');
});

// card for the client owner/admin
export function viewVerifierAccess() {
  if (!canManage() || S.verifiers == null) return null; // database part not installed yet
  if (!planAllows('allow_verifier_access')) return upgradeCard('Verifier access', 'Pro');
  const email = h('input', { type: 'email', maxlength: 200, placeholder: 'verifier@firm.com' });
  const until = h('input', { type: 'date' });
  const active = S.verifiers.filter((v) => !v.revoked_at);
  return h('div', { class: 'card' }, h('h2', {}, 'Verifier access'),
    h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:13px' },
      'Give an independent verifier read-only access to this client: entries, emission factors, evidence and change history. They must register on this site and be approved by your administrator, then sign in with the email you enter here. They cannot change anything and cannot see other clients.'),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:8px' }, email, h('label', {}, 'Access until (optional)'), until,
      h('button', { class: 'primary', onclick: () => invite(email.value, until.value) }, 'Invite verifier')),
    active.length ? h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Verifier', 'Access until', ''].map((c) => h('th', {}, c)))),
      h('tbody', {}, active.map((v) => h('tr', {}, h('td', {}, v.email),
        h('td', {}, v.expires_at ? new Date(v.expires_at).toLocaleDateString() + (new Date(v.expires_at) < new Date() ? ' (ended)' : '') : 'No end date'),
        h('td', {}, h('button', { class: 'link', style: 'color:var(--err)', onclick: () => revoke(v) }, 'remove'))))))) : h('p', { class: 'muted' }, 'No verifier invited yet.'),
    h('div', { style: 'margin-top:8px' }, h('button', { onclick: downloadPack }, 'Download evidence pack (ZIP)')));
}

// totals from the entries when the database totals view is not readable for this user
function totalsOf() {
  if (S.totals) return S.totals;
  let s1 = 0, s2l = 0, s2m = 0, s3 = 0;
  for (const a of S.activities) {
    const t = (+a.co2e_kg || 0) / 1000;
    if (a.scope === 1) s1 += t; else if (a.scope === 3) s3 += t; else if (isMarket(a)) s2m += t; else s2l += t;
  }
  return { scope1_tco2e: s1, scope2_location_tco2e: s2l, scope2_market_tco2e: s2m, scope3_tco2e: s3 };
}

// the whole screen a verifier sees: read-only
export function viewVerifier() {
  const org = S.orgs.find((o) => o.id === S.orgId);
  const sel = h('select', { onchange: (e) => run(async () => { S.periodId = e.target.value; S.audit = null; await loadPeriodData(); }) },
    S.periods.map((p) => h('option', { value: p.id, selected: p.id === S.periodId }, `${p.label} (${p.status})`)));
  return h('div', {},
    h('div', { class: 'card' }, h('h2', {}, `Verifier view: ${org?.name ?? ''}`),
      h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:13px' },
        'Read-only. You can see this client\'s entries, emission factors, evidence files and change history. Nothing here can be changed. ZSEnviro does not verify or certify: the verification and any statement are yours.'),
      S.periods.length ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, h('label', {}, 'Reporting period'), sel,
        h('button', { class: 'primary', onclick: downloadPack }, 'Download evidence pack (ZIP)')) : h('p', { class: 'muted' }, 'This client has no reporting period yet.')),
    S.periodId ? [viewTotals(totalsOf()), S.totals ? null : h('p', { class: 'muted', style: 'font-size:13px' }, 'Totals are calculated from the entries below.'),
            viewActivities(true), viewHistory()] : null,
    viewVerifierExtras(),
    viewVerification());
}

const slug = (t) => String(t ?? '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'client';

async function allAudit(periodId) {
  const out = [];
  for (let from = 0; ; ) {
    const { data, error } = await sb.from('audit_log').select('id,at,actor,table_name,action,old_row,new_row').eq('period_id', periodId)
      .order('at', { ascending: false }).order('id').range(from, from + 999);
    if (error) throw error;
    if (!data.length) return out;
    out.push(...data); from += data.length;
  }
}

// ZIP: entries, factors used, change history, evidence index and the evidence files themselves
export const downloadPack = () => run(async () => {
  const p = period(); if (!p) throw new Error('Choose a reporting period first.');
  const org = S.orgs.find((o) => o.id === S.orgId);
  const ev = await sb.from('activity_evidence').select('id,activity_id,path,file_name,size_bytes').eq('period_id', p.id);
  if (ev.error) throw ev.error;
  if (ev.data.reduce((n, e) => n + (+e.size_bytes || 0), 0) > 300 * 1024 * 1024)
    throw new Error('The evidence files are over 300 MB, too large for one download. Open them one by one from the entries table.');
  const audit = await allAudit(p.id);
  const { default: JSZip } = await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
  const zip = new JSZip();
  const byAct = new Map(); for (const e of ev.data) { const k = String(e.activity_id); if (!byAct.has(k)) byAct.set(k, []); byAct.get(k).push(e); }

  zip.file('entries.csv', toCsv([['Date', 'Description', 'Scope', 'Scope 3 category', 'Quantity', 'Unit', 'Factor (kg CO2e per unit)', 'Factor id', 'kg CO2e', 'GWP', 'Data quality', 'Evidence files'],
    ...S.activities.map((a) => [a.activity_date, a.description || (factorOf(a)?.activity_type ?? '').replaceAll('_', ' '), a.scope, a.scope3_category, a.quantity, a.unit, a.factor_kg_co2e, a.factor_id, a.co2e_kg, a.gwp_version, a.data_quality,
      (byAct.get(String(a.id)) || []).map((e) => e.file_name).join(' | ')])]));

  const used = [...new Set(S.activities.map((a) => a.factor_id))].map((id) => S.factors.find((f) => f.id === id)).filter(Boolean);
  const cols = [...new Set(used.flatMap((f) => Object.keys(f)))];
  zip.file('factors_used.csv', toCsv([cols, ...used.map((f) => cols.map((c) => (f[c] !== null && typeof f[c] === 'object' ? JSON.stringify(f[c]) : f[c])))]));
  zip.file('change_history.csv', toCsv([['When', 'Who (user id)', 'Table', 'Action', 'Change'], ...audit.map((r) => [r.at, r.actor, r.table_name, r.action, auditText(r)])]));

  const missing = [], index = [['Entry', 'File name', 'File in this pack', 'Size (bytes)']];
  let n = 0;
  for (const e of ev.data) {
    const a = S.activities.find((x) => String(x.id) === String(e.activity_id));
    const inPack = `evidence/${String(++n).padStart(3, '0')}_${(e.file_name || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)}`;
    const r = await sb.storage.from('evidence').download(e.path);
    if (r.error || !r.data) { missing.push(e.file_name || e.path); continue; }
    zip.file(inPack, r.data);
    index.push([a ? `${a.activity_date ?? ''} ${a.description ?? ''}`.trim() : e.activity_id, e.file_name, inPack, e.size_bytes]);
  }
  zip.file('evidence_index.csv', toCsv(index));
  zip.file('README.txt', [
    `ZSEnviro evidence pack`, `Client: ${org?.name ?? ''}`, `Reporting period: ${p.label} (${p.start_date} to ${p.end_date}, ${p.status})`,
    `Prepared: ${new Date().toISOString()} by ${S.session?.user?.email ?? ''}`, `Entries: ${S.activities.length}; evidence files: ${index.length - 1}; change-history records: ${audit.length}`,
    missing.length ? `Files that could not be downloaded: ${missing.join(', ')}` : 'All evidence files were included.', '',
    'This pack only collects the client\'s data. It is not a verification, an assurance statement or a certificate.'].join('\r\n'));

  const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
  h('a', { href: url, download: `ZSEnviro_${slug(org?.name)}_${slug(p.label)}_evidence_pack.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  say(`Evidence pack prepared (${index.length - 1} files${missing.length ? `, ${missing.length} could not be downloaded` : ''}).`, 'ok');
});
