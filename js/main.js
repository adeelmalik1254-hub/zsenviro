import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ── 1. Connection details. You can leave these as they are: the page asks for the key on first open
//      and remembers it in this browser. (Never use a service_role / secret key here.)
const saved = (() => { try { return JSON.parse(localStorage.getItem('ghg_connection') || '{}'); } catch { return {}; } })();
const SUPABASE_URL = saved.url || 'https://uekxowjdwusgjainazjb.supabase.co';
const SUPABASE_ANON_KEY = saved.key || 'sb_publishable_Hmk4D6TAE340-KdriO90MA_6VIobISW';

// refuse secret keys: they bypass all security and must never be placed in a web page
const isSecretKey = (k) => {
  if (/^sb_secret_/.test(k)) return true;
  try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
};

const app = document.getElementById('app');
const configured = !SUPABASE_URL.startsWith('PASTE') && !SUPABASE_ANON_KEY.startsWith('PASTE');
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// tiny DOM helper: builds elements without innerHTML, so user text can never inject markup
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const fmt = (n, d = 2) => Number(n ?? 0).toLocaleString(undefined, { maximumFractionDigits: d });
const today = () => new Date().toISOString().slice(0, 10);

const S = {
  session: null, orgs: [], orgId: null, periods: [], periodId: null, factors: [], activities: [], totals: null,
  msg: null, authMode: 'signin',
  form: { scope: 1, factorId: '', quantity: '', date: today(), description: '', quality: '' },
};
const say = (text, kind = 'error') => { S.msg = text ? { text, kind } : null; };

async function run(fn) {
  try { say(null); await fn(); } catch (e) { say(e.message || String(e)); }
  render();
}

// ── Client settings stored in Supabase (table client_settings); cached in memory, saved shortly after typing stops
const sk = (o, k, p) => `${o}|${k}|${p || ''}`;
async function loadSettings() {
  S.settings = new Map();
  const { data, error } = await sb.from('client_settings').select('id,org_id,period_id,kind,value');
  if (error) { S.settingsErr = error.message; return; }
  S.settingsErr = null;
  for (const r of data) S.settings.set(sk(r.org_id, r.kind, r.period_id), { id: r.id, value: r.value || {} });
}
function sget(o, k, p) {
  if (!S.settings) S.settings = new Map();
  const key = sk(o, k, p); let e = S.settings.get(key);
  if (!e) { e = { id: null, value: {} }; S.settings.set(key, e); }
  return e.value;
}
function ssave(o, k, p, v) {
  const key = sk(o, k, p); let e = S.settings.get(key);
  if (!e) { e = { id: null, value: v }; S.settings.set(key, e); }
  e.value = v; clearTimeout(e.t);
  e.t = setTimeout(() => flushSetting(o, k, p), 800);
}
// resolves true when saved; false on failure (and shows the error unless quiet)
function flushSetting(o, k, p, quiet = false) {
  const e = S.settings.get(sk(o, k, p)); if (!e) return Promise.resolve(false);
  e.chain = (e.chain || Promise.resolve()).then(async () => {
    const at = new Date().toISOString();
    if (e.id) {
      const { error } = await sb.from('client_settings').update({ value: e.value, updated_at: at }).eq('id', e.id);
      if (error) throw error;
    } else {
      const { data, error } = await sb.from('client_settings').insert({ org_id: o, period_id: p || null, kind: k, value: e.value, updated_at: at }).select('id').single();
      if (error) throw error;
      e.id = data.id;
    }
    return true;
  }).catch((err) => { if (!quiet) { say('Could not save settings: ' + (err.message || err)); render(); } return false; });
  return e.chain;
}
// one-time move of answers this browser saved before settings lived in the database
async function importLocal() {
  try {
    const kinds = { euexp: 'eu_exports', cbam: 'cbam', int: 'intensity', tgt: 'reduction_target' };
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const lk = localStorage.key(i), m = lk && lk.match(/^zs_(euexp|cbam|int|tgt)\/([^/]+)(?:\/([^/]+))?$/);
      if (!m) continue;
      const [, t, org, per] = m, perLevel = t === 'cbam' || t === 'int';
      if (!S.orgs.some((x) => x.id === org) || (perLevel && !per)) continue;
      const key = sk(org, kinds[t], perLevel ? per : null);
      if (S.settings.get(key)?.id) continue;
      const raw = localStorage.getItem(lk); if (!raw) continue;
      S.settings.set(key, { id: null, value: t === 'euexp' ? { v: raw } : JSON.parse(raw) });
      if (await flushSetting(org, kinds[t], perLevel ? per : null, true)) localStorage.removeItem(lk); else S.settings.delete(key);
    }
  } catch {}
}

// ── data loading
// regulatory text kept in the database (table regulations); the built-in text is used when the table is missing or empty
async function loadRegulations() {
  try {
    const { data, error } = await sb.from('regulations').select('key,name,status,meaning,as_of,review_due');
    if (error || !data) return;
    for (const r of data) if (REGS[r.key]) Object.assign(REGS[r.key], { name: r.name, status: r.status, meaning: r.meaning, asOf: r.as_of, reviewDue: r.review_due });
  } catch {}
}
async function loadOrgs() {
  let { data, error } = await sb.from('organizations').select('id,name,country_code,industry').order('created_at');
  if (error) ({ data, error } = await sb.from('organizations').select('id,name,country_code').order('created_at'));
  if (error) throw error;
  S.orgs = data;
  S.isAdmin = (await sb.rpc('is_app_admin')).data === true;
  const mem = await sb.from('org_members').select('org_id,role').eq('user_id', S.session?.user?.id ?? '');
  S.roles = new Map((mem.data || []).map((m) => [m.org_id, m.role]));
  if (!S.orgs.find((o) => o.id === S.orgId)) S.orgId = S.orgs[0]?.id ?? null;
  await loadSettings(); await importLocal(); await loadRegulations();
  await loadOrgData();
}
async function loadOrgData() {
  await loadPlan();
  if (!S.orgId) { S.periods = []; S.periodId = null; S.factors = []; S.activities = []; S.totals = null; return; }
  const [p, f] = await Promise.all([
    sb.from('reporting_periods').select('*').eq('org_id', S.orgId).order('start_date', { ascending: false }),
    sb.from('emission_factors').select('*').order('category'),
  ]);
  if (p.error) throw p.error;
  if (f.error) throw f.error;
  S.periods = p.data;
  S.factors = f.data.filter((x) => x.org_id === null || x.org_id === S.orgId);
  if (!S.periods.find((x) => x.id === S.periodId)) S.periodId = S.periods[0]?.id ?? null;
  await loadPeriodData();
}
async function loadPeriodData() {
  if (!S.periodId) { S.activities = []; S.totals = null; return; }
  const [a, t] = await Promise.all([
    allActivities(S.periodId),
    sb.from('v_period_totals').select('*').eq('period_id', S.periodId).maybeSingle(),
  ]);
  if (a.error) throw a.error;
  if (t.error) throw t.error;
  S.activities = a.data;
  S.totals = t.data;
  S.evidence = new Map();
  const ev = await sb.from('activity_evidence').select('id,activity_id,path,file_name,size_bytes').eq('period_id', S.periodId);
  if (!ev.error) for (const e of ev.data) { const k = String(e.activity_id); if (!S.evidence.has(k)) S.evidence.set(k, []); S.evidence.get(k).push(e); }
}

async function allActivities(periodId) {
  const out = [];
  for (let from = 0; ; ) {
    const { data, error } = await sb.from('activity_data').select('*').eq('period_id', periodId)
      .order('created_at', { ascending: false }).order('id').range(from, from + 999);
    if (error) return { error };
    if (!data.length) return { data: out };
    out.push(...data); from += data.length;
  }
}

