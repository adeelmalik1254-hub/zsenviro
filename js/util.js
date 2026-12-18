// ZSEnviro: Small selectors and file helpers shared by several screens
import { S, h } from './core.js';

// ── import and reports
export const factorOf = (a) => S.factors.find((x) => x.id === a.factor_id);

export const isMarket = (a) => a.scope === 2 && /market/i.test(factorOf(a)?.scope2_method ?? '');

export const canManage = () => S.isAdmin || ['owner', 'admin'].includes(S.roles?.get(S.orgId));

export const isVerifierOnly = () => !S.isAdmin && !!S.verifierOrgs?.has(S.orgId) && !S.roles?.has(S.orgId);

export const period = () => S.periods.find((p) => p.id === S.periodId);

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// quote every cell and neutralise spreadsheet formulas
export const toCsv = (rows) => '\ufeff' + rows.map((r) => r.map((v) => {
  let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t;
  return `"${t.replaceAll('"', '""')}"`;
}).join(',')).join('\r\n');

export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
