// ZSEnviro: boundary and targets in one card that can be minimised
import { h } from './core.js';
import { foldable } from './fold.js';
import { viewMethod } from './method.js';
import { viewTargets } from './targets.js';

// reuse a section's contents without its own box and heading
const unwrap = (card) => { card.querySelector(':scope > h2')?.remove(); card.classList.remove('card'); card.style.paddingTop = '8px'; return card; };

export function viewPlanning() {
  const parts = [['plan-boundary', 'Inventory boundary and base year', viewMethod()], ['plan-target', 'Intensity and reduction target', viewTargets()]]
    .filter(([, , card]) => card);
  if (!parts.length) return null;
  return h('div', { class: 'card' }, foldable('plan', 'Boundary, base year and targets',
    h('div', {}, parts.map(([id, title, card]) => h('div', { style: 'border-top:1px solid var(--line);margin-top:10px;padding-top:6px' }, foldable(id, title, unwrap(card), 14)))), 16));
}
