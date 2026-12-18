// ZSEnviro: Access requests (administrators only)
import { S, h, say, sb } from './core.js';
import { render } from './render.js';
import { run } from './run.js';

// ── Access requests (administrators only): list who registered, approve or remove them without opening Supabase
const escLike = (v) => String(v).replace(/[\\%_]/g, '\\$&');

async function loadRequests() {
  let r = await sb.from('client_interest').select('*').order('created_at', { ascending: false });
  if (r.error) r = await sb.from('client_interest').select('*');
  if (r.error) throw r.error;
  const a = await sb.from('approved_clients').select('email');
  if (a.error) throw a.error;
  const seen = new Map();
  for (const x of r.data || []) {
    const k = String(x.email || '').trim().toLowerCase();
    if (!k) continue;
    if (seen.has(k)) seen.get(k).count++;
    else seen.set(k, { ...x, email: String(x.email).trim(), approved: false, count: 1 });
  }
  for (const x of a.data || []) {
    const k = String(x.email || '').trim().toLowerCase();
    if (!k) continue;
    if (seen.has(k)) seen.get(k).approved = true;
    else seen.set(k, { email: k, approved: true, count: 0, manual: true });
  }
  S.requests = [...seen.values()].sort((x, y) => x.approved - y.approved);
}

export const openRequests = async () => { S.portfolio = null; S.addingClient = false; await loadRequests(); };

const dbBlocked = () => new Error('The database did not allow this. Run the access-requests SQL in Supabase first, and check that your account is an administrator.');

const approveClient = (email) => run(async () => {
  if (!confirm(`Approve ${email}? They will be able to create a password and sign in.`)) return;
  const { error } = await sb.from('approved_clients').insert({ email: email.trim().toLowerCase() });
  if (error && error.code !== '23505') throw /row-level security|permission/i.test(error.message) ? dbBlocked() : error;
  await loadRequests();
  say(`${email} is approved. Use "Email in Gmail" or "Copy message" to let them know.`, 'ok');
});

const removeApproval = (email) => run(async () => {
  if (!confirm(`Remove approval for ${email}?\n\nThey will not be able to create a new account. If they already have an account, it stays until you delete it in Supabase under Authentication > Users.`)) return;
  const { data, error } = await sb.from('approved_clients').delete().ilike('email', escLike(email.trim())).select();
  if (error) throw /row-level security|permission/i.test(error.message) ? dbBlocked() : error;
  if (!data?.length) throw dbBlocked();
  await loadRequests();
  say(`Approval removed for ${email}.`, 'ok');
});

const deleteRequest = (email) => run(async () => {
  if (!confirm(`Delete every registration request from ${email}? This cannot be undone.`)) return;
  const { data, error } = await sb.from('client_interest').delete().ilike('email', escLike(email.trim())).select();
  if (error) throw /row-level security|permission/i.test(error.message) ? dbBlocked() : error;
  if (!data?.length) throw dbBlocked();
  await loadRequests();
  say(`Requests from ${email} deleted.`, 'ok');
});

const approvalText = (r) => `${r.name ? `Hello ${r.name},` : 'Hello,'}\n\nYour access to ZSEnviro is approved.\n\n1. Open ${location.origin + location.pathname}\n2. Click "Approved? Create your password"\n3. Enter this email address and choose a password.\n\nIf you are asked to confirm your email, click the link we send you, then sign in.\n\nRegards,\nZSEnviro`;

const gmailLink = (r) => {
  const me = S.session?.user?.email || '';
  const acct = /@(gmail|googlemail)\.com$/i.test(me) ? `&authuser=${encodeURIComponent(me)}` : '';
  return `https://mail.google.com/mail/?view=cm&fs=1${acct}&to=${encodeURIComponent(r.email)}&su=${encodeURIComponent('Your ZSEnviro access is approved')}&body=${encodeURIComponent(approvalText(r))}`;
};

const copyApproval = async (r) => {
  try { await navigator.clipboard.writeText(approvalText(r)); say('Message copied. Paste it into WhatsApp, Gmail or any other app.', 'ok'); }
  catch { say('Could not copy the message. Use "Email in Gmail" instead.'); }
  render();
};

export function viewRequests() {
  const rows = S.requests ?? [];
  const th = (t) => h('th', { style: 'text-align:left;padding:6px 8px' }, t);
  const td = (t, st = '') => h('td', { style: `padding:6px 8px;vertical-align:top;${st}` }, t);
  const when = (r) => { const d = r.created_at ? new Date(r.created_at) : null; return d && !isNaN(d) ? d.toLocaleString() : ''; };
  const bad = 'color:var(--err)';
  const actions = (r) => h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
    r.approved
      ? [h('span', {}, 'Approved'),
         h('a', { href: gmailLink(r), target: '_blank', rel: 'noopener' }, 'Email in Gmail'),
         h('button', { onclick: () => copyApproval(r) }, 'Copy message'),
         h('button', { style: bad, onclick: () => removeApproval(r.email) }, 'Remove approval')]
      : [h('button', { class: 'primary', onclick: () => approveClient(r.email) }, 'Approve'),
         h('button', { style: bad, onclick: () => deleteRequest(r.email) }, 'Delete request')]);
  return h('div', { class: 'card' },
    h('h2', {}, 'Access requests'),
    h('p', { class: 'muted', style: 'margin-top:0' }, `${rows.filter((r) => !r.approved).length} waiting for approval, ${rows.filter((r) => r.approved).length} approved. Each email is shown once, with its latest request.`),
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('button', { onclick: () => run(loadRequests) }, 'Refresh'),
      h('button', { onclick: () => { S.requests = null; S.plans = null; say(null); render(); } }, 'Back')),
    rows.length ? h('div', { style: 'overflow-x:auto' }, h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px' },
      h('thead', {}, h('tr', {}, ['Received', 'Name', 'Company', 'Email', 'Phone', 'Location and message', ''].map(th))),
      h('tbody', {}, rows.map((r) => h('tr', { style: 'border-top:1px solid #0002' },
        td(when(r)), td(r.name || (r.manual ? '(added in Supabase)' : '')), td(r.company || ''),
        td(r.count > 1 ? `${r.email} (${r.count} requests)` : r.email), td(r.phone || ''),
        td([r.location, r.message].filter(Boolean).join(' · '), 'max-width:280px'),
        td(actions(r)))))))
      : h('p', { class: 'muted' }, 'No requests to show. If you expect some, run the access-requests SQL in Supabase so administrators can read them.'));
}
