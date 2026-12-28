// ZSEnviro: boundary and targets in one card that can be minimised
import { h } from './core.js';
import { foldable } from './fold.js';
import { viewMethod } from './method.js';
import { viewTargets } from './targets.js';

// reuse a section's contents without its own box and heading
const unwrap = (card) => { card.querySelector(':scope > h2')?.remove(); card.classList.remove('card'); card.style.paddingTop = '8px'; return card; };

export function viewPlanning() {
  const parts = [['plan-boundary', 'Define your starting point', 'What your footprint covers and the year you measure from', viewMethod()],
    ['plan-target', 'Set your target and track progress', 'Your efficiency, your reduction goal and how you are doing', viewTargets()]]
    .filter(([, , , card]) => card);
  if (!parts.length) return null;
  return h('div', { class: 'card' }, foldable('plan', 'Your climate plan', 'Choose your starting point, set a goal and follow your progress',
    h('div', {}, parts.map(([id, title, about, card]) => foldable(id, title, about, unwrap(card), 2))), 1));
}
