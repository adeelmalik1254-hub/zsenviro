// ZSEnviro: management system records per facility (environmental aspects register, corrective actions).
// Needs the ems_aspects and ems_actions tables.
import { S, fmt, h, sb, today } from './core.js';

const CONDITIONS = [['normal', 'Normal operation'], ['abnormal', 'Abnormal (start-up, maintenance)'], ['emergency', 'Emergency']];
const SOURCES = [['audit', 'Audit'], ['incident', 'Incident'], ['inspection', 'Inspection'], ['complaint', 'Complaint'], ['observation', 'Observation']];
const SCORE = [1, 2, 3, 4, 5].map((n) => [String(n), String(n)]);

// remembers which facility was open, per client
const chosen = new Map();

const ok = ({ data, error }) => { if (error) throw error; return data; };

export function viewEmsSystem() {
  const orgId = S.orgId;
  if (!orgId) return null;
  const canWrite = ['owner', 'admin', 'member'].includes(S.roles?.get(orgId));
  const body = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  const note = h('p', { role: 'status', style: 'margin:8px 0 0' });
  const tell = (text, bad) => { note.textContent = text; note.style.color = bad ? 'var(--err)' : 'var(--ok)'; };
  let editAspect = null, editAction = null;

  // a form that saves once, shows any database error, then redraws
  function form(fields, label, save) {
    const inputs = {};
    const boxes = fields.map(([key, text, type, value, options]) => {
      const el = options
        ? h('select', {}, options.map(([v, t]) => h('option', { value: v, selected: v === String(value ?? '') }, t)))
        : h('input', { type: type || 'text', value: value ?? '' });
      inputs[key] = el;
      return h('div', { class: 'grow', style: 'flex-basis:220px' }, h('label', {}, text), el);
    });
    const button = h('button', { class: 'primary' }, label);
    const f = h('form', { style: 'margin-top:8px' }, h('div', { class: 'row' }, boxes), button);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); button.disabled = true; tell('');
      try {
        await save(Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim() || null])));
        await draw(); tell('Saved.');
      } catch (x) {
        tell(x.message?.includes('closed_needs_evidence') ? 'To close, fill in the root cause, the action taken and how you checked it worked.' : x.message || String(x), true);
      }
      button.disabled = false;
    });
    return f;
  }
  const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), h('tbody', {}, rows)));
  const editButton = (text, fn) => h('button', { onclick: () => { fn(); tell(''); safeDraw(); } }, text);

  async function draw() {
    const facilities = ok(await sb.from('facilities').select('id,name').eq('org_id', orgId).order('name'));
    if (!facilities.length) { body.replaceChildren(h('p', { class: 'muted' }, 'Add a facility first.')); return; }
    if (!facilities.some((f) => f.id === chosen.get(orgId))) chosen.set(orgId, facilities[0].id);
    const fid = chosen.get(orgId);
    const [aspects, actions] = await Promise.all([
      sb.from('ems_aspects').select('*').eq('facility_id', fid).order('created_at').then(ok),
      sb.from('ems_actions').select('*').eq('facility_id', fid).order('created_at').then(ok),
    ]);
    const pick = h('select', { onchange: (e) => { chosen.set(orgId, e.target.value); editAspect = editAction = null; tell(''); safeDraw(); } },
      facilities.map((f) => h('option', { value: f.id, selected: f.id === fid }, f.name)));
    body.replaceChildren(h('div', { style: 'max-width:360px' }, h('label', {}, 'Facility'), pick),
      aspectSection(fid, aspects), actionSection(fid, aspects, actions));
  }
  const safeDraw = () => draw().catch((x) => body.replaceChildren(h('p', { class: 'muted' }, 'Could not load the records: ' + (x.message || x))));

  function aspectSection(fid, aspects) {
    const a = aspects.find((x) => x.id === editAspect) ?? {};
    const sorted = [...aspects].sort((x, y) => y.significant - x.significant || y.severity * y.likelihood - x.severity * x.likelihood);
    return h('div', {}, h('h3', {}, `Environmental aspects (${fmt(aspects.filter((x) => x.significant).length, 0)} significant)`),
      h('p', { class: 'muted', style: 'font-size:13px' }, 'Significant means severity × likelihood is 12 or more, or a legal requirement applies. Check this matches your own method.'),
      aspects.length ? table(['Activity', 'Aspect and impact', 'Score', 'Significant', 'Controls', ''], sorted.map((x) => h('tr', {},
        h('td', {}, x.activity, h('div', { class: 'muted' }, CONDITIONS.find((c) => c[0] === x.condition)?.[1] ?? '')),
        h('td', {}, x.aspect, h('div', { class: 'muted' }, x.impact)),
        h('td', {}, `${x.severity} × ${x.likelihood} = ${x.severity * x.likelihood}`),
        h('td', {}, h('span', { class: 'pill' }, x.significant ? 'Yes' : 'No')),
        h('td', {}, x.controls ?? '', h('div', { class: 'muted' }, [x.owner_name, x.review_date && 'review ' + x.review_date].filter(Boolean).join(', '))),
        h('td', {}, canWrite ? editButton('Edit', () => { editAspect = x.id; }) : null)))) : h('p', { class: 'muted' }, 'No aspects recorded yet.'),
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
      })) : null);
  }

  function actionSection(fid, aspects, actions) {
    const a = actions.find((x) => x.id === editAction) ?? {};
    const names = new Map(aspects.map((x) => [x.id, x.aspect]));
    const sorted = [...actions].sort((x, y) => (x.status === 'closed') - (y.status === 'closed') || String(x.due_date ?? '9').localeCompare(String(y.due_date ?? '9')));
    const fields = [
      ['source', 'Found by', '', a.source ?? 'observation', SOURCES],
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
          h('td', {}, canWrite ? editButton('Update', () => { editAction = x.id; }) : null));
      })) : h('p', { class: 'muted' }, 'No corrective actions recorded yet.'),
      canWrite ? h('details', { open: !!a.id }, h('summary', {}, a.id ? 'Update action' : 'Add a corrective action'),
        form(fields, a.id ? 'Save changes' : 'Add action', async (v) => {
          if (!v.problem) throw new Error('Describe the problem.');
          ok(a.id ? await sb.from('ems_actions').update(v).eq('id', a.id)
            : await sb.from('ems_actions').insert({ ...v, org_id: orgId, facility_id: fid }));
          editAction = null;
        })) : null);
  }

  safeDraw();
  return h('div', { class: 'card' }, h('h2', {}, 'Environmental management records'),
    h('p', { class: 'muted', style: 'margin-top:0;font-size:13px' }, 'Aspects register and corrective actions, two of the records an ISO 14001 system needs. Using them does not by itself make a system certifiable.'),
    body, note);
}
