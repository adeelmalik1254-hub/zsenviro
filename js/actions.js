// ZSEnviro: Actions that change data: sign in/out, periods, activities, evidence
import { S, say, sb } from './core.js';
import { loadOrgData, loadOrgs, loadPeriodData } from './data.js';
import { render } from './render.js';
import { run } from './run.js';
import { isLocationFactor, marketChoices } from './scope2.js';

// ── actions
// where email links bring the person back to
const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');

const friendly = (error) => {
  const m = error.message || '';
  if (/invalid login credentials/i.test(m)) return new Error('The email or password is not correct.');
  if (/email not confirmed/i.test(m)) return new Error('Please confirm your email first, using the link we sent you.');
  if (/database error saving new user|not approved/i.test(m)) return new Error('This email is not approved yet. Please request access first.');
  if (/rate limit|too many|security purposes/i.test(m)) return new Error('Too many attempts. Please wait a few minutes and try again.');
  if (/failed to fetch|network/i.test(m)) return new Error('Could not reach the server. Check your internet connection.');
  return error;
};

export const signIn = (email, password) => run(async () => {
  S.unconfirmed = null;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { if (/email not confirmed/i.test(error.message)) S.unconfirmed = email; throw friendly(error); }
  S.session = data.session; await loadOrgs();
});

export const signUp = (email, password) => run(async () => {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: appUrl() } });
  if (error) throw friendly(error);
  if (data.session) { S.session = data.session; await loadOrgs(); }
  else { S.authMode = 'signin'; say('Check your email for a confirmation link, then sign in. If you already have an account, just sign in.', 'ok'); }
});

export const resendConfirmation = (email) => run(async () => {
  const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl() } });
  if (error) throw friendly(error);
  S.unconfirmed = null; say('Confirmation email sent. Check your inbox and spam folder.', 'ok');
});

export const sendReset = (email) => run(async () => {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl() });
  if (error) throw friendly(error);
  // the same answer whether or not the account exists, so nobody can test which emails are registered
  S.authMode = 'signin'; say('If an account exists for that email, a reset link is on its way. Check your spam folder too.', 'ok');
});

export const setNewPassword = (password) => run(async () => {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw friendly(error);
  S.authMode = 'signin'; await loadOrgs(); say('Your password has been changed.', 'ok');
});

export const signOut = () => run(async () => {
  await sb.auth.signOut();
  Object.assign(S, { authMode: 'signin', session: null, orgs: [], orgId: null, periods: [], periodId: null, factors: [], activities: [], totals: null, requests: null });
});

export const removeClient = () => run(async () => {
  const org = S.orgs.find((o) => o.id === S.orgId);
  if (!org) return;
  const typed = prompt(`This permanently deletes "${org.name}" with ALL its periods and entries.\nDownload its report first if you need it.\n\nType the company name exactly to confirm:`);
  if (typed === null) return;
  if (typed.trim() !== org.name) { say('The name did not match, so nothing was deleted.'); return; }
  const { error } = await sb.rpc('delete_organization', { p_org: org.id });
  if (error) throw error;
  S.orgId = null; S.periodId = null; await loadOrgs();
  say(`${org.name} was removed.`, 'ok');
});

export const createOrg = (name, country, industry) => run(async () => {
  const { data, error } = await sb.rpc('create_organization', { p_name: name, p_country: country || null, p_industry: industry || null });
  if (error) throw error;
  S.orgId = data; S.addingClient = false; S.periodId = null; await loadOrgs();
});

export const createPeriod = (label, start, end) => run(async () => {
  const { data, error } = await sb.from('reporting_periods')
    .insert({ org_id: S.orgId, label, start_date: start, end_date: end }).select().single();
  if (error) throw error;
  S.periodId = data.id; await loadOrgData();
});

export const lockPeriod = () => run(async () => {
  if (!confirm('Lock this period? Entries can no longer be added, changed or deleted.')) return;
  const { error } = await sb.from('reporting_periods').update({ status: 'locked' }).eq('id', S.periodId);
  if (error) throw error;
  await loadOrgData(); say('Period locked.', 'ok');
});

export const setGwp = (v) => run(async () => {
  const { error } = await sb.from('reporting_periods').update({ gwp_version: v }).eq('id', S.periodId);
  if (error) throw error;
  await loadOrgData(); say(`GWP set changed to ${v}. Per-gas entries were recalculated.`, 'ok');
});

export const setSector = (v) => run(async () => {
  const { data, error } = await sb.from('organizations').update({ industry: v || null }).eq('id', S.orgId).select('id');
  if (error) throw error;
  if (!data.length) throw new Error('The database did not allow changing the sector. Your account may not be an owner or admin of this client.');
  const o = S.orgs.find((x) => x.id === S.orgId); if (o) o.industry = v || null;
  say('Sector updated.', 'ok');
});

export const deletePeriod = () => run(async () => {
  const cur = S.periods.find((p) => p.id === S.periodId);
  if (!cur) return;
  const n = S.activities.length;
  const typed = prompt(`This permanently deletes the period "${cur.label}" (${cur.status}) with its ${n} ${n === 1 ? 'entry' : 'entries'} and attached evidence.\nDownload its report first if you need it.\n\nType the period label exactly to confirm:`);
  if (typed === null) return;
  if (typed.trim() !== cur.label) { say('The label did not match, so nothing was deleted.'); return; }
  const ev = await sb.from('activity_evidence').select('path').eq('period_id', cur.id);
  if (ev.error) throw ev.error;
  const { data, error } = await sb.from('reporting_periods').delete().eq('id', cur.id).select('id');
  if (error) throw error;
  if (!data.length) throw new Error('The database did not allow deleting this period. Only an administrator can delete periods.');
  const paths = (ev.data || []).map((x) => x.path).filter(Boolean);
  if (paths.length) await sb.storage.from('evidence').remove(paths);
  S.periodId = null; await loadOrgData();
  say(`Period ${cur.label} was deleted.`, 'ok');
});