// ── actions
const signIn = (email, password) => run(async () => {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  S.session = data.session; await loadOrgs();
});
const signUp = (email, password) => run(async () => {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname.replace(/index\.html$/, '') } });
  if (error) throw /database error saving new user/i.test(error.message) ? new Error('This email is not approved yet. Please register first.') : error;
  if (data.session) { S.session = data.session; await loadOrgs(); }
  else { S.authMode = 'signin'; say('Check your email for a confirmation link, then sign in. If you already have an account, just sign in.', 'ok'); }
});
const signOut = () => run(async () => {
  await sb.auth.signOut();
  Object.assign(S, { session: null, orgs: [], orgId: null, periods: [], periodId: null, factors: [], activities: [], totals: null, requests: null });
});
const removeClient = () => run(async () => {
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
const createOrg = (name, country, industry) => run(async () => {
  const { data, error } = await sb.rpc('create_organization', { p_name: name, p_country: country || null, p_industry: industry || null });
  if (error) throw error;
  S.orgId = data; S.addingClient = false; S.periodId = null; await loadOrgs();
});
const createPeriod = (label, start, end) => run(async () => {
  const { data, error } = await sb.from('reporting_periods')
    .insert({ org_id: S.orgId, label, start_date: start, end_date: end }).select().single();
  if (error) throw error;
  S.periodId = data.id; await loadOrgData();
});
const lockPeriod = () => run(async () => {
  if (!confirm('Lock this period? Entries can no longer be added, changed or deleted.')) return;
  const { error } = await sb.from('reporting_periods').update({ status: 'locked' }).eq('id', S.periodId);
  if (error) throw error;
  await loadOrgData(); say('Period locked.', 'ok');
});
const setGwp = (v) => run(async () => {
  const { error } = await sb.from('reporting_periods').update({ gwp_version: v }).eq('id', S.periodId);
  if (error) throw error;
  await loadOrgData(); say(`GWP set changed to ${v}. Per-gas entries were recalculated.`, 'ok');
});
const setSector = (v) => run(async () => {
  const { data, error } = await sb.from('organizations').update({ industry: v || null }).eq('id', S.orgId).select('id');
  if (error) throw error;
  if (!data.length) throw new Error('The database did not allow changing the sector. Your account may not be an owner or admin of this client.');
  const o = S.orgs.find((x) => x.id === S.orgId); if (o) o.industry = v || null;
  say('Sector updated.', 'ok');
});
const deletePeriod = () => run(async () => {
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
const unlockPeriod = () => run(async () => {
  if (!confirm('Unlock this period? Entries can be changed again, so any report already sent may no longer match.')) return;
  const { data, error } = await sb.from('reporting_periods').update({ status: 'open' }).eq('id', S.periodId).select();
  if (error) throw error;
  if (!data.length) throw new Error('The database did not allow unlocking. Your account or a database rule is blocking it.');
  await loadOrgData(); say('Period unlocked.', 'ok');
});
const addActivity = () => run(async () => {
  const f = S.factors.find((x) => x.id === S.form.factorId);
  if (!f) throw new Error('Choose an emission factor.');
  const q = Number(S.form.quantity);
  if (!(q >= 0) || S.form.quantity === '') throw new Error('Enter a quantity of 0 or more.');
  const row = {
    org_id: S.orgId, period_id: S.periodId, factor_id: f.id, quantity: q, unit: f.unit,
    activity_date: S.form.date || null, description: S.form.description || null,
    data_quality: S.form.quality ? Number(S.form.quality) : null,
  };
  const { error } = await sb.from('activity_data').insert(row);
  if (error) throw error;
  S.form.quantity = ''; S.form.description = '';
  await loadPeriodData(); say('Entry added.', 'ok');
});
const EV_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/csv'];
const attachEvidence = (activityId, file) => run(async () => {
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
const openEvidence = async (path) => {
  const { data, error } = await sb.storage.from('evidence').createSignedUrl(path, 300);
  if (error) { say(error.message); render(); return; }
  window.open(data.signedUrl, '_blank', 'noopener');
};
const removeEvidence = (e) => run(async () => {
  if (!confirm('Remove this file?')) return;
  const { error } = await sb.from('activity_evidence').delete().eq('id', e.id);
  if (error) throw error;
  await sb.storage.from('evidence').remove([e.path]);
  await loadPeriodData();
});
const deleteActivity = (id) => run(async () => {
  if (!confirm('Delete this entry?')) return;
  const { error } = await sb.from('activity_data').delete().eq('id', id);
  if (error) throw error;
  await loadPeriodData();
});

// ── views
const sendInterest = (row) => run(async () => {
  const { error } = await sb.from('client_interest').insert(row);
  if (error) throw error;
  S.authMode = 'signin'; say('Thank you for registering. We will email you once your access is approved.', 'ok');
});

function viewInterest() {
  const field = (label, props) => { const i = h('input', props); return [i, h('div', { style: 'margin-bottom:10px' }, h('label', {}, label), i)]; };
  const [name, a] = field('Your name', { required: true, maxlength: 100 });
  const [company, b] = field('Company', { required: true, maxlength: 150 });
  const [email, c] = field('Email', { type: 'email', required: true, maxlength: 200 });
  const [phone, d] = field('Phone / WhatsApp (optional)', { type: 'tel', maxlength: 40 });
  const [city, e] = field('City and country', { maxlength: 100 });
  const [note, f] = field('What do you need? (optional)', { maxlength: 1000 });
  const sectorSel = sectorSelect({});
  const sectorBox = h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Sector'), sectorSel);
  const ok = h('input', { type: 'checkbox', required: true, style: 'width:auto' });
  return h('div', { class: 'card center' },
    h('h1', {}, 'ZSEnviro - GHG Inventories for SMEs'),
    h('p', { class: 'muted' }, 'Register your details. We will email you once your access is approved.'),
    msgBox(),
    h('form', { onsubmit: (ev) => { ev.preventDefault(); sendInterest({
      name: name.value.trim(), company: company.value.trim(), email: email.value.trim(),
      phone: phone.value.trim() || null, location: city.value.trim() || null,
      message: ((sectorSel.value ? `[Sector: ${SECTOR(sectorSel.value)[1]}] ` : '') + note.value.trim()).trim() || null }); } },
      a, b, sectorBox, c, d, e, f,
      h('label', { style: 'margin-bottom:12px' }, ok, ' I agree to be contacted using these details.'),
      h('button', { class: 'primary', style: 'width:100%' }, 'Register')),
    h('button', { class: 'link', onclick: () => { S.authMode = 'signin'; say(null); render(); } }, 'Back to sign in'));
}

function viewAuth() {
  if (S.authMode === 'interest') return viewInterest();
  const email = h('input', { type: 'email', autocomplete: 'email', required: true });
  const pass = h('input', { type: 'password', autocomplete: 'current-password', required: true, minlength: 6 });
  const up = S.authMode === 'signup';
  return h('div', { class: 'card center' },
    h('h1', {}, 'ZSEnviro - GHG Inventories for SMEs'),
    h('p', { class: 'muted' }, 'Scope 1, 2 and 3 emissions for your business.'),
    msgBox(),
    h('form', { onsubmit: (e) => { e.preventDefault(); (up ? signUp : signIn)(email.value.trim(), pass.value); } },
      h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Email'), email),
      h('div', { style: 'margin-bottom:14px' }, h('label', {}, 'Password'), pass),
      h('button', { class: 'primary', style: 'width:100%' }, up ? 'Create account' : 'Sign in')),
    h('p', { style: 'text-align:center;margin:12px 0 0' },
      h('button', { class: 'link', onclick: () => { S.authMode = up ? 'signin' : 'signup'; say(null); render(); } },
        up ? 'I already have an account' : 'Approved? Create your password'),
      h('button', { class: 'link', onclick: () => { S.authMode = 'interest'; say(null); render(); } }, 'New client? Register')));
}

const msgBox = () => (S.msg ? h('div', { class: `msg ${S.msg.kind}` }, S.msg.text) : null);

const loadPortfolio_open = async () => { S.requests = null; S.plans = null; S.addingClient = false; await loadPortfolio(); };
// ── Plans: Free / Standard / Pro / Consultant-Enterprise. The database enforces the limits; this page only shows and sets them.
//    If the plans SQL has not been run yet, loadPlan() finds nothing and the page behaves as before (no limits shown).
const PLAN_LABEL = { free: 'Free', standard: 'Standard', pro: 'Pro', enterprise: 'Consultant / Enterprise' };
async function loadPlan() {
  S.plan = null;
  if (!S.orgId) return;
  try { const { data, error } = await sb.rpc('plan_usage', { p_org: S.orgId }); if (!error && data) S.plan = data; } catch {}
}
// ── Online billing (optional). While token is empty, billing stays manual and no Upgrade button appears.
//    token = Paddle "client-side token" (public, safe here); prices = Paddle price ids. See supabase/functions/paddle-webhook.
const BILLING = { env: 'sandbox', token: '', prices: { standard: '', pro: '' } };
const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];
const billingOn = () => !!(BILLING.token && (BILLING.prices.standard || BILLING.prices.pro));
let paddleP;
const loadPaddle = () => (paddleP ??= new Promise((ok, no) => {
  const sc = document.createElement('script'); sc.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
  sc.onload = () => { try {
    if (BILLING.env === 'sandbox') window.Paddle.Environment.set('sandbox');
    window.Paddle.Initialize({ token: BILLING.token, eventCallback: (e) => { if (e?.name === 'checkout.completed') afterPayment(); } });
    ok(window.Paddle); } catch (err) { no(err); } };
  sc.onerror = () => { paddleP = null; no(new Error('Could not load the payment window. Check your connection and try again.')); };
  document.head.append(sc); }));
const afterPayment = async () => {
  say('Payment received. Your plan updates automatically within a minute.', 'ok'); render();
  const before = S.plan?.plan;
  for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 4000)); await loadPlan(); if (S.plan?.plan !== before) break; }
  render();
};
const upgrade = (plan) => run(async () => {
  if (!BILLING.prices[plan]) throw new Error('This plan is not available for online payment yet.');
  const P = await loadPaddle();
  P.Checkout.open({ items: [{ priceId: BILLING.prices[plan], quantity: 1 }], customData: { org_id: S.orgId }, customer: { email: S.session.user.email } });
});
const can = (f) => !S.plan || S.isAdmin || S.plan.limits?.['allow_' + f] === true;
const upgradeCard = (what, plan) => h('div', { class: 'card muted' }, `${what} is included from the ${plan} plan. Contact your administrator to upgrade.`);
function viewPlanBar() {
  const p = S.plan; if (!p) return null;
  const L = p.limits, u = p.used, of = (used, max, unit = '') => `${fmt(used, 1)} of ${max == null ? 'unlimited' : fmt(max, 0) + unit}`;
  const exp = p.expires_at ? new Date(p.expires_at) : null;
  const up = billingOn() && canManage() ? ['standard', 'pro'].filter((k) => BILLING.prices[k] && PLAN_ORDER.indexOf(k) > PLAN_ORDER.indexOf(p.plan))
    .map((k) => h('button', { class: 'primary', onclick: () => upgrade(k) }, `Upgrade to ${PLAN_LABEL[k]}`)) : [];
  return h('div', { class: 'card', style: 'display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center' },
    h('strong', {}, `${p.label} plan`),
    h('span', { class: 'muted' }, [`Periods ${of(u.periods, L.max_periods)}`, `Users ${of(u.members, L.max_members)}`,
      L.evidence_mb === 0 ? 'Evidence uploads not included' : `Evidence ${of(u.evidence_mb, L.evidence_mb, ' MB')}`].join(' · ')),
    exp ? h('span', { class: 'muted' }, `Valid until ${exp.toLocaleDateString()}`) : null,
    ...up,
    !up.length && p.plan !== 'enterprise' ? h('span', { class: 'muted' }, S.isAdmin ? 'Change it under "Client plans".' : 'To upgrade, contact your administrator.') : null);
}
// Administrators only: see every client's plan and change it (the database rejects anyone else)
async function loadPlans() {
  let { data, error } = await sb.from('organizations').select('id,name,plan,plan_expires_at,plan_note,billing_status').order('name');
  if (error) ({ data, error } = await sb.from('organizations').select('id,name,plan,plan_expires_at,plan_note').order('name'));
  if (error) throw new Error('Run the plans SQL in Supabase first. (' + error.message + ')');
  S.portfolio = null; S.requests = null; S.addingClient = false; S.plans = data; render();
}
const savePlan = (o, plan, day, note) => run(async () => {
  const { error } = await sb.rpc('set_org_plan', { p_org: o.id, p_plan: plan, p_expires: day ? new Date(day + 'T23:59:59').toISOString() : null, p_note: note || null });
  if (error) throw error;
  await loadPlans(); await loadPlan();
  say(`${o.name} is now on the ${PLAN_LABEL[plan]} plan.`, 'ok');
});
function viewPlans() {
  const row = (o) => {
    const sel = h('select', {}, Object.entries(PLAN_LABEL).map(([k, t]) => h('option', { value: k, selected: k === o.plan }, t)));
    const day = h('input', { type: 'date', value: o.plan_expires_at ? o.plan_expires_at.slice(0, 10) : '' });
    const note = h('input', { value: o.plan_note || '', placeholder: 'e.g. invoice 12 paid' });
    return h('tr', {}, h('td', {}, o.name), h('td', {}, sel), h('td', {}, day), h('td', {}, note),
      h('td', { class: 'muted' }, o.billing_status ? `Online: ${o.billing_status}` : 'Manual'),
      h('td', {}, h('button', { class: 'primary', onclick: () => savePlan(o, sel.value, day.value, note.value.trim()) }, 'Save')));
  };
  return h('div', { class: 'card' }, h('h2', {}, 'Client plans'),
    h('p', { class: 'muted', style: 'margin-top:0' }, 'Only administrators can change plans. Leave the date empty for no expiry. After the date a paid plan falls back to Free; existing data is kept and only new entries beyond the Free limits are blocked. A client who pays online is updated automatically; a manual change here is replaced by their next payment event.'),
    h('div', { class: 'row', style: 'margin-bottom:10px' }, h('button', { onclick: () => { S.plans = null; say(null); render(); } }, 'Back')),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Client', 'Plan', 'Valid until', 'Note', 'Billing', ''].map((t) => h('th', {}, t)))), h('tbody', {}, (S.plans ?? []).map(row)))));
}

function viewHeader() {
  const orgSel = h('select', { onchange: (e) => run(async () => { S.requests = null; S.plans = null; S.orgId = e.target.value; S.periodId = null; await loadOrgData(); }) },
    S.orgs.map((o) => h('option', { value: o.id, selected: o.id === S.orgId }, o.name)));
  return h('header', {},
    h('h1', {}, 'ZSEnviro - GHG Inventories for SMEs'),
    h('div', { class: 'row' },
      S.orgs.length ? h('div', {}, orgSel) : null,
      S.orgs.length ? h('button', { onclick: () => run(loadPortfolio_open) }, 'Portfolio') : null,
      S.isAdmin && S.orgId ? h('button', { class: 'primary', onclick: () => { S.requests = null; S.plans = null; S.addingClient = true; render(); } }, '+ Add client') : null,
      S.isAdmin && S.orgId ? h('button', { style: 'color:var(--err)', onclick: removeClient }, 'Remove client') : null,
      S.isAdmin ? h('button', { onclick: () => run(loadPlans) }, 'Client plans') : null,
      S.isAdmin ? h('button', { onclick: () => run(openRequests) }, 'Access requests') : null,
      h('button', { onclick: signOut }, 'Sign out')));
}


// ── Access requests (administrators only): list who registered, approve or remove them without opening Supabase
const escLike = (v) => String(v).replace(/[\\%_]/g, '\\$&');
async function loadRequests() {
  let r = await sb.from('client_interest').select('*').order('created_at', { ascending: false });
  if (r.error) r = await sb.from('client_interest').select('*');
  if (r.error) throw r.error;
  const a = await sb.from('approved_clients').select('email');
  if (a.error) throw a.error;
  const seen = new Map();
  for (const x of r.data || []) {
    const k = String(x.email || '').trim().toLowerCase();
    if (!k) continue;
    if (seen.has(k)) seen.get(k).count++;
    else seen.set(k, { ...x, email: String(x.email).trim(), approved: false, count: 1 });
  }
  for (const x of a.data || []) {
    const k = String(x.email || '').trim().toLowerCase();
    if (!k) continue;
    if (seen.has(k)) seen.get(k).approved = true;
    else seen.set(k, { email: k, approved: true, count: 0, manual: true });
  }
  S.requests = [...seen.values()].sort((x, y) => x.approved - y.approved);
}
const openRequests = async () => { S.portfolio = null; S.addingClient = false; await loadRequests(); };
const dbBlocked = () => new Error('The database did not allow this. Run the access-requests SQL in Supabase first, and check that your account is an administrator.');
const approveClient = (email) => run(async () => {
  if (!confirm(`Approve ${email}? They will be able to create a password and sign in.`)) return;
  const { error } = await sb.from('approved_clients').insert({ email: email.trim().toLowerCase() });
  if (error && error.code !== '23505') throw /row-level security|permission/i.test(error.message) ? dbBlocked() : error;
  await loadRequests();
  say(`${email} is approved. Use "Email in Gmail" or "Copy message" to let them know.`, 'ok');
});
const removeApproval = (email) => run(async () => {
  if (!confirm(`Remove approval for ${email}?\n\nThey will not be able to create a new account. If they already have an account, it stays until you delete it in Supabase under Authentication > Users.`)) return;
  const { data, error } = await sb.from('approved_clients').delete().ilike('email', escLike(email.trim())).select();
  if (error) throw /row-level security|permission/i.test(error.message) ? dbBlocked() : error;
  if (!data?.length) throw dbBlocked();
  await loadRequests();
  say(`Approval removed for ${email}.`, 'ok');
});
const deleteRequest = (email) => run(async () => {
  if (!confirm(`Delete every registration request from ${email}? This cannot be undone.`)) return;
  const { data, error } = await sb.from('client_interest').delete().ilike('email', escLike(email.trim())).select();
  if (error) throw /row-level security|permission/i.test(error.message) ? dbBlocked() : error;
  if (!data?.length) throw dbBlocked();
  await loadRequests();
  say(`Requests from ${email} deleted.`, 'ok');
});
const approvalText = (r) => `${r.name ? `Hello ${r.name},` : 'Hello,'}\n\nYour access to ZSEnviro is approved.\n\n1. Open ${location.origin + location.pathname}\n2. Click "Approved? Create your password"\n3. Enter this email address and choose a password.\n\nIf you are asked to confirm your email, click the link we send you, then sign in.\n\nRegards,\nZSEnviro`;
const gmailLink = (r) => {
  const me = S.session?.user?.email || '';
  const acct = /@(gmail|googlemail)\.com$/i.test(me) ? `&authuser=${encodeURIComponent(me)}` : '';
  return `https://mail.google.com/mail/?view=cm&fs=1${acct}&to=${encodeURIComponent(r.email)}&su=${encodeURIComponent('Your ZSEnviro access is approved')}&body=${encodeURIComponent(approvalText(r))}`;
};
const copyApproval = async (r) => {
  try { await navigator.clipboard.writeText(approvalText(r)); say('Message copied. Paste it into WhatsApp, Gmail or any other app.', 'ok'); }
  catch { say('Could not copy the message. Use "Email in Gmail" instead.'); }
  render();
};
function viewRequests() {
  const rows = S.requests ?? [];
  const th = (t) => h('th', { style: 'text-align:left;padding:6px 8px' }, t);
  const td = (t, st = '') => h('td', { style: `padding:6px 8px;vertical-align:top;${st}` }, t);
  const when = (r) => { const d = r.created_at ? new Date(r.created_at) : null; return d && !isNaN(d) ? d.toLocaleString() : ''; };
  const bad = 'color:var(--err)';
  const actions = (r) => h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
    r.approved
      ? [h('span', {}, 'Approved'),
         h('a', { href: gmailLink(r), target: '_blank', rel: 'noopener' }, 'Email in Gmail'),
         h('button', { onclick: () => copyApproval(r) }, 'Copy message'),
         h('button', { style: bad, onclick: () => removeApproval(r.email) }, 'Remove approval')]
      : [h('button', { class: 'primary', onclick: () => approveClient(r.email) }, 'Approve'),
         h('button', { style: bad, onclick: () => deleteRequest(r.email) }, 'Delete request')]);
  return h('div', { class: 'card' },
    h('h2', {}, 'Access requests'),
    h('p', { class: 'muted', style: 'margin-top:0' }, `${rows.filter((r) => !r.approved).length} waiting for approval, ${rows.filter((r) => r.approved).length} approved. Each email is shown once, with its latest request.`),
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('button', { onclick: () => run(loadRequests) }, 'Refresh'),
      h('button', { onclick: () => { S.requests = null; S.plans = null; say(null); render(); } }, 'Back')),
    rows.length ? h('div', { style: 'overflow-x:auto' }, h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px' },
      h('thead', {}, h('tr', {}, ['Received', 'Name', 'Company', 'Email', 'Phone', 'Location and message', ''].map(th))),
      h('tbody', {}, rows.map((r) => h('tr', { style: 'border-top:1px solid #0002' },
        td(when(r)), td(r.name || (r.manual ? '(added in Supabase)' : '')), td(r.company || ''),
        td(r.count > 1 ? `${r.email} (${r.count} requests)` : r.email), td(r.phone || ''),
        td([r.location, r.message].filter(Boolean).join(' · '), 'max-width:280px'),
        td(actions(r)))))))
      : h('p', { class: 'muted' }, 'No requests to show. If you expect some, run the access-requests SQL in Supabase so administrators can read them.'));
}

// ── Portfolio dashboard (all clients you can access, latest period each)
async function loadPortfolio() {
  const [p, t] = await Promise.all([
    sb.from('reporting_periods').select('id,org_id,label,start_date,end_date,status'),
    sb.from('v_period_totals').select('*'),
  ]);
  if (p.error) throw p.error;
  if (t.error) throw t.error;
  const tot = new Map(t.data.map((x) => [x.period_id, x]));
  const nums = (per) => { const r = (per && tot.get(per.id)) || {}; return { s1: +r.scope1_tco2e || 0, s2: +r.scope2_location_tco2e || 0, s3: +r.scope3_tco2e || 0 }; };
  S.portfolio = S.orgs.map((o) => {
    const per = p.data.filter((x) => x.org_id === o.id).sort((a, b) => b.end_date.localeCompare(a.end_date));
    const cur = per[0], prev = per[1];
    const c = nums(cur), total = c.s1 + c.s2 + c.s3, pv = nums(prev), ptotal = pv.s1 + pv.s2 + pv.s3;
    const checks = cur ? [c.s1 > 0, c.s2 > 0, cur.status === 'locked'] : [false, false, false];
    return { org: o, cur, total, change: prev && ptotal > 0 ? ((total - ptotal) / ptotal) * 100 : null,
      s1: c.s1, s2: c.s2, s3: c.s3, ready: checks.filter(Boolean).length, lv: regLevels(o.industry, o.id) };
  });
}
function viewPortfolio() {
  const rows = S.portfolio ?? [];
  const by = S.pfSort || 'ready';
  const sorted = [...rows].sort((a, b) => by === 'name' ? a.org.name.localeCompare(b.org.name) : by === 'total' ? b.total - a.total : a.ready - b.ready || a.org.name.localeCompare(b.org.name));
  const tile = (k, v, u = '') => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'u' }, u));
  const open = (r) => run(async () => { S.portfolio = null; S.orgId = r.org.id; S.periodId = r.cur?.id ?? null; await loadOrgData(); });
  const tag = (r) => r.lv ? [['CSRD', r.lv.csrd], ['CBAM', r.lv.cbam], ['UK CBAM', r.lv.ukcbam], ['EUDR', r.lv.eudr], ['Buyer', r.lv.buyer], ['US-CA', r.lv.ca253], ['DPP', r.lv.dpp], ['CSDDD', r.lv.csddd], ['PK', r.lv.pksecp], ['ISSB', r.lv.issb]].filter(([, l]) => l !== 'N').map(([n, l]) => `${n}${l === 'L' ? '' : '?'}`).join(', ') || '-' : '-';
  const exportCsv = () => download('zsenviro-portfolio.csv', toCsv([
    ['Client', 'Sector', 'Latest period', 'Status', 'Scope 1 tCO2e', 'Scope 2 (location) tCO2e', 'Scope 3 tCO2e', 'Total tCO2e', 'Change vs previous %', 'Readiness (of 3)'],
    ...sorted.map((r) => [r.org.name, SECTOR(r.org.industry)?.[1] ?? '', r.cur?.label ?? '', r.cur?.status ?? '', r.s1, r.s2, r.s3, r.total, r.change == null ? '' : r.change.toFixed(1), r.ready])]), 'text/csv');
  const th = (t) => h('th', { style: 'text-align:left;padding:6px 8px' }, t);
  const td = (t, st = '') => h('td', { style: `padding:6px 8px;${st}` }, t);
  return h('div', { class: 'card' },
    h('h2', {}, 'Portfolio'),
    h('div', { class: 'tiles' },
      tile('Clients', String(rows.length)),
      tile('Latest periods locked', `${rows.filter((r) => r.cur?.status === 'locked').length} of ${rows.filter((r) => r.cur).length}`),
      tile('Combined total', fmt(rows.reduce((n, r) => n + r.total, 0), 1), 'tCO2e, latest period per client'),
      tile('CBAM likely', String(rows.filter((r) => r.lv?.cbam === 'L').length), 'clients')),
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('select', { onchange: (e) => { S.pfSort = e.target.value; render(); } },
        [['ready', 'Needs attention first'], ['total', 'Largest footprint first'], ['name', 'Name']].map(([v, t]) => h('option', { value: v, selected: by === v }, t))),
      h('button', { onclick: exportCsv }, 'Export CSV'),
      h('button', { onclick: () => { S.portfolio = null; render(); } }, 'Back to client')),
    h('div', { style: 'overflow-x:auto' }, h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px' },
      h('thead', {}, h('tr', {}, ['Client', 'Sector', 'Period', 'Total tCO2e', 'vs previous', 'Readiness', 'Exposure', ''].map(th))),
      h('tbody', {}, sorted.map((r) => h('tr', { style: 'border-top:1px solid #0002' },
        td(r.org.name), td(SECTOR(r.org.industry)?.[1]?.split(' (')[0] ?? 'Not set'),
        td(r.cur ? `${r.cur.label} (${r.cur.status})` : 'No period'),
        td(r.cur ? fmt(r.total, 2) : '-', 'text-align:right'),
        td(r.change == null ? '-' : `${r.change > 0 ? '+' : ''}${fmt(r.change, 1)}%`, 'text-align:right'),
        td(`${r.ready}/3`, r.ready < 3 ? 'font-weight:600' : ''), td(tag(r)),
        td(h('button', { onclick: () => open(r) }, 'Open'))))))),
    h('p', { class: 'muted', style: 'font-size:13px' }, 'Readiness counts three checks on the latest period: Scope 1 recorded, Scope 2 recorded, period locked. Exposure comes from the sector (a ? means possible). Open a client for the full regulatory checklist.'));
}

