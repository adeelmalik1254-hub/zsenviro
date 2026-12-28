// ZSEnviro: a section with a heading that opens and closes it
import { h } from './core.js';

// which parts are minimised: remembered in this browser, and kept in memory if storage is blocked
const KEY = 'zs_min';
let closed;
const state = () => { if (!closed) { try { closed = new Set(JSON.parse(localStorage.getItem(KEY)) ?? []); } catch { closed = new Set(); } } return closed; };

export function foldable(id, title, body, size) {
  const summary = h('summary', { style: `cursor:pointer;font-weight:600;font-size:${size}px;padding:4px 0` }, title);
  const el = h('details', { open: !state().has(id) }, summary, body);
  el.addEventListener('toggle', () => {
    if (el.open) state().delete(id); else state().add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...state()])); } catch {}
  });
  return el;
}

// one part of a larger form, set apart by a line
export const part = (id, title, ...body) => h('div', { style: 'border-top:1px solid var(--line);margin-top:10px;padding-top:4px' },
  foldable(id, title, h('div', { style: 'padding-top:6px' }, ...body), 13));
