// ZSEnviro: "Data issues" card: lists what to check in the selected period and jumps to the record
import { S, h, today } from './core.js';
import { findIssues } from './data-checks.js';
import { reveal } from './layout.js';
import { render } from './render.js';
import { period } from './util.js';

const GROUPS = [['missing', 'Missing months'], ['duplicate', 'Possible duplicates'], ['unusual', 'Unusual values'], ['date', 'Date problems'], ['evidence', 'Missing evidence']];
const SHOWN = 5;
const open = new Set();

function showEntry(id) {
  const row = document.getElementById(`entry-${id}`);
  if (!row) return;
  reveal(row).scrollIntoView({ behavior: 'smooth', block: 'center' });
  row.style.outline = '2px solid var(--err)';
  setTimeout(() => { row.style.outline = ''; }, 2500);
}

// opens the entry form with the scope, source and first missing month filled in
function addMissing(i) {
  // a hidden older factor cannot be picked again, so search for its replacement by the first words of its name
  const f = S.factors.find((x) => x.id === i.factorId);
  const search = f?.retired ? f.activity_type.split('_')[0] : '';
  Object.assign(S.form, { scope: i.scope, category: '', search, market: '', factorId: i.factorId, date: `${i.month}-01`, quantity: '', description: '' });
  render();
  reveal(document.getElementById('entry-form'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function viewDataIssues() {
  const cur = period();
  if (!cur || !S.activities.length) return null;
  const issues = findIssues({ period: cur, activities: S.activities, factors: S.factors, evidence: S.evidence, todayStr: today() });
  const locked = cur.status === 'locked';
  const item = (i) => h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;font-size:13px;border-bottom:1px solid var(--line);padding:4px 0;flex-wrap:nowrap' },
    h('span', {}, i.text),
    i.type === 'missing'
      ? (locked ? null : h('button', { class: 'link', onclick: () => addMissing(i) }, 'add'))
      : h('button', { class: 'link', onclick: () => showEntry(i.entryId) }, 'show'));

  return h('div', { class: 'card' },
    h('h2', {}, `Data issues (${issues.length})`),
    h('p', { class: 'muted', style: 'margin:0 0 8px;font-size:12px' }, 'Prompts to check, not proof of an error. No issues does not mean the data is verified.'),
    issues.length ? GROUPS.map(([type, title]) => {
      const list = issues.filter((i) => i.type === type);
      if (!list.length) return null;
      const all = open.has(type);
      return h('div', { style: 'margin-top:10px' },
        h('strong', { style: 'font-size:13px' }, `${title} (${list.length})`),
        (all ? list : list.slice(0, SHOWN)).map(item),
        list.length > SHOWN ? h('button', { class: 'link', onclick: () => { all ? open.delete(type) : open.add(type); render(); } }, all ? 'show fewer' : `show all ${list.length}`) : null);
    }) : h('p', { class: 'muted' }, 'These checks found nothing.'));
}