// ── SME sectors (group, label, priority, buyer/export pressure, typical emission sources)
// Priority: 1 = target first (buyer/export pressure + reuse of existing energy/environment expertise), 2 = next, 3 = entry-level / simple
const SECTORS = [
  ['textile_apparel', 'Textiles & apparel (spinning, weaving, knitting, garments)', 'Textiles & related (core target)', 1, 'Export buyers and brands request supplier data (EU CSRD, SBTi supply chains).', 'Boilers and steam, electricity, diesel generators, purchased fabric/yarn/fibre, transport, wastewater.'],
  ['dyeing_finishing', 'Dyeing, printing & finishing units', 'Textiles & related (core target)', 1, 'Tier-2 suppliers to garment exporters; heavy wet-processing energy.', 'Boiler fuel (gas/coal/biomass), steam, electricity, chemicals, wastewater treatment.'],
  ['home_textiles', 'Home textiles & towels', 'Textiles & related (core target)', 1, 'Export-driven; same buyer data requests as apparel.', 'Process heat, electricity, cotton/yarn purchases, packaging, freight.'],
  ['leather_footwear', 'Leather, tanning & footwear', 'Textiles & related (core target)', 1, 'Brand and retailer supply-chain pressure; tanning process heat.', 'Process heat and steam, electricity, chemicals, wastewater, purchased hides/materials.'],
  ['garment_accessories', 'Garment accessories & trims (buttons, zips, labels, packaging)', 'Textiles & related (core target)', 2, 'Suppliers to garment makers asked for product-level data.', 'Electricity, metals/plastics purchased, packaging, transport.'],

  ['food_beverage', 'Food & beverage processing', 'Other manufacturing', 2, 'Retailer and export buyer requirements.', 'Refrigeration refrigerants, boilers, electricity, packaging, transport.'],
  ['packaging_paper_printing', 'Packaging, paper & printing', 'Other manufacturing', 2, 'Supply brand owners; energy-intensive.', 'Electricity, boilers/dryers, purchased paper/board, solvents, transport.'],
  ['plastics_chemicals', 'Plastics & chemicals', 'Other manufacturing', 2, 'Tier-2/3 suppliers; chemicals regulation and buyer audits.', 'Process energy, electricity, purchased resins/chemicals, process emissions.'],
  ['metal_auto_engineering', 'Metal fabrication, auto parts & engineering', 'Other manufacturing', 2, 'Tier-2/3 suppliers to OEMs; EU importers of CBAM goods (iron, steel, aluminium) need verified embedded-emissions data.', 'Electricity, natural gas, furnaces, purchased metals, transport.'],
  ['furniture_wood', 'Furniture & wood products', 'Other manufacturing', 3, 'Export-oriented; materials-heavy Scope 3.', 'Electricity, boilers/kilns, purchased timber/board, transport.'],
  ['sports_surgical_light', 'Sports goods, surgical instruments & light manufacturing', 'Other manufacturing', 2, 'Export buyers; relevant for Pakistan clusters (Sialkot).', 'Electricity, gas, purchased metals/synthetics, packaging, freight.'],
  ['iron_steel', 'Iron & steel (mills, re-rolling, foundries, castings)', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Electricity (arc furnaces), natural gas, coal/coke, process emissions, purchased scrap/ore/alloys, transport.'],
  ['aluminium', 'Aluminium (smelting, casting, extrusion, products)', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Electricity, natural gas, process emissions (anodes, PFCs), purchased alumina/scrap, transport.'],
  ['cement_clinker', 'Cement & clinker', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Kiln fuel (coal, petcoke, gas), calcination process emissions, electricity, transport.'],
  ['fertilisers', 'Fertilisers (ammonia, nitric acid, urea, mixed)', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Natural gas feedstock and fuel, process N2O and CO2, electricity, transport.'],

  ['logistics_freight', 'Logistics, freight & warehousing', 'Services & logistics', 2, 'Customers need transport emissions for their Scope 3.', 'Fleet fuel, warehouse energy, refrigerated transport refrigerants, subcontracted freight.'],
  ['hospitality_retail', 'Hospitality, restaurants & retail', 'Services & logistics', 3, 'Chain and franchise reporting; simple inventory.', 'Electricity, gas, refrigerants, waste, purchased goods.'],
  ['agriculture_agri', 'Agriculture & agri-processing', 'Services & logistics', 3, 'Export and retailer requirements; needs specialised factors.', 'Fertiliser, irrigation energy, diesel, livestock, land use, processing energy.'],
  ['construction_real_estate', 'Construction & real estate', 'Services & logistics', 3, 'Tender and green-building requirements.', 'Equipment fuel, electricity, purchased cement/steel (embodied), transport.'],
  ['it_offices', 'IT, consulting & other offices', 'Services & logistics', 3, 'Entry-level package; low complexity, enterprise client requests.', 'Electricity, business travel, commuting, cloud/IT purchases.'],

  ['energy_env_services', 'Energy & environmental services', 'Existing client base', 1, 'Current client base; reuse existing expertise and factors.', 'Fuel, electricity, fleet, field operations, purchased services.'],
  ['other', 'Other', 'Other', 3, '', ''],
];
const SECTOR = (k) => SECTORS.find((x) => x[0] === k);
const PRIORITY = { 1: 'High priority', 2: 'Medium priority', 3: 'Entry-level' };
function sectorSelect(props = {}, current = '') {
  const groups = [...new Set(SECTORS.map((x) => x[2]))];
  return h('select', props, h('option', { value: '' }, 'Select sector…'),
    groups.map((g) => h('optgroup', { label: g },
      SECTORS.filter((x) => x[2] === g).map((x) => h('option', { value: x[0], selected: x[0] === current }, x[1])))));
}
function sectorNote(key) {
  const x = SECTOR(key);
  if (!x || !x[4]) return null;
  const lv = regLevels(key);
  return h('p', { class: 'muted', style: 'margin:6px 0 0;font-size:13px' },
    h('strong', {}, PRIORITY[x[3]]), ` - ${x[4]} Typical sources: ${x[5]}`,
    lv ? ` Regulation: CSRD value-chain ${LEVEL[lv.csrd].toLowerCase()}, CBAM ${LEVEL[lv.cbam].toLowerCase()}, buyer requests ${LEVEL[lv.buyer].toLowerCase()}.${EXTRA_REGS.filter(([k]) => lv[k] !== 'N').map(([k, n]) => ` ${n} ${LEVEL[lv[k]].toLowerCase()}.`).join('')}` : '');
}


// ── Regulatory mapping (status as researched on 15 Dec 2026; verify before relying on it)
const REGS = {
  csrd: {
    name: 'CSRD value-chain data requests (EU)',
    status: 'Omnibus I (Directive (EU) 2026/470) entered into force on 18 March 2026. CSRD now applies only to companies with more than 1,000 employees and EUR 450m turnover. Suppliers with up to 1,000 employees can decline requests that go beyond the voluntary SME standard (VSME). Member States transpose by 19 March 2027; revised ESRS apply from FY2027.',
    meaning: 'Large EU buyers still ask suppliers for data, but a small supplier can limit the answer to VSME-style information: Scope 1, Scope 2 and energy use, with Scope 3 as optional.',
  },
  cbam: {
    name: 'CBAM (EU importers of cement, iron and steel, aluminium, fertilisers, electricity, hydrogen)',
    status: 'The definitive regime applies from 1 January 2026. EU importers above 50 tonnes of CBAM goods a year must be authorised declarants. Certificates for 2026 imports are bought and surrendered from February 2027, and the first annual declaration is due by 30 September 2027. Actual embedded emissions can be used only if verified by an accredited verifier; otherwise default values apply.',
    meaning: 'The obligation sits with the EU importer, who needs installation-level direct and indirect embedded emissions per tonne of product from the non-EU producer.',
  },
  buyer: {
    name: 'Buyer, brand and lender requests (SBTi, CDP, bank questionnaires)',
    status: 'Voluntary but commercially binding for exporters and suppliers to large brands.',
    meaning: 'Usually asks for Scope 1 and 2 totals, a Scope 3 screening, the method and emission factors used, and data quality.',
  },
  ukcbam: {
    name: 'UK CBAM (UK importers of aluminium, cement, fertiliser, hydrogen, iron and steel)',
    status: 'Starts 1 January 2027 for specified goods only. UK importers register with HMRC if imports exceed GBP 50,000 in 12 months. Verified actual emissions or default values can be used. Indirect emissions are not included before 2029 at the earliest. The first accounting period is calendar 2027, with payment due end of May 2028. Applies to this client only if it exports these goods to the UK.',
    meaning: 'The UK importer will ask the producer for direct embedded emissions per tonne of product, ideally verified.',
  },
  ca253: {
    name: 'California climate disclosure (SB 253) - data requests from US buyers',
    status: 'Applies to US companies with global revenue above USD 1 billion that do business in California; it does not bind foreign suppliers directly. First Scope 1 and 2 reports were due around 10 November 2026. On 9 November 2026 the Ninth Circuit left the Scope 1 and 2 requirement in place but blocked the Scope 3 requirement of SB 253 and all of SB 261 while the litigation continues, so no Scope 3 mandate currently stands behind US buyer requests. Litigation is ongoing; check for updates.',
    meaning: 'Large US brands buying from this client may still request Scope 1 and 2 data. Supplier data for their Scope 3 is voluntary for now, but buyers may keep asking, with documented method and data quality.',
  },
  dpp: {
    name: 'EU Digital Product Passport for textiles (ESPR)',
    status: 'The Commission plans to adopt the ESPR delegated act for textiles in Q4 2027 (indicative; may change). No date yet when passport duties apply to apparel. Likely data: product identification, fibre composition, origin, repair, reuse and recycling information, and the economic operators involved.',
    meaning: 'Not yet an obligation. EU buyers will later need product-level data from suppliers, so factory data kept per product now will help.',
  },
  csddd: {
    name: 'EU supply-chain due diligence (CSDDD)',
    status: 'After Omnibus I, it covers only companies with more than 5,000 employees and EUR 1.5 billion turnover. Member States transpose by 26 July 2028. The duty to adopt climate transition plans was repealed. Information requests to partners with fewer than 5,000 employees must be necessary and proportionate.',
    meaning: 'About human rights and environmental due diligence rather than emissions. Large EU buyers may still send questionnaires to textile and leather suppliers.',
  },
  eudr: {
    name: 'EU Deforestation Regulation (EUDR) - wood, rubber, cattle, soy, palm oil, cocoa, coffee and derived products',
    status: 'Applies from 30 December 2026 to large and medium operators and from 30 June 2027 to micro and small operators. EU buyers must show their products are deforestation-free (land cleared after 31 December 2020), legally produced and traceable to plot geolocation. Scope of derived products such as leather was being revised in 2026, so confirm the final list. Checked 17 Dec 2026; verify before advising.',
    meaning: 'The obligation sits with EU operators and traders, who will pass requests down to suppliers for commodity origin, plot coordinates and legality evidence. This is separate from carbon reporting.',
  },
  issb: {
    name: 'National climate disclosure based on IFRS S2 (ISSB)',
    status: 'As of April 2026, 28 jurisdictions had adopted the ISSB standards on a voluntary or mandatory basis and 12 more planned to. Scope, dates and assurance rules differ by country (usually listed companies first), so check the local regulator for this client.',
    meaning: 'Applies mainly to listed or regulated companies. Others may be asked for the same data by banks, investors or listed customers. IFRS S2 expects Scope 1, 2 and 3 emissions, with climate risks and governance.',
  },
  pksecp: {
    name: 'Pakistan SECP sustainability reporting (IFRS S1 and S2)',
    status: 'SECP is adopting IFRS S1 and S2 in phases for listed companies, based on total assets, turnover and employees: Phase 1 from periods beginning on or after 1 July 2025, Phase 2 from July 2026, and Phase 3 from 2027, when unlisted licensed and public interest companies are also covered. Assurance starts in the second year of reporting. Check the SECP notification for which phase and which companies apply.',
    meaning: 'Applies to listed or regulated companies. Others may be asked for the same data by banks or listed customers. IFRS S2 expects Scope 1, 2 and 3 emissions, with climate risks and governance.',
  },
};
// exposure per sector: [csrd, cbam, buyer] as L = likely, P = possible, N = unlikely
const EXPOSURE = {
  textile_apparel: ['L','N','L'], dyeing_finishing: ['L','N','L'], home_textiles: ['L','N','L'], leather_footwear: ['L','N','L'], garment_accessories: ['L','N','L'],
  food_beverage: ['L','N','L'], packaging_paper_printing: ['L','N','L'], plastics_chemicals: ['L','P','L'], metal_auto_engineering: ['L','L','L'], iron_steel: ['L','L','L'], aluminium: ['L','L','L'], cement_clinker: ['L','L','L'], fertilisers: ['L','L','L'],
  furniture_wood: ['L','N','L'], sports_surgical_light: ['L','N','L'], logistics_freight: ['P','N','P'], hospitality_retail: ['P','N','P'],
  agriculture_agri: ['P','P','P'], construction_real_estate: ['P','P','P'], it_offices: ['P','N','P'], energy_env_services: ['P','N','P'], other: ['P','N','P'],
};
const US_SECTORS = new Set(['textile_apparel','dyeing_finishing','home_textiles','leather_footwear','garment_accessories','sports_surgical_light','furniture_wood','food_beverage']);
const DPP_SECTORS = new Set(['textile_apparel','dyeing_finishing','home_textiles']);
const DD_SECTORS = new Set(['textile_apparel','dyeing_finishing','home_textiles','leather_footwear','garment_accessories','food_beverage','agriculture_agri']);
const EUDR_SECTORS = new Set(['furniture_wood','packaging_paper_printing','leather_footwear','food_beverage','agriculture_agri']);
const EXTRA_REGS = [['eudr', 'EU Deforestation Regulation'], ['ukcbam', 'UK CBAM'], ['ca253', 'California SB 253 buyer data requests'], ['dpp', 'EU textile product passport'], ['csddd', 'EU supply-chain due diligence'], ['pksecp', 'Pakistan SECP sustainability reporting'], ['issb', 'National climate disclosure (IFRS S2 based)']];
// Rules by the client's own country. Add a country here (data only) and it appears in that client's readiness tab.
const ISSB_COUNTRIES = ['AU','BD','BR','CA','CL','CN','GB','GH','HK','ID','JO','JP','KE','KR','LK','MX','MY','NG','PH','QA','RW','SG','TH','TR','TW','TZ','ZM'];
const HOME_REGS = Object.fromEntries([['PK', ['pksecp']], ...ISSB_COUNTRIES.map((c) => [c, ['issb']])]);
const HOME_NOTES = {
  AU: 'Australia: climate reporting based on IFRS S2 (AASB S2) applies from 1 January 2025, phased in by company size.',
  GB: 'United Kingdom: UK SRS S1 and S2 were issued on 25 February 2026 and are voluntary for now. The FCA has proposed making them mandatory for listed companies.',
  SG: 'Singapore: IFRS S2 only, phased in for listed companies over 2025 to 2027.',
};
// where the client sells or exports; stored in the same saved setting as the other client answers (no schema change)
const MARKETS = [['eu', 'EU'], ['uk', 'United Kingdom'], ['us', 'United States']];
const mkGet = (id) => { const c = coGet(id); return Array.isArray(c.mk) ? c.mk : (c.v === 'yes' ? ['eu'] : []); };
const mkKnown = (id) => { const c = coGet(id); return Array.isArray(c.mk) ? c.mk.length > 0 : (c.v === 'yes' || c.v === 'no'); };
const mkSave = (id, mk) => { ssave(id, 'eu_exports', null, { ...coGet(id), mk, v: mk.length ? (mk.includes('eu') ? 'yes' : 'no') : '' }); render(); };
const LEVEL = { L: 'Likely', P: 'Possible', N: 'Unlikely' };
const euGet = (id) => sget(id, 'eu_exports', null).v || '';
// company size and listing are stored beside the EU-export answer (same saved setting, no new table)
const coGet = (id) => sget(id, 'eu_exports', null);
const empGet = (id) => { const n = Number(coGet(id).emp); return n > 0 ? n : 0; };
const listedGet = (id) => coGet(id).listed || '';
// inventory boundary and base-year policy live in the same saved setting (no schema change)
const BOUNDARIES = [['', 'Not set'], ['operational', 'Operational control'], ['financial', 'Financial control'], ['equity', 'Equity share']];
const bndGet = (id) => coGet(id).bnd || '';
const bndName = (id) => (BOUNDARIES.find((b) => b[0] === bndGet(id)) || [])[1] || '';
const baseYearGet = (id) => Number(coGet(id).baseYear) || 0;
const baseSet = (id) => baseYearGet(id) > 0 && Number(coGet(id).thr) > 0;
const sizeNotes = (id) => {
  const e = empGet(id), out = [];
  if (e > 0 && e <= 1000) out.push(`With ${e.toLocaleString()} employees this client is below the 1,000-employee CSRD line, so it can decline EU buyer requests beyond the voluntary SME standard (VSME).`);
  if (e > 1000) out.push(`With ${e.toLocaleString()} employees this client may be in CSRD scope itself if turnover also exceeds EUR 450m. Confirm turnover.`);
  if (e > 0 && e <= 5000) out.push('Below the 5,000-employee CSDDD line, so buyer due-diligence requests must be necessary and proportionate.');
  if (e > 5000) out.push(`With ${e.toLocaleString()} employees this client may be in CSDDD scope itself if turnover also exceeds EUR 1.5bn. Confirm turnover.`);
  return out;
};
// orgId is passed only where the client's own EU-export answer (saved in this browser) should adjust the sector exposure
const regLevels = (key, orgId) => {
  const e = EXPOSURE[key]; if (!e) return null;
  const lv = { csrd: e[0], cbam: e[1], buyer: e[2], ukcbam: e[1], ca253: US_SECTORS.has(key) ? 'P' : 'N', dpp: DPP_SECTORS.has(key) ? 'P' : 'N', csddd: DD_SECTORS.has(key) ? 'P' : 'N', pksecp: 'N', issb: 'N', eudr: EUDR_SECTORS.has(key) ? 'P' : 'N' }, mk = orgId ? mkGet(orgId) : [], known = !!orgId && mkKnown(orgId), eu = known ? (mk.includes('eu') ? 'yes' : 'no') : '';
  const co = orgId && S.orgs.find((o) => o.id === orgId); if (co) for (const k of HOME_REGS[co.country_code] || []) lv[k] = listedGet(orgId) === 'yes' ? 'L' : 'P';
  if (known) { lv.ukcbam = mk.includes('uk') ? lv.ukcbam : 'N'; lv.ca253 = mk.includes('us') ? 'P' : 'N'; if (eu === 'no') lv.dpp = 'N'; }
  const emp = orgId ? empGet(orgId) : 0;
  if (emp > 1000 && lv.csrd !== 'N') lv.csrd = 'L';
  if (emp > 5000 && DD_SECTORS.has(key)) lv.csddd = 'L';
  if (eu === 'yes' && (key === 'furniture_wood' || key === 'packaging_paper_printing')) lv.eudr = 'L';
  if (eu === 'no') { lv.cbam = 'N'; lv.eudr = 'N'; if (lv.csrd === 'L') lv.csrd = 'P'; } else if (eu === 'yes' && lv.csrd === 'P') lv.csrd = 'L';
  return lv;
};

// ── Energy in kWh. Fuel conversions use the US EPA GHG Emission Factors Hub (Jan 2025) heat contents (higher heating value):
// diesel 0.138 mmBtu/gal, motor gasoline 0.125 mmBtu/gal, natural gas 0.001026 mmBtu/scf; 1 mmBtu = 293.071 kWh, 1 gal = 3.78541 L, 1 scf = 0.0283168 m3
const KWH_PER = { diesel_litre: 10.684, petrol_litre: 9.677, gas_m3: 10.619 };
function energySummary(acts, isMkt) {
  const by = {}, add = (k, v) => { by[k] = (by[k] || 0) + v; };
  let unconverted = 0;
  for (const a of acts) {
    if (isMkt(a)) continue; // market-based Scope 2 repeats the same electricity
    const f = factorOf(a), cat = f?.category ?? '', type = f?.activity_type ?? '', q = +a.quantity || 0, u = a.unit;
    if (a.scope === 2 && cat === 'purchased_electricity') { if (u === 'kWh') add('Electricity', q); else unconverted++; continue; }
    if (a.scope !== 1 || !/combustion/.test(cat)) continue;
    const name = /diesel/i.test(type) ? 'Diesel' : /petrol|gasoline/i.test(type) ? 'Petrol' : /natural_gas/i.test(type) ? 'Natural gas' : type.replaceAll('_', ' ');
    if (u === 'kWh' || u === 'kWh_gross') add(name, q);
    else if (u === 'litre' && name === 'Diesel') add(name, q * KWH_PER.diesel_litre);
    else if (u === 'litre' && name === 'Petrol') add(name, q * KWH_PER.petrol_litre);
    else if (u === 'm3' && name === 'Natural gas') add(name, q * KWH_PER.gas_m3);
    else unconverted++;
  }
  return { by, total: Object.values(by).reduce((n, v) => n + v, 0), unconverted };
}
function energyItem(acts, isMkt) {
  const e = energySummary(acts, isMkt), parts = Object.entries(e.by).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v, 0)}`);
  const note = e.total > 0
    ? `Total ${fmt(e.total, 0)} kWh (${parts.join('; ')}).${e.unconverted ? ` ${e.unconverted} energy entries could not be converted to kWh.` : ''} Fuels use EPA heat contents (higher heating value); VSME asks for energy by source.`
    : 'No electricity or fuel entries found for this period.';
  return { label: 'Total energy consumption (kWh) by source', kind: 'auto', ok: e.total > 0 && e.unconverted === 0, note };
}

// Checklist items. kind: 'auto' = worked out from the period data, 'manual' = the app does not capture it yet
function regChecklist(key, p, acts, isMkt) {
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
    manual('Human-rights and environmental risk review of own operations', 'Not tracked in this app.'),
    manual('Supplier code of conduct and questionnaire answers ready', 'Buyers may send these even below the legal threshold.'),
    manual('Grievance channel for workers', ''),
  ] });
  for (const hk of ['pksecp', 'issb']) if (lv[hk] !== 'N') out.push({ reg: hk, items: [
    core[0], core[1], core[2], core[3], core[4], core[6], core[7], core[8], core[9], core[10], core[11],
    auto('Scope 3 screening started', n(3) > 0, 'IFRS S2 expects Scope 3 disclosure.'),
    manual('Climate risks, opportunities and governance statements', 'IFRS S2 content; not captured in this app.'),
  ] });
  return out;
}

const COUNTRIES = `AF:Afghanistan|AL:Albania|DZ:Algeria|AD:Andorra|AO:Angola|AG:Antigua and Barbuda|AR:Argentina|AM:Armenia|AU:Australia|AT:Austria|AZ:Azerbaijan|BS:Bahamas|BH:Bahrain|BD:Bangladesh|BB:Barbados|BY:Belarus|BE:Belgium|BZ:Belize|BJ:Benin|BT:Bhutan|BO:Bolivia|BA:Bosnia and Herzegovina|BW:Botswana|BR:Brazil|BN:Brunei|BG:Bulgaria|BF:Burkina Faso|BI:Burundi|CV:Cabo Verde|KH:Cambodia|CM:Cameroon|CA:Canada|CF:Central African Republic|TD:Chad|CL:Chile|CN:China|CO:Colombia|KM:Comoros|CG:Congo|CD:Congo (Democratic Republic)|CR:Costa Rica|CI:Côte d’Ivoire|HR:Croatia|CU:Cuba|CY:Cyprus|CZ:Czechia|DK:Denmark|DJ:Djibouti|DM:Dominica|DO:Dominican Republic|EC:Ecuador|EG:Egypt|SV:El Salvador|GQ:Equatorial Guinea|ER:Eritrea|EE:Estonia|SZ:Eswatini|ET:Ethiopia|FJ:Fiji|FI:Finland|FR:France|GA:Gabon|GM:Gambia|GE:Georgia|DE:Germany|GH:Ghana|GR:Greece|GD:Grenada|GT:Guatemala|GN:Guinea|GW:Guinea-Bissau|GY:Guyana|HT:Haiti|HN:Honduras|HK:Hong Kong|HU:Hungary|IS:Iceland|IN:India|ID:Indonesia|IR:Iran|IQ:Iraq|IE:Ireland|IL:Israel|IT:Italy|JM:Jamaica|JP:Japan|JO:Jordan|KZ:Kazakhstan|KE:Kenya|KI:Kiribati|KW:Kuwait|KG:Kyrgyzstan|LA:Laos|LV:Latvia|LB:Lebanon|LS:Lesotho|LR:Liberia|LY:Libya|LI:Liechtenstein|LT:Lithuania|LU:Luxembourg|MO:Macao|MG:Madagascar|MW:Malawi|MY:Malaysia|MV:Maldives|ML:Mali|MT:Malta|MH:Marshall Islands|MR:Mauritania|MU:Mauritius|MX:Mexico|FM:Micronesia|MD:Moldova|MC:Monaco|MN:Mongolia|ME:Montenegro|MA:Morocco|MZ:Mozambique|MM:Myanmar|NA:Namibia|NR:Nauru|NP:Nepal|NL:Netherlands|NZ:New Zealand|NI:Nicaragua|NE:Niger|NG:Nigeria|KP:North Korea|MK:North Macedonia|NO:Norway|OM:Oman|PK:Pakistan|PW:Palau|PS:Palestine|PA:Panama|PG:Papua New Guinea|PY:Paraguay|PE:Peru|PH:Philippines|PL:Poland|PT:Portugal|PR:Puerto Rico|QA:Qatar|RO:Romania|RU:Russia|RW:Rwanda|KN:Saint Kitts and Nevis|LC:Saint Lucia|VC:Saint Vincent and the Grenadines|WS:Samoa|SM:San Marino|ST:São Tomé and Príncipe|SA:Saudi Arabia|SN:Senegal|RS:Serbia|SC:Seychelles|SL:Sierra Leone|SG:Singapore|SK:Slovakia|SI:Slovenia|SB:Solomon Islands|SO:Somalia|ZA:South Africa|KR:South Korea|SS:South Sudan|ES:Spain|LK:Sri Lanka|SD:Sudan|SR:Suriname|SE:Sweden|CH:Switzerland|SY:Syria|TW:Taiwan|TJ:Tajikistan|TZ:Tanzania|TH:Thailand|TL:Timor-Leste|TG:Togo|TO:Tonga|TT:Trinidad and Tobago|TN:Tunisia|TR:Türkiye|TM:Turkmenistan|TV:Tuvalu|UG:Uganda|UA:Ukraine|AE:United Arab Emirates|GB:United Kingdom|US:United States|UY:Uruguay|UZ:Uzbekistan|VU:Vanuatu|VA:Vatican City|VE:Venezuela|VN:Vietnam|YE:Yemen|ZM:Zambia|ZW:Zimbabwe`.split('|').map((x) => x.split(':'));

function viewCreateOrg() {
  const name = h('input', { required: true, placeholder: 'e.g. Acme Textiles Ltd' });
  const country = h('select', {}, h('option', { value: '' }, 'Select country…'),
    COUNTRIES.map(([code, label]) => h('option', { value: code }, `${label} (${code})`)));
  const note = h('div', {});
  const sector = sectorSelect({ onchange: (e) => { note.replaceChildren(sectorNote(e.target.value) || ''); } });
  return h('div', { class: 'card' },
    h('h2', {}, S.addingClient ? 'Add a client company' : 'Create your organization'),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); createOrg(name.value.trim(), country.value.trim().toUpperCase(), sector.value); } },
      h('div', { class: 'grow' }, h('label', {}, 'Company name'), name),
      h('div', { style: 'flex:0 1 260px' }, h('label', {}, 'Country'), country),
      h('div', { style: 'flex:1 1 280px' }, h('label', {}, 'Sector'), sector, note),
      h('button', { class: 'primary' }, S.addingClient ? 'Add client' : 'Create'),
      S.addingClient ? h('button', { type: 'button', onclick: () => { S.addingClient = false; render(); } }, 'Cancel') : null),
    h('details', { style: 'margin-top:12px' },
      h('summary', {}, 'How sectors are prioritised'),
      h('ol', { class: 'muted', style: 'margin:8px 0 0;padding-left:20px' },
        h('li', {}, 'Reuse your existing expertise and factors: stationary combustion, electricity, fuel and refrigerants.'),
        h('li', {}, 'Favour sectors where buyers, banks or regulation drive data requests: CSRD value-chain requests from large EU buyers (capped for suppliers under 1,000 employees) and, for metals and some chemicals, EU CBAM importer requests. These clients pay for reports.'),
        h('li', {}, 'Add sector-specific modules gradually, for example dyeing and wet processing or fabric and spend-based Scope 3 factors for textiles.'))));
}

function viewPeriods() {
  const cur = S.periods.find((p) => p.id === S.periodId);
  const sel = h('select', { onchange: (e) => run(async () => { S.periodId = e.target.value; await loadPeriodData(); }) },
    S.periods.map((p) => h('option', { value: p.id, selected: p.id === S.periodId }, p.label)));
  const y = new Date().getFullYear();
  const label = h('input', { required: true, value: `FY${y}` });
  const start = h('input', { type: 'date', required: true, value: `${y}-01-01` });
  const end = h('input', { type: 'date', required: true, value: `${y}-12-31` });
  const curOrg = S.orgs.find((o) => o.id === S.orgId);
  const secEl = !curOrg ? null : canManage()
    ? h('div', { style: 'margin:0 0 12px' }, h('label', {}, 'Sector'),
        sectorSelect({ onchange: (e) => setSector(e.target.value) }, SECTOR(curOrg.industry) ? curOrg.industry : ''),
        sectorNote(curOrg.industry))
    : (curOrg.industry && SECTOR(curOrg.industry)
      ? h('p', { class: 'muted', style: 'margin:0 0 10px' }, h('strong', {}, 'Sector: '), SECTOR(curOrg.industry)[1]) : null);
  return h('div', { class: 'card' },
    h('h2', {}, 'Reporting period'), secEl,
    h('div', { class: 'row', style: 'margin-bottom:12px' },
      S.periods.length ? h('div', { class: 'grow' }, h('label', {}, 'Period'), sel) : null,
      cur ? h('span', { class: `pill ${cur.status}` }, cur.status) : null,
      cur ? h('div', {}, h('label', {}, 'GWP set (100-year)'),
        h('select', { disabled: cur.status === 'locked', onchange: (e) => setGwp(e.target.value) },
          ['AR4', 'AR5', 'AR6'].map((v) => h('option', { value: v, selected: (cur.gwp_version || 'AR5') === v }, v)))) : null,
      cur && (cur.gwp_version || 'AR5') !== 'AR6' ? h('span', { class: 'muted', style: 'font-size:12px;max-width:260px' }, 'AR6 is the latest IPCC set. IFRS S2 (SECP) and many buyers expect it.') : null,
      canManage() && cur && cur.status === 'open' ? h('button', { onclick: lockPeriod }, 'Lock period') : null,
      canManage() && cur && cur.status === 'locked' ? h('button', { onclick: unlockPeriod }, 'Unlock period') : null,
      S.isAdmin && cur ? h('button', { style: 'color:var(--err)', onclick: deletePeriod }, 'Delete period') : null),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); createPeriod(label.value.trim(), start.value, end.value); } },
      h('div', { class: 'grow' }, h('label', {}, 'New period label'), label),
      h('div', {}, h('label', {}, 'Start'), start),
      h('div', {}, h('label', {}, 'End'), end),
      h('button', {}, 'Add period')));
}

function viewTotals() {
  const t = S.totals ?? {};
  const s1 = +t.scope1_tco2e || 0, s2l = +t.scope2_location_tco2e || 0, s2m = +t.scope2_market_tco2e || 0, s3 = +t.scope3_tco2e || 0;
  const total = s1 + s2l + s3;
  const tile = (k, v, u = 'tCO2e') => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, fmt(v, 3)), h('div', { class: 'u' }, u));
  return h('div', { class: 'tiles' },
    tile('Scope 1 (direct)', s1), tile('Scope 2 (location-based)', s2l),
    tile('Scope 3 (value chain)', s3), tile('Total (S1 + S2 location + S3)', total),
    s2m ? tile('Scope 2 (market-based)', s2m) : null);
}

function viewBreakdown() {
  const byCat = new Map();
  for (const a of S.activities) {
    const f = S.factors.find((x) => x.id === a.factor_id);
    if (isMarket(a)) continue;
    const key = `S${a.scope} ${(f?.category ?? 'other').replaceAll('_', ' ')}`;
    const cur = byCat.get(key) ?? { scope: a.scope, kg: 0 };
    cur.kg += +a.co2e_kg || 0; byCat.set(key, cur);
  }
  const rows = [...byCat.entries()].sort((a, b) => b[1].kg - a[1].kg);
  const max = Math.max(1, ...rows.map(([, v]) => v.kg));
  const color = { 1: 'var(--s1)', 2: 'var(--s2)', 3: 'var(--s3)' };
  return h('div', { class: 'card' },
    h('h2', {}, 'Where emissions come from'),
    rows.length ? rows.map(([k, v]) => h('div', { class: 'bar' },
      h('span', {}, k),
      h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(v.kg / max) * 100}%;background:${color[v.scope]}` })),
      h('span', { class: 'num' }, `${fmt(v.kg / 1000, 3)} t`))) : h('p', { class: 'muted' }, 'No entries yet.'));
}

