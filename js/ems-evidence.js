// ZSEnviro: files attached to legal deadlines, internal audits and corrective actions.
// Needs the ems_evidence table and the private ems-evidence storage bucket (sql/ems_evidence.sql).
import { h, sb } from './core.js';

const BUCKET = 'ems-evidence';
const TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/csv'];
const ok = ({ data, error }) => { if (error) throw error; return data; };

// null means the files could not be read (for example, the migration has not been run)
export const loadEvidence = (facilityId) => sb.from('ems_evidence').select('*').eq('facility_id', facilityId)
  .order('created_at').then(ok).catch(() => null);

// call before deleting records: the database removes their rows, but not the stored files
export async function evidencePaths(column, values) {
  const list = [].concat(values);
  if (!list.length) return [];
  const rows = await sb.from('ems_evidence').select('path').in(column, list).then(ok).catch(() => []);
  return rows.map((x) => x.path);
}
export async function removeFiles(paths) {
  if (paths.length) await sb.storage.from(BUCKET).remove(paths);
}

async function attach({ orgId, facilityId, column, id }, file) {
  if (!TYPES.includes(file.type)) throw new Error('Use a PDF, PNG, JPEG, WebP or CSV file.');
  if (file.size > 10 * 1024 * 1024) throw new Error('The file must be 10 MB or smaller.');
  if (!file.size) throw new Error('The file is empty.');
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const path = `${orgId}/${facilityId}/${crypto.randomUUID()}-${safe}`;
  ok(await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type }));
  const { error } = await sb.from('ems_evidence').insert({ org_id: orgId, facility_id: facilityId, [column]: id,
    path, file_name: file.name.slice(-255), mime_type: file.type, size_bytes: file.size });
  if (error) { await removeFiles([path]); throw error; }
}

async function open(path) {
  // open the tab during the click, or the browser may block it
  const win = window.open('', '_blank');
  if (!win) throw new Error('Allow pop-ups for this site to open files.');
  win.opener = null;
  try { win.location = ok(await sb.storage.from(BUCKET).createSignedUrl(path, 300)).signedUrl; }
  catch (x) { win.close(); throw x; }
}

async function remove(row) {
  // the record goes first; a delete the database does not allow removes no rows and raises no error
  if (!ok(await sb.from('ems_evidence').delete().eq('id', row.id).select('id')).length) throw new Error('You may not remove this file.');
  await removeFiles([row.path]);
}

// column is task_id, audit_id or action_id. done() reloads the section; tell() shows a message.
export function evidenceList({ rows, orgId, facilityId, column, id, canWrite, canDelete, tell, done }) {
  if (!rows) return null;
  const run = async (control, fn) => {
    control.disabled = true; tell('');
    try { await fn(); } catch (x) { tell(x.message || String(x), true); }
    control.disabled = false;
  };
  const link = (text, fn, style) => {
    const button = h('button', { type: 'button', style: `font-size:12px;padding:1px 6px;margin-left:6px${style ?? ''}` }, text);
    button.addEventListener('click', () => run(button, fn));
    return button;
  };
  const items = rows.filter((x) => x[column] === id).map((x) => h('div', { style: 'font-size:12px;margin-top:3px;overflow-wrap:anywhere' }, x.file_name,
    link('Open', () => open(x.path)),
    canDelete ? link('Remove', async () => {
      if (!window.confirm(`Remove "${x.file_name}"? This cannot be undone.`)) return;
      await remove(x); await done('File removed.');
    }, ';color:var(--err)') : null));
  let add = null;
  if (canWrite) {
    const input = h('input', { type: 'file', accept: TYPES.join(','), style: 'display:none' });
    const button = h('button', { type: 'button', style: 'font-size:12px;padding:1px 6px;margin-top:4px' }, 'Attach file');
    button.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) run(button, async () => {
        button.textContent = 'Uploading…';
        try { await attach({ orgId, facilityId, column, id }, file); await done('File attached.'); }
        finally { button.textContent = 'Attach file'; input.value = ''; }
      });
    });
    add = h('div', {}, button, input);
  }
  return h('div', {}, items, add);
}
