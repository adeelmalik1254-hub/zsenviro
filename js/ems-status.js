// ZSEnviro: ISO 14001 status worked out from the facility's records (pure logic). Progress only, not an audit result.
// Each line is { title, state: 'done' | 'started' | 'missing' | 'unknown', note, target }.
const line = (title, state, note, target) => ({ title, state, note, target });
const yearBefore = (d) => `${+d.slice(0, 4) - 1}${d.slice(4)}`;

export function isoStatus(r, todayStr) {
  const recent = (d) => !!d && d <= todayStr && d >= yearBefore(todayStr);
  // a table that could not be loaded is reported, never counted as empty
  const check = (title, target, rows, fn) => (rows ? line(title, ...fn(rows), target) : line(title, 'unknown', 'Could not load these records.', target));
  const out = [];

  out.push(check('Scope', 'scope', r.scopes, (x) => (x[0]?.scope ? ['done', 'Recorded.'] : ['missing', 'Write the scope.'])));

  out.push(check('Context and interested parties', 'context', r.context, (x) => {
    const need = [['internal', 'an internal issue'], ['external', 'an external issue'], ['party', 'an interested party']]
      .filter(([k]) => !x.some((c) => c.kind === k)).map((n) => n[1]);
    return !need.length ? ['done', `${x.length} recorded.`] : [x.length ? 'started' : 'missing', `Add ${need.join(', ')}.`];
  }));

  out.push(check('Environmental policy', 'policy', r.policies, (x) => {
    const p = x.find((v) => v.status === 'approved');
    if (!p) return x.length ? ['started', 'Draft not yet approved.'] : ['missing', 'Write and approve a policy.'];
    if (!(p.commits_protection && p.commits_compliance && p.commits_improvement)) return ['started', 'The approved policy does not confirm all three commitments.'];
    if (p.review_date && p.review_date < todayStr) return ['started', 'Policy review is overdue.'];
    return ['done', `Version ${p.version} approved.`];
  }));

  out.push(check('Roles and responsibilities', 'roles', r.roles, (x) => {
    if (!x.length) return ['missing', 'Assign environmental roles.'];
    const gaps = [];
    if (!x.some((v) => v.ensures_conformity && v.person)) gaps.push('a named person to keep the system conforming');
    if (!x.some((v) => v.reports_performance && v.person)) gaps.push('a named person to report performance to top management');
    return gaps.length ? ['started', `Assign ${gaps.join(', and ')}.`] : ['done', `${x.length} recorded.`];
  }));

  out.push(check('Awareness', 'awareness', r.awareness, (x) => {
    if (!x.length) return ['missing', 'Record a briefing.'];
    const full = x.some((v) => recent(v.briefed_on) && v.covered_policy && v.covered_aspects && v.covered_contribution && v.covered_consequences);
    return full ? ['done', `${x.length} briefing(s) recorded.`] : ['started', 'No briefing in the last 12 months covers all four topics.'];
  }));

  out.push(check('Communication', 'communications', r.comms, (x) => {
    if (!x.length) return ['missing', 'Log internal and external communication.'];
    const waiting = x.filter((c) => c.direction === 'received' && !c.response).length;
    if (waiting) return ['started', `${waiting} enquiry(ies) with no reply recorded.`];
    const gaps = ['internal', 'external'].filter((d) => !x.some((c) => c.direction === d && recent(c.communicated_on)));
    return gaps.length ? ['started', `No ${gaps.join(' or ')} communication in the last 12 months.`] : ['done', `${x.length} recorded.`];
  }));

  out.push(check('Environmental aspects', 'aspects', r.aspects, (x) => {
    if (!x.length) return ['missing', 'Record your activities and their aspects.'];
    const gaps = [];
    if (x.length < 2) gaps.push('only one is recorded');
    if (!x.some((a) => a.condition && a.condition !== 'normal')) gaps.push('no abnormal or emergency condition');
    const bare = x.filter((a) => a.significant && !a.controls).length;
    if (bare) gaps.push(`${bare} significant without controls`);
    return gaps.length ? ['started', `Check: ${gaps.join('; ')}.`] : ['done', `${x.length} recorded.`];
  }));

  out.push(r.obligations && r.tasks
    ? line('Compliance obligations', ...(() => {
      if (!r.obligations.length) return ['missing', 'Screen the facility in the compliance section.'];
      const late = r.tasks.filter((t) => t.status !== 'done' && t.due_date < todayStr).length;
      const applies = r.obligations.filter((o) => o.result === 'applies').length;
      return late ? ['started', `${late} overdue deadline(s).`] : ['done', `${applies} rules apply. Confirm the screening is current.`];
    })())
    : line('Compliance obligations', 'unknown', 'Could not load these records.'));

  out.push(check('Evaluation of compliance', 'evaluations', r.evals, (x) => {
    if (!x.length) return ['missing', 'Evaluate each obligation that applies.'];
    // the latest evaluation of each obligation is the one that counts
    const latest = new Map();
    for (const e of [...x].sort((a, b) => a.evaluated_on.localeCompare(b.evaluated_on))) latest.set(e.obligation, e);
    const bad = [...latest.values()].filter((e) => e.result === 'not_compliant').length;
    if (bad) return ['started', `${bad} not compliant. Record a corrective action.`];
    const need = r.applying?.length ? r.applying : [...latest.keys()];
    const open = need.filter((t) => { const e = latest.get(t); return !(e && e.result === 'compliant' && recent(e.evaluated_on) && !(e.next_due && e.next_due < todayStr)); }).length;
    return open ? ['started', `${open} of ${need.length} obligations still to confirm.`] : ['done', `${need.length} evaluated as compliant.`];
  }));

  out.push(check('Operational control', 'controls', r.controls, (x) => {
    if (!x.length) return ['missing', 'Record how significant activities are controlled.'];
    const bare = (r.aspects ?? []).filter((a) => a.significant && !x.some((c) => c.aspect_id === a.id)).length;
    if (bare) return ['started', `${bare} significant aspect(s) without a linked control.`];
    const late = x.filter((c) => c.review_date && c.review_date < todayStr).length;
    return late ? ['started', `${late} review(s) overdue.`] : ['done', `${x.length} recorded.`];
  }));

  out.push(check('Planning of changes', 'changes', r.changes, (x) => {
    if (!x.length) return ['missing', 'Log planned changes and their environmental effects.'];
    const open = x.filter((c) => (c.status === 'implemented' && !c.review_result) || (c.status === 'planned' && c.planned_date && c.planned_date < todayStr)).length;
    return open ? ['started', `${open} change(s) overdue or not reviewed.`] : ['done', `${x.length} recorded.`];
  }));

  out.push(check('Document control', 'documents', r.documents, (x) => {
    const current = x.filter((d) => d.status === 'current');
    if (!current.length) return x.length ? ['started', 'No current document.'] : ['missing', 'List your documents and records.'];
    const open = current.filter((d) => !d.version || !d.owner_name || !d.review_date || d.review_date < todayStr).length;
    return open ? ['started', `${open} missing a version, owner or current review date.`] : ['done', `${current.length} current.`];
  }));

  out.push(check('Risks and opportunities', 'risks', r.risks, (x) => (x.length ? ['done', `${x.length} recorded.`] : ['missing', 'Add at least one with a planned action.'])));

  out.push(check('Objectives and targets', 'objectives', r.objectives, (x) => {
    if (!x.length) return ['missing', 'Add a measurable objective.'];
    const full = x.some((o) => ['open', 'achieved'].includes(o.status) && o.target && o.owner_name && o.due_date);
    return full ? ['done', `${x.length} recorded.`] : ['started', 'Give an open objective a target, owner and date.'];
  }));

  out.push(check('Training and competence', 'training', r.training, (x) => {
    if (!x.length) return ['missing', 'Add training records.'];
    const open = x.filter((t) => !t.completed_on || (t.renewal_due && t.renewal_due < todayStr)).length;
    return open ? ['started', `${open} not completed or due for renewal.`] : ['done', `${x.length} recorded.`];
  }));

  out.push(check('Emergency preparedness', 'emergencies', r.drills, (x) => {
    if (!x.length) return ['missing', 'Add emergency scenarios and responses.'];
    const open = x.filter((d) => !d.last_drill_on || (d.next_drill_due && d.next_drill_due < todayStr)).length;
    return open ? ['started', `${open} without a current drill.`] : ['done', `${x.length} scenario(s) drilled.`];
  }));

  const audited = r.audits?.filter((a) => a.status === 'completed' && recent(a.completed_date)).map((a) => a.completed_date).sort().pop();
  out.push(check('Monitoring and measurement', 'monitoring', r.monitoring, (x) => {
    if (!x.length) return ['missing', 'List what you measure, how and how often.'];
    const open = x.filter((m) => !m.last_measured_on || !m.last_result || (m.next_due && m.next_due < todayStr)).length;
    return open ? ['started', `${open} without a current result.`] : ['done', `${x.length} measured.`];
  }));

  out.push(check('Continual improvement', 'improvements', r.improvements, (x) => {
    if (!x.length) return ['missing', 'Record improvements and their results.'];
    return x.some((i) => i.status === 'completed' && recent(i.completed_on) && i.result) ? ['done', `${x.length} recorded.`]
      : ['started', 'No completed improvement with a result in the last 12 months.'];
  }));

  out.push(check('Internal audit', 'audits', r.audits, (x) => {
    if (x.some((a) => a.status === 'planned' && a.completed_date)) return ['started', 'A planned audit has a completion date. Correct it.'];
    if (audited) return ['done', `Completed ${audited}.`];
    return x.length ? ['started', 'No audit completed in the last 12 months.'] : ['missing', 'Plan an internal audit.'];
  }));

  out.push(check('Management review', 'reviews', r.reviews, (x) => {
    const last = x.filter((v) => v.status === 'final' && recent(v.review_date)).map((v) => v.review_date).sort().pop();
    if (!last) return x.length ? ['started', 'No final review in the last 12 months.'] : ['missing', 'Hold and record a review.'];
    if (!audited || last < audited) return ['started', 'Hold a review that covers a completed internal audit.'];
    return ['done', `Final review ${last}.`];
  }));

  out.push(check('Corrective actions', 'actions', r.actions, (x) => {
    const open = x.filter((a) => a.status !== 'closed');
    if (open.length) {
      const late = open.filter((a) => a.due_date && a.due_date < todayStr).length;
      return ['started', `${open.length} open${late ? `, ${late} overdue` : ''}.`];
    }
    return x.length ? ['done', 'All closed.'] : ['missing', 'None recorded yet. Record any problem you find.'];
  }));

  return out;
}
