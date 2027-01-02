// ZSEnviro: management system records per facility (policy, aspects, objectives, internal audits, corrective actions, management review).
// Needs the ems_aspects, ems_actions, ems_objectives, ems_audits,
// ems_policies and ems_reviews tables. The database enforces approval rights and locks approved records.
import { S, fmt, h, sb, today } from './core.js';
import { facilityReport } from './facility-report.js';
import { READY } from './ems-library.js';
import { isoStatus } from './ems-status.js';
import { viewIsoPathway } from './iso-pathway.js';
import { proPlus, upgradeCard } from './plans.js';

const CONDITIONS = [['normal', 'Normal operation'], ['abnormal', 'Abnormal (start-up, maintenance)'], ['emergency', 'Emergency']];
const SOURCES = [['audit', 'Audit'], ['incident', 'Incident'], ['inspection', 'Inspection'], ['complaint', 'Complaint'], ['observation', 'Observation']];
const RESULTS = [['open', 'Open'], ['achieved', 'Achieved'], ['not_achieved', 'Not achieved'], ['dropped', 'Dropped']];
const SNAPSHOT = [['deadlines_open', 'open legal deadlines'], ['deadlines_overdue', 'overdue legal deadlines'], ['aspects_significant', 'significant aspects'],
  ['objectives_open', 'open objectives'], ['objectives_achieved', 'objectives achieved'], ['objectives_not_achieved', 'objectives not achieved'],
  ['audits_completed', 'audits completed'], ['audits_planned', 'audits planned'], ['actions_open', 'open corrective actions'], ['actions_overdue', 'overdue corrective actions']];
const YESNO = [['false', 'No'], ['true', 'Yes']];
const SCORE = [1, 2, 3, 4, 5].map((n) => [String(n), String(n)]);

// remembers which facility was open, per client
const chosen = new Map();

const ok = ({ data, error }) => { if (error) throw error; return data; };

