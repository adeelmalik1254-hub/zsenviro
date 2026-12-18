// ZSEnviro: Per-client settings stored in Supabase (table client_settings)
import { S, say, sb } from './core.js';
import { render } from './render.js';

// ── Client settings stored in Supabase (table client_settings); cached in memory, saved shortly after typing stops
const sk = (o, k, p) => `${o}|${k}|${p || ''}`;

export async function loadSettings() {
  S.settings = new Map();
  const { data, error } = await sb.from('client_settings').select('id,org_id,period_id,kind,value');
  if (error) { S.settingsErr = error.message; return; }
  S.settingsErr = null;
  for (const r of data) S.settings.set(sk(r.org_id, r.kind, r.period_id), { id: r.id, value: r.value || {} });
}

export function sget(o, k, p) {
  if (!S.settings) S.settings = new Map();
  const key = sk(o, k, p); let e = S.settings.get(key);
  if (!e) { e = { id: null, value: {} }; S.settings.set(key, e); }
  return e.value;
}

export function ssave(o, k, p, v) {
  const key = sk(o, k, p); let e = S.settings.get(key);
  if (!e) { e = { id: null, value: v }; S.settings.set(key, e); }
  e.value = v; clearTimeout(e.t);
  e.t = setTimeout(() => flushSetting(o, k, p), 800);
}

// resolves true when saved; false on failure (and shows the error unless quiet)
function flushSetting(o, k, p, quiet = false) {
  const e = S.settings.get(sk(o, k, p)); if (!e) return Promise.resolve(false);
  e.chain = (e.chain || Promise.resolve()).then(async () => {
    const at = new Date().toISOString();
    if (e.id) {
      const { error } = await sb.from('client_settings').update({ value: e.value, updated_at: at }).eq('id', e.id);
      if (error) throw error;
    } else {
      const { data, error } = await sb.from('client_settings').insert({ org_id: o, period_id: p || null, kind: k, value: e.value, updated_at: at }).select('id').single();
      if (error) throw error;
      e.id = data.id;
    }
    return true;
  }).catch((err) => { if (!quiet) { say('Could not save settings: ' + (err.message || err)); render(); } return false; });
  return e.chain;
}

// one-time move of answers this browser saved before settings lived in the database
export async function importLocal() {
  try {
    const kinds = { euexp: 'eu_exports', cbam: 'cbam', int: 'intensity', tgt: 'reduction_target' };
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const lk = localStorage.key(i), m = lk && lk.match(/^zs_(euexp|cbam|int|tgt)\/([^/]+)(?:\/([^/]+))?$/);
      if (!m) continue;
      const [, t, org, per] = m, perLevel = t === 'cbam' || t === 'int';
      if (!S.orgs.some((x) => x.id === org) || (perLevel && !per)) continue;
      const key = sk(org, kinds[t], perLevel ? per : null);
      if (S.settings.get(key)?.id) continue;
      const raw = localStorage.getItem(lk); if (!raw) continue;
      S.settings.set(key, { id: null, value: t === 'euexp' ? { v: raw } : JSON.parse(raw) });
      if (await flushSetting(org, kinds[t], perLevel ? per : null, true)) localStorage.removeItem(lk); else S.settings.delete(key);
    }
  } catch {}
}
