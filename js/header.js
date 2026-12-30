// ZSEnviro: Page header and client switcher
import { consultantPlan } from './plans.js';
import { removeClient, signOut } from './actions.js';
import { S, h } from './core.js';
import { loadOrgData } from './data.js';
import { loadPlans } from './plans.js';
import { loadPortfolio_open } from './portfolio.js';
import { render } from './render.js';
import { openRequests } from './requests.js';
import { run } from './run.js';
import { isVerifierOnly } from './util.js';

export function viewHeader() {
  const orgSel = h('select', { onchange: (e) => run(async () => { S.requests = null; S.plans = null; S.orgId = e.target.value; S.periodId = null; await loadOrgData(); }) },
    S.orgs.map((o) => h('option', { value: o.id, selected: o.id === S.orgId }, o.name)));
  return h('header', {},
    h('div', { class: 'brand' }, h('img', { class: 'logo', src: 'logo.png', alt: '', width: 40, height: 40 }), h('h1', {}, 'ZSEnviro - GHG Inventories for SMEs')),
    h('div', { class: 'row' },
      S.orgs.length ? h('div', {}, orgSel) : null,
      S.orgs.length && !isVerifierOnly() && consultantPlan() ? h('button', { onclick: () => run(loadPortfolio_open) }, 'Portfolio') : null,
      S.orgId && !isVerifierOnly() ? h('button', { class: S.regulatory ? 'primary' : '', onclick: () => { S.requests = null; S.plans = null; S.portfolio = null; S.addingClient = false; S.regulatory = true; render(); } }, 'Regulatory readiness') : null,
      S.isAdmin && S.orgId ? h('button', { class: 'primary', onclick: () => { S.requests = null; S.plans = null; S.addingClient = true; render(); } }, '+ Add client') : null,
      S.isAdmin && S.orgId ? h('button', { style: 'color:var(--err)', onclick: removeClient }, 'Remove client') : null,
      S.isAdmin ? h('button', { onclick: () => run(loadPlans) }, 'Client plans') : null,
      S.isAdmin ? h('button', { onclick: () => run(openRequests) }, 'Access requests') : null,
      h('button', { onclick: signOut }, 'Sign out')));
}
