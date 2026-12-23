// ZSEnviro: Verification status record (module 2): who verified the inventory, to which standard, with the signed statement
import { S, h, say, sb } from './core.js';
import { openEvidence } from './actions.js';
import { planAllows, upgradeCard } from './plans.js';
import { run } from './run.js';
import { canManage } from './util.js';

// This record is only a note of an external verification. The app does not verify or certify anything.
export async function loadVerification() {
  S.verifRecs = null;
  if (!S.orgId) return;
  try {
    const { data, error } = await sb.from('verification_records').select('*').eq('org_id', S.orgId)
      .order('verified_on', { ascending: false, nullsFirst: false });
    if (!error) S.verifRecs = data;
  } catch {}
}

const saveRecord = (f) => run(async () => {
  const name = f.name.value.trim();
  if (!name) throw new Error('Enter the verifier or firm name.');
  if (!f.standard.value.trim()) throw new Error('Enter the standard the verification followed.');
  const file = f.file.files[0];
  let path = null;
  if (file) {
    if (file.type !== 'application/pdf') throw new Error('Attach the signed statement as a PDF file.');
    if (file.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB.');
    path = `${S.orgId}/statements/${crypto.randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)}`;
    const up = await sb.storage.from('evidence').upload(path, file, { contentType: file.type });
    if (up.error) throw up.error;
  }
  const { error } = await sb.from('verification_records').insert({
    org_id: S.orgId, period_id: f.period.value || null, verifier_name: name, standard: f.standard.value.trim(),
    assurance_level: f.level.value || null, verified_on: f.day.value || null, scope_text: f.scope.value.trim() || null,
    statement_path: path, statement_name: file ? file.name : null, notes: f.notes.value.trim() || null,
  });
  if (error) { if (path) await sb.storage.from('evidence').remove([path]); throw error; }
  await loadVerification(); say('Verification record saved.', 'ok');
});

const deleteRecord = (r) => run(async () => {
  if (!confirm(`Delete the record for ${r.verifier_name}? This does not affect any entries.`)) return;
  const { error } = await sb.from('verification_records').delete().eq('id', r.id);
  if (error) throw error;
  if (r.statement_path) await sb.storage.from('evidence').remove([r.statement_path]);
  await loadVerification(); say('Record deleted.', 'ok');
});

export function viewVerification() {
  if (S.verifRecs == null) return null; // database part not installed yet
  const mgr = canManage(), canAdd = mgr && planAllows('allow_verification_record');
  const label = (id) => S.periods.find((p) => p.id === id)?.label ?? '';
  const f = {
    name: h('input', { maxlength: 200, placeholder: 'Verifier or firm name' }),
    standard: h('input', { maxlength: 100, value: 'ISO 14064-3' }),
    level: h('select', {}, h('option', { value: '' }, 'Not stated'), h('option', { value: 'limited' }, 'Limited'), h('option', { value: 'reasonable' }, 'Reasonable')),
    day: h('input', { type: 'date' }),
    scope: h('input', { maxlength: 500, placeholder: 'e.g. Scope 1, 2 and 3 for FY2025' }),
    period: h('select', {}, h('option', { value: '' }, 'Not linked to one period'),
      S.periods.map((p) => h('option', { value: p.id, selected: p.id === S.periodId }, p.label))),
    notes: h('input', { maxlength: 2000, placeholder: 'Optional note' }),
    file: h('input', { type: 'file', accept: '.pdf' }),
  };
  const field = (t, el) => h('div', { style: 'margin-bottom:8px' }, h('label', {}, t), el);
  return h('div', { class: 'card' }, h('h2', {}, 'Third-party verification'),
    h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:13px' },
      'Record who verified this inventory, to which standard and when, and attach the signed statement. ZSEnviro only stores this record: the verification itself and any certificate come from the verifier. Entered by the client; not verified by ZSEnviro.'),
    S.verifRecs.length ? h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Date', 'Verifier', 'Standard', 'Level', 'Scope', 'Period', 'Statement', ''].map((c) => h('th', {}, c)))),
      h('tbody', {}, S.verifRecs.map((r) => h('tr', {},
        h('td', {}, r.verified_on ?? ''), h('td', {}, r.verifier_name), h('td', {}, r.standard),
        h('td', {}, r.assurance_level ?? ''), h('td', {}, r.scope_text ?? ''), h('td', {}, label(r.period_id)),
        h('td', {}, r.statement_path ? h('button', { class: 'link', onclick: () => openEvidence(r.statement_path) }, r.statement_name || 'statement') : ''),
        h('td', {}, mgr ? h('button', { class: 'link', style: 'color:var(--err)', onclick: () => deleteRecord(r) }, 'delete') : '')))))
    ) : h('p', { class: 'muted' }, 'No verification recorded yet.'),
    mgr && !canAdd ? upgradeCard('Adding a verification record', 'Standard') : null,
    canAdd ? h('details', {}, h('summary', { class: 'link' }, 'Add a verification record'),
      h('div', { style: 'margin-top:8px' },
        field('Verifier or firm', f.name), field('Standard', f.standard), field('Assurance level', f.level),
        field('Date of the verification statement', f.day), field('Scope covered', f.scope), field('Reporting period', f.period),
        field('Notes', f.notes), field('Signed statement (PDF, up to 10 MB)', f.file),
        h('button', { class: 'primary', onclick: () => saveRecord(f) }, 'Save record'))) : null);
}
