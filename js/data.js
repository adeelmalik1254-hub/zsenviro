// ZSEnviro: Loading organizations, periods, factors and activities
import { S, sb } from './core.js';
import { loadPlan } from './plans.js';
import { loadVerifiers } from './verifier.js';
import { loadVerification } from './verification.js';
import { REGS } from './regulations.js';
import { importLocal, loadSettings } from './settings.js';

// ── data loading
// regulatory text kept in the database (table regulations); the built-in text is used when the table is missing or empty
async function loadRegulations() {
  try {
    const { data, error } = await sb.from('regulations').select('key,name,status,meaning,as_of,review_due');
    if (error || !data) return;
    for (const r of data) if (REGS[r.key]) Object.assign(REGS[r.key], { name: r.name, status: r.status, meaning: r.meaning, asOf: r.as_of, reviewDue: r.review_due });
  } catch {}
}

export async function loadOrgs() {
  let { data, error } = await sb.from('organizations').select('id,name,country_code,industry').order('created_at');
  if (error) ({ data, error } = await sb.from('organizations').select('id,name,country_code').order('created_at'));
  if (error) throw error;
  S.orgs = data;
  S.isAdmin = (await sb.rpc('is_app_admin')).data === true;
  const mem = await sb.from('org_members').select('org_id,role').eq('user_id', S.session?.user?.id ?? '');
  S.roles = new Map((mem.data || []).map((m) => [m.org_id, m.role]));
  const vo = await sb.rpc('my_verifier_orgs');
  S.verifierOrgs = new Set(vo.error ? [] : (vo.data || []));
  if (!S.orgs.find((o) => o.id === S.orgId)) S.orgId = S.orgs[0]?.id ?? null;
  await loadSettings(); await importLocal(); await loadRegulations();
  await loadOrgData();
}

export async function loadOrgData() {
  await loadPlan();
  if (!S.orgId) { S.periods = []; S.periodId = null; S.factors = []; S.activities = []; S.totals = null; return; }
  const [p, f] = await Promise.all([
    sb.from('reporting_periods').select('*').eq('org_id', S.orgId).order('start_date', { ascending: false }),
    allFactors('*'),
  ]);
  if (p.error) throw p.error;
  if (f.error) throw f.error;
  S.periods = p.data;
  S.factors = f.data.filter((x) => x.org_id === null || x.org_id === S.orgId);
  if (!S.periods.find((x) => x.id === S.periodId)) S.periodId = S.periods[0]?.id ?? null;
  await loadPeriodData();
  await Promise.all([loadVerifiers(), loadVerification()]);
}

export async function loadPeriodData() {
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

// Supabase caps each response (1,000 rows by default), so read the factor library in pages
export async function allFactors(cols) {
  const out = [];
  for (let from = 0; ; ) {
    const { data, error } = await sb.from('emission_factors').select(cols)
      .order('category').order('id').range(from, from + 999);
    if (error) return { error };
    if (!data.length) return { data: out };
    out.push(...data); from += data.length;
  }
}

export async function allActivities(periodId) {
  const out = [];
  for (let from = 0; ; ) {
    const { data, error } = await sb.from('activity_data').select('*').eq('period_id', periodId)
      .order('created_at', { ascending: false }).order('id').range(from, from + 999);
    if (error) return { error };
    if (!data.length) return { data: out };
    out.push(...data); from += data.length;
  }
}
