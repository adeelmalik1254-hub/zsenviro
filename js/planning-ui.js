// ZSEnviro: small pieces shared by the boundary and target tools
import { S, h } from './core.js';
import { sget, ssave } from './settings.js';
import { canManage } from './util.js';

export const listGet = (kind) => { const v = sget(S.orgId, kind, null); return Array.isArray(v.items) ? v.items : []; };
export const listSave = (kind, items) => ssave(S.orgId, kind, null, { ...sget(S.orgId, kind, null), items });

export const note = (text) => h('p', { class: 'muted', style: 'margin:4px 0 8px;font-size:13px' }, text);
export const warn = (text) => h('p', { style: 'margin:4px 0;font-size:13px;color:var(--err)' }, text);
export const sub = (title) => h('h3', { style: 'margin:18px 0 6px;font-size:14px' }, title);
export const upgradeNote = (text) => h('div', { style: 'margin-top:14px;padding:10px 12px;border:1px dashed var(--line);border-radius:8px;font-size:13px' },
  h('strong', {}, 'Want more? '), text, ' Contact your administrator to upgrade.');

// form controls that save as you go; client staff who may not change settings see them disabled
const off = () => !canManage();
export const text = (value, onSave, props = {}) => h('input', { ...props, value: value ?? '', disabled: off(), onchange: (e) => onSave(e.target.value) });
export const pick = (value, options, onSave) => h('select', { disabled: off(), onchange: (e) => onSave(e.target.value) },
  options.map(([v, t]) => h('option', { value: v, selected: v === (value ?? '') }, t)));
export const button = (label, onclick, cls) => h('button', { type: 'button', class: cls, disabled: off(), onclick }, label);
export const table = (head, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));
