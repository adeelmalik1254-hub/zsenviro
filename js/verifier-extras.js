// ZSEnviro: Read-only sections of the verifier view: the client's supplier questionnaire answers and climate disclosure narrative.
// They are the same saved settings the client edits; a verifier can only read them (database policy verifier_read on client_settings and the evidence bucket).
import { openEvidence } from './actions.js';
import { S, h } from './core.js';
import { F } from './climate-narrative.js';
import { OPTS, Q } from './questionnaire-v2.js';
import { sget } from './settings.js';

const box = (title, note, ...kids) => h('details', { class: 'card' }, h('summary', { style: 'cursor:pointer;font-weight:600' }, title), h('p', { class: 'muted', style: 'margin:8px 0;font-size:13px' }, note), ...kids);

function questionnaire(ans) {
  const LABEL = Object.fromEntries(OPTS); // built here, not at load time, because these modules import each other
  const answered = Q.filter(([, id]) => ans[id]?.a);
  if (!answered.length) return box('Supplier due-diligence questionnaire (read-only)', 'The client has not answered any questions yet.');
  const rows = []; let g = '';
  Q.forEach(([grp, id, text]) => {
    if (grp !== g) { g = grp; rows.push(h('h3', { style: 'margin:12px 0 6px;font-size:14px' }, grp)); }
    const a = ans[id] || {};
    rows.push(h('div', { style: 'margin-bottom:8px;font-size:13px' }, h('div', {}, text),
      h('div', {}, h('strong', {}, LABEL[a.a || ''] || 'Not answered'), a.n ? ` - ${a.n}` : ''),
      (a.files || []).length ? h('div', { class: 'muted', style: 'font-size:12px' }, 'Attached: ', ...a.files.map((f) => h('button', { class: 'link', style: 'margin-right:10px', onclick: () => openEvidence(f.path) }, f.name))) : null));
  });
  return box('Supplier due-diligence questionnaire (read-only)', `${answered.length} of ${Q.length} questions answered by the client. These are the client's own statements, not checked by ZSEnviro.`, ...rows);
}

function narrative(ifrs, legacy = false) {
  const all = F.flatMap(([, qs]) => qs), written = all.filter(([id]) => (ifrs[id] || '').trim());
  if (!written.length) return box('Climate-related disclosure narrative (read-only)', 'The client has not written any sections yet.');
  const rows = [];
  F.forEach(([grp, qs]) => {
    rows.push(h('h3', { style: 'margin:12px 0 6px;font-size:14px' }, grp));
    qs.forEach(([id, name]) => rows.push(h('div', { style: 'margin-bottom:8px;font-size:13px' }, h('strong', {}, name), h('div', { style: 'white-space:pre-wrap' }, (ifrs[id] || '').trim() || '(not written yet)'))));
  });
  return box('Climate-related disclosure narrative (read-only)', `${written.length} of ${all.length} sections written by the client. ${legacy ? 'Shared legacy text, not specific to this period. ' : ''}This is a draft in the IFRS S2 structure.`, ...rows);
}

export function viewVerifierExtras() {
  if (!S.orgId) return null;
  const data = sget(S.orgId, 'questionnaire', null);
  return h('div', {}, questionnaire(data.ans || {}), narrative(data.ifrsPeriods?.[S.periodId]?.answers || data.ifrs || {}, !data.ifrsPeriods?.[S.periodId]?.answers));
}
