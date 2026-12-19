// ZSEnviro: supplier due-diligence questionnaire and grievance log (module 4, CSDDD-style buyer requests)
// Answers are saved per client and period (settings key 'csddd'); the grievance log is saved per client (key 'csddd_log', no period).
// Document references are text (file name, link or where it is kept): no file upload yet. Not legal advice; nothing is filed.
import { S, h } from './core.js';
import { LEVEL, regLevels } from './regulations.js';
import { render } from './render.js';
import { sget, ssave } from './settings.js';
import { download, toCsv } from './util.js';

export const SQ_KEY = 'csddd', SQ_LOG = 'csddd_log';
const ANS = [['', 'Not answered'], ['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No'], ['na', 'Not applicable']];
const ansLabel = (v) => (ANS.find(([k]) => k === v) || ANS[0])[1];

// [section, [[id, question], ...]]
export const SQ_SECTIONS = [
  ['Governance and policies', [
    ['gov_risk', 'Have you reviewed human-rights and environmental risks in your own operations?'],
    ['pol_hr', 'Do you have a written human-rights policy (child labour, forced labour, discrimination)?'],
    ['pol_code', 'Do you have a supplier code of conduct, or equivalent, that you share with your own suppliers?'],
  ]],
  ['Human rights and labour', [
    ['hr_child', 'Is the minimum working age checked and recorded for every worker?'],
    ['hr_forced', 'Do you avoid forced labour (no retained identity documents, no recruitment fees charged to workers)?'],
    ['hr_assoc', 'Are workers free to join a union or elect worker representatives?'],
    ['hr_discr', 'Do you have a non-discrimination and anti-harassment policy that is applied?'],
    ['hr_wages', 'Are wages at least the legal minimum and paid on time, with payslips or records?'],
    ['hr_hours', 'Are working hours and overtime within legal limits and recorded?'],
    ['hr_hs', 'Are workplace accidents recorded, with protective equipment and safety training provided?'],
  ]],
  ['Environment', [
    ['env_permit', 'Do you hold the environmental permits and consents your sites need?'],
    ['env_water', 'Is wastewater treated and monitored against legal limits?'],
    ['env_chem', 'Are hazardous chemicals stored, labelled and managed, with a restricted-substances list for inputs?'],
    ['env_waste', 'Is waste sorted, recorded and sent to authorised handlers?'],
    ['env_ghg', 'Do you measure energy use and greenhouse gas emissions (this inventory)?'],
  ]],
  ['Supply chain', [
    ['sc_map', 'Do you know your direct suppliers and subcontractors, and record where work is done?'],
    ['sc_sub', 'Is subcontracting allowed only with approval, and checked against your code of conduct?'],
  ]],
  ['Grievance and remedy', [
    ['gr_channel', 'Is there a channel through which workers or others can raise complaints?'],
    ['gr_anon', 'Can complaints be made anonymously, with a no-retaliation rule?'],
  ]],
];
const ALL = SQ_SECTIONS.flatMap(([, qs]) => qs);

export const sqData = (periodId = S.periodId) => sget(S.orgId, SQ_KEY, periodId);
export const sqLog = () => { const d = sget(S.orgId, SQ_LOG, null); d.items = d.items || []; return d; };
export function csdddProgress() {
  const d = sqData();
  return { answered: ALL.filter(([id]) => d[id]?.a).length, total: ALL.length, yes: (id) => d[id]?.a === 'yes' };
}

export function sqCsv(org) {
  const d = sqData(), rows = [['Section', 'Question', 'Answer', 'Notes', 'Document reference']];
  for (const [sec, qs] of SQ_SECTIONS) for (const [id, q] of qs) rows.push([sec, q, ansLabel(d[id]?.a || ''), d[id]?.n || '', d[id]?.doc || '']);
  (d.custom || []).forEach((c) => rows.push(['Buyer-specific question', c.q || '', ansLabel(c.a || ''), c.n || '', c.doc || '']));
  rows.push([], ['Grievance log (no personal details)'], ['Date received', 'Channel', 'Summary', 'Status', 'Action taken']);
  sqLog().items.forEach((g) => rows.push([g.date, g.channel, g.summary, g.status === 'closed' ? 'Closed' : 'Open', g.action]));
  rows.push([], ['Status', `Self-assessment by ${org.name}: not verified, not a legal due-diligence assessment`]);
  return toCsv(rows);
}

