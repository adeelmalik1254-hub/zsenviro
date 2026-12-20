// ZSEnviro: Supplier due-diligence questionnaire (labour, human rights, environment, business conduct). Answers are saved per client.
// These are typical questions buyers send to suppliers; they are not the text of any law.
import { S, h } from './core.js';
import { upgradeCard } from './plans.js';
import { sget, ssave } from './settings.js';
import { download, toCsv } from './util.js';

const Q = [
  ['Policies', 'p1', 'Do you have a written supplier or business code of conduct?'], ['Policies', 'p2', 'Do you have a written human-rights policy?'], ['Policies', 'p3', 'Do you have a written environmental policy?'],
  ['Labour and human rights', 'l1', 'Do you confirm no child labour is used, and that you check workers\' ages at hiring?'], ['Labour and human rights', 'l2', 'Do you confirm no forced, bonded or prison labour is used?'],
  ['Labour and human rights', 'l3', 'Are all workers paid at least the legal minimum wage, on time, with written contracts?'], ['Labour and human rights', 'l4', 'Are working hours and overtime within the legal limits?'],
  ['Labour and human rights', 'l5', 'Do workers have the right to join a union or other worker representation?'], ['Labour and human rights', 'l6', 'Do you have a policy against discrimination, harassment and abuse?'],
  ['Health and safety', 'h1', 'Do you carry out workplace risk assessments and keep accident records?'], ['Health and safety', 'h2', 'Are workers trained in safety and given protective equipment?'],
  ['Environment', 'e1', 'Do you measure your greenhouse-gas emissions (Scope 1 and 2)?'], ['Environment', 'e2', 'Do you manage waste, wastewater and chemicals according to local law?'],
  ['Environment', 'e3', 'Do you hold the environmental permits your site needs?'],
  ['Business conduct', 'b1', 'Do you have an anti-bribery and anti-corruption policy?'], ['Business conduct', 'b2', 'Have you been convicted of, or fined for, corruption or bribery in the last 5 years?'],
  ['Supply chain and complaints', 's1', 'Do you know your main subcontractors and raw-material suppliers, and tell them your standards?'], ['Supply chain and complaints', 's2', 'Do workers and others have a way to raise complaints, with no retaliation?'],
];
const OPTS = [['', 'Not answered'], ['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No'], ['na', 'Not applicable']];
const LABEL = Object.fromEntries(OPTS);

export function viewQuestionnaire() {
  const org = S.orgs.find((o) => o.id === S.orgId); if (!org) return null;
  // shown unless the plan flag allow_questionnaire is explicitly false (administrators always see it)
  if (S.plan && !S.isAdmin && S.plan.limits?.allow_questionnaire === false) return upgradeCard('The supplier questionnaire', 'Pro');
  const data = sget(S.orgId, 'questionnaire', null); data.ans = data.ans || {};
  const save = () => ssave(S.orgId, 'questionnaire', null, data), sum = h('p', { style: 'margin:0 0 10px' });
  const upd = () => { const a = Q.filter(([, id]) => data.ans[id]?.a), gap = Q.filter(([, id]) => ['no', 'partly'].includes(data.ans[id]?.a)).length;
    sum.replaceChildren(h('strong', {}, `${a.length} of ${Q.length} answered`), `. ${gap} answered "No" or "Partly" and may need action or an explanation.`); };
  const rows = [];
  let g = '';
  Q.forEach(([grp, id, text]) => {
    if (grp !== g) { g = grp; rows.push(h('h3', { style: 'margin:12px 0 6px;font-size:14px' }, grp)); }
    const a = (data.ans[id] = data.ans[id] || {});
    rows.push(h('div', { style: 'margin-bottom:8px' }, h('div', { style: 'font-size:13px;margin-bottom:4px' }, text),
      h('div', { class: 'row' }, h('div', { style: 'flex:0 0 150px' }, h('select', { onchange: (e) => { a.a = e.target.value; save(); upd(); } }, OPTS.map(([v, t]) => h('option', { value: v, selected: (a.a || '') === v }, t)))),
        h('div', { class: 'grow' }, h('input', { maxlength: 500, placeholder: 'Evidence or note (document name, link, explanation)', value: a.n ?? '', oninput: (e) => { a.n = e.target.value; save(); } })))));
  });
  const dl = () => download(`supplier_questionnaire_${(org.name || 'client').replace(/\W+/g, '_')}.csv`, toCsv([['Client', org.name], [], ['Topic', 'Question', 'Answer', 'Evidence or note'],
    ...Q.map(([grp, id, text]) => [grp, text, LABEL[data.ans[id]?.a || ''], data.ans[id]?.n ?? ''])]), 'text/csv');
  upd();
  return h('div', { class: 'card' }, h('h2', {}, 'Supplier due-diligence questionnaire'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'Typical questions that EU and other buyers send to suppliers on labour, human rights, environment and business conduct. Answers are saved for this client. This is not legal advice or the text of any law: check each buyer\'s own form.'),
    sum, ...rows, h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'primary', onclick: dl }, 'Download answers (CSV)')));
}