function viewEntryForm() {
  const cur = S.periods.find((p) => p.id === S.periodId);
  const locked = cur?.status === 'locked';
  const F = S.form;
  const options = S.factors.filter((f) => f.scope === Number(F.scope));
  if (!options.find((f) => f.id === F.factorId)) F.factorId = options[0]?.id ?? '';
  const factor = options.find((f) => f.id === F.factorId);

  const scopeSel = h('select', { onchange: (e) => { F.scope = Number(e.target.value); F.factorId = ''; render(); } },
    [[1, 'Scope 1 - direct (fuel, vehicles)'], [2, 'Scope 2 - purchased electricity'], [3, 'Scope 3 - value chain']]
      .map(([v, t]) => { const off = v === 3 && S.plan?.limits?.allow_scope3 === false; return h('option', { value: v, selected: F.scope === v, disabled: off }, off ? t + ' (Standard plan)' : t); }));
  const facSel = h('select', { onchange: (e) => { F.factorId = e.target.value; render(); } },
    options.map((f) => h('option', { value: f.id, selected: f.id === F.factorId },
      `${f.activity_type.replaceAll('_', ' ')} (${f.unit})${f.scope2_method ? ' - ' + f.scope2_method : ''}${f.country_code ? ' - ' + f.country_code : ''} | ${fmt(f.kg_co2e_per_unit, 4)}${f.gwp_basis ? ' (' + f.gwp_basis + ')' : ''} | ${String(f.source).slice(0, 34)}`)));
  const qty = h('input', { type: 'number', step: 'any', min: '0', value: F.quantity, oninput: (e) => { F.quantity = e.target.value; } });
  const date = h('input', { type: 'date', value: F.date, oninput: (e) => { F.date = e.target.value; } });
  const desc = h('input', { value: F.description, placeholder: 'e.g. March gas bill', oninput: (e) => { F.description = e.target.value; } });
  const qual = h('select', { onchange: (e) => { F.quality = e.target.value; } },
    [['', 'Data quality (optional)'], [1, '1 - measured / metered'], [2, '2 - from bills / invoices'], [3, '3 - calculated'], [4, '4 - estimated'], [5, '5 - rough guess']]
      .map(([v, t]) => h('option', { value: v, selected: String(F.quality) === String(v) }, t)));

  return h('div', { class: 'card' },
    h('h2', {}, 'Add activity data'),
    locked ? h('p', { class: 'muted' }, 'This period is locked.') :
    h('form', { onsubmit: (e) => { e.preventDefault(); addActivity(); } },
      h('div', { class: 'row', style: 'margin-bottom:10px' },
        h('div', { class: 'grow' }, h('label', {}, 'Scope'), scopeSel),
        h('div', { class: 'grow' }, h('label', {}, 'Activity / emission factor'), facSel)),
      factor ? h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:12px' },
        `Factor: ${fmt(factor.kg_co2e_per_unit, 5)} kg CO2e per ${factor.unit}. Source: ${factor.source}`) : null,
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('label', {}, `Quantity${factor ? ' (' + factor.unit + ')' : ''}`), qty),
        h('div', {}, h('label', {}, 'Date'), date),
        h('div', { class: 'grow' }, h('label', {}, 'Description'), desc),
        h('div', { class: 'grow' }, h('label', {}, 'Quality'), qual),
        h('button', { class: 'primary', disabled: !factor }, 'Add'))));
}