export function viewEmsSystem() {
  const orgId = S.orgId;
  if (!orgId) return null;
  const canWrite = ['owner', 'admin', 'member'].includes(S.roles?.get(orgId));
  const canApprove = ['owner', 'admin'].includes(S.roles?.get(orgId));
  const body = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  const note = h('p', { role: 'status', style: 'margin:8px 0 0' });
  const tell = (text, bad) => { note.textContent = text; note.style.color = bad ? 'var(--err)' : 'var(--ok)'; };
  let editAspect = null, editAction = null, editObjective = null, editAudit = null, findingFor = null;
  let editMon = null, editImp = null, editDoc = null, editCtl = null, editChange = null, editComm = null, editAware = null, editRole = null, editEval = null, editPolicy = null, editReview = null, editTraining = null, editDrill = null, editContext = null, editRisk = null;

  // a form that saves once, shows any database error, then redraws
  function form(fields, label, save, ready) {
    const inputs = {};
    const boxes = fields.map(([key, text, type, value, options]) => {
      const el = options
        ? h('select', {}, options.map(([v, t]) => h('option', { value: v, selected: v === String(value ?? '') }, t)))
        : type === 'textarea' ? h('textarea', { rows: 4, style: 'width:100%' }, value ?? '')
        : h('input', { type: type || 'text', value: value ?? '' });
      inputs[key] = el;
      return h('div', { class: 'grow', style: type === 'textarea' ? 'flex-basis:100%' : 'flex-basis:220px' }, h('label', {}, text), el);
    });
    const button = h('button', { class: 'primary' }, label);
    const f = h('form', { style: 'margin-top:8px' }, h('div', { class: 'row' }, boxes), button);
    if (ready) {
      const pickReady = h('select', { onchange: () => {
        const chosenOne = ready[pickReady.value]?.[1];
        if (chosenOne) for (const [k, v] of Object.entries(chosenOne)) if (inputs[k]) inputs[k].value = v;
      } }, h('option', { value: '' }, 'Choose a ready option, or type your own'), ready.map(([name], i) => h('option', { value: String(i) }, name)));
      f.prepend(h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Ready options (check the wording before saving)'), pickReady));
    }
    const problem = h('p', { role: 'alert', style: 'color:var(--err);margin:8px 0 0' });
    f.append(problem);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); button.disabled = true; tell(''); problem.textContent = '';
      try {
        await save(Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim() || null])));
        await draw(); tell('Saved.');
      } catch (x) {
        const m = x.message || String(x);
        tell(m.includes('closed_needs_evidence') ? 'To close, fill in the root cause, the action taken and how you checked it worked.'
          : m.includes('result_needed') ? 'To close an objective, describe the result under Progress.'
          : m.includes('conclusion_needed') ? 'To complete an audit, fill in the completion date and conclusion.' : m, true);
        problem.textContent = note.textContent; // shown beside the button; the card's message is far down the page
      }
      button.disabled = false;
    });
    return f;
  }
  const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), h('tbody', {}, rows)));
  const editButton = (text, fn) => h('button', { onclick: () => { fn(); tell(''); safeDraw(); } }, text);

  // owners and admins only; the database enforces this and keeps approved and final records
  const delButton = (from, id, what) => canApprove ? h('button', { style: 'color:var(--err);margin-left:6px', onclick: async (e) => {
    const button = e.currentTarget;
    if (!window.confirm(`Delete this ${what}? This cannot be undone.`)) return;
    button.disabled = true; tell('');
    try {
      // a delete the database does not allow removes no rows and raises no error
      if (!ok(await sb.from(from).delete().eq('id', id).select('id')).length) throw new Error('This record cannot be deleted.');
      editAspect = editAction = editObjective = editAudit = findingFor = editPolicy = editReview = editTraining = editDrill = editEval = editRole = editComm = editAware = editDoc = editCtl = editChange = editMon = editImp = null;
      await draw(); tell('Deleted.');
    } catch (x) { tell('Could not delete: ' + (x.message || x), true); button.disabled = false; }
  } }, 'Delete') : null;

  async function draw() {
    const facilities = ok(await sb.from('facilities').select('id,name').eq('org_id', orgId).order('name'));
    if (!facilities.length) { body.replaceChildren(h('p', { class: 'muted' }, 'Add a facility first.')); return; }
    if (!facilities.some((f) => f.id === chosen.get(orgId))) chosen.set(orgId, facilities[0].id);
    const fid = chosen.get(orgId);
    const [aspects, actions, objectives, audits, policies, reviews] = await Promise.all([
      sb.from('ems_aspects').select('*').eq('facility_id', fid).order('created_at').then(ok),
      sb.from('ems_actions').select('*').eq('facility_id', fid).order('created_at').then(ok),
      sb.from('ems_objectives').select('*').eq('facility_id', fid).order('created_at').then(ok),
      sb.from('ems_audits').select('*').eq('facility_id', fid).order('created_at').then(ok),
      sb.from('ems_policies').select('*').eq('facility_id', fid).order('created_at').then(ok),
      sb.from('ems_reviews').select('*').eq('facility_id', fid).order('review_date').then(ok),
    ]);
    // loaded apart, so the other records still show before the new tables exist
    const extra = (t) => sb.from(t).select('*').eq('facility_id', fid).order('created_at').then(ok).catch(() => null);
    const [training, drills] = await Promise.all([extra('ems_training'), extra('ems_emergencies')]);
    const [scopes, context, risks] = await Promise.all([extra('ems_scope'), extra('ems_context'), extra('ems_risks')]);
    // legal screening results and deadlines, for the status card
    const obligations = await sb.from('ems_obligations').select('id,result,rule_id').eq('facility_id', fid).then(ok).catch(() => null);
    const tasks = !obligations ? null : !obligations.length ? []
      : await sb.from('ems_tasks').select('status,due_date').in('obligation_id', obligations.map((x) => x.id)).then(ok).catch(() => null);
    // the titles of the rules that apply here, for the compliance evaluation list
    const rules = await sb.from('ems_rules').select('id,title').then(ok).catch(() => []);
    const applying = (obligations ?? []).filter((o) => o.result === 'applies').map((o) => rules.find((x) => x.id === o.rule_id)?.title).filter(Boolean);
    const evals = await extra('ems_evaluations');
    const roles = await extra('ems_roles');
    const [comms, awareness] = await Promise.all([extra('ems_communications'), extra('ems_awareness')]);
    const [monitoring, improvements] = await Promise.all([extra('ems_monitoring'), extra('ems_improvements')]);
    const [documents, controls, changes] = await Promise.all([extra('ems_documents'), extra('ems_controls'), extra('ems_changes')]);
    const status = isoStatus({ monitoring, improvements, documents, controls, changes, comms, awareness, roles, evals, applying, scopes, context, policies, aspects, obligations, tasks, risks, objectives, training, drills, audits, reviews, actions }, today());
    // gives a section an id so the status card can jump to it
    const at = (key, el) => { el.id = `ems-${key}`; return el; };
    const pick = h('select', { onchange: (e) => { chosen.set(orgId, e.target.value); editAspect = editAction = editObjective = editAudit = findingFor = editPolicy = editReview = editTraining = editDrill = editContext = editRisk = editEval = editRole = editComm = editAware = editDoc = editCtl = editChange = editMon = editImp = null; tell(''); safeDraw(); } },
      facilities.map((f) => h('option', { value: f.id, selected: f.id === fid }, f.name)));
    if (!proPlus()) {
      // Standard: the basic records only, without the status card, report and management tools
      body.replaceChildren(...[h('div', { style: 'width:360px;max-width:100%' }, h('label', {}, 'Facility'), pick),
        scopes ? scopeSection(fid, scopes[0]) : null, context ? contextSection(fid, context) : null, policySection(fid, policies),
        roles ? roleSection(fid, roles) : null, aspectSection(fid, aspects), risks ? riskSection(fid, risks) : null,
        upgradeCard('The full set of ISO 14001 features and tools', 'Pro')].filter(Boolean));
      return;
    }
    body.replaceChildren(h('div', { class: 'row' }, h('div', { style: 'width:360px;max-width:100%' }, h('label', {}, 'Facility'), pick),
      h('button', { onclick: () => facilityReport(fid).catch((x) => tell('Could not make the report: ' + (x.message || x), true)) }, 'Open facility report')),
      viewIsoPathway(status),
      h('details', {}, h('summary', {}, 'Detailed ISO 14001 record checks'), statusCard(status)),
      ...(scopes && context && risks ? [at('scope', scopeSection(fid, scopes[0])), at('context', contextSection(fid, context))]
        : [h('p', { class: 'muted' }, 'Scope, context and risk records could not be loaded. Check that their database migration has been run.')]),
      at('policy', policySection(fid, policies)), roles ? at('roles', roleSection(fid, roles)) : h('p', { class: 'muted' }, 'Roles could not be loaded.'), ...(comms && awareness ? [at('awareness', awarenessSection(fid, awareness)), at('communications', commSection(fid, comms))]
        : [h('p', { class: 'muted' }, 'Awareness and communication records could not be loaded.')]), at('aspects', aspectSection(fid, aspects)), ...(risks ? [at('risks', riskSection(fid, risks))] : []), at('objectives', objectiveSection(fid, aspects, objectives)),
      at('audits', auditSection(fid, audits, actions)), at('actions', actionSection(fid, aspects, audits, actions)), ...(training && drills ? [at('training', trainingSection(fid, training)), at('emergencies', drillSection(fid, drills))]
        : [h('p', { class: 'muted' }, 'Training and emergency records could not be loaded. Check that their database migration has been run.')]),
      at('reviews', reviewSection(fid, reviews)),
      ...(documents && controls && changes ? [at('controls', controlSection(fid, controls, aspects)), at('changes', changeSection(fid, changes)), at('documents', documentSection(fid, documents))]
        : [h('p', { class: 'muted' }, 'Operational control, change and document records could not be loaded.')]),
      ...(monitoring && improvements ? [at('monitoring', monitoringSection(fid, monitoring)), at('improvements', improvementSection(fid, improvements))]
        : [h('p', { class: 'muted' }, 'Monitoring and improvement records could not be loaded.')]),
      evals ? at('evaluations', evaluationSection(fid, evals, applying)) : h('p', { class: 'muted' }, 'Compliance evaluations could not be loaded.'));
  }
  function statusCard(lines) {
    const mark = { done: ['Done', 'var(--ok)'], started: ['Started', 'var(--s3)'], missing: ['Missing', 'var(--err)'], unknown: ['Unknown', 'var(--muted)'] };
    const count = (s) => lines.filter((x) => x.state === s).length;
    return h('div', {}, h('h3', {}, 'ISO 14001 status'),
      h('p', {}, `${count('done')} done, ${count('started')} started, ${count('missing')} missing` + (count('unknown') ? `, ${count('unknown')} unknown` : '')),
      table(['Requirement', 'Status', 'What the records show', ''], lines.map((x) => h('tr', {},
        h('td', {}, x.title),
        h('td', { style: `color:${mark[x.state][1]};font-weight:600` }, mark[x.state][0]),
        h('td', {}, x.note),
        h('td', {}, x.target ? h('button', { class: 'link', onclick: () => document.getElementById(`ems-${x.target}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 'go') : null)))),
      h('p', { class: 'muted', style: 'font-size:12px' }, 'This card checks that records exist and pass simple rules. It does not cover every detail of ISO 14001 and is not an audit or certification result.'));
  }
  const safeDraw = () => draw().catch((x) => body.replaceChildren(h('p', { class: 'muted' }, 'Could not load the records: ' + (x.message || x))));

  function policySection(fid, policies) {
    const current = policies.find((x) => x.status === 'approved');
    const draft = policies.find((x) => x.status === 'draft' && (!editPolicy || x.id === editPolicy));
    const d = draft ?? {};
    // a new version starts from the approved wording
    const start = draft ?? (current ? { body: current.body } : {});
    const older = policies.filter((x) => x.status === 'superseded').length;
    return h('div', {}, h('h3', {}, 'Environmental policy'),
      current ? h('div', {},
        h('p', { style: 'white-space:pre-wrap' }, current.body),
        h('p', { class: 'muted' }, [`Version ${current.version}`, `approved by ${current.approved_by} on ${current.approved_on}`,
          current.review_date && 'review ' + current.review_date, older && `${older} earlier version(s) kept`].filter(Boolean).join(' · ')))
        : h('p', { class: 'muted' }, 'No approved policy yet.'),
      draft ? h('p', {}, `Unapproved draft, version ${draft.version} `, delButton('ems_policies', draft.id, 'draft policy')) : null,
      canWrite ? h('details', { open: !!editPolicy }, h('summary', {}, draft ? `Edit draft (version ${d.version})` : current ? 'Write a new version' : 'Write the policy'),
        h('p', { class: 'muted', style: 'font-size:13px' }, canApprove ? 'Once approved, the wording is locked.' : 'Save a draft. An owner or admin approves it.'),
        form([
          ['body', 'Policy wording', 'textarea', start.body],
          ['commits_protection', 'Commits to protecting the environment, including preventing pollution?', '', d.commits_protection ?? false, YESNO],
          ['commits_compliance', 'Commits to meeting compliance obligations?', '', d.commits_compliance ?? false, YESNO],
          ['commits_improvement', 'Commits to continual improvement?', '', d.commits_improvement ?? false, YESNO],
          ['review_date', 'Next review', 'date', d.review_date],
          ...(canApprove ? [['approved_by', 'Approved by (name and role)', '', d.approved_by], ['approved_on', 'Approval date', 'date', d.approved_on],
            ['status', 'Save as', '', 'draft', [['draft', 'Draft'], ['approved', 'Approved']]]] : []),
        ], 'Save policy', async (v) => {
          if (!v.body) throw new Error('Write the policy wording.');
          const row = { ...v };
          // an approved policy is reviewed after its approval date, one year later unless set
          if (row.status === 'approved' && row.approved_on) {
            if (row.approved_on > today()) throw new Error('The approval date cannot be in the future.');
            if (!row.review_date) {
              const next = new Date(row.approved_on + 'T00:00:00Z');
              next.setUTCFullYear(next.getUTCFullYear() + 1);
              row.review_date = next.toISOString().slice(0, 10);
            }
            if (row.review_date <= row.approved_on) throw new Error('The next review must be after the approval date.');
          }
          for (const k of ['commits_protection', 'commits_compliance', 'commits_improvement']) row[k] = v[k] === 'true';
          ok(d.id ? await sb.from('ems_policies').update(row).eq('id', d.id)
            : await sb.from('ems_policies').insert({ ...row, org_id: orgId, facility_id: fid }));
          editPolicy = null;
        }, READY.policy)) : null);
  }

  // one list with its add and update form; fields are [column, label, input type]
  function register({ fid, name, title, table_, rows, row, fields, required, heads, cells, pick }) {
    return h('div', {}, h('h3', {}, title),
      rows.length ? table([...heads, ''], rows.map((x) => h('tr', {}, cells(x),
        h('td', {}, canWrite ? [editButton('Update', () => pick(x.id)), delButton(table_, x.id, name)] : null)))) : h('p', { class: 'muted' }, 'Nothing recorded yet.'),
      canWrite ? h('details', { open: !!row.id }, h('summary', {}, (row.id ? 'Update ' : 'Add ') + name),
        form(fields.map(([k, t, type, options]) => [k, required.includes(k) ? `${t} *` : t, type, row[k] ?? options?.[0][0], options]), 'Save', async (v) => {
          if (v.result === 'compliant' && !v.evidence) throw new Error('Say what evidence you checked.');
          if (v.status === 'completed' && table_ === 'ems_improvements' && !(v.completed_on && v.result)) throw new Error('Enter the completion date and the result.');
          if (required.some((k) => !v[k])) throw new Error('Fill in: ' + fields.filter((f) => required.includes(f[0])).map((f) => f[1]).join(', '));
          for (const [done, next] of [['completed_on', 'renewal_due'], ['last_drill_on', 'next_drill_due'], ['evaluated_on', 'next_due'], ['briefed_on'], ['communicated_on'], ['last_measured_on', 'next_due'], ['completed_on']]) {
            if (v[done] > today()) throw new Error('A completed date cannot be in the future.');
            if (v[done] && v[next] && v[next] <= v[done]) throw new Error('The next date must be after the completed date.');
          }
          ok(row.id ? await sb.from(table_).update(v).eq('id', row.id)
            : await sb.from(table_).insert({ ...v, org_id: orgId, facility_id: fid }));
          editTraining = editDrill = editContext = editRisk = editEval = editRole = editComm = editAware = editDoc = editCtl = editChange = editMon = editImp = null;
        }, row.id ? null : READY[table_])) : null);
  }
  const dueCell = (date) => h('td', { style: date && date < today() ? 'color:var(--err)' : '' }, date ? date + (date < today() ? ' (overdue)' : '') : 'No date');
  const two = (main, sub) => h('td', {}, main ?? '', h('div', { class: 'muted' }, sub ?? ''));

  const roleSection = (fid, rows) => register({ fid, rows: rows.map((x) => ({ ...x, ensures_conformity: String(x.ensures_conformity), reports_performance: String(x.reports_performance) })),
    name: 'role', title: 'Roles and responsibilities', table_: 'ems_roles',
    row: ((x) => (x ? { ...x, ensures_conformity: String(x.ensures_conformity), reports_performance: String(x.reports_performance) } : {}))(rows.find((x) => x.id === editRole)),
    pick: (id) => { editRole = id; },
    required: ['role_title', 'responsibilities'], heads: ['Role', 'Responsibilities', 'Ensures the system meets ISO 14001', 'Reports performance to top management'],
    cells: (x) => [two(x.role_title, x.person || 'No person named'), two(x.responsibilities, x.assigned_on && 'Assigned ' + x.assigned_on),
      h('td', {}, x.ensures_conformity === 'true' ? 'Yes' : 'No'), h('td', {}, x.reports_performance === 'true' ? 'Yes' : 'No')],
    fields: [['role_title', 'Role'], ['person', 'Person'], ['responsibilities', 'Responsibilities and authority', 'textarea'],
      ['ensures_conformity', 'Responsible for keeping the system conforming to ISO 14001?', '', YESNO],
      ['reports_performance', 'Reports system performance to top management?', '', YESNO], ['assigned_on', 'Assigned on', 'date']] });

  const controlSection = (fid, rows, aspects) => {
    const names = new Map(aspects.map((x) => [x.id, x.aspect]));
    return register({ fid, rows, name: 'operational control', title: 'Operational control procedures', table_: 'ems_controls',
      row: rows.find((x) => x.id === editCtl) ?? {}, pick: (id) => { editCtl = id; },
      required: ['activity', 'procedure'], heads: ['Activity', 'Procedure', 'Operating criteria', 'Next review'],
      cells: (x) => [two(x.activity, [names.get(x.aspect_id), x.owner_name].filter(Boolean).join(', ')), h('td', { style: 'white-space:pre-wrap' }, x.procedure), h('td', {}, x.criteria ?? ''), dueCell(x.review_date)],
      fields: [['activity', 'Activity'], ['procedure', 'How it is controlled', 'textarea'], ['criteria', 'Operating criteria (what must be true)'],
        ['aspect_id', 'Related aspect', '', [['', 'None'], ...aspects.map((x) => [x.id, x.aspect + (x.significant ? ' (significant)' : '')])]],
        ['owner_name', 'Owner'], ['review_date', 'Next review', 'date']] });
  };
  const CHANGE_STATES = [['planned', 'Planned'], ['implemented', 'Implemented'], ['cancelled', 'Cancelled']];
  const changeSection = (fid, rows) => register({ fid, rows, name: 'change', title: 'Planning of changes', table_: 'ems_changes',
    row: rows.find((x) => x.id === editChange) ?? {}, pick: (id) => { editChange = id; },
    required: ['description', 'effects'], heads: ['Change', 'Environmental effects and actions', 'Planned date', 'Status'],
    cells: (x) => [two(x.description, x.owner_name), two(x.effects, x.actions), h('td', {}, x.planned_date ?? ''), two(CHANGE_STATES.find((s) => s[0] === x.status)?.[1], x.review_result)],
    fields: [['description', 'What is changing'], ['effects', 'Environmental effects considered'], ['actions', 'Actions needed'], ['owner_name', 'Owner'],
      ['planned_date', 'Planned date', 'date'], ['status', 'Status', '', CHANGE_STATES], ['review_result', 'Result of review after the change']] });
  const DOC_STATES = [['current', 'Current'], ['draft', 'Draft'], ['obsolete', 'Obsolete']];
  const documentSection = (fid, rows) => register({ fid, rows, name: 'document', title: 'Document control', table_: 'ems_documents',
    row: rows.find((x) => x.id === editDoc) ?? {}, pick: (id) => { editDoc = id; },
    required: ['title'], heads: ['Document or record', 'Version', 'Where kept', 'Next review', 'Status'],
    cells: (x) => [two(x.title, x.owner_name), two(x.version, x.approved_on && 'Approved ' + x.approved_on), two(x.location, x.retention && 'Keep: ' + x.retention), dueCell(x.review_date), h('td', {}, DOC_STATES.find((s) => s[0] === x.status)?.[1])],
    fields: [['title', 'Document or record'], ['version', 'Version'], ['owner_name', 'Owner'], ['approved_on', 'Approved on', 'date'], ['review_date', 'Next review', 'date'],
      ['location', 'Where it is kept'], ['retention', 'How long it is kept'], ['status', 'Status', '', DOC_STATES]] });

  const monitoringSection = (fid, rows) => register({ fid, rows, name: 'monitoring item', title: 'Monitoring and measurement', table_: 'ems_monitoring',
    row: rows.find((x) => x.id === editMon) ?? {}, pick: (id) => { editMon = id; },
    required: ['parameter', 'method', 'frequency'], heads: ['What is measured', 'Method and frequency', 'Last result', 'Next due'],
    cells: (x) => [two(x.parameter, [x.criteria && 'Criteria: ' + x.criteria, x.owner_name].filter(Boolean).join(', ')),
      two(x.method, [x.frequency, x.equipment_check].filter(Boolean).join(', ')), two(x.last_result ?? 'None yet', x.last_measured_on), dueCell(x.next_due)],
    fields: [['parameter', 'What is measured'], ['method', 'Method'], ['frequency', 'How often'], ['criteria', 'Criteria or limit'],
      ['equipment_check', 'Equipment calibration or check'], ['owner_name', 'Owner'], ['last_measured_on', 'Last measured', 'date'],
      ['last_result', 'Result and what it shows'], ['next_due', 'Next due', 'date']] });
  const IMP_STATES = [['planned', 'Planned'], ['completed', 'Completed'], ['dropped', 'Dropped']];
  const improvementSection = (fid, rows) => register({ fid, rows, name: 'improvement', title: 'Continual improvement', table_: 'ems_improvements',
    row: rows.find((x) => x.id === editImp) ?? {}, pick: (id) => { editImp = id; },
    required: ['description'], heads: ['Improvement', 'Came from', 'Status', 'Result achieved'],
    cells: (x) => [two(x.description, x.owner_name), h('td', {}, x.source ?? ''), two(IMP_STATES.find((s) => s[0] === x.status)?.[1], x.completed_on), h('td', {}, x.result ?? '')],
    fields: [['description', 'Improvement'], ['source', 'Came from, e.g. audit or review'], ['owner_name', 'Owner'], ['status', 'Status', '', IMP_STATES],
      ['completed_on', 'Completed on', 'date'], ['result', 'Result achieved (needed when completed)']] });

  // yes/no columns are booleans in the database and text in the form lists
  const asText = (x, keys) => (x ? { ...x, ...Object.fromEntries(keys.map((k) => [k, String(x[k])])) } : {});
  const COVERED = [['covered_policy', 'Environmental policy'], ['covered_aspects', 'Significant aspects and impacts'],
    ['covered_contribution', 'Own contribution and benefits of better performance'], ['covered_consequences', 'Consequences of not following requirements']];
  const awarenessSection = (fid, rows) => register({ fid, rows, name: 'awareness briefing', title: 'Awareness', table_: 'ems_awareness',
    row: asText(rows.find((x) => x.id === editAware), COVERED.map((c) => c[0])), pick: (id) => { editAware = id; },
    required: ['audience', 'briefed_on'], heads: ['Who was briefed', 'Date', 'Topics covered', 'Evidence'],
    cells: (x) => [two(x.audience, x.method), h('td', {}, x.briefed_on), h('td', {}, COVERED.filter((c) => x[c[0]]).map((c) => c[1]).join(', ') || 'None marked'), h('td', {}, x.evidence ?? '')],
    fields: [['audience', 'Who was briefed'], ['briefed_on', 'Date', 'date'], ['method', 'How'],
      ...COVERED.map(([k, t]) => [k, `Covered: ${t}?`, '', YESNO]), ['evidence', 'Evidence, e.g. attendance sheet']] });
  const DIRECTIONS = [['internal', 'Sent inside the organization'], ['external', 'Sent outside'], ['received', 'Received from outside']];
  const commSection = (fid, rows) => register({ fid, rows, name: 'communication', title: 'Communication', table_: 'ems_communications',
    row: rows.find((x) => x.id === editComm) ?? {}, pick: (id) => { editComm = id; },
    required: ['direction', 'topic', 'audience', 'communicated_on'], heads: ['Date', 'Topic', 'With whom', 'Reply or outcome'],
    cells: (x) => [two(x.communicated_on, DIRECTIONS.find((d) => d[0] === x.direction)?.[1]), two(x.topic, x.method), two(x.audience, x.owner_name), h('td', {}, x.response ?? '')],
    fields: [['direction', 'Type', '', DIRECTIONS], ['topic', 'What was communicated'], ['audience', 'With whom'], ['method', 'How'],
      ['communicated_on', 'Date', 'date'], ['owner_name', 'Handled by'], ['response', 'Reply or outcome']] });

  const EVAL_RESULTS = [['', 'Choose a result'], ['compliant', 'Compliant'], ['not_compliant', 'Not compliant'], ['not_determined', 'Not yet determined']];
  const evaluationSection = (fid, rows, applying) => {
    const row = rows.find((x) => x.id === editEval) ?? {};
    const titles = [...new Set([...applying, ...(row.obligation ? [row.obligation] : [])])];
    return register({ fid, rows, row, name: 'compliance evaluation', title: 'Evaluation of compliance', table_: 'ems_evaluations',
      pick: (id) => { editEval = id; },
      required: ['obligation', 'evaluated_on', 'evaluator', 'result'], heads: ['Obligation', 'Evaluated', 'Result and evidence', 'Next due'],
      cells: (x) => [h('td', {}, x.obligation), two(x.evaluated_on, x.evaluator), two(EVAL_RESULTS.find((r) => r[0] === x.result)?.[1], x.evidence), dueCell(x.next_due)],
      fields: [titles.length ? ['obligation', 'Obligation', '', [['', 'Choose a rule that applies'], ...titles.map((t) => [t, t])]] : ['obligation', 'Obligation'],
        ['evaluated_on', 'Date evaluated', 'date'], ['evaluator', 'Evaluated by'], ['result', 'Result', '', EVAL_RESULTS],
        ['evidence', 'Evidence checked (required if compliant)'], ['next_due', 'Next evaluation due', 'date']] });
  };

  const trainingSection = (fid, rows) => register({ fid, rows, name: 'training record', title: 'Training and competence', table_: 'ems_training',
    row: rows.find((x) => x.id === editTraining) ?? {}, pick: (id) => { editTraining = id; },
    required: ['person', 'competence'], heads: ['Person', 'Required competence', 'Training', 'Renewal due'],
    cells: (x) => [two(x.person, x.job_role), two(x.competence, x.checked_how), two(x.training, x.completed_on ? 'Completed ' + x.completed_on : 'Not completed'), dueCell(x.renewal_due)],
    fields: [['person', 'Person'], ['job_role', 'Role'], ['competence', 'Required competence'], ['training', 'Training or experience'],
      ['completed_on', 'Completed on', 'date'], ['renewal_due', 'Renewal due', 'date'], ['checked_how', 'How competence was checked']] });

  const drillSection = (fid, rows) => register({ fid, rows, name: 'emergency scenario', title: 'Emergency preparedness', table_: 'ems_emergencies',
    row: rows.find((x) => x.id === editDrill) ?? {}, pick: (id) => { editDrill = id; },
    required: ['scenario', 'response'], heads: ['Scenario', 'Response', 'Last drill', 'Next drill'],
    cells: (x) => [two(x.scenario, x.owner_name), h('td', { style: 'white-space:pre-wrap' }, x.response), two(x.last_drill_on ?? 'None yet', x.drill_result), dueCell(x.next_drill_due)],
    fields: [['scenario', 'Scenario, e.g. fuel spill'], ['response', 'Response steps', 'textarea'], ['owner_name', 'Responsible person'],
      ['last_drill_on', 'Last drill', 'date'], ['drill_result', 'Drill result and lessons'], ['next_drill_due', 'Next drill', 'date']] });

  function scopeSection(fid, s = {}) {
    return h('div', {}, h('h3', {}, 'Scope of the management system'),
      h('p', { style: 'white-space:pre-wrap', class: s.scope ? '' : 'muted' }, s.scope ?? 'No scope recorded yet.'),
      s.exclusions ? h('p', { class: 'muted' }, 'Not covered: ' + s.exclusions) : null,
      canWrite ? h('details', {}, h('summary', {}, s.id ? 'Edit scope' : 'Write the scope'), form([
        ['scope', 'Boundaries, activities, products and services covered', 'textarea', s.scope],
        ['exclusions', 'What is not covered, and why', 'textarea', s.exclusions],
      ], 'Save scope', async (v) => {
        if (!v.scope) throw new Error('Write the scope.');
        ok(s.id ? await sb.from('ems_scope').update(v).eq('id', s.id)
          : await sb.from('ems_scope').insert({ ...v, org_id: orgId, facility_id: fid }));
      }, READY.scope)) : null);
  }
  const KINDS = [['internal', 'Internal issue'], ['external', 'External issue'], ['party', 'Interested party']];
  const contextSection = (fid, rows) => register({ fid, rows, name: 'issue or interested party', title: 'Context and interested parties', table_: 'ems_context',
    row: rows.find((x) => x.id === editContext) ?? {}, pick: (id) => { editContext = id; },
    required: ['subject', 'detail'], heads: ['Type', 'Issue or party', 'Effect or expectation', 'Obligation'],
    cells: (x) => [h('td', {}, KINDS.find((k) => k[0] === x.kind)?.[1]), h('td', {}, x.subject), h('td', {}, x.detail), h('td', {}, x.is_obligation ? 'Yes' : 'No')],
    fields: [['kind', 'Type', '', KINDS], ['subject', 'Issue, or name of the party'], ['detail', 'How it affects the system, or what the party expects'],
      ['is_obligation', 'Is this a compliance obligation?', '', YESNO]] });

  const riskSection = (fid, rows) => register({ fid, rows, name: 'risk or opportunity', title: 'Risks and opportunities', table_: 'ems_risks',
    row: rows.find((x) => x.id === editRisk) ?? {}, pick: (id) => { editRisk = id; },
    required: ['description', 'action'], heads: ['Risk or opportunity', 'Planned action', 'Review', 'Status'],
    cells: (x) => [two(x.description, x.kind === 'risk' ? 'Risk' : 'Opportunity'), two(x.action, x.owner_name),
      x.status === 'open' ? dueCell(x.review_date) : h('td', {}, x.review_date ?? ''), h('td', {}, x.status === 'open' ? 'Open' : 'Closed')],
    fields: [['kind', 'Type', '', [['risk', 'Risk'], ['opportunity', 'Opportunity']]], ['description', 'What could happen'], ['action', 'Planned action'],
      ['owner_name', 'Owner'], ['review_date', 'Next review', 'date'], ['status', 'Status', '', [['open', 'Open'], ['closed', 'Closed']]]] });

  function reviewSection(fid, reviews) {
    const r = reviews.find((x) => x.id === editReview) ?? {};
    const figures = (snap) => SNAPSHOT.map(([k, t]) => `${snap?.[k] ?? 0} ${t}`).join(', ');
    return h('div', {}, h('h3', {}, 'Management review'),
      reviews.length ? table(['Date', 'Attendees', 'Conclusions and decisions', 'Status', ''], reviews.map((x) => h('tr', {},
        h('td', {}, x.review_date),
        h('td', {}, x.attendees ?? ''),
        h('td', {}, x.conclusions ?? '', h('div', {}, x.decisions ?? ''),
          x.snapshot ? h('div', { class: 'muted' }, 'When finalised: ' + figures(x.snapshot)) : null),
        h('td', {}, x.status === 'final' ? 'Final' : 'Draft'),
        h('td', {}, canWrite && x.status === 'draft' ? [editButton('Update', () => { editReview = x.id; }), delButton('ems_reviews', x.id, 'draft review')] : null)))) : h('p', { class: 'muted' }, 'No management review recorded yet.'),
      canWrite ? h('details', { open: !!r.id }, h('summary', {}, r.id ? 'Update review' : 'Record a management review'),
        h('p', { class: 'muted', style: 'font-size:13px' }, 'Go through the deadlines, aspects, objectives, audits and actions above. Their counts are saved with the review when it is finalised, and it is then locked.'),
        form([
          ['review_date', 'Review date', 'date', r.review_date ?? today()],
          ['attendees', 'Attendees, including top management', '', r.attendees],
          ['changes', 'Changes in context, obligations, interested parties and risks', 'textarea', r.changes],
          ['resources', 'Resources and communications', 'textarea', r.resources],
          ['conclusions', 'Is the system still suitable, adequate and effective?', 'textarea', r.conclusions],
          ['decisions', 'Decisions, actions and improvements', 'textarea', r.decisions],
          ...(canApprove ? [['status', 'Save as', '', 'draft', [['draft', 'Draft'], ['final', 'Final']]]] : []),
        ], 'Save review', async (v) => {
          if (!v.review_date) throw new Error('Enter the review date.');
          ok(r.id ? await sb.from('ems_reviews').update(v).eq('id', r.id)
            : await sb.from('ems_reviews').insert({ ...v, org_id: orgId, facility_id: fid }));
          editReview = null;
        }, r.id ? null : READY.ems_reviews)) : null);
  }

  function aspectSection(fid, aspects) {
    const a = aspects.find((x) => x.id === editAspect) ?? {};
    const sorted = [...aspects].sort((x, y) => y.significant - x.significant || y.severity * y.likelihood - x.severity * x.likelihood);
    return h('div', {}, h('h3', {}, `Environmental aspects (${fmt(aspects.filter((x) => x.significant).length, 0)} significant)`),
      h('p', { class: 'muted', style: 'font-size:13px' }, 'Significant means severity × likelihood is 12 or more, or a legal requirement applies. Check this matches your own method.'),
      aspects.length ? table(['Activity', 'Aspect and impact', 'Score', 'Significant', 'Controls', ''], sorted.map((x) => h('tr', {},
        h('td', {}, x.activity, h('div', { class: 'muted' }, CONDITIONS.find((c) => c[0] === x.condition)?.[1] ?? '')),
        h('td', {}, x.aspect, h('div', { class: 'muted' }, x.impact)),
        h('td', {}, `${x.severity} × ${x.likelihood} = ${x.severity * x.likelihood}`),
        h('td', {}, h('span', { class: 'pill' }, x.significant ? 'Yes' : 'No'),
          x.legal_requirement ? h('div', { class: 'muted' }, 'Legal requirement') : null),
        h('td', {}, x.controls ?? '', h('div', { class: 'muted' }, [x.owner_name, x.review_date && 'review ' + x.review_date].filter(Boolean).join(', '))),
        h('td', {}, canWrite ? [editButton('Edit', () => { editAspect = x.id; }), delButton('ems_aspects', x.id, 'aspect')] : null)))) : h('p', { class: 'muted' }, 'No aspects recorded yet.'),
      canWrite ? h('details', { open: !!a.id }, h('summary', {}, a.id ? 'Edit aspect' : 'Add an aspect'), form([
        ['activity', 'Activity, product or service', '', a.activity],
        ['aspect', 'Aspect (what interacts with the environment)', '', a.aspect],
        ['impact', 'Impact (what it can change)', '', a.impact],
        ['condition', 'Condition', '', a.condition ?? 'normal', CONDITIONS],
        ['severity', 'Severity (1 low, 5 high)', '', a.severity ?? 3, SCORE],
        ['likelihood', 'Likelihood (1 rare, 5 constant)', '', a.likelihood ?? 3, SCORE],
        ['legal_requirement', 'Does a legal requirement apply?', '', a.legal_requirement ?? false, [['false', 'No'], ['true', 'Yes']]],
        ['controls', 'Current controls', '', a.controls],
        ['owner_name', 'Owner', '', a.owner_name],
        ['review_date', 'Next review', 'date', a.review_date],
      ], a.id ? 'Save changes' : 'Add aspect', async (v) => {
        if (!v.activity || !v.aspect || !v.impact) throw new Error('Fill in the activity, aspect and impact.');
        const row = { ...v, severity: Number(v.severity), likelihood: Number(v.likelihood), legal_requirement: v.legal_requirement === 'true' };
        ok(a.id ? await sb.from('ems_aspects').update(row).eq('id', a.id)
          : await sb.from('ems_aspects').insert({ ...row, org_id: orgId, facility_id: fid }));
        editAspect = null;
      }, a.id ? null : READY.aspects)) : null);
  }

  function objectiveSection(fid, aspects, objectives) {
    const o = objectives.find((x) => x.id === editObjective) ?? {};
    const names = new Map(aspects.map((x) => [x.id, x.aspect]));
    return h('div', {}, h('h3', {}, `Objectives and targets (${fmt(objectives.filter((x) => x.status === 'open').length, 0)} open)`),
      objectives.length ? table(['Objective', 'Target', 'Due', 'Status', ''], objectives.map((x) => {
        const late = x.status === 'open' && x.due_date && x.due_date < today();
        return h('tr', {},
          h('td', {}, x.objective, h('div', { class: 'muted' }, [names.get(x.aspect_id), x.owner_name].filter(Boolean).join(', '))),
          h('td', {}, x.target, h('div', { class: 'muted' }, [x.indicator, x.progress].filter(Boolean).join(' · '))),
          h('td', { style: late ? 'color:var(--err)' : '' }, (x.due_date ?? 'No date') + (late ? ' (overdue)' : '')),
          h('td', {}, RESULTS.find((r) => r[0] === x.status)?.[1] ?? x.status),
          h('td', {}, canWrite ? [editButton('Update', () => { editObjective = x.id; }), delButton('ems_objectives', x.id, 'objective')] : null));
      })) : h('p', { class: 'muted' }, 'No objectives recorded yet.'),
      canWrite ? h('details', { open: !!o.id }, h('summary', {}, o.id ? 'Update objective' : 'Add an objective'), form([
        ['objective', 'Objective', '', o.objective],
        ['target', 'Measurable target', '', o.target],
        ['indicator', 'How it is measured', '', o.indicator],
        ['aspect_id', 'Related aspect', '', o.aspect_id ?? '', [['', 'None'], ...aspects.map((x) => [x.id, x.aspect + (x.significant ? ' (significant)' : '')])]],
        ['owner_name', 'Owner', '', o.owner_name],
        ['due_date', 'Target date', 'date', o.due_date],
        ['progress', 'Progress or result', '', o.progress],
        ['status', 'Status', '', o.status ?? 'open', RESULTS],
      ], o.id ? 'Save changes' : 'Add objective', async (v) => {
        if (!v.objective || !v.target) throw new Error('Fill in the objective and the target.');
        ok(o.id ? await sb.from('ems_objectives').update(v).eq('id', o.id)
          : await sb.from('ems_objectives').insert({ ...v, org_id: orgId, facility_id: fid }));
        editObjective = null;
      }, o.id ? null : READY.objectives)) : null);
  }

  function auditSection(fid, audits, actions) {
    const a = audits.find((x) => x.id === editAudit) ?? {};
    return h('div', {}, h('h3', {}, `Internal audits (${fmt(audits.filter((x) => x.status === 'planned').length, 0)} planned)`),
      audits.length ? table(['Audit', 'Date', 'Conclusion', 'Findings', ''], audits.map((x) => {
        const late = x.status === 'planned' && x.planned_date && x.planned_date < today();
        return h('tr', {},
          h('td', {}, x.title, h('div', { class: 'muted' }, [x.scope, x.auditor].filter(Boolean).join(', '))),
          h('td', { style: late ? 'color:var(--err)' : '' }, x.status === 'completed' ? 'Completed ' + x.completed_date : 'Planned ' + (x.planned_date ?? '(no date)') + (late ? ' (overdue)' : '')),
          h('td', {}, x.conclusion ?? ''),
          h('td', {}, fmt(actions.filter((y) => y.audit_id === x.id).length, 0)),
          h('td', {}, canWrite ? [editButton('Update', () => { editAudit = x.id; }), ' ',
            editButton('Add finding', () => { findingFor = x.id; editAction = null; }), delButton('ems_audits', x.id, 'audit')] : null));
      })) : h('p', { class: 'muted' }, 'No audits recorded yet.'),
      canWrite ? h('details', { open: !!a.id }, h('summary', {}, a.id ? 'Update audit' : 'Plan an audit'), form([
        ['title', 'Audit title', '', a.title],
        ['scope', 'Scope', '', a.scope],
        ['auditor', 'Auditor', '', a.auditor],
        ['planned_date', 'Planned date', 'date', a.planned_date],
        ['status', 'Status', '', a.status ?? 'planned', [['planned', 'Planned'], ['completed', 'Completed']]],
        ['completed_date', 'Completion date', 'date', a.completed_date],
        ['conclusion', 'Conclusion', '', a.conclusion],
      ], a.id ? 'Save changes' : 'Add audit', async (v) => {
        if (!v.title) throw new Error('Give the audit a title.');
        ok(a.id ? await sb.from('ems_audits').update(v).eq('id', a.id)
          : await sb.from('ems_audits').insert({ ...v, org_id: orgId, facility_id: fid }));
        editAudit = null;
      }, a.id ? null : READY.ems_audits)) : null);
  }

  function actionSection(fid, aspects, audits, actions) {
    const a = actions.find((x) => x.id === editAction) ?? {};
    const names = new Map(aspects.map((x) => [x.id, x.aspect]));
    const sorted = [...actions].sort((x, y) => (x.status === 'closed') - (y.status === 'closed') || String(x.due_date ?? '9').localeCompare(String(y.due_date ?? '9')));
    const fields = [
      ['source', 'Found by', '', a.source ?? (findingFor ? 'audit' : 'observation'), SOURCES],
      ['audit_id', 'Related audit', '', a.audit_id ?? findingFor ?? '', [['', 'None'], ...audits.map((x) => [x.id, x.title])]],
      ['problem', 'What went wrong or could go wrong', '', a.problem],
      ['aspect_id', 'Related aspect', '', a.aspect_id ?? '', [['', 'None'], ...aspects.map((x) => [x.id, x.aspect])]],
      ['owner_name', 'Owner', '', a.owner_name],
      ['due_date', 'Due date', 'date', a.due_date],
      ['root_cause', 'Root cause', '', a.root_cause],
      ['action_taken', 'Action taken', '', a.action_taken],
      ['effectiveness', 'How you checked it worked', '', a.effectiveness],
      ['status', 'Status', '', a.status ?? 'open', [['open', 'Open'], ['closed', 'Closed']]],
    ];
    return h('div', {}, h('h3', {}, `Corrective actions (${fmt(actions.filter((x) => x.status === 'open').length, 0)} open)`),
      actions.length ? table(['Due', 'Problem', 'Cause and action', 'Status', ''], sorted.map((x) => {
        const late = x.status === 'open' && x.due_date && x.due_date < today();
        return h('tr', {},
          h('td', { style: late ? 'color:var(--err)' : '' }, (x.due_date ?? 'No date') + (late ? ' (overdue)' : '')),
          h('td', {}, x.problem, h('div', { class: 'muted' }, [SOURCES.find((s) => s[0] === x.source)?.[1], names.get(x.aspect_id), x.owner_name].filter(Boolean).join(', '))),
          h('td', {}, x.root_cause ?? '', h('div', { class: 'muted' }, x.action_taken ?? '')),
          h('td', {}, x.status === 'closed' ? 'Closed' : 'Open'),
          h('td', {}, canWrite ? [editButton('Update', () => { editAction = x.id; findingFor = null; }), delButton('ems_actions', x.id, 'corrective action')] : null));
      })) : h('p', { class: 'muted' }, 'No corrective actions recorded yet.'),
      canWrite ? h('details', { open: !!(a.id || findingFor) }, h('summary', {}, a.id ? 'Update action' : findingFor ? 'Add an audit finding' : 'Add a corrective action'),
        form(fields, a.id ? 'Save changes' : 'Add action', async (v) => {
          if (!v.problem) throw new Error('Describe the problem.');
          ok(a.id ? await sb.from('ems_actions').update(v).eq('id', a.id)
            : await sb.from('ems_actions').insert({ ...v, org_id: orgId, facility_id: fid }));
          editAction = findingFor = null;
        }, a.id ? null : READY.actions)) : null);
  }

  safeDraw();
  return h('div', { class: 'card' }, h('h2', {}, 'Environmental management records'),
    h('p', { class: 'muted', style: 'margin-top:0;font-size:13px' }, 'Policy, aspects, objectives, internal audits, corrective actions and management review, some of the records an ISO 14001 system needs. Using them does not by itself make a system certifiable.'),
    body, note);
}
