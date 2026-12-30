// ZSEnviro: application entry point; starts the app
import { S, configured, linkError, openedForReset, say, sb } from './core.js';
import { loadOrgs } from './data.js';
import { render } from './render.js';
import { run } from './run.js';

// ── boot
if (configured) {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  if (S.session && openedForReset) { S.authMode = 'reset'; render(); }
  else if (S.session) await run(loadOrgs);
  else { if (linkError) say('That email link is no longer valid. Request a new one.'); render(); }
  sb.auth.onAuthStateChange((_e, session) => { if (!session && S.session) { S.session = null; render(); } });
} else render();