function viewActivities() {
  const cur = S.periods.find((p) => p.id === S.periodId);
  const locked = cur?.status === 'locked';
  return h('div', { class: 'card' },
    h('h2', {}, `Entries (${S.activities.length})`),
    S.activities.length ? h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Date', 'Description', 'Scope', 'Quantity', 'Factor', 'kg CO2e', 'GWP', 'Evidence', ''].map((c, i) => h('th', { class: i >= 3 && i <= 5 ? 'n' : '' }, c)))),
      h('tbody', {}, S.activities.map((a) => {
        const f = S.factors.find((x) => x.id === a.factor_id);
        return h('tr', {},
          h('td', {}, a.activity_date ?? ''),
          h('td', {}, a.description || (f ? f.activity_type.replaceAll('_', ' ') : '')),
          h('td', {}, `S${a.scope}${a.scope3_category ? '.' + a.scope3_category : ''}`),
          h('td', { class: 'n' }, `${fmt(a.quantity)} ${a.unit}`),
          h('td', { class: 'n' }, fmt(a.factor_kg_co2e, 5)),
          h('td', { class: 'n' }, fmt(a.co2e_kg)),
          h('td', {}, a.gwp_version ?? ''),
          h('td', {}, (S.evidence?.get(String(a.id)) || []).map((e) => h('div', {},
              h('button', { class: 'link', onclick: () => openEvidence(e.path) }, e.file_name || 'file'),
              canManage() && !locked ? h('button', { class: 'link', style: 'margin-left:6px;color:var(--err)', onclick: () => removeEvidence(e) }, 'remove') : null)),
            locked ? null : h('label', { class: 'link', style: 'cursor:pointer;display:inline-block' }, '+ attach',
              h('input', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.webp,.csv', style: 'display:none', onchange: (e) => attachEvidence(a.id, e.target.files[0]) }))),
          h('td', { class: 'n' }, locked || !S.isAdmin ? '' : h('button', { class: 'link', onclick: () => deleteActivity(a.id) }, 'delete')));
      })))) : h('p', { class: 'muted' }, 'Nothing recorded for this period yet.'));
}

// ── change history (table audit_log, filled by database triggers)
const loadAudit = () => run(async () => {
  const { data, error } = await sb.from('audit_log').select('id,at,actor,table_name,action,old_row,new_row').eq('period_id', S.periodId).order('at', { ascending: false }).limit(200);
  if (error) throw new Error('Change history is not available yet. The audit-log migration may not be applied: ' + error.message);
  S.audit = data; S.auditPeriod = S.periodId;
});
const clearHistory = () => run(async () => {
  const cur = S.periods.find((x) => x.id === S.periodId);
  if (!cur) return;
  const typed = prompt(`This permanently clears the change history of period "${cur.label}". Your entries and totals are not affected.\nA single line will remain showing that the history was cleared.\n\nType the period label exactly to confirm:`);
  if (typed === null) return;
  if (typed.trim() !== cur.label) { say('The label did not match, so nothing was cleared.'); return; }
  const { data, error } = await sb.rpc('clear_audit_log', { p_period: cur.id });
  if (error) throw error;
  await loadAudit();
  say(`History cleared (${data} ${data === 1 ? 'record' : 'records'} removed).`, 'ok');
});
function auditText(r) {
  const n = r.new_row || {}, o = r.old_row || {}, x = r.action === 'DELETE' ? o : n;
  if (r.table_name === 'reporting_periods') {
    if (r.action === 'UPDATE') { const ch = []; if (o.status !== n.status) ch.push(`status ${o.status} to ${n.status}`); if (o.gwp_version !== n.gwp_version) ch.push(`GWP ${o.gwp_version} to ${n.gwp_version}`); return 'Period: ' + (ch.join('; ') || 'details changed'); }
    return `Period ${r.action === 'INSERT' ? 'created' : 'deleted'}`;
  }
  if (r.table_name === 'audit_log') return `History cleared (${o.cleared_records ?? 0} earlier records removed)`;
  if (r.table_name === 'activity_evidence') return `Evidence ${r.action === 'INSERT' ? 'attached' : 'removed'}: ${x.file_name || ''}`;
  const d = x.description || (factorOf(x)?.activity_type || '').replaceAll('_', ' ') || 'entry';
  if (r.action === 'UPDATE') return String(o.quantity) === String(n.quantity)
    ? `Entry recalculated: ${d} (${fmt(n.quantity)} ${n.unit || ''}), result updated after a setting change`
    : `Entry changed: ${d} (quantity ${o.quantity} to ${n.quantity})`;
  return `Entry ${r.action === 'INSERT' ? 'added' : 'deleted'}: ${d} (${fmt(x.quantity)} ${x.unit || ''})`;
}
function viewHistory() {
  if (!can('audit_log')) return upgradeCard('The change history (audit log)', 'Pro');
  const loaded = S.audit && S.auditPeriod === S.periodId, me = S.session?.user?.id;
  return h('div', { class: 'card' }, h('h2', {}, 'Change history'),
    h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:13px' }, 'Entries added, changed or deleted, period locks and unlocks, and evidence files are recorded with who did it and when. Records cannot be edited. An administrator can clear a period\'s history.'),
    h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px' },
      h('button', { onclick: loadAudit }, loaded ? 'Refresh' : 'Show history'),
      loaded && S.audit.length > 10 ? h('button', { onclick: () => { S.auditAll = !S.auditAll; render(); } }, S.auditAll ? 'Show latest 10' : `Show all (${S.audit.length})`) : null,
      loaded ? h('button', { onclick: () => { S.audit = null; S.auditAll = false; render(); } }, 'Hide history') : null,
      loaded && S.isAdmin ? h('button', { style: 'color:var(--err)', onclick: clearHistory }, 'Clear history') : null),
    loaded ? (S.audit.length
      ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['When', 'Who', 'Change'].map((c) => h('th', {}, c)))),
          h('tbody', {}, (S.auditAll ? S.audit : S.audit.slice(0, 10)).map((r) => h('tr', {}, h('td', {}, new Date(r.at).toLocaleString()), h('td', {}, r.actor === me ? 'You' : r.actor ? String(r.actor).slice(0, 8) : 'System'), h('td', {}, auditText(r)))))))
      : h('p', { class: 'muted' }, 'No history recorded yet.')) : null);
}

// ── import and reports
const factorOf = (a) => S.factors.find((x) => x.id === a.factor_id);
const isMarket = (a) => a.scope === 2 && /market/i.test(factorOf(a)?.scope2_method ?? '');
const canManage = () => S.isAdmin || ['owner', 'admin'].includes(S.roles?.get(S.orgId));
const period = () => S.periods.find((p) => p.id === S.periodId);

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// quote every cell and neutralise spreadsheet formulas
const toCsv = (rows) => '\ufeff' + rows.map((r) => r.map((v) => {
  let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t;
  return `"${t.replaceAll('"', '""')}"`;
}).join(',')).join('\r\n');

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const COLS = ['factor_id', 'activity_type', 'unit', 'source', 'quantity', 'date', 'description', 'quality'];
const template = () => download('client-data-template.csv',
  toCsv([COLS, ...S.factors.map((f) => [f.id, f.activity_type, f.unit, f.source, '', '', '', ''])]), 'text/csv');

const readFile = (file) => run(async () => {
  S.imp = null;
  const [head, ...lines] = parseCsv(await file.text());
  const names = (head ?? []).map((x) => x.trim().toLowerCase());
  if (!names.includes('factor_id') || !names.includes('quantity')) throw new Error('This file does not match the template. Download the template and use its columns.');
  const p = period(), good = [], bad = [];
  lines.forEach((line, i) => {
    const r = Object.fromEntries(names.map((n, j) => [n, (line[j] ?? '').trim()]));
    if (!r.quantity) return;
    const f = S.factors.find((x) => String(x.id) === r.factor_id);
    const q = Number(r.quantity), d = r.date || null, dq = r.quality ? Number(r.quality) : null;
    const why = !f ? 'unknown factor_id'
      : r.unit && r.unit !== f.unit ? `unit must be ${f.unit}`
      : !(Number.isFinite(q) && q >= 0) ? 'quantity must be a plain number, 0 or more'
      : d && !(/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= p.start_date && d <= p.end_date) ? 'date must be YYYY-MM-DD and inside the period'
      : dq !== null && ![1, 2, 3, 4, 5].includes(dq) ? 'quality must be 1 to 5' : null;
    if (why) bad.push(`Row ${i + 2}: ${why}`);
    else good.push({ org_id: S.orgId, period_id: p.id, factor_id: f.id, quantity: q, unit: f.unit, activity_date: d, description: r.description || null, data_quality: dq });
  });
  const dup = good.filter((g) => S.activities.some((a) => a.factor_id === g.factor_id && +a.quantity === g.quantity && a.activity_date === g.activity_date)).length;
  S.imp = { periodId: p.id, name: file.name, good, bad, dup };
});

const doImport = () => run(async () => {
  const { error } = await sb.from('activity_data').insert(S.imp.good);
  if (error) throw error;
  const n = S.imp.good.length; S.imp = null;
  await loadPeriodData(); say(`${n} entries imported.`, 'ok');
});

