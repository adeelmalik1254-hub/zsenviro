// ZSEnviro: Change history (audit log)
import { S, fmt, h, say, sb } from './core.js';
import { can, upgradeCard } from './plans.js';
import { render } from './render.js';
import { run } from './run.js';
import { factorOf } from './util.js';

// ── change history (table audit_log, filled by database triggers)
const loadAudit = () => run(async () => {
  const { data, error } = await sb.from('audit_log').select('id,at,actor,table_name,action,old_row,new_row').eq('period_id', S.periodId).order('at', { ascending: false }).limit(200);
  if (error) throw new Error('Change history is not available yet. The audit-log migration may not be applied: ' + error.message);
  S.audit = data; S.auditPeriod = S.periodId;
});

const clearHistory = () => run(async () => {
  const cur = S.periods.find((x) => x.id === S.periodId);
  if (!cur) return;
  const typed = prompt(`This permanently clears the change history of period "${cur.label}". Your entries and totals are not affected.\nA single line will remain showing that the history was cleared.\n\nType the period label exactly to confirm:`);
  if (typed === null) return;
  if (typed.trim() !== cur.label) { say('The label did not match, so nothing was cleared.'); return; }
  const { data, error } = await sb.rpc('clear_audit_log', { p_period: cur.id });
  if (error) throw error;
  await loadAudit();
  say(`History cleared (${data} ${data === 1 ? 'record' : 'records'} removed).`, 'ok');
});

export function auditText(r) {
  const n = r.new_row || {}, o = r.old_row || {}, x = r.action === 'DELETE' ? o : n;
  if (r.table_name === 'reporting_periods') {
    if (r.action === 'UPDATE') { const ch = []; if (o.status !== n.status) ch.push(`status ${o.status} to ${n.status}`); if (o.gwp_version !== n.gwp_version) ch.push(`GWP ${o.gwp_version} to ${n.gwp_version}`); return 'Period: ' + (ch.join('; ') || 'details changed'); }
    return `Period ${r.action === 'INSERT' ? 'created' : 'deleted'}`;
  }
  if (r.table_name === 'audit_log') return `History cleared (${o.cleared_records ?? 0} earlier records removed)`;
  if (r.table_name === 'activity_evidence') return `Evidence ${r.action === 'INSERT' ? 'attached' : 'removed'}: ${x.file_name || ''}`;
  const d = x.description || (factorOf(x)?.activity_type || '').replaceAll('_', ' ') || 'entry';
  if (r.action === 'UPDATE') return String(o.quantity) === String(n.quantity)
    ? `Entry recalculated: ${d} (${fmt(n.quantity)} ${n.unit || ''}), result updated after a setting change`
    : `Entry changed: ${d} (quantity ${o.quantity} to ${n.quantity})`;
  return `Entry ${r.action === 'INSERT' ? 'added' : 'deleted'}: ${d} (${fmt(x.quantity)} ${x.unit || ''})`;
}

export function viewHistory() {
  if (!can('audit_log')) return upgradeCard('The change history (audit log)', 'Pro');
  const loaded = S.audit && S.auditPeriod === S.periodId, me = S.session?.user?.id;
  return h('div', { class: 'card' }, h('h2', {}, 'Change history'),
    h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:13px' }, 'Entries added, changed or deleted, period locks and unlocks, and evidence files are recorded with who did it and when. Records cannot be edited. An administrator can clear a period\'s history.'),
    h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px' },
      h('button', { onclick: loadAudit }, loaded ? 'Refresh' : 'Show history'),
      loaded && S.audit.length > 10 ? h('button', { onclick: () => { S.auditAll = !S.auditAll; render(); } }, S.auditAll ? 'Show latest 10' : `Show all (${S.audit.length})`) : null,
      loaded ? h('button', { onclick: () => { S.audit = null; S.auditAll = false; render(); } }, 'Hide history') : null,
      loaded && S.isAdmin ? h('button', { style: 'color:var(--err)', onclick: clearHistory }, 'Clear history') : null),
    loaded ? (S.audit.length
      ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['When', 'Who', 'Change'].map((c) => h('th', {}, c)))),
          h('tbody', {}, (S.auditAll ? S.audit : S.audit.slice(0, 10)).map((r) => h('tr', {}, h('td', {}, new Date(r.at).toLocaleString()), h('td', {}, r.actor === me ? 'You' : r.actor ? String(r.actor).slice(0, 8) : 'System'), h('td', {}, auditText(r)))))))
      : h('p', { class: 'muted' }, 'No history recorded yet.')) : null);
}
