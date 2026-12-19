// ZSEnviro: application entry point; starts the app
import { S, configured, sb } from './core.js';
import { loadOrgs } from './data.js';
import { render } from './render.js';
import { run } from './run.js';

// ── boot
if (configured) {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  if (S.session) await run(loadOrgs); else render();
  sb.auth.onAuthStateChange((_e, session) => { if (!session && S.session) { S.session = null; render(); } });
} else render();
