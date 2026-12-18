// ZSEnviro: run(fn): runs an action, shows any error, then re-renders
import { say } from './core.js';
import { render } from './render.js';

export async function run(fn) {
  try { say(null); await fn(); } catch (e) { say(e.message || String(e)); }
  render();
}
