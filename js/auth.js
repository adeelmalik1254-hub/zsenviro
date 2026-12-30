// ZSEnviro: Sign-in, registration, password creation and password reset screens
import { resendConfirmation, sendReset, setNewPassword, signIn, signOut, signUp } from './actions.js';
import { S, h, msgBox, say, sb } from './core.js';
import { render } from './render.js';
import { run } from './run.js';
import { SECTOR, sectorSelect } from './sectors.js';

// what the person has typed, kept so an error does not empty the form (passwords are never kept)
const draft = {};

const go = (mode) => { S.authMode = mode; S.unconfirmed = null; say(null); render(); };
const link = (text, mode) => h('button', { type: 'button', class: 'link', onclick: () => go(mode) }, text);

let count = 0;
const star = () => h('span', { class: 'req', 'aria-hidden': 'true' }, ' *');
const requiredNote = () => h('p', { class: 'req-note' }, h('span', { class: 'req' }, '*'), ' Required information');
const wrap = (label, control, ...extra) => {
  control.id = `auth-${++count}`;
  return h('div', { class: 'field' }, h('label', { for: control.id }, label, control.required ? star() : null), control, ...extra);
};
const input = (key, label, props) => {
  const i = h('input', { ...props, name: key });
  if (key) { i.value = draft[key] ?? ''; i.addEventListener('input', () => { draft[key] = i.value; }); }
  return [i, wrap(label, i)];
};

// password box with a Show button and a Caps Lock warning
function password(label, autocomplete, extra = {}) {
  const i = h('input', { type: 'password', autocomplete, required: true, ...extra });
  i.id = `auth-${++count}`;
  const show = h('button', { type: 'button', class: 'peek', 'aria-pressed': 'false' }, 'Show');
  show.addEventListener('click', () => {
    const on = i.type === 'password';
    i.type = on ? 'text' : 'password'; show.textContent = on ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(on));
  });
  const caps = h('div', { class: 'hint warn', hidden: true }, 'Caps Lock is on.');
  const onKey = (e) => { if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); };
  i.addEventListener('keydown', onKey); i.addEventListener('keyup', onKey);
  return [i, h('div', { class: 'field' }, h('label', { for: i.id }, label, i.required ? star() : null), h('div', { class: 'pass' }, i, show), caps)];
}

const strength = (v) => {
  if (!v) return [0, 'Use at least 8 characters.'];
  if (v.length < 8) return [1, `Too short: ${8 - v.length} more needed.`];
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(v)).length;
  const score = (v.length >= 12 ? 1 : 0) + (kinds >= 3 ? 1 : 0);
  return [2 + score, ['Fair. A longer password is safer.', 'Good password.', 'Strong password.'][score]];
};