function viewImport() {
  if (!can('csv_import')) return upgradeCard('CSV import', 'Standard');
  if (period()?.status === 'locked') return h('div', {});
  const m = S.imp?.periodId === S.periodId ? S.imp : null;
  return h('div', { class: 'card' },
    h('h2', {}, 'Import a client file'),
    h('p', { class: 'muted' }, 'Send the client the template. They fill in quantities and send it back as CSV. Then choose that file here.'),
    h('div', { class: 'row' }, h('button', { onclick: template }, 'Download template'),
      h('div', { class: 'grow' }, h('input', { type: 'file', accept: '.csv', onchange: (e) => e.target.files[0] && readFile(e.target.files[0]) }))),
    m ? h('div', {},
      h('p', {}, `${m.name}: ${m.good.length} rows ready, ${m.bad.length} rejected.`),
      m.dup ? h('p', { class: 'msg error' }, `${m.dup} rows look like entries already recorded. Check before importing.`) : null,
      m.bad.slice(0, 10).map((t) => h('div', { class: 'muted' }, t)),
      m.good.length ? h('button', { class: 'primary', onclick: doImport }, `Import ${m.good.length} rows`) : null) : null);
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function fig(title, svg) { const w = h('div'); w.innerHTML = svg; return h('div', { class: 'fig' }, h('h3', {}, title), w); }
function svgDonut(items) {
  const total = items.reduce((n, i) => n + i.value, 0);
  if (!total) return '';
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  const arcs = items.map((i) => {
    const len = (i.value / total) * c;
    const a = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${i.color}" stroke-width="26" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`;
    off += len;
    return a;
  }).join('');
  const legend = items.map((i, k) => `<rect x="150" y="${40 + k * 24}" width="12" height="12" rx="2" fill="${i.color}"/><text x="170" y="${50 + k * 24}" font-size="12" fill="#1c2a24">${esc(i.label)}: ${fmt(i.value, 2)} t (${fmt((i.value / total) * 100, 1)}%)</text>`).join('');
  return `<svg viewBox="0 0 420 140" width="100%" role="img">${arcs}<text x="70" y="66" text-anchor="middle" font-size="11" fill="#62706a">Total</text><text x="70" y="84" text-anchor="middle" font-size="15" font-weight="700" fill="#1c2a24">${fmt(total, 2)}</text>${legend}</svg>`;
}
function svgHBars(rows) {
  const max = Math.max(...rows.map((r) => r[1]), 0) || 1, rowH = 26, L = 190, W = 420;
  const bars = rows.map(([label, v, col], k) => {
    const y = k * rowH + 4, w = Math.max(2, (v / max) * (W - L - 60));
    const t = label.length > 33 ? label.slice(0, 32) + '…' : label;
    return `<text x="0" y="${y + 12}" font-size="11" fill="#1c2a24">${esc(t)}</text><rect x="${L}" y="${y}" width="${w}" height="16" rx="3" fill="${col}"/><text x="${L + w + 6}" y="${y + 12}" font-size="11" fill="#62706a">${fmt(v, 2)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${rows.length * rowH + 8}" width="100%" role="img">${bars}</svg>`;
}
function svgColumns(rows) {
  const W = 420, H = 160, top = 14, base = 128, max = Math.max(...rows.map((r) => r[1]), 0) || 1;
  const slot = (W - 20) / rows.length, bw = Math.min(36, slot - 6);
  const cols = rows.map(([m, v], i) => {
    const x = 10 + i * slot + (slot - bw) / 2, ht = Math.max(1, (v / max) * (base - top - 12)), y = base - ht;
    return `<rect x="${x}" y="${y}" width="${bw}" height="${ht}" rx="2" fill="#1f7a55"/><text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" font-size="9" fill="#62706a">${fmt(v, 2)}</text><text x="${x + bw / 2}" y="${base + 14}" text-anchor="middle" font-size="9" fill="#62706a">${esc(m.slice(2))}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img"><line x1="10" y1="${base}" x2="${W - 10}" y2="${base}" stroke="#dfe4de"/>${cols}</svg>`;
}

async function report(mode = 'pdf') {
  const R = S.report, org = S.orgs.find((o) => o.id === S.orgId), p = period();
  const list = S.activities.filter((a) => !R.scope || a.scope === R.scope);
  const sum = (fn) => list.filter(fn).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const table = (head, rows) => {
    const num = head.map((_, i) => rows.length > 0 && rows.every((r) => /^[-+]?[\d,]*\.?\d+%?$/.test(String(r[i] ?? ''))));
    return h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', num[i] ? { class: 'n' } : {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => h('td', num[i] ? { class: 'n' } : {}, x))))));
  };
  const totals = [1, 2, 3].filter((n) => !R.scope || n === R.scope).map((n) => [n === 2 ? 'Scope 2 (location-based)' : `Scope ${n}`, fmt(sum((a) => a.scope === n && !isMarket(a)), 3)]);
  if (!R.scope) totals.push(['Total', fmt(sum((a) => !isMarket(a)), 3)]);
  if (list.some(isMarket)) totals.push(['Scope 2 (market-based, not in total)', fmt(sum(isMarket), 3)]);
  const cats = {};
  for (const a of list) if (!isMarket(a)) { const k = `Scope ${a.scope}: ${(factorOf(a)?.category ?? 'other').replaceAll('_', ' ')}`; cats[k] = (cats[k] || 0) + a.co2e_kg / 1000; }
  const gas = {};
  for (const a of list) if (!isMarket(a)) for (const g of a.gas_breakdown || []) {
    const e = (gas[g.gas] ||= { kg: 0, co2e: 0, gwp: g.gwp }); e.kg += +g.kg || 0; e.co2e += +g.co2e_kg || 0;
  }
  const gasRows = Object.entries(gas).sort((x, y) => y[1].co2e - x[1].co2e).map(([k, v]) => [k, fmt(v.kg, 3), fmt(v.gwp, 1), fmt(v.co2e / 1000, 3)]);
  const noSplit = list.filter((a) => !isMarket(a) && !a.gas_breakdown).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const weak = list.filter((a) => a.data_quality >= 4).length, unrated = list.filter((a) => !a.data_quality).length;
  const block = (title, ...body) => h('section', {}, h('h2', {}, title), body);
  let stats = null;
  if (R.stats) {
    const counted = list.filter((a) => !isMarket(a)), total = sum((a) => !isMarket(a));
    const pct = (v) => (total ? `${fmt((v / total) * 100, 1)}%` : '-');
    const months = {};
    for (const a of counted) { const m = a.activity_date?.slice(0, 7) ?? 'No date'; months[m] = (months[m] || 0) + a.co2e_kg / 1000; }
    const max = Math.max(...Object.values(months), 0) || 1;
    const dated = Object.keys(months).filter((m) => m !== 'No date').sort();
    const prev = S.periods.filter((x) => x.end_date < p.start_date).sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
    let change = 'No earlier period to compare with.';
    if (prev) {
      const res = await allActivities(prev.id);
      if (res.error) throw res.error;
      const old = res.data.filter((a) => (!R.scope || a.scope === R.scope) && !isMarket(a)).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
      if (old) change = `${prev.label} (${prev.start_date} to ${prev.end_date}): ${fmt(old, 3)} tCO2e. Change: ${total >= old ? '+' : ''}${fmt(((total - old) / old) * 100, 1)}%. Differences in period length or data coverage affect this comparison.`;
    }
    stats = block('Statistics',
      R.scope ? null : table(['Scope', 'Share of total'], [1, 2, 3].map((n) => [`Scope ${n}`, pct(sum((a) => a.scope === n && !isMarket(a)))])),
      dated.length > 1 ? fig('Monthly emissions (tCO2e)', svgColumns(dated.map((m) => [m, months[m]]))) : null,
      table(['Month', 'tCO2e'], [...dated, ...(months['No date'] != null ? ['No date'] : [])].map((m) => [m, fmt(months[m], 3)])),
      h('p', {}, `Average per month with data: ${dated.length ? fmt(dated.reduce((n, m) => n + months[m], 0) / dated.length, 3) + ' tCO2e' : '-'}.`),
      h('p', {}, change));
  }
  let tgtBlock = null;
  if (R.target && !R.scope) {
    const m = await targetModel(p), dash = (v, d) => (v == null ? '-' : fmt(v, d));
    const hasU = m.intensity[0].perUnit != null, hasR = m.intensity[0].perRev != null;
    const head = ['Boundary', 'tCO2e', ...(hasU ? [`tCO2e per ${m.unit}`] : []), ...(hasR ? ['tCO2e per million revenue'] : [])];
    const rows = m.intensity.map((r) => [r.label, fmt(r.v, 3), ...(hasU ? [dash(r.perUnit, 4)] : []), ...(hasR ? [dash(r.perRev, 3)] : [])]);
    tgtBlock = block('Intensity and reduction target',
      table(head, rows),
      m.targets.length ? table(['Target', `Baseline (${m.baseLabel}) tCO2e`, `Target by ${m.year} tCO2e`, `${p.label} tCO2e`, 'Change vs baseline', 'Status'],
        m.targets.map((t) => [`${t.label} (-${t.pct}%)`, fmt(t.base, 3), fmt(t.target, 3), fmt(t.now, 3), t.change == null ? '-' : `${t.change >= 0 ? '+' : ''}${fmt(t.change, 1)}%`, t.ahead ? 'On or ahead of path' : 'Behind path'])) : null,
      ...m.notes.map((n) => h('p', { class: 'muted' }, n)),
      m.intensityChange ? h('p', { class: 'muted' }, m.intensityChange) : null,
      h('p', { class: 'muted' }, 'Scope 2 is location-based. Scope 3 covers only the categories recorded for this client. The path to the target is a straight line from the baseline year to the target year.'));
  }
  const countryName = COUNTRIES.find(([c]) => c === org.country_code)?.[1] ?? org.country_code ?? 'Not specified';
  const SC = { 1: '#1f7a55', 2: '#2f6db5', 3: '#b7791f' };
  const placeholder = list.some((a) => /placeholder/i.test(factorOf(a)?.source ?? ''));
  const kpis = totals.filter((r) => !/market/i.test(r[0]));
  const scopeItems = [1, 2, 3].filter((n) => !R.scope || n === R.scope).map((n) => ({ label: `Scope ${n}`, value: sum((a) => a.scope === n && !isMarket(a)), color: SC[n] })).filter((i) => i.value > 0);
  const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, v, SC[(k.match(/^Scope (\d)/) || [])[1]] || '#1f7a55']);
  const gasChart = Object.entries(gas).sort((x, y) => y[1].co2e - x[1].co2e).map(([k, v]) => [k, v.co2e / 1000, '#1f7a55']);
  const figs = [
    (R.scope || scopeItems.length < 2) ? null : fig('Share by scope (tCO2e)', svgDonut(scopeItems)),
    R.cats && catRows.length ? fig('Largest sources (tCO2e)', svgHBars(catRows)) : null,
    gasChart.length ? fig('Emissions by gas (tCO2e)', svgHBars(gasChart)) : null,
  ].filter(Boolean);
  let auditLine = null;
  try {
    const au = await sb.from('audit_log').select('table_name,action,old_row,new_row').eq('period_id', p.id);
    if (!au.error && au.data) {
      const ch = au.data.filter((r) => r.table_name === 'activity_data' && r.action !== 'INSERT').length;
      const un = au.data.filter((r) => r.table_name === 'reporting_periods' && r.action === 'UPDATE' && r.old_row?.status === 'locked' && r.new_row?.status === 'open').length;
      auditLine = `Change history: ${au.data.length} changes recorded; ${ch} entries edited or deleted after being added; period unlocked ${un} time${un === 1 ? '' : 's'}.`;
    }
  } catch {}
  const body = h('body', {},
    h('div', { class: 'top' }, h('span', {}, 'ZSEnviro · GHG Inventories for SMEs'), h('span', {}, `Prepared ${today()}`)),
    h('h1', {}, 'SMEs Greenhouse Gas (GHGs) Emissions Report'),
    h('p', { class: 'co' }, org.name),
    h('table', { class: 'meta' }, [
      ['Country of origin', countryName],
      ['Reporting period', `${p.label} (${p.start_date} to ${p.end_date})`],
      ['Status', p.status === 'locked' ? 'Final (period locked)' : 'Draft (period still open)'],
      ['GWP set (per-gas entries)', `IPCC ${p.gwp_version || 'AR5'}, 100-year`],
      bndGet(org.id) ? ['Organizational boundary', bndName(org.id)] : null,
      baseYearGet(org.id) ? ['Base year', `${baseYearGet(org.id)}${Number(coGet(org.id).thr) > 0 ? ` (recalculated if changes exceed ${Number(coGet(org.id).thr)}%)` : ''}`] : null,
    ].filter(Boolean).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v)))),
    placeholder ? h('div', { class: 'warn' }, 'This draft uses placeholder emission factors. Replace them with a verified source before issuing the report as final.') : null,
    h('div', { class: 'kpis' }, kpis.map(([label, v], i) => h('div', { class: 'kpi', style: `border-top-color:${['#1f7a55', '#2f6db5', '#b7791f', '#1c2a24'][i % 4]}` }, h('b', {}, v), h('span', {}, `${label} · tCO2e`)))),
    figs.length ? h('div', { class: 'figs' }, figs) : null,
    R.query ? block('Your question', h('p', { class: 'pre' }, R.query)) : null,
    R.answer ? block('Our response', h('p', { class: 'pre' }, R.answer)) : null,
    block('Emissions summary', table(['Scope', 'tCO2e'], totals)),
    tgtBlock,
    gasRows.length ? block('Emissions by gas', table(['Gas', 'kg of gas', `GWP (100-year, ${p.gwp_version})`, 'tCO2e'], gasRows),
      h('p', {}, `Gases are converted to CO2e using IPCC ${p.gwp_version} 100-year GWPs.${noSplit ? ` A further ${fmt(noSplit, 3)} tCO2e comes from published CO2e factors that are not split by gas (GWP basis as stated by each factor source).` : ''}`)) : null,
    R.cats ? block('Sources, largest first', table(['Source', 'tCO2e'], Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, fmt(v, 3)]))) : null,
    R.detail ? block('Activity detail and factors', table(['Date', 'Description', 'Scope', 'Quantity', 'kg CO2e per unit', 'kg CO2e', 'Factor source'],
      list.map((a) => [a.activity_date ?? '', a.description ?? '', a.scope, `${fmt(a.quantity)} ${a.unit}`, fmt(a.factor_kg_co2e, 5), fmt(a.co2e_kg), (factorOf(a)?.source ?? '') + (factorOf(a)?.published_year ? ` (${factorOf(a).published_year}${factorOf(a).version ? ', ' + factorOf(a).version : ''})` : '')]))) : null,
    stats,
    R.regs && org.industry && regLevels(org.industry, org.id) ? block('Regulatory readiness',
      h('p', { class: 'muted' }, 'Indicative only. Regulation status as researched on 15 Dec 2026; confirm current requirements before relying on it.'),
      ...regChecklist(org.industry, p, S.activities, isMarket).flatMap((g) => [
        h('h3', { style: 'font-size:13px;margin:12px 0 4px' }, `${REGS[g.reg].name} - ${LEVEL[regLevels(org.industry, org.id)[g.reg]]}`),
        h('p', { class: 'muted' }, REGS[g.reg].meaning),
        REGS[g.reg].reviewDue && String(REGS[g.reg].reviewDue) < today() ? h('p', { class: 'muted' }, `Regulation text was due for review on ${REGS[g.reg].reviewDue}.`) : null,
        table(['Requirement', 'Status'], g.items.map((it) => [it.label + (it.note ? ' (' + it.note + ')' : ''), it.kind === 'manual' ? 'Manual input needed' : it.ok ? 'Done' : 'Missing'])),
      ])) : null,
    block('Data quality and method', h('p', {}, `${list.length} entries. ${weak} estimated or rough. ${unrated} not rated.`),
      h('p', { class: 'muted' }, 'Emissions are activity data multiplied by an emission factor. Scope 2 is location-based unless stated. Each factor and its source is listed in the activity detail when that section is included.'),
      coGet(org.id).bndNote ? h('p', {}, h('strong', {}, 'Boundary: '), coGet(org.id).bndNote) : null,
      coGet(org.id).recalc ? h('p', {}, h('strong', {}, 'Recalculation policy: '), coGet(org.id).recalc) : null,
      auditLine ? h('p', {}, auditLine) : null));
  const css = `@page{size:A4;margin:14mm 13mm 16mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:13px/1.5 "Segoe UI",Arial,sans-serif;color:#1c2a24;max-width:820px;margin:24px auto;padding:0 16px}
.top{border-top:6px solid #1f7a55;padding-top:10px;display:flex;justify-content:space-between;color:#62706a;font-size:11px;letter-spacing:.5px;text-transform:uppercase}
h1{font-size:26px;margin:14px 0 2px}
.co{font-size:20px;font-weight:700;color:#1f7a55;margin:0 0 12px}
h2{font-size:15px;color:#1f7a55;border-bottom:1px solid #dfe4de;padding-bottom:4px;margin:22px 0 10px;break-after:avoid}
table{width:100%;border-collapse:collapse;font-size:12px}
th{background:#eef4f0;text-align:left;padding:6px 8px;border-bottom:2px solid #1f7a55}
td{padding:6px 8px;border-bottom:1px solid #dfe4de;vertical-align:top}
th.n,td.n{text-align:right}
tr{break-inside:avoid}thead{display:table-header-group}
.meta{width:auto}.meta td{border:0;padding:2px 24px 2px 0}.meta td:first-child{color:#62706a}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}
.kpi{border:1px solid #dfe4de;border-top:4px solid #1f7a55;border-radius:8px;padding:10px 12px;break-inside:avoid}
.kpi b{display:block;font-size:22px}.kpi span{font-size:11px;color:#62706a}
.figs{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:6px 0}
.fig{border:1px solid #dfe4de;border-radius:8px;padding:10px;break-inside:avoid}
.fig svg{display:block;max-width:440px}
.fig h3{font-size:11px;margin:0 0 8px;color:#62706a;text-transform:uppercase;letter-spacing:.4px}
.warn{background:#fff4d6;border:1px solid #e0a84a;border-radius:8px;padding:8px 12px;margin:12px 0}
.pre{white-space:pre-wrap}.muted{color:#62706a}
@media (max-width:620px){.kpis,.figs{grid-template-columns:1fr 1fr}.figs{grid-template-columns:1fr}}`;
  const doc = h('html', { lang: 'en' }, h('head', {}, h('meta', { charset: 'utf-8' }), h('title', {}, `${org.name} - ${p.label} GHG report`), h('style', {}, css)), body);
  const html = '<!doctype html>' + doc.outerHTML;
  const fname = `${org.name}-${p.label}-report`.replace(/[^\w.-]+/g, '_');
  if (mode === 'html') { download(`${fname}.html`, html, 'text/html'); return; }
  const printable = html.replace('</body>', '<script>addEventListener("load",()=>setTimeout(()=>print(),500))<\/script></body>');
  const win = window.open(URL.createObjectURL(new Blob([printable], { type: 'text/html' })), '_blank');
  if (!win) { download(`${fname}.html`, html, 'text/html'); say('Your browser blocked the pop-up, so the report was downloaded as a file. Open it and press Ctrl+P, then choose Save as PDF.'); }
}


