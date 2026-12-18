// ZSEnviro: Report screen
import { S, h } from './core.js';
import { report } from './report.js';
import { run } from './run.js';

export function viewReport() {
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
