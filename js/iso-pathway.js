// Guided ISO 14001 preparation pathway using existing facility status checks.
import { h } from './core.js';

export const STAGES = [
  ['Context and scope', 'Define the facility scope, context and interested parties.', ['scope', 'context']],
  ['Leadership', 'Approve the environmental policy and assign responsibilities.', ['policy', 'roles']],
  ['Planning', 'Assess aspects, risks, obligations and measurable objectives.', ['aspects', 'risks', 'evaluations', 'objectives']],
  ['Support', 'Maintain competence, communications and controlled documents.', ['training', 'awareness', 'communications', 'documents']],
  ['Operation', 'Maintain operational controls and prepare for emergencies.', ['controls', 'changes', 'emergencies']],
  ['Performance evaluation', 'Review monitoring results and conduct internal audits.', ['monitoring', 'audits']],
  ['Improvement and review', 'Resolve findings and record management decisions.', ['actions', 'improvements', 'reviews']],
];

export function pathwayStages(status) {
  const byTarget = new Map(status.map((s) => [s.target, s]));
  return STAGES.map(([title, guidance, targets]) => {
    const checks = targets.map((target) => byTarget.get(target) || { target, title: target, state: 'unknown', note: 'Check unavailable.' });
    return { title, guidance, checks, done: checks.filter((c) => c.state === 'done').length };
  });
}

export function viewIsoPathway(status) {
  const stages = pathwayStages(status);
  const total = stages.reduce((n, s) => n + s.checks.length, 0);
  const done = stages.reduce((n, s) => n + s.done, 0);
  const go = (target) => {
    const el = document.getElementById('ems-' + target);
    if (el) { if (el.tagName === 'DETAILS') el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  };
  return h('div', { class: 'card' }, h('h2', {}, 'ISO 14001 guided certification pathway'),
    h('p', {}, done + ' of ' + total + ' record checks supported'),
    h('progress', { max: total, value: done, style: 'width:100%;accent-color:var(--brand)', 'aria-label': 'Record checks supported' }),
    h('p', { class: 'muted' }, 'Work through the stages for the selected facility. These checks indicate record readiness and do not establish conformity or certification.'),
    ...stages.map((s, i) => h('details', { class: 'fold fold-3' },
      h('summary', {}, (i + 1) + '. ' + s.title + ' · ' + s.done + '/' + s.checks.length),
      h('p', { class: 'muted' }, s.guidance),
      ...s.checks.map((c) => h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0' },
        h('strong', {}, c.title), h('span', { class: 'pill' }, c.state), h('span', {}, c.note),
        h('button', { type: 'button', class: 'link', onclick: () => go(c.target) }, 'Open records'))))),
    h('details', { class: 'fold fold-3' }, h('summary', {}, 'External certification preparation'),
      h('ul', {}, ...['Confirm the scope and applicable standard edition with your certification body.',
        'Review evidence, legal evaluations, internal audit findings and management review decisions.',
        'Arrange the external audit and record any findings and follow-up actions.',
        'Keep the issued certificate, scope, expiry and surveillance schedule in your controlled records.'].map((t) => h('li', {}, t))),
      h('p', { class: 'muted' }, 'Certification decisions are made by an independent certification body.')));
}
