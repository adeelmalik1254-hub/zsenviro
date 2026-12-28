// ZSEnviro: a section with a heading that opens and closes it
import { h, titleCase } from './core.js';

// which parts are minimised: remembered in this browser, and kept in memory if storage is blocked
const KEY = 'zs_min';
let closed;
const state = () => { if (!closed) { try { closed = new Set(JSON.parse(localStorage.getItem(KEY)) ?? []); } catch { closed = new Set(); } } return closed; };

// level 1: the whole card; 2: a form; 3: a part of a form
export function foldable(id, title, about, body, level) {
  const summary = h('summary', {}, h('span', {}, h('span', { class: 'fold-title' }, titleCase(title)), h('span', { class: 'fold-about' }, about)));
  const el = h('details', { class: `fold fold-${level}`, open: !state().has(id) }, summary, body);
  el.addEventListener('toggle', () => {
    if (el.open) state().delete(id); else state().add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...state()])); } catch {}
  });
  return el;
}

// one part of a larger form, set apart by a line
export const part = (id, title, about, ...body) => foldable(id, title, about, h('div', { class: 'fold-body' }, ...body), 3);
