// ZSEnviro: printable record of one facility's obligations and management system records. Reads only.
import { S, sb, today } from './core.js';
import { esc } from './util.js';

const ok = ({ data, error }) => { if (error) throw error; return data; };
const WORDS = { applies: 'Applies', needs_info: 'Needs information', not_applicable: 'Does not apply', open: 'Open', done: 'Done', closed: 'Closed',
  draft: 'Draft', final: 'Final', planned: 'Planned', completed: 'Completed', achieved: 'Achieved', not_achieved: 'Not achieved', dropped: 'Dropped' };
const word = (v) => WORDS[v] ?? v ?? '';
const join = (...v) => v.filter(Boolean).join(', ');
const late = (date, open) => (date ?? 'No date') + (open && date && date < today() ? ' (overdue)' : '');

const table = (heads, rows) => rows.length
  ? `<table><thead><tr>${heads.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  : '<p>Nothing recorded.</p>';
const section = (title, content) => `<h2>${title}</h2>${content}`;

export async function facilityReport(fid) {
  // open the tab during the click, or the browser blocks it
  const win = window.open('', '_blank');
  if (!win) throw new Error('Allow pop-ups for this site to open the report.');
  win.document.write('<p>Preparing the report…</p>');
  try {
    const of = (t) => sb.from(t).select('*').eq('facility_id', fid).order('created_at').then(ok);
    const facility = ok(await sb.from('facilities').select('name,country_code,org_id').eq('id', fid).single());
    const [rules, obligations, tasks, profiles, policies, aspects, objectives, audits, actions, reviews] = await Promise.all([
      sb.from('ems_rules').select('id,title,citation').then(ok),
      sb.from('ems_obligations').select('id,rule_id,result,assessed_at').eq('facility_id', fid).then(ok),
      sb.from('ems_tasks').select('id,obligation_id,due_date,status').eq('org_id', facility.org_id).order('due_date').then(ok),
      sb.from('ems_facility_profiles').select('region_code').eq('facility_id', fid).then(ok),
      of('ems_policies'), of('ems_aspects'), of('ems_objectives'), of('ems_audits'), of('ems_actions'), of('ems_reviews'),
    ]);
    // null means the table could not be read, which the report says instead of "nothing recorded"
    const [training, drills] = await Promise.all(['ems_training', 'ems_emergencies'].map((t) => of(t).catch(() => null)));
    const unread = '<p>These records could not be loaded.</p>';
    const evals = await of('ems_evaluations').catch(() => null);
    const roles = await of('ems_roles').catch(() => null);
    const [comms, awareness] = await Promise.all(['ems_communications', 'ems_awareness'].map((t) => of(t).catch(() => null)));
    const [controls, changes, documents] = await Promise.all(['ems_controls', 'ems_changes', 'ems_documents'].map((t) => of(t).catch(() => null)));
    const [monitoring, improvements] = await Promise.all(['ems_monitoring', 'ems_improvements'].map((t) => of(t).catch(() => null)));
    const [scopes, context, risks] = await Promise.all(['ems_scope', 'ems_context', 'ems_risks'].map((t) => of(t).catch(() => null)));
    const files = await of('ems_evidence').catch(() => null);
    const KIND = { internal: 'Internal issue', external: 'External issue', party: 'Interested party', risk: 'Risk', opportunity: 'Opportunity' };
    const rule = new Map(rules.map((r) => [r.id, r]));
    const ob = new Map(obligations.map((o) => [o.id, o]));
    const due = tasks.filter((t) => { const o = ob.get(t.obligation_id); return o && (t.status === 'done' || (t.status === 'open' && o.result === 'applies')); });
    const policy = policies.find((p) => p.status === 'approved');
    const assessed = obligations.map((o) => o.assessed_at).filter(Boolean).sort().pop();
    const client = S.orgs?.find((o) => o.id === facility.org_id)?.name;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(facility.name)} environmental record ${today()}</title><style>
body{font:11pt/1.4 system-ui,"Segoe UI",sans-serif;color:#1c2a24;background:#fff;max-width:800px;margin:24px auto;padding:0 16px}
h1{font-size:18pt;margin:0;border-bottom:3px solid #1f7a55;padding-bottom:6px}h2{font-size:13pt;color:#1f7a55;margin:22px 0 6px;break-after:avoid}
table{width:100%;border-collapse:collapse;font-size:9.5pt}th,td{text-align:left;vertical-align:top;padding:5px;border-bottom:1px solid #dfe4de;overflow-wrap:anywhere}
th{white-space:nowrap}thead{display:table-header-group}tr{break-inside:avoid}.pre{white-space:pre-wrap}@page{margin:16mm}@media print{body{margin:0;max-width:none;padding:0}button{display:none}}</style></head><body>
<button onclick="print()">Print or save as PDF</button>
<h1>${esc(facility.name)}: environmental record</h1>
<p>${esc(join(client, profiles[0]?.region_code ?? facility.country_code))}. Status on ${today()}.</p>
<p>This report lists what is recorded in ZSEnviro. It is not a certificate or a statement of legal compliance. Legal screening covers only some rules and should be confirmed by a qualified person.</p>
${section('Scope', scopes ? (scopes[0] ? `<p class="pre">${esc(scopes[0].scope)}</p>` + (scopes[0].exclusions ? `<p>Not covered: ${esc(scopes[0].exclusions)}</p>` : '') : '<p>Nothing recorded.</p>') : unread)}
${section('Context and interested parties', context ? table(['Type', 'Issue or party', 'Effect or expectation', 'Obligation'],
  context.map((x) => [KIND[x.kind], x.subject, x.detail, x.is_obligation ? 'Yes' : 'No'])) : unread)}
${section('Risks and opportunities', risks ? table(['Type', 'Description', 'Planned action', 'Owner', 'Review', 'Status'],
  risks.map((x) => [KIND[x.kind], x.description, x.action, x.owner_name, late(x.review_date, x.status === 'open'), word(x.status)])) : unread)}
${section('Legal screening', (assessed ? `<p>Last checked ${esc(assessed.slice(0, 10))}.</p>` : '') + table(['Rule', 'Citation', 'Result'],
  obligations.map((o) => [rule.get(o.rule_id)?.title, rule.get(o.rule_id)?.citation, word(o.result)])))}
${section('Legal deadlines', table(['Due', 'Rule', 'Status'], due.map((t) => [late(t.due_date, t.status === 'open'), rule.get(ob.get(t.obligation_id).rule_id)?.title, word(t.status)])))}
${section('Evaluation of compliance', evals ? table(['Obligation', 'Date', 'Evaluated by', 'Result', 'Evidence', 'Next due'],
  evals.map((x) => [x.obligation, x.evaluated_on, x.evaluator, { compliant: 'Compliant', not_compliant: 'Not compliant', not_determined: 'Not yet determined' }[x.result], x.evidence, late(x.next_due, true)])) : unread)}
${section('Environmental policy', policy ? `<p class="pre">${esc(policy.body)}</p><p>Version ${esc(policy.version)}, approved by ${esc(policy.approved_by)} on ${esc(policy.approved_on)}. Next review ${esc(late(policy.review_date, true))}.</p>` : '<p>No approved policy.</p>')}
${section('Roles and responsibilities', roles ? table(['Role', 'Person', 'Responsibilities', 'Assigned'],
  roles.map((x) => [x.role_title, x.person, x.responsibilities, x.assigned_on])) : unread)}
${section('Awareness', awareness ? table(['Who', 'Date', 'How', 'Topics covered', 'Evidence'],
  awareness.map((x) => [x.audience, x.briefed_on, x.method, [x.covered_policy && 'Policy', x.covered_aspects && 'Aspects', x.covered_contribution && 'Contribution', x.covered_consequences && 'Consequences'].filter(Boolean).join(', '), x.evidence])) : unread)}
${section('Communication', comms ? table(['Date', 'Type', 'Topic', 'With whom', 'Reply or outcome'],
  comms.map((x) => [x.communicated_on, { internal: 'Internal', external: 'Sent outside', received: 'Received' }[x.direction], x.topic, x.audience, x.response])) : unread)}
${section('Environmental aspects', table(['Activity', 'Aspect and impact', 'Score', 'Significant', 'Controls'],
  aspects.map((x) => [x.activity, `${x.aspect}: ${x.impact}`, x.severity * x.likelihood, x.significant ? (x.legal_requirement ? 'Yes (legal requirement)' : 'Yes') : 'No', x.controls])))}
${section('Objectives and targets', table(['Objective', 'Target', 'Due', 'Status', 'Progress'],
  objectives.map((x) => [x.objective, x.target, late(x.due_date, x.status === 'open'), word(x.status), x.progress])))}
${section('Internal audits', table(['Audit', 'Auditor', 'Date', 'Status', 'Conclusion'],
  audits.map((x) => [join(x.title, x.scope), x.auditor, x.status === 'completed' ? x.completed_date : late(x.planned_date, true), word(x.status), x.conclusion])))}
${section('Corrective actions', table(['Problem', 'Root cause', 'Action taken', 'How it was checked', 'Due', 'Status'],
  actions.map((x) => [x.problem, x.root_cause, x.action_taken, x.effectiveness, late(x.due_date, x.status === 'open'), word(x.status)])))}
${section('Operational control procedures', controls ? table(['Activity', 'Procedure', 'Criteria', 'Owner', 'Next review'],
  controls.map((x) => [x.activity, x.procedure, x.criteria, x.owner_name, x.review_date])) : unread)}
${section('Planning of changes', changes ? table(['Change', 'Environmental effects', 'Actions', 'Planned date', 'Status', 'Review result'],
  changes.map((x) => [x.description, x.effects, x.actions, x.planned_date, { planned: 'Planned', implemented: 'Implemented', cancelled: 'Cancelled' }[x.status], x.review_result])) : unread)}
${section('Document control', documents ? table(['Document', 'Version', 'Owner', 'Where kept', 'Next review', 'Status'],
  documents.map((x) => [x.title, x.version, x.owner_name, x.location, x.review_date, { current: 'Current', draft: 'Draft', obsolete: 'Obsolete' }[x.status]])) : unread)}
${section('Monitoring and measurement', monitoring ? table(['What', 'Method', 'How often', 'Last measured', 'Result', 'Next due'],
  monitoring.map((x) => [x.parameter, x.method, x.frequency, x.last_measured_on, x.last_result, x.next_due])) : unread)}
${section('Continual improvement', improvements ? table(['Improvement', 'Came from', 'Status', 'Completed', 'Result'],
  improvements.map((x) => [x.description, x.source, { planned: 'Planned', completed: 'Completed', dropped: 'Dropped' }[x.status], x.completed_on, x.result])) : unread)}
${section('Training and competence', training ? table(['Person', 'Competence', 'Training', 'Completed', 'Renewal due', 'How checked'],
  training.map((x) => [join(x.person, x.job_role), x.competence, x.training, x.completed_on, late(x.renewal_due, true), x.checked_how])) : unread)}
${section('Emergency preparedness', drills ? table(['Scenario', 'Response', 'Responsible', 'Last drill', 'Result', 'Next drill'],
  drills.map((x) => [x.scenario, x.response, x.owner_name, x.last_drill_on, x.drill_result, late(x.next_drill_due, true)])) : unread)}
${section('Attached evidence', files ? table(['Attached to', 'Record', 'File', 'Added'], files.map((x) => {
  const task = tasks.find((t) => t.id === x.task_id);
  const [kind, name] = x.task_id ? ['Legal deadline', task ? `${rule.get(ob.get(task.obligation_id)?.rule_id)?.title ?? ''}, due ${task.due_date}` : '']
    : x.audit_id ? ['Internal audit', audits.find((a) => a.id === x.audit_id)?.title]
      : ['Corrective action', actions.find((a) => a.id === x.action_id)?.problem];
  return [kind, name, x.file_name, x.created_at.slice(0, 10)];
})) : unread)}
${section('Management reviews', table(['Date', 'Attendees', 'Conclusions', 'Decisions', 'Status'],
  reviews.map((x) => [x.review_date, x.attendees, x.conclusions, x.decisions, word(x.status)])))}
</body></html>`;
    win.document.open(); win.document.write(html); win.document.close();
  } catch (e) { win.close(); throw e; }
}