// new password entered twice, with a strength bar
function newPassword(label) {
  const [pass, a] = password(label, 'new-password', { minlength: 8 });
  const [again, b] = password('Repeat password', 'new-password', { minlength: 8 });
  const bar = h('div', { class: 'meter', 'data-score': '0', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
  const hint = h('div', { class: 'hint', 'aria-live': 'polite' }, strength('')[1]);
  const check = () => again.setCustomValidity(again.value && again.value !== pass.value ? 'The two passwords do not match.' : '');
  pass.addEventListener('input', () => { const [n, t] = strength(pass.value); bar.setAttribute('data-score', n); hint.textContent = t; check(); });
  again.addEventListener('input', check);
  a.append(bar, hint);
  return [pass, [a, b]];
}

// a form whose button shows that work is in progress and cannot be clicked twice
function form(label, action, ...kids) {
  const button = h('button', { class: 'primary wide' }, label);
  return h('form', { onsubmit: (e) => {
    e.preventDefault();
    if (button.disabled) return;
    button.disabled = true; button.textContent = 'Please wait…';
    action();
  } }, requiredNote(), ...kids, button);
}

const emailField = (label = 'Email') => input('email', label, { type: 'email', autocomplete: 'email', required: true, maxlength: 200 });

// ── screens
function signInScreen() {
  const [email, a] = emailField();
  const [pass, b] = password('Password', 'current-password');
  return [
    h('h2', {}, 'Sign in'),
    msgBox(),
    S.unconfirmed ? h('p', {}, h('button', { type: 'button', onclick: () => resendConfirmation(S.unconfirmed) }, 'Send the confirmation email again')) : null,
    form('Sign in', () => signIn(email.value.trim(), pass.value), a, b),
    h('p', { class: 'alt' }, link('Forgot your password?', 'forgot')),
  ];
}

function createScreen() {
  const [email, a] = emailField('Approved email');
  const [pass, fields] = newPassword('Password');
  return [
    h('h2', {}, 'Create your password'),
    h('p', { class: 'muted' }, 'For clients whose access has been approved. Use the email address you registered with.'),
    msgBox(),
    form('Create account', () => signUp(email.value.trim(), pass.value), a, ...fields),
    h('p', { class: 'alt' }, 'Not registered yet? ', link('Request access', 'interest')),
  ];
}

const sendInterest = (row) => run(async () => {
  const { error } = await sb.from('client_interest').insert(row);
  if (error) throw error;
  for (const k of Object.keys(draft)) if (k !== 'email') delete draft[k];
  S.authMode = 'registered';
});

function interestScreen() {
  const [name, a] = input('name', 'Your name', { required: true, maxlength: 100, autocomplete: 'name' });
  const [company, b] = input('company', 'Company', { required: true, maxlength: 150, autocomplete: 'organization' });
  const [email, c] = emailField('Work email');
  const [phone, d] = input('phone', 'Phone / WhatsApp (optional)', { type: 'tel', maxlength: 40, autocomplete: 'tel' });
  const [city, e] = input('city', 'City and country (optional)', { maxlength: 100 });
  const sector = sectorSelect({}, draft.sector);
  sector.addEventListener('change', () => { draft.sector = sector.value; });
  const note = h('textarea', { rows: 3, maxlength: 900 });
  note.value = draft.note ?? '';
  note.addEventListener('input', () => { draft.note = note.value; });
  const agree = h('input', { type: 'checkbox', required: true });
  return [
    h('h2', {}, 'Request access'),
    h('p', { class: 'muted' }, 'Tell us about your business. We email you once your access is approved.'),
    msgBox(),
    form('Send request', () => sendInterest({
      name: name.value.trim(), company: company.value.trim(), email: email.value.trim(),
      phone: phone.value.trim() || null, location: city.value.trim() || null,
      message: ((sector.value ? `[Sector: ${SECTOR(sector.value)[1]}] ` : '') + note.value.trim()).trim().slice(0, 1000) || null }),
      h('div', { class: 'two' }, a, b, c, d, e, wrap('Sector', sector)),
      wrap('What do you need? (optional)', note),
      h('label', { class: 'agree' }, agree, h('span', {}, 'I agree to be contacted using these details.', star()))),
  ];
}

function registeredScreen() {
  return [
    h('h2', {}, 'Request received'),
    h('p', {}, `Thank you. We will email ${draft.email || 'you'} once your access is approved.`),
    h('p', { class: 'muted' }, 'After approval, choose "Create password" and enter the same email address.'),
    h('button', { type: 'button', class: 'primary wide', onclick: () => go('signin') }, 'Back to sign in'),
  ];
}

function forgotScreen() {
  const [email, a] = emailField();
  return [
    h('h2', {}, 'Reset your password'),
    h('p', { class: 'muted' }, 'Enter your account email and we will send you a link to choose a new password.'),
    msgBox(),
    form('Send reset link', () => sendReset(email.value.trim()), a),
    h('p', { class: 'alt' }, link('Back to sign in', 'signin')),
  ];
}

function resetScreen() {
  const [pass, fields] = newPassword('New password');
  return [
    h('h2', {}, 'Choose a new password'),
    h('p', { class: 'muted' }, S.session?.user?.email ?? ''),
    msgBox(),
    form('Save password', () => setNewPassword(pass.value), ...fields),
    h('p', { class: 'alt' }, h('button', { type: 'button', class: 'link', onclick: () => signOut() }, 'Cancel and sign out')),
  ];
}

// direct contact for clients, shown under every screen
const contact = () => h('div', { class: 'contact' },
  h('p', {}, 'Need help? Contact us'),
  h('div', { class: 'contact-buttons' },
    h('a', { class: 'btn', href: 'mailto:adeelmalik1254@gmail.com?subject=ZSEnviro%20enquiry' }, 'Email us'),
    h('a', { class: 'btn', href: 'tel:+923029176494' }, 'Call us')),
  h('p', { class: 'contact-detail' }, 'adeelmalik1254@gmail.com · +92 302 9176494'));

const logo = () => h('img', { class: 'logo', src: 'logo.png', alt: '', width: 48, height: 48 });

const SCREENS = { signin: signInScreen, signup: createScreen, interest: interestScreen, registered: registeredScreen, forgot: forgotScreen, reset: resetScreen };
const TABS = [['signin', 'Sign in'], ['signup', 'Create password'], ['interest', 'Request access']];

export function viewAuth() {
  count = 0;
  const mode = SCREENS[S.authMode] ? S.authMode : 'signin';
  const tabs = TABS.some(([m]) => m === mode)
    ? h('nav', { class: 'tabs', 'aria-label': 'Account' }, TABS.map(([m, t]) =>
      h('button', { type: 'button', 'aria-current': m === mode ? 'page' : false, onclick: () => go(m) }, t)))
    : null;
  return h('div', { class: 'auth' },
    h('section', { class: 'auth-intro' },
      h('div', { class: 'brand' }, logo(), h('h1', {}, 'ZSEnviro')),
      h('p', { class: 'lead' }, 'Greenhouse-gas inventory tool for small and medium businesses. Measure Scope 1, 2 and 3 emissions and keep the records your buyers and verifiers ask for.'),
      h('ul', {},
        h('li', {}, 'Emission entries with supporting evidence files'),
        h('li', {}, 'ISO 14001 environmental records'),
        h('li', {}, 'CBAM, VSME and buyer questionnaire tools'),
        h('li', {}, 'Change history and read-only verifier access')),
      h('p', { class: 'small' }, 'Available features depend on your plan.'),
      h('h3', {}, 'How to get access'),
      h('ol', {},
        h('li', {}, 'Send an access request'),
        h('li', {}, 'We approve your email'),
        h('li', {}, 'Create your password and sign in'))),
    h('section', { class: 'auth-panel card' }, h('div', { class: 'auth-brand brand' }, logo(), 'ZSEnviro'), tabs, ...SCREENS[mode](), contact()));
}