function regNote(k) {
  const r = REGS[k]; if (!r || !r.reviewDue) return null;
  const late = String(r.reviewDue) < today();
  return h('p', { class: 'muted', style: `margin:0 0 4px;font-size:12px${late ? ';color:var(--err)' : ''}` },
    `Text as of ${r.asOf}. ` + (late ? `Review overdue since ${r.reviewDue}: check current rules before advising.` : `Next review due ${r.reviewDue}.`));
}
function viewRegulatory() {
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

// ── Inventory boundary and base-year policy (GHG Protocol Corporate Standard; ISO 14064-1)
function viewMethod() {
  const org = S.orgs.find((o) => o.id === S.orgId); if (!org) return null;
  const c = coGet(org.id), save = (patch) => { ssave(org.id, 'eu_exports', null, { ...coGet(org.id), ...patch }); render(); };
  return h('div', { class: 'card' },
    h('h2', {}, 'Inventory boundary and base year'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'Auditors, banks and buyers expect these to be stated. They are saved for the client and shown in the report.'),
    h('div', { style: 'display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px' },
      h('div', {}, h('label', {}, 'Consolidation approach'),
        h('select', { onchange: (e) => save({ bnd: e.target.value }) }, BOUNDARIES.map(([v, t]) => h('option', { value: v, selected: bndGet(org.id) === v }, t)))),
      h('div', {}, h('label', {}, 'Base year'),
        h('input', { type: 'number', min: '1990', max: '2100', step: '1', placeholder: 'e.g. 2024', value: baseYearGet(org.id) || '', onchange: (e) => { const n = Math.round(Number(e.target.value)); save({ baseYear: n > 0 ? n : '' }); } })),
      h('div', {}, h('label', {}, 'Recalculation threshold (%)'),
        h('input', { type: 'number', min: '0', max: '100', step: '0.5', placeholder: 'e.g. 5', value: Number(c.thr) || '', onchange: (e) => { const n = Number(e.target.value); save({ thr: n > 0 ? n : '' }); } }))),
    h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Sites, entities and sources included, and any exclusions (with reasons)'),
      h('textarea', { rows: 3, onchange: (e) => save({ bndNote: e.target.value }) }, c.bndNote || '')),
    h('div', {}, h('label', {}, 'Recalculation policy (when the base year is restated)'),
      h('textarea', { rows: 3, placeholder: 'e.g. Base-year emissions are recalculated when acquisitions, disposals, method changes or errors change the total by more than the threshold.', onchange: (e) => save({ recalc: e.target.value }) }, c.recalc || '')));
}
// ── CBAM embedded-emissions estimator (inputs are saved per client and period in the database)
const cbLoad = () => sget(S.orgId, 'cbam', S.periodId);
const cbSave = (v) => ssave(S.orgId, 'cbam', S.periodId, v);
function cbCalc(acts, isMkt, inp) {
  const t = +inp.tonnes; if (!(t > 0)) return null;
  const share = (inp.share === '' || inp.share == null ? 100 : Math.min(100, Math.max(0, +inp.share))) / 100;
  const tco2e = (sc) => acts.filter((a) => a.scope === sc && !isMkt(a)).reduce((n, a) => n + (+a.co2e_kg || 0), 0) / 1000;
  const direct = tco2e(1) * share, indirect = tco2e(2) * share;
  // goods: 'metals' = iron, steel, aluminium (indirect not counted for the certificate obligation); 'cement' = cement or fertilisers (indirect counted); otherwise unknown: show both
  const inc = inp.goods === 'metals' ? 0 : 1, counted = direct + indirect * inc;
  return { direct, indirect, dPer: direct / t, iPer: indirect / t, total: (direct + indirect) / t, counted, cPer: counted / t, goods: inp.goods || '' };
}
function viewCbam() {
  const org = S.orgs.find((o) => o.id === S.orgId);
  const lv = org && regLevels(org.industry, org.id);
  const rl = cbRole(); if (!lv || rl === 'importer' || (lv.cbam === 'N' && rl !== 'exporter' && rl !== 'both')) return null;
  const inp = cbLoad();
  if (!inp.goods) { const g = { iron_steel: 'metals', aluminium: 'metals', cement_clinker: 'cement', fertilisers: 'cement' }[org.industry]; if (g) inp.goods = g; }
  const out = h('div', {});
  const draw = () => {
    const r = cbCalc(S.activities, isMarket, inp);
    out.replaceChildren(r
      ? h('div', {},
        h('p', {}, h('strong', {}, `${fmt(r.cPer, 3)} tCO2e per tonne`), ` of ${inp.product || 'product'} counted for CBAM (direct ${fmt(r.dPer, 3)}${r.goods === 'metals' ? '; indirect ' + fmt(r.iPer, 3) + ' shown but not counted for these goods' : ' + indirect ' + fmt(r.iPer, 3)}). Based on ${fmt(r.direct, 2)} t Scope 1 and ${fmt(r.indirect, 2)} t location-based Scope 2 for this period.`),
        r.goods ? null : h('p', { class: 'muted', style: 'font-size:13px' }, 'Choose the goods type: whether indirect emissions count depends on it. Until then both are added together.'),
        h('p', { class: 'muted', style: 'font-size:13px' }, 'Rule on indirect emissions as understood in Dec 2026: counted for cement and fertilisers, not for iron, steel or aluminium. Verify against the current CBAM implementing rules.'))
      : h('p', { class: 'muted' }, 'Enter tonnes produced to see the estimate.'));
  };
  const field = (label, k, props) => h('div', {}, h('label', {}, label),
    h('input', { ...props, value: inp[k] ?? '', oninput: (e) => { inp[k] = e.target.value; cbSave(inp); draw(); } }));
  draw();
  return h('div', { class: 'card' },
    h('h2', {}, 'CBAM embedded-emissions estimator'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' },
      'Gives the importer a first estimate of emissions per tonne for one CBAM product. It is not a CBAM declaration: it leaves out purchased precursors, uses period totals rather than installation data, and is not verified. Inputs are saved for this client and period.'),
    h('div', { class: 'row' },
      field('Product (e.g. steel bar)', 'product', { placeholder: 'Product name' }),
      h('div', {}, h('label', {}, 'Goods type'),
        h('select', { onchange: (e) => { inp.goods = e.target.value; cbSave(inp); draw(); } },
          [['', 'Not set'], ['metals', 'Iron, steel or aluminium'], ['cement', 'Cement or fertilisers'], ['other', 'Other CBAM goods']].map(([v, t]) => h('option', { value: v, selected: (inp.goods || '') === v }, t)))),
      field('Tonnes produced in period', 'tonnes', { type: 'number', step: 'any', min: '0' }),
      field('Share of site emissions for this product (%)', 'share', { type: 'number', step: 'any', min: '0', max: '100', placeholder: '100' })),
    out);
}

// ── CBAM installation-level data (module 7): installations, products, purchased precursors, specific embedded emissions, supplier data export
// Stored inside the existing per-period 'cbam' setting (inp.inst), so no database change is needed. Estimate only: not verified and not a CBAM declaration.
function ciCalc(ins, acts, isMkt, goods) {
  const site = cbCalc(acts, isMkt, { tonnes: 1, goods }) || { direct: 0, indirect: 0 };
  const direct = ins.directMode === 'manual' ? +ins.direct || 0 : site.direct;
  const indirect = +ins.elecMWh > 0 ? (+ins.elecMWh * (+ins.elecEF || 0)) : (ins.directMode === 'manual' ? 0 : site.indirect);
  const counted = goods === 'metals' ? 0 : indirect;
  const prec = (ins.prec || []).reduce((n, p) => n + (+p.tonnes || 0) * (+p.see || 0), 0);
  const ps = ins.products || [], tons = ps.reduce((n, p) => n + (+p.tonnes || 0), 0);
  const useAlloc = ps.some((p) => +p.alloc > 0), wsum = ps.reduce((n, p) => n + (useAlloc ? +p.alloc || 0 : +p.tonnes || 0), 0);
  const rows = ps.map((p) => {
    const w = (useAlloc ? +p.alloc || 0 : +p.tonnes || 0) / (wsum || 1), t = +p.tonnes || 0;
    const sh = (x) => (t > 0 ? (x * w) / t : null);
    return { p, dir: sh(direct), ind: sh(indirect), pre: sh(prec), see: sh(direct + counted + prec) };
  });
  return { direct, indirect, counted, prec, tons, rows, useAlloc };
}
function viewCbamInst() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  const rl = cbRole(); if (!lv || rl === 'importer' || (lv.cbam === 'N' && rl !== 'exporter' && rl !== 'both')) return null;
  const inp = cbLoad(); inp.inst = inp.inst || [];
  const goods = inp.goods || { iron_steel: 'metals', aluminium: 'metals', cement_clinker: 'cement', fertilisers: 'cement' }[org.industry] || '';
  const root = h('div', { class: 'card' }), outs = [];
  const save = () => cbSave(inp), upd = () => outs.forEach((f) => f());
  const f = (o, k, label, props = {}) => h('div', { class: 'grow' }, h('label', {}, label),
    h('input', { ...props, value: o[k] ?? '', oninput: (e) => { o[k] = e.target.value; save(); upd(); } }));
  const sel = (o, k, label, opts) => h('div', { class: 'grow' }, h('label', {}, label),
    h('select', { onchange: (e) => { o[k] = e.target.value; save(); draw(); } }, opts.map(([v, t]) => h('option', { value: v, selected: (o[k] || opts[0][0]) === v }, t))));
  const btn = (t, fn, cls = '') => h('button', { type: 'button', class: cls, onclick: fn }, t);
  const num = { type: 'number', step: 'any', min: '0' };
  const csvDl = () => {
    const rows = [['Installation', 'Country', 'Goods type', 'Production route', 'Monitoring method', 'CN code', 'Product', 'Tonnes produced', 'Tonnes exported to EU', 'Direct emissions of installation (tCO2e)', 'Indirect emissions of installation (tCO2e)', 'Indirect counted for CBAM (tCO2e)', 'Precursor embedded emissions (tCO2e)', 'Direct SEE (tCO2e/t)', 'Indirect SEE (tCO2e/t)', 'Precursor SEE (tCO2e/t)', 'Total SEE counted (tCO2e/t)', 'Verification status']];
    for (const ins of inp.inst) { const r = ciCalc(ins, S.activities, isMarket, goods); const v = ins.verBy ? `Statement recorded: ${ins.verBy} ${ins.verDate || ''}` : 'Not verified';
      for (const x of r.rows) rows.push([ins.name, ins.country, goods, ins.route, ins.method === 'meas' ? 'Measurement' : 'Calculation', x.p.cn, x.p.name, x.p.tonnes, x.p.eu, r.direct, r.indirect, r.counted, r.prec, x.dir, x.ind, x.pre, x.see, v].map((c) => (typeof c === 'number' ? +c.toFixed(4) : c))); }
    const csv = rows.map((r) => r.map((c) => { c = String(c ?? ''); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',')).join('\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: `cbam_installation_data_${(org.name || 'client').replace(/\W+/g, '_')}.csv` }); a.click();
  };
  const rowsOf = (arr, defs, i, redraw) => arr.map((o, n) => h('div', { class: 'row', style: 'margin-bottom:6px' }, ...defs.map(([k, l, p]) => f(o, k, l, p)), btn('Remove', () => { arr.splice(n, 1); save(); redraw(); }, 'link')));
  function draw() {
    outs.length = 0;
    const kids = [h('h2', {}, 'CBAM installation data (supplier data for EU importers)'),
      h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'One block per production site. Emissions are split across its products by tonnes (or by the allocation % you enter). Results are estimates: they are not verified, not a CBAM declaration and not the EU Commission template. Share the CSV with the EU importer and the verifier.')];
    inp.inst.forEach((ins, i) => {
      ins.products = ins.products || []; ins.prec = ins.prec || [];
      const out = h('div', { class: 'scroll' });
      outs.push(() => {
        const r = ciCalc(ins, S.activities, isMarket, goods), fx = (x) => (x == null ? '-' : fmt(x, 3));
        out.replaceChildren(h('p', { class: 'muted', style: 'font-size:13px;margin:6px 0' }, `Direct ${fmt(r.direct, 2)} tCO2e; indirect ${fmt(r.indirect, 2)}${goods === 'metals' ? ' (not counted for these goods)' : ''}; purchased precursors ${fmt(r.prec, 2)} tCO2e; allocation by ${r.useAlloc ? 'your %' : 'tonnes'}.`),
          h('table', {}, h('thead', {}, h('tr', {}, ['Product', 'CN code', 'Direct', 'Indirect', 'Precursors', 'Total SEE counted (tCO2e/t)'].map((t, j) => h('th', { class: j > 1 ? 'n' : '' }, t)))),
            h('tbody', {}, r.rows.map((x) => h('tr', {}, h('td', {}, x.p.name || '-'), h('td', {}, x.p.cn || '-'), h('td', { class: 'n' }, fx(x.dir)), h('td', { class: 'n' }, fx(x.ind)), h('td', { class: 'n' }, fx(x.pre)), h('td', { class: 'n' }, h('strong', {}, fx(x.see))))))));
      });
      kids.push(h('div', { style: 'border-top:1px solid var(--line);padding-top:10px;margin-top:10px' },
        h('div', { class: 'row' }, f(ins, 'name', 'Installation name', { placeholder: 'Plant / site' }), f(ins, 'country', 'Country'), f(ins, 'route', 'Production route', { placeholder: 'e.g. electric arc furnace' }),
          sel(ins, 'method', 'Monitoring method', [['calc', 'Calculation-based'], ['meas', 'Measurement-based']]), btn('Remove installation', () => { inp.inst.splice(i, 1); save(); draw(); }, 'link')),
        h('div', { class: 'row', style: 'margin-top:8px' }, sel(ins, 'directMode', 'Direct emissions from', [['site', "This client's inventory (whole site, Scope 1)"], ['manual', 'Enter manually']]),
          ins.directMode === 'manual' ? f(ins, 'direct', 'Direct emissions (tCO2e)', num) : null, f(ins, 'elecMWh', 'Electricity used (MWh, optional)', num), f(ins, 'elecEF', 'Grid factor (tCO2/MWh)', num)),
        h('p', { style: 'margin:10px 0 4px;font-size:13px', class: 'muted' }, 'Products made'), ...rowsOf(ins.products, [['name', 'Product'], ['cn', 'CN code', { placeholder: '8 digits' }], ['tonnes', 'Tonnes produced', num], ['eu', 'Tonnes exported to EU', num], ['alloc', 'Allocation % (optional)', num]], i, draw),
        btn('Add product', () => { ins.products.push({}); save(); draw(); }),
        h('p', { style: 'margin:10px 0 4px;font-size:13px', class: 'muted' }, 'Purchased precursors (inputs bought from other suppliers)'), ...rowsOf(ins.prec, [['name', 'Precursor'], ['cn', 'CN code'], ['tonnes', 'Tonnes used', num], ['see', 'Embedded emissions (tCO2e/t)', num], ['src', 'Source (supplier data / default)']], i, draw),
        btn('Add precursor', () => { ins.prec.push({}); save(); draw(); }),
        h('div', { class: 'row', style: 'margin-top:8px' }, f(ins, 'verBy', 'Verifier (if a statement exists)'), f(ins, 'verDate', 'Verification date', { type: 'date' })), out));
    });
    const others = S.periods.filter((p) => p.id !== S.periodId && (sget(S.orgId, 'cbam', p.id).inst || []).length);
    kids.push(h('div', { class: 'row', style: 'margin-top:12px' }, btn('Add installation', () => { inp.inst.push({ directMode: 'site', products: [{}], prec: [] }); save(); draw(); }, 'primary'),
      inp.inst.length ? btn('Download supplier data (CSV)', csvDl) : null,
      others.length ? h('div', {}, h('select', { id: 'cbcopy' }, others.map((p) => h('option', { value: p.id }, 'Copy set-up from ' + p.label))),
        btn('Copy', () => { const src = sget(S.orgId, 'cbam', document.getElementById('cbcopy').value).inst || [];
          src.forEach((s) => inp.inst.push({ ...JSON.parse(JSON.stringify(s)), products: (s.products || []).map((p) => ({ name: p.name, cn: p.cn })), prec: (s.prec || []).map((p) => ({ name: p.name, cn: p.cn, src: p.src })), verBy: '', verDate: '' })); save(); draw(); })) : null));
    root.replaceChildren(...kids); upd();
  }
  draw(); return root;
}