export const unlockPeriod = () => run(async () => {
  if (!confirm('Unlock this period? Entries can be changed again, so any report already sent may no longer match.')) return;
  const { data, error } = await sb.from('reporting_periods').update({ status: 'open' }).eq('id', S.periodId).select();
  if (error) throw error;
  if (!data.length) throw new Error('The database did not allow unlocking. Your account or a database rule is blocking it.');
  await loadOrgData(); say('Period unlocked.', 'ok');
});

export const addActivity = () => run(async () => {
  const f = S.factors.find((x) => x.id === S.form.factorId);
  if (!f) throw new Error('Choose an emission factor.');
  const q = Number(S.form.quantity);
  if (!(q >= 0) || S.form.quantity === '') throw new Error('Enter a quantity of 0 or more.');
  const row = {
    org_id: S.orgId, period_id: S.periodId, factor_id: f.id, quantity: q, unit: f.unit,
    activity_date: S.form.date || null, description: S.form.description || null,
    data_quality: S.form.quality ? Number(S.form.quality) : null,
  };
  const market = isLocationFactor(f) ? marketChoices(S.factors, f).find((x) => x.id === S.form.market) : null;
  const pair_id = market ? crypto.randomUUID() : null;
  // one insert statement, so both records are saved or neither is
  const { error } = await sb.from('activity_data').insert(market ? [{ ...row, pair_id }, { ...row, factor_id: market.id, pair_id }] : row);
  if (error) throw error;
  S.form.quantity = ''; S.form.description = '';
  await loadPeriodData(); say('Entry added.', 'ok');
});

export const addSupplierFactor = (loc) => run(async () => {
  const v = S.form.supplier;
  const name = v.name.trim(), ref = v.ref.trim(), value = Number(v.value), year = Number(v.year);
  if (!name) throw new Error('Enter the supplier name.');
  if (v.value === '' || !(value >= 0)) throw new Error('Enter a factor of 0 or more.');
  if (!Number.isInteger(year) || year < 1990 || year > 2100) throw new Error('Enter a year between 1990 and 2100.');
  if (!ref) throw new Error('Enter the document reference that supports this factor.');
  const slug = name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
  const { data, error } = await sb.from('emission_factors').insert({
    org_id: S.orgId, scope: 2, scope2_method: 'market', category: loc.category, unit: loc.unit,
    activity_type: `supplier_${slug}_${loc.category}`, kg_co2e_per_unit: value,
    source: `${name} - ${ref}`, valid_year: year, gwp_basis: v.gwp,
  }).select('*').single();
  if (error) throw error;
  S.factors.push(data);
  S.form.market = data.id; S.form.supplier = null; S.form.supplierOpen = false;
  say('Supplier factor saved and selected. Enter the quantity and click Add.', 'ok');
});

const EV_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/csv'];

export const attachEvidence = (activityId, file) => run(async () => {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB.');
  if (!EV_TYPES.includes(file.type)) throw new Error('Attach a PDF, PNG, JPEG, WebP or CSV file.');
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const path = `${S.orgId}/${S.periodId}/${crypto.randomUUID()}-${safe}`;
  const up = await sb.storage.from('evidence').upload(path, file, { contentType: file.type });
  if (up.error) throw up.error;
  const { error } = await sb.from('activity_evidence').insert({ org_id: S.orgId, period_id: S.periodId, activity_id: String(activityId), path, file_name: file.name, mime_type: file.type, size_bytes: file.size, uploaded_by: S.session.user.id });
  if (error) { await sb.storage.from('evidence').remove([path]); throw error; }
  await loadPeriodData(); say('Evidence attached.', 'ok');
});

export const openEvidence = async (path) => {
  const { data, error } = await sb.storage.from('evidence').createSignedUrl(path, 300);
  if (error) { say(error.message); render(); return; }
  window.open(data.signedUrl, '_blank', 'noopener');
};

export const removeEvidence = (e) => run(async () => {
  if (!confirm('Remove this file?')) return;
  const { error } = await sb.from('activity_evidence').delete().eq('id', e.id);
  if (error) throw error;
  await sb.storage.from('evidence').remove([e.path]);
  await loadPeriodData();
});

export const deleteActivity = (id) => run(async () => {
  // a Scope 2 purchase has a location-based and a market-based record: they go together
  const pair = S.activities.find((a) => a.id === id)?.pair_id;
  const ids = pair ? S.activities.filter((a) => a.pair_id === pair).map((a) => a.id) : [id];
  const files = ids.flatMap((x) => S.evidence?.get(String(x)) || []);
  const what = pair ? 'this purchase (location-based and market-based records)' : 'this entry';
  if (!confirm(files.length ? `Delete ${what} and ${files.length} attached file(s)?` : `Delete ${what}?`)) return;
  const { data, error } = await sb.from('activity_data').delete().in('id', ids).select('id');
  if (error) throw error;
  if (!data.length) throw new Error('The entry was not deleted. Only the company owner or an administrator can delete entries.');
  if (files.length) {
    const ev = await sb.from('activity_evidence').delete().in('id', files.map((e) => e.id));
    if (ev.error) throw ev.error;
    await sb.storage.from('evidence').remove(files.map((e) => e.path));
  }
  await loadPeriodData();
});
