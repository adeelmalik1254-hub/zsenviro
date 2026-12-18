// ZSEnviro: Sign-in and registration screens
import { signIn, signUp } from './actions.js';
import { S, h, msgBox, say, sb } from './core.js';
import { render } from './render.js';
import { run } from './run.js';
import { SECTOR, sectorSelect } from './sectors.js';

// ── views
const sendInterest = (row) => run(async () => {
  const { error } = await sb.from('client_interest').insert(row);
  if (error) throw error;
  S.authMode = 'signin'; say('Thank you for registering. We will email you once your access is approved.', 'ok');
});

function viewInterest() {
  const field = (label, props) => { const i = h('input', props); return [i, h('div', { style: 'margin-bottom:10px' }, h('label', {}, label), i)]; };
  const [name, a] = field('Your name', { required: true, maxlength: 100 });
  const [company, b] = field('Company', { required: true, maxlength: 150 });
  const [email, c] = field('Email', { type: 'email', required: true, maxlength: 200 });
  const [phone, d] = field('Phone / WhatsApp (optional)', { type: 'tel', maxlength: 40 });
  const [city, e] = field('City and country', { maxlength: 100 });
  const [note, f] = field('What do you need? (optional)', { maxlength: 1000 });
  const sectorSel = sectorSelect({});
  const sectorBox = h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Sector'), sectorSel);
  const ok = h('input', { type: 'checkbox', required: true, style: 'width:auto' });
  return h('div', { class: 'card center' },
    h('h1', {}, 'ZSEnviro - GHG Inventories for SMEs'),
    h('p', { class: 'muted' }, 'Register your details. We will email you once your access is approved.'),
    msgBox(),
    h('form', { onsubmit: (ev) => { ev.preventDefault(); sendInterest({
      name: name.value.trim(), company: company.value.trim(), email: email.value.trim(),
      phone: phone.value.trim() || null, location: city.value.trim() || null,
      message: ((sectorSel.value ? `[Sector: ${SECTOR(sectorSel.value)[1]}] ` : '') + note.value.trim()).trim() || null }); } },
      a, b, sectorBox, c, d, e, f,
      h('label', { style: 'margin-bottom:12px' }, ok, ' I agree to be contacted using these details.'),
      h('button', { class: 'primary', style: 'width:100%' }, 'Register')),
    h('button', { class: 'link', onclick: () => { S.authMode = 'signin'; say(null); render(); } }, 'Back to sign in'));
}

export function viewAuth() {
  if (S.authMode === 'interest') return viewInterest();
  const email = h('input', { type: 'email', autocomplete: 'email', required: true });
  const pass = h('input', { type: 'password', autocomplete: 'current-password', required: true, minlength: 6 });
  const up = S.authMode === 'signup';
  return h('div', { class: 'card center' },
    h('h1', {}, 'ZSEnviro - GHG Inventories for SMEs'),
    h('p', { class: 'muted' }, 'Scope 1, 2 and 3 emissions for your business.'),
    msgBox(),
    h('form', { onsubmit: (e) => { e.preventDefault(); (up ? signUp : signIn)(email.value.trim(), pass.value); } },
      h('div', { style: 'margin-bottom:10px' }, h('label', {}, 'Email'), email),
      h('div', { style: 'margin-bottom:14px' }, h('label', {}, 'Password'), pass),
      h('button', { class: 'primary', style: 'width:100%' }, up ? 'Create account' : 'Sign in')),
    h('p', { style: 'text-align:center;margin:12px 0 0' },
      h('button', { class: 'link', onclick: () => { S.authMode = up ? 'signin' : 'signup'; say(null); render(); } },
        up ? 'I already have an account' : 'Approved? Create your password'),
      h('button', { class: 'link', onclick: () => { S.authMode = 'interest'; say(null); render(); } }, 'New client? Register')));
}
