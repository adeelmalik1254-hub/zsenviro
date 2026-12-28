// ZSEnviro: Connection to Supabase, the shared state object S, and small DOM/format helpers

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ── 1. Connection details. You can leave these as they are: the page asks for the key on first open
//      and remembers it in this browser. (Never use a service_role / secret key here.)
const saved = (() => { try { return JSON.parse(localStorage.getItem('ghg_connection') || '{}'); } catch { return {}; } })();

export const SUPABASE_URL = saved.url || 'https://uekxowjdwusgjainazjb.supabase.co';

const SUPABASE_ANON_KEY = saved.key || 'sb_publishable_Hmk4D6TAE340-KdriO90MA_6VIobISW';

// refuse secret keys: they bypass all security and must never be placed in a web page
export const isSecretKey = (k) => {
  if (/^sb_secret_/.test(k)) return true;
  try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
};

export const app = document.getElementById('app');

export const configured = !SUPABASE_URL.startsWith('PASTE') && !SUPABASE_ANON_KEY.startsWith('PASTE');

export const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// every word of a heading starts with a capital; words like SMEs or tCO2e are left as they are
export const titleCase = (s) => s.replace(/[^\s()/-]+/g, (w) => (/[A-Z]/.test(w) || w.includes('.') ? w : w[0].toUpperCase() + w.slice(1)));

// tiny DOM helper: builds elements without innerHTML, so user text can never inject markup
export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  const heading = /^h[1-3]$/.test(tag);
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(heading ? titleCase(String(c)) : String(c)));
  return e;
};

export const fmt = (n, d = 2) => Number(n ?? 0).toLocaleString(undefined, { maximumFractionDigits: d });

// today's date where the user is (toISOString gives the UTC date, which is still yesterday in Pakistan until 5 am)
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export const S = {
  session: null, orgs: [], orgId: null, periods: [], periodId: null, factors: [], activities: [], totals: null,
  msg: null, authMode: 'signin',
  form: { scope: 1, category: '', search: '', factorId: '', market: '', quantity: '', date: today(), description: '', quality: '' },
};

export const say = (text, kind = 'error') => { S.msg = text ? { text, kind } : null; };

export const msgBox = () => (S.msg ? h('div', { class: `msg ${S.msg.kind}` }, S.msg.text) : null);