// ── CBAM role (exporter / importer / both) and importer workings (module 7, importer side)
// Importer workings are an estimate of the annual CBAM position: they are not the declaration filed in the CBAM Registry.
const cbRole = () => cbLoad().role || S.periods.map((p) => sget(S.orgId, 'cbam', p.id).role).find(Boolean) || '';
function viewCbamRole() {
  const org = S.orgs.find((o) => o.id === S.orgId); if (!org) return null;
  const inp = cbLoad(), role = cbRole();
  return h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'CBAM role of this client'),
    h('select', { onchange: (e) => { S.periods.forEach((p) => { const v = sget(S.orgId, 'cbam', p.id); v.role = e.target.value; ssave(S.orgId, 'cbam', p.id, v); }); inp.role = e.target.value; render(); } },
      [['', 'Not set (supplier / exporter tools shown if CBAM is likely)'], ['exporter', 'Exporter or supplier outside the EU'], ['importer', 'EU importer (authorised CBAM declarant)'], ['both', 'Both']].map(([v, t]) => h('option', { value: v, selected: role === v }, t))))));
}
function ciImpCalc(imp) {
  const L = imp.lines || [], n = (x) => +x || 0, price = n(imp.price);
  const tons = L.reduce((a, l) => a + n(l.tonnes), 0), emb = L.reduce((a, l) => a + n(l.tonnes) * n(l.see), 0), fa = L.reduce((a, l) => a + n(l.tonnes) * n(l.fa), 0);
  const dflt = L.filter((l) => l.basis === 'default').reduce((a, l) => a + n(l.tonnes) * n(l.see), 0), paid = L.reduce((a, l) => a + n(l.cp), 0);
  const gross = Math.max(0, emb - fa), ded = price > 0 ? paid / price : 0, net = Math.max(0, gross - ded);
  return { tons, emb, fa, gross, paid, ded, net, cost: price > 0 ? net * price : null, dShare: emb > 0 ? dflt / emb : 0 };
}
function viewCbamImp() {
  const org = S.orgs.find((o) => o.id === S.orgId); if (!org || !['importer', 'both'].includes(cbRole())) return null;
  const inp = cbLoad(); inp.imp = inp.imp || { lines: [] }; const imp = inp.imp; imp.lines = imp.lines || [];
  const root = h('div', { class: 'card' }), res = h('div', {}); const num = { type: 'number', step: 'any', min: '0' };
  const save = () => cbSave(inp), btn = (t, fn, c = '') => h('button', { type: 'button', class: c, onclick: fn }, t);
  const f = (o, k, l, p = {}) => h('div', { class: 'grow' }, h('label', {}, l), h('input', { ...p, value: o[k] ?? '', oninput: (e) => { o[k] = e.target.value; save(); calc(); } }));
  const calc = () => { const r = ciImpCalc(imp), e = (x) => fmt(x, 2);
    res.replaceChildren(h('p', { style: 'margin:8px 0 2px' }, h('strong', {}, `${e(r.tons)} t imported`), r.tons > 50 ? ': above the 50 t threshold, so authorised-declarant status, the annual declaration and certificates apply.' : r.tons > 0 ? ': below the 50 t threshold this period. Keep monitoring cumulative imports across the year.' : ''),
      h('p', { class: 'muted', style: 'font-size:13px;margin:2px 0' }, `Embedded emissions ${e(r.emb)} tCO2e (${fmt(r.dShare * 100, 0)}% rely on default values). Less free-allocation adjustment ${e(r.fa)} and carbon price paid abroad ${e(r.ded)} tCO2e-equivalent. Certificates to surrender (estimate): `, h('strong', {}, e(r.net)), r.cost == null ? '. Enter the certificate price to see the cost.' : `. Estimated cost EUR ${e(r.cost)}.`)); };
  const csv = (rows) => rows.map((r) => r.map((c) => { c = String(c ?? ''); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',')).join('\n');
  const dl = () => { const r = ciImpCalc(imp), rows = [['Supplier / installation', 'Country of origin', 'CN code', 'Goods', 'Tonnes imported', 'Embedded emissions (tCO2e/t)', 'Basis', 'Free-allocation adjustment (tCO2e/t)', 'Carbon price paid abroad (EUR)']];
    imp.lines.forEach((l) => rows.push([l.supplier, l.origin, l.cn, l.goods, l.tonnes, l.see, l.basis || 'actual', l.fa, l.cp]));
    rows.push([], ['Total tonnes', r.tons], ['Embedded emissions (tCO2e)', +r.emb.toFixed(3)], ['Certificates to surrender (estimate)', +r.net.toFixed(3)], ['Certificate price (EUR/t)', imp.price], ['Estimated cost (EUR)', r.cost == null ? '' : +r.cost.toFixed(2)], ['Status', 'Estimate: not the declaration filed in the CBAM Registry']);
    h('a', { href: URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv' })), download: `cbam_importer_workings_${(org.name || 'client').replace(/\W+/g, '_')}.csv` }).click(); };
  const readCsv = (text) => { const rows = []; let row = [], c = '', q = false;
    for (let i = 0; i < text.length; i++) { const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(c); c = ''; } else if (ch === '\n') { row.push(c.replace(/\r$/, '')); rows.push(row); row = []; c = ''; } else c += ch; }
    if (c || row.length) { row.push(c); rows.push(row); } const hd = rows.shift() || [], ix = (n) => hd.indexOf(n);
    const need = ['Installation', 'Country', 'CN code', 'Product', 'Total SEE counted (tCO2e/t)']; if (need.some((n) => ix(n) < 0)) throw new Error('This is not a ZSEnviro supplier data CSV.');
    rows.filter((r) => r.length > 4).forEach((r) => imp.lines.push({ supplier: r[ix('Installation')], origin: r[ix('Country')], cn: r[ix('CN code')], goods: r[ix('Product')], see: r[ix('Total SEE counted (tCO2e/t)')], basis: r[ix('Verification status')] === 'Not verified' ? 'actual' : 'actual' })); };
  function draw() {
    const rows = imp.lines.map((l, i) => h('div', { class: 'row', style: 'margin-bottom:6px' }, f(l, 'supplier', 'Supplier / installation'), f(l, 'origin', 'Country of origin'), f(l, 'cn', 'CN code'), f(l, 'goods', 'Goods'), f(l, 'tonnes', 'Tonnes imported', num), f(l, 'see', 'Embedded emissions (tCO2e/t)', num),
      h('div', {}, h('label', {}, 'Basis'), h('select', { onchange: (e) => { l.basis = e.target.value; save(); calc(); } }, [['actual', 'Actual (supplier data)'], ['default', 'Default value']].map(([v, t]) => h('option', { value: v, selected: (l.basis || 'actual') === v }, t)))),
      f(l, 'fa', 'Free-allocation adjustment (tCO2e/t)', num), f(l, 'cp', 'Carbon price paid abroad (EUR)', num), btn('Remove', () => { imp.lines.splice(i, 1); save(); draw(); }, 'link')));
    root.replaceChildren(h('h2', {}, 'CBAM importer workings (EU authorised declarant)'),
      h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'One line per supplier and product imported in this period. Use the supplier\'s actual embedded emissions where you have them, otherwise the Commission default value for the CN code and country (not included here: look it up in the Commission\'s default values file). The free-allocation adjustment and certificate price also come from Commission publications. The first annual declaration covers 2026 imports and is due 30 September 2027; certificate prices are quarterly averages in 2026 and weekly from 2027. This is an estimate, not the declaration.'),
      ...rows, h('div', { class: 'row', style: 'margin-top:8px' }, btn('Add import line', () => { imp.lines.push({ basis: 'actual' }); save(); draw(); }, 'primary'),
        h('div', {}, h('label', {}, 'Import supplier data CSV'), h('input', { type: 'file', accept: '.csv', onchange: async (e) => { try { readCsv(await e.target.files[0].text()); save(); draw(); } catch (err) { say(err.message); render(); } } })),
        f(imp, 'price', 'Certificate price (EUR per tCO2e)', num), imp.lines.length ? btn('Download workings (CSV)', dl) : null), res);
    calc();
  }
  draw(); return root;
}

// ── Intensity metrics and reduction target (inputs saved per client in the database)
// a setting address is [kind, periodId]; values live in client_settings
const jget = ([kind, pid]) => sget(S.orgId, kind, pid);
const jset = ([kind, pid], v) => ssave(S.orgId, kind, pid, v);
const itKey = (pid) => ['intensity', pid], tgKey = () => ['reduction_target', null];
// straight-line path from the baseline to the target year; returns where the client should be by curYear
function tgCalc(base, now, baseYear, curYear, tgtYear, pct) {
  const target = base * (1 - pct / 100), t = tgtYear > baseYear ? Math.min(1, Math.max(0, (curYear - baseYear) / (tgtYear - baseYear))) : 1;
  const path = base + (target - base) * t;
  return { target, path, change: base > 0 ? ((now - base) / base) * 100 : null, ahead: now <= path };
}
// shared by the settings card and the client report: totals, intensity and target progress for the current period
async function targetModel(cur) {
  const it = jget(itKey(cur.id)), tg = jget(tgKey());
  // boundary: '12' = Scope 1+2 (location), '123' = Scope 1+2+3 combined, 'split' = Scope 1+2 and Scope 3 as separate targets (SBTi style)
  const bound = ['12', '123', 'split'].includes(tg.scope) ? tg.scope : '12';
  const parts = (t) => { const s12 = (+t?.scope1_tco2e || 0) + (+t?.scope2_location_tco2e || 0), s3 = +t?.scope3_tco2e || 0; return { s12, s3, all: s12 + s3 }; };
  const defs = bound === '123' ? [{ label: 'Scope 1 + 2 + 3', pick: (x) => x.all, pct: +tg.pct }]
    : bound === 'split' ? [{ label: 'Scope 1 + 2', pick: (x) => x.s12, pct: +tg.pct }, { label: 'Scope 3', pick: (x) => x.s3, pct: +tg.pct3 }]
    : [{ label: 'Scope 1 + 2 (location-based)', pick: (x) => x.s12, pct: +tg.pct }];
  const a = parts(S.totals), o = +it.output > 0 ? +it.output : 0, rv = +it.revenue > 0 ? +it.revenue : 0;
  const m = { a, unit: it.unit || 'unit', bound, notes: [], targets: [], baseLabel: '', year: +tg.year, intensityChange: null,
    intensity: [['Scope 1 + 2 (location-based)', a.s12], ['Scope 3', a.s3], ['Total S1 + 2 + 3', a.all]].map(([label, v]) => ({ label, v, perUnit: o ? v / o : null, perRev: rv ? v / rv : null })) };
  if (a.s3 === 0) m.notes.push('No Scope 3 entries recorded for this period, so any total or target that includes Scope 3 is incomplete.');
  const bp = S.periods.find((x) => x.id === tg.base);
  if (bp && defs.every((d) => d.pct > 0) && m.year > 0) {
    m.baseLabel = bp.label;
    if (bp.id === cur.id) m.notes.push('The current period is the baseline.');
    else {
      const r = await sb.from('v_period_totals').select('*').eq('period_id', bp.id).maybeSingle();
      const bpts = parts(r.data), by = +bp.end_date.slice(0, 4), cy = +cur.end_date.slice(0, 4);
      for (const d of defs) {
        const base = d.pick(bpts), now = d.pick(a), c = tgCalc(base, now, by, cy, m.year, d.pct);
        m.targets.push({ label: d.label, pct: d.pct, base, now, target: c.target, path: c.path, change: c.change, ahead: c.ahead });
      }
      if (bound !== '12' && ((bpts.s3 > 0) !== (a.s3 > 0)))
        m.notes.push('Scope 3 was recorded in only one of the two periods, so the comparison is not like-for-like. Complete Scope 3 for both periods before relying on it.');
      const bo = +jget(itKey(bp.id)).output, k = defs[0].pick;
      if (o > 0 && bo > 0) m.intensityChange = `${defs[0].label} intensity per ${m.unit} changed from ${fmt(k(bpts) / bo, 4)} to ${fmt(k(a) / o, 4)}.`;
    }
  }
  return m;
}
function viewTargets() {
  const cur = period(); if (!cur) return null;
  const it = jget(itKey(cur.id)), tg = jget(tgKey());
  const out = h('div', {});
  const bound = () => (['12', '123', 'split'].includes(tg.scope) ? tg.scope : '12');
  const draw = async () => {
    const m = await targetModel(cur), a = m.a, lines = [];
    lines.push(h('p', {}, h('strong', {}, `Scope 1 + 2 (location-based): ${fmt(a.s12, 3)} tCO2e`), '  |  ',
      h('strong', {}, `Scope 3: ${fmt(a.s3, 3)} tCO2e`), '  |  ', h('strong', {}, `Total S1 + 2 + 3: ${fmt(a.all, 3)} tCO2e`)));
    const hasU = m.intensity[0].perUnit != null, hasR = m.intensity[0].perRev != null;
    if (hasU) lines.push(h('p', {}, `Per ${m.unit} produced: Scope 1 + 2 ${fmt(m.intensity[0].perUnit, 4)}, Scope 3 ${fmt(m.intensity[1].perUnit, 4)}, total ${fmt(m.intensity[2].perUnit, 4)} tCO2e`));
    if (hasR) lines.push(h('p', {}, `Per million revenue: Scope 1 + 2 ${fmt(m.intensity[0].perRev, 3)}, Scope 3 ${fmt(m.intensity[1].perRev, 3)}, total ${fmt(m.intensity[2].perRev, 3)} tCO2e`));
    for (const n of m.notes) lines.push(h('p', { class: 'muted' }, n));
    for (const t of m.targets)
      lines.push(h('p', {}, h('strong', {}, t.label + ': '), `baseline ${m.baseLabel} ${fmt(t.base, 3)} tCO2e, target ${fmt(t.target, 3)} tCO2e by ${m.year} (-${t.pct}%). Change so far: ${t.change == null ? 'no baseline data' : fmt(t.change, 1) + '%'}. `,
        h('strong', {}, t.ahead ? 'On or ahead of' : 'Behind'), ` the straight-line path (about ${fmt(t.path, 3)} tCO2e expected for ${cur.label}).`));
    if (m.intensityChange) lines.push(h('p', { class: 'muted' }, m.intensityChange));
    out.replaceChildren(...lines);
  };
  const fld = (label, store, key, k, props) => h('div', {}, h('label', {}, label),
    h('input', { ...props, value: store[k] ?? '', oninput: (e) => { store[k] = e.target.value; jset(key, store); draw().catch((x) => say(x.message || String(x))); } }));
  const baseSel = h('select', { onchange: (e) => { tg.base = e.target.value; jset(tgKey(), tg); draw().catch(() => {}); } },
    h('option', { value: '' }, 'Choose baseline period…'), S.periods.map((x) => h('option', { value: x.id, selected: x.id === tg.base }, x.label)));
  const scopeSel = h('select', { onchange: (e) => { tg.scope = e.target.value; jset(tgKey(), tg); render(); } },
    [['12', 'Scope 1 + 2 (location-based)'], ['123', 'Scope 1 + 2 + 3 combined'], ['split', 'Scope 1 + 2 and Scope 3 separately']]
      .map(([v, l]) => h('option', { value: v, selected: v === bound() }, l)));
  draw().catch(() => {});
  return h('div', { class: 'card' }, h('h2', {}, 'Intensity and reduction target'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, `Inputs for ${cur.label} and the target are saved to the database. Intensity is shown for Scope 1 + 2 (location-based), Scope 3 and the total. Choose the target boundary below.`),
    h('div', { class: 'row' }, fld('Output in period', it, itKey(cur.id), 'output', { type: 'number', step: 'any', min: '0' }),
      fld('Output unit (e.g. tonne, garment)', it, itKey(cur.id), 'unit', { placeholder: 'unit' }),
      fld('Revenue in period (millions)', it, itKey(cur.id), 'revenue', { type: 'number', step: 'any', min: '0' })),
    h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Target boundary'), scopeSel), h('div', {}, h('label', {}, 'Baseline period'), baseSel),
      fld(bound() === 'split' ? 'Scope 1 + 2 reduction target (%)' : 'Reduction target (%)', tg, tgKey(), 'pct', { type: 'number', step: 'any', min: '0', max: '100' }),
      bound() === 'split' ? fld('Scope 3 reduction target (%)', tg, tgKey(), 'pct3', { type: 'number', step: 'any', min: '0', max: '100' }) : null,
      fld('Target year', tg, tgKey(), 'year', { type: 'number', step: '1', min: '2000' })),
    out);
}

function viewReport() {
  const key = `${S.orgId}/${S.periodId}`;
  if (S.report?.key !== key) S.report = { key, query: '', answer: '', scope: 0, cats: true, stats: true, detail: false, regs: true, target: true };
  const R = S.report;
  const text = (k, label) => { const t = h('textarea', { rows: 3, oninput: (e) => { R[k] = e.target.value; } }); t.value = R[k]; return h('div', { style: 'margin-bottom:10px' }, h('label', {}, label), t); };
  const check = (k, label) => h('label', {}, h('input', { type: 'checkbox', checked: R[k], onchange: (e) => { R[k] = e.target.checked; } }), label);
  return h('div', { class: 'card' },
    h('h2', {}, 'Client report'),
    text('query', "Client's question"), text('answer', 'Your response'),
    h('div', { class: 'row checks' },
      h('div', {}, h('select', { onchange: (e) => { R.scope = Number(e.target.value); } },
        [[0, 'All scopes'], [1, 'Scope 1 only'], [2, 'Scope 2 only'], [3, 'Scope 3 only']].map(([v, t]) => h('option', { value: v, selected: R.scope === v }, t)))),
      check('cats', 'Source breakdown'), check('stats', 'Statistics'), check('regs', 'Regulatory checklist'), check('target', 'Intensity and target'), check('detail', 'Full activity detail'),
      h('button', { class: 'primary', onclick: () => run(() => report('pdf')) }, 'Download PDF report'),
      h('button', { onclick: () => run(() => report('html')) }, 'HTML copy')),
    h('p', { class: 'muted' }, 'The report opens in a new tab with the print window. Choose Save as PDF as the destination, then attach the PDF to your email.'));
}

function render() {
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
  if (!S.session) { app.append(viewAuth()); return; }
  app.append(viewHeader(), msgBox() ?? '');
  if (S.plans) { app.append(viewPlans()); return; }
  if (S.requests) { app.append(viewRequests()); return; }
  if (S.portfolio) { app.append(viewPortfolio()); return; }
  if (!S.orgId || S.addingClient) { app.append(viewCreateOrg()); return; }
  app.append(viewPlanBar() ?? '', viewPeriods());
  if (!S.periodId) { app.append(h('p', { class: 'muted' }, 'Add a reporting period to start recording data.')); return; }
  app.append(viewTotals(), viewBreakdown(), viewEntryForm(), viewImport(), viewActivities(), viewHistory(), viewMethod() ?? '', viewRegulatory(), viewCbamRole() ?? '', viewCbam() ?? '', viewCbamInst() ?? '', viewCbamImp() ?? '', viewTargets() ?? '', viewReport());
}

// ── boot
if (configured) {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  if (S.session) await run(loadOrgs); else render();
  sb.auth.onAuthStateChange((_e, session) => { if (!session && S.session) { S.session = null; render(); } });
} else render();
