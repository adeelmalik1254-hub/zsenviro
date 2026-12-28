// ZSEnviro: the dashboard grouped under headings that open and close
import { h } from './core.js';
import { foldable } from './fold.js';

// one section: its own heading becomes the fold title, its box is removed
function section(id, about, el, fallback) {
  if (!el || !el.childNodes.length) return null;
  const title = el.querySelector(':scope > h2, :scope > h3')?.textContent || fallback;
  el.classList.remove('card');
  el.classList.add('sec');
  el.style.padding = '8px 4px 0';
  el.style.marginBottom = '0';
  return foldable(id, title, about, el, 2);
}

// one card holding related sections; hidden if none of them apply
export function group(id, title, about, sections) {
  const parts = sections.map((s) => section(...s)).filter(Boolean);
  return parts.length ? h('div', { class: 'card' }, foldable(id, title, about, h('div', {}, parts), 1)) : null;
}

// open every heading above an element, so that it can be scrolled to
export function reveal(el) {
  for (let d = el?.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  return el;
}
