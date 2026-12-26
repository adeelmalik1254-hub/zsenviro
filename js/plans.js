// ZSEnviro: Client plans (Free/Standard/Pro/Enterprise) and optional online billing
import { S, fmt, h, say, sb } from './core.js';
import { render } from './render.js';
import { run } from './run.js';
import { canManage } from './util.js';

// ── Plans: Free / Standard / Pro / Consultant-Enterprise. The database enforces the limits; this page only shows and sets them.
//    If the plans SQL has not been run yet, loadPlan() finds nothing and the page behaves as before (no limits shown).
const PLAN_LABEL = { free: 'Free', standard: 'Standard', pro: 'Pro', enterprise: 'Consultant / Enterprise' };

export async function loadPlan() {
  S.plan = null;
  if (!S.orgId) return;
  try { const { data, error } = await sb.rpc('plan_usage', { p_org: S.orgId }); if (!error && data) S.plan = data; } catch {}
}

// ── Online billing (optional). While token is empty, billing stays manual and no Upgrade button appears.
//    token = Paddle "client-side token" (public, safe here); prices = Paddle price ids. See supabase/functions/paddle-webhook.
const BILLING = { env: 'sandbox', token: '', prices: { standard: '', pro: '' } };

// suggested global list prices (revised December 2026), shown only; billing stays manual
const PRICES = [['Free', '0', '0'], ['Standard', 'USD 250', 'USD 2,500'], ['Pro', 'USD 750', 'USD 7,500'], ['Consultant / Enterprise', 'from USD 1,500', 'from USD 15,000']];

const priceList = () => S.orgs.find((o) => o.id === S.orgId)?.country_code === 'PK'
  ? h('p', { class: 'muted', style: 'flex-basis:100%;margin:0' }, 'Prices for clients in Pakistan are quoted individually.')
  : h('details', { style: 'flex-basis:100%' }, h('summary', { style: 'cursor:pointer' }, 'Plans and prices'),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Plan', 'Per month', 'Per year'].map((t) => h('th', {}, t)))),
      h('tbody', {}, PRICES.map((r) => h('tr', {}, r.map((c) => h('td', {}, c))))))),
    h('h3', {}, 'What you get'), ...INCLUDES.map(([name, text]) => h('p', { style: 'margin:4px 0;font-size:13px' }, h('strong', {}, name + ': '), text)),
    h('p', { class: 'muted', style: 'margin:4px 0 0;font-size:13px' }, 'Consultant / Enterprise includes 5 client organisations; each extra client is about USD 1,500 a year.'));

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

// plan flags enforced by the database for every user, administrators included
export const planAllows = (flag) => !S.plan || S.plan.limits?.[flag] === true;

export const can = (f) => !S.plan || S.isAdmin || S.plan.limits?.['allow_' + f] === true;

// Screen checks only; the database rules are in supabase/migrations. Administrators always pass.
const paidPlan = (names) => !S.plan || S.isAdmin || (names.includes(S.plan.plan) && !(S.plan.expires_at && new Date(S.plan.expires_at) < new Date()));
export const isoBasic = () => paidPlan(['standard', 'pro', 'enterprise']);
export const proPlus = () => paidPlan(['pro', 'enterprise']);
export const consultantPlan = () => paidPlan(['enterprise']);
export const isoNotice = () => h('div', { class: 'card muted' }, 'ZSEnviro has ISO 14001 features and tools. Basic records are in the Standard plan; the full set is in Pro and above. Contact your administrator to upgrade.');

// what each plan gives the client, shown under "Plans and prices"
const INCLUDES = [
  ['Free', '1 period, 1 user. Scope 1 and 2 inventory, targets, drafted boundary text, client report, readiness checklists, CBAM estimator. ISO 14001: notice only.'],
  ['Standard', 'Free, plus Scope 3, target path chart, CSV import, period locking, verification record. 3 periods, 3 users, 200 MB evidence. ISO 14001 basics for 1 facility: legal checklist, scope, context, policy, roles, aspects, risks.'],
  ['Pro', 'Standard, plus site and source register, Scope 3 screening, base-year recalculation check, SBTi pace check, intensity targets, reduction action plan, change history, verifier access, CBAM installation and importer tools, VSME data, supplier questionnaire, climate narrative, buyer data packs, product footprint, EUDR records. Full ISO 14001 features and tools, test limits and US / German legal screening. 3 facilities, 10 users, 5 GB.'],
  ['Consultant / Enterprise', 'Everything in Pro, plus 5 client organisations, portfolio view, unlimited facilities, periods, users and evidence.']];

export const upgradeCard = (what, plan) => h('div', { class: 'card muted' }, `${what} is included from the ${plan} plan. Contact your administrator to upgrade.`);

export function viewPlanBar() {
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
    !up.length && p.plan !== 'enterprise' ? h('span', { class: 'muted' }, S.isAdmin ? 'Change it under "Client plans".' : 'To upgrade, contact your administrator.') : null,
    priceList(),
    isoBasic() ? null : h('div', { style: 'flex-basis:100%' }, isoNotice()));
}

// Administrators only: see every client's plan and change it (the database rejects anyone else)
export async function loadPlans() {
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

export function viewPlans() {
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
