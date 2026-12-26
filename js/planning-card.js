// ZSEnviro: boundary and targets in one card that can be minimised
import { h } from './core.js';
import { viewMethod } from './method.js';
import { viewTargets } from './targets.js';

// which parts are minimised: remembered in this browser, and kept in memory if storage is blocked
const KEY = 'zs_min';
let closed;
const state = () => { if (!closed) { try { closed = new Set(JSON.parse(localStorage.getItem(KEY)) ?? []); } catch { closed = new Set(); } } return closed; };

function foldable(id, title, body, size) {
  const summary = h('summary', { style: `cursor:pointer;font-weight:600;font-size:${size}px;padding:4px 0` }, title);
  const el = h('details', { open: !state().has(id) }, summary, body);
  el.addEventListener('toggle', () => {
    if (el.open) state().delete(id); else state().add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...state()])); } catch {}
  });
  return el;
}

// reuse a section's contents without its own box and heading
const unwrap = (card) => { card.querySelector(':scope > h2')?.remove(); card.classList.remove('card'); card.style.paddingTop = '8px'; return card; };

export function viewPlanning() {
  const parts = [['plan-boundary', 'Inventory boundary and base year', viewMethod()], ['plan-target', 'Intensity and reduction target', viewTargets()]]
    .filter(([, , card]) => card);
  if (!parts.length) return null;
  return h('div', { class: 'card' }, foldable('plan', 'Boundary, base year and targets',
    h('div', {}, parts.map(([id, title, card]) => h('div', { style: 'border-top:1px solid var(--line);margin-top:10px;padding-top:6px' }, foldable(id, title, unwrap(card), 14)))), 16));
}
