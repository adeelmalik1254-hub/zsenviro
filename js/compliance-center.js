// ZSEnviro: consolidated compliance records for the selected organization.
import { S, h, sb, today } from './core.js';

const readAll = async (table, org) => {
  const rows = [];
  for (let start = 0; ; ) {
    const { data, error } = await sb.from(table).select('*').eq('org_id', org).order('id').range(start, start + 999);
    if (error) throw new Error(table + ': ' + error.message);
    if (!data?.length) return rows;
    rows.push(...data); start += data.length;
  }
};

export function viewComplianceCenter() {
  const org = S.orgs.find((o) => o.id === S.orgId);
  if (!org) return null;
  const body = h('div', {}, 'Open to load this client’s compliance records.');
  const box = h('details', { class: 'card' }, h('summary', { style: 'cursor:pointer;font-weight:700' }, 'Sustainability & Compliance Command Center'), body);
  let busy = false;
  const load = async () => {
    if (busy) return;
    busy = true; body.replaceChildren(h('p', {}, 'Loading compliance records…'));
    try {
      const tables = ['facilities', 'ems_obligations', 'ems_tasks', 'ems_evaluations', 'ems_actions'];
      const results = await Promise.all(tables.map(async (t) => {
        try { return { rows: await readAll(t, org.id) }; } catch (e) { return { error: e.message }; }
      }));
      const [fac, obligations, tasks, evaluations, actions] = results.map((r) => r.rows);
      const rules = await sb.from('ems_rules').select('id,title,citation');
      const ruleMap = new Map((rules.data || []).map((r) => [r.id, r]));
      const names = new Map((fac || []).map((f) => [f.id, f.name]));
      const byId = new Map((obligations || []).map((o) => [o.id, o]));
      const now = today(), horizon = new Date(Date.parse(now) + 30 * 86400000).toISOString().slice(0, 10);
      const applies = obligations?.filter((o) => o.result === 'applies');
      const open = tasks && obligations ? tasks.filter((t) => t.status !== 'done' && byId.get(t.obligation_id)?.result === 'applies') : null;
      const late = open?.filter((t) => t.due_date && t.due_date < now);
      const due = open?.filter((t) => t.due_date && t.due_date >= now && t.due_date <= horizon);
      const openActions = actions?.filter((a) => !['closed', 'completed', 'done'].includes(a.status));
      const metric = (label, value) => h('div', { class: 'tile' }, h('div', { class: 'k' }, label), h('div', { class: 'v' }, value == null ? 'Unavailable' : String(value)));
      const statusCounts = evaluations && ['compliant', 'not_compliant', 'not_determined'].map((v) => [v, evaluations.filter((e) => e.result === v).length]);
      const rows = (head, data) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))),
        h('tbody', {}, data.map((r) => h('tr', {}, r.map((v) => h('td', {}, v ?? '—')))))));
      const title = (o) => ruleMap.get(o?.rule_id)?.title || o?.rule_id || 'Unknown rule';
      const taskRows = (open || []).filter((t) => t.due_date && t.due_date <= horizon).sort((a,b) => a.due_date.localeCompare(b.due_date))
        .map((t) => [names.get(byId.get(t.obligation_id)?.facility_id), title(byId.get(t.obligation_id)), t.due_date, t.due_date < now ? 'Overdue' : 'Upcoming']);
      body.replaceChildren(h('h2', {}, org.name), h('p', { class: 'muted' }, 'All facilities for this client · As of ' + now),
        h('div', { class: 'tiles' }, metric('Applicable obligations', applies?.length), metric('Overdue tasks', late?.length),
          metric('Due in 30 days', due?.length), metric('Open actions', openActions?.length)),
        ...results.filter((r) => r.error).map((r) => h('p', { class: 'warn' }, 'Records unavailable: ' + r.error)),
        h('h3', {}, 'Upcoming and overdue deadlines'), tasks && obligations ? (taskRows.length ? rows(['Facility','Obligation','Due','Status'], taskRows) : h('p', {}, 'No matching deadlines recorded.')) : h('p', {}, 'Deadline data unavailable.'),
        h('h3', {}, 'Corrective actions'), openActions?.length ? rows(['Facility','Action','Due'], openActions.map((a) => [names.get(a.facility_id), a.description || a.title || 'Action', a.due_date])) : h('p', {}, openActions ? 'No open actions recorded.' : 'Actions unavailable.'),
        h('h3', {}, 'Evaluation records'), statusCounts ? rows(['Recorded result','Evaluations'], statusCounts.map(([s,n]) => [s.replaceAll('_',' '),n])) : h('p', {}, 'Evaluations unavailable.'),
        h('p', { class: 'muted' }, 'Counts include evaluation history. Conclusions require review of current evidence.'),
        h('h3', {}, 'Applicable obligations'), applies?.length ? rows(['Facility','Requirement','Reference'], applies.map((o) => [names.get(o.facility_id), title(o), ruleMap.get(o.rule_id)?.citation])) : h('p', {}, applies ? 'No applicable obligations recorded.' : 'Obligations unavailable.'),
        h('p', { class: 'muted' }, 'Use Environmental management → Legal duties and management records to update obligations, evaluations and actions.'),
        h('button', { onclick: load }, 'Refresh records'));
    } catch (e) { body.replaceChildren(h('p', {}, 'Could not load records: ' + e.message)); }
    finally { busy = false; }
  };
  box.addEventListener('toggle', () => { if (box.open) load(); });
  return box;
}