export function viewSupplierQ() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || !S.periodId || !lv.csddd || lv.csddd === 'N') return null;
  const period = S.periods.find((p) => p.id === S.periodId), d = sqData(), log = sqLog();
  d.custom = d.custom || [];
  let timer = null, dirty = false;
  const flush = () => { clearTimeout(timer); if (dirty) { dirty = false; ssave(S.orgId, SQ_KEY, S.periodId, d); ssave(S.orgId, SQ_LOG, null, log); } };
  const queue = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 800); };
  const prog = h('span', { class: 'muted' }), upd = () => { const p = csdddProgress(); prog.textContent = `${p.answered} of ${p.total} standard questions answered`; };
  const btn = (t, fn, c = '') => h('button', { type: 'button', class: c, onclick: fn }, t);
  const sel = (o, k, opts) => h('select', { onchange: (e) => { o[k] = e.target.value; queue(); upd(); } }, opts.map(([v, t]) => h('option', { value: v, selected: (o[k] || opts[0][0]) === v }, t)));
  const txt = (o, k, label, props = {}) => h('div', { class: 'grow' }, h('label', {}, label), h('input', { ...props, value: o[k] ?? '', oninput: (e) => { o[k] = e.target.value; queue(); }, onblur: flush }));
  const answerRow = (o, text, extra) => h('div', { style: 'border-top:1px solid var(--line);padding:10px 0' },
    extra || h('p', { style: 'margin:0 0 6px' }, text),
    h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Answer'), sel(o, 'a', ANS)), txt(o, 'doc', 'Document reference (name, link or where kept)'), txt(o, 'n', 'Notes')));
  const lines = SQ_SECTIONS.flatMap(([sec, qs]) => [h('h3', { style: 'margin:14px 0 2px;font-size:14px' }, sec), ...qs.map(([id, q]) => answerRow((d[id] = d[id] || {}), q))]);
  const custom = d.custom.map((c, i) => answerRow(c, '', h('div', { class: 'row', style: 'margin-bottom:6px' }, txt(c, 'q', 'Buyer\'s question'), btn('Remove', () => { d.custom.splice(i, 1); queue(); flush(); render(); }, 'link'))));
  const gRow = (g, i) => h('div', { class: 'row', style: 'margin-bottom:6px' }, txt(g, 'date', 'Date received', { type: 'date' }), txt(g, 'channel', 'Channel (e.g. box, hotline)'), txt(g, 'summary', 'Summary (no names or personal details)'),
    h('div', {}, h('label', {}, 'Status'), sel(g, 'status', [['open', 'Open'], ['closed', 'Closed']])), txt(g, 'action', 'Action taken'), btn('Remove', () => { log.items.splice(i, 1); queue(); flush(); render(); }, 'link'));
  const root = h('div', { class: 'card' },
    h('h2', {}, `Supplier due-diligence questionnaire (${LEVEL[lv.csddd]})`),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, `A starting set of human-rights and environment questions that buyers commonly send, answered for ${period?.label || 'this period'}. It is a self-assessment: not verified, not legal advice, and not a risk decision. Buyers may send their own form, so add their questions below and export the answers as CSV.`),
    ...lines,
    h('h3', { style: 'margin:14px 0 2px;font-size:14px' }, 'Buyer-specific questions'), ...custom,
    btn('Add buyer question', () => { d.custom.push({}); queue(); flush(); render(); }),
    h('h3', { style: 'margin:18px 0 6px;font-size:14px' }, 'Grievance log'),
    h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:13px' }, 'Record complaints received and what was done. Do not enter names or other details that identify a complainant: the log is exported with the questionnaire.'),
    ...log.items.map(gRow),
    btn('Add grievance', () => { log.items.push({ status: 'open' }); queue(); flush(); render(); }),
    h('div', { class: 'row', style: 'margin-top:14px' },
      btn('Download answers and log (CSV)', () => { flush(); download(`supplier_questionnaire_${(org.name || 'client').replace(/\W+/g, '_')}_${(period?.label || 'period').replace(/\W+/g, '_')}.csv`, sqCsv(org), 'text/csv'); }, 'primary'), prog));
  upd();
  return root;
}
