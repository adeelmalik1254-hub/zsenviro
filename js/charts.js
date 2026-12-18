// ZSEnviro: SVG chart helpers
import { fmt, h } from './core.js';
import { esc } from './util.js';

export function fig(title, svg) { const w = h('div'); w.innerHTML = svg; return h('div', { class: 'fig' }, h('h3', {}, title), w); }

export function svgDonut(items) {
  const total = items.reduce((n, i) => n + i.value, 0);
  if (!total) return '';
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  const arcs = items.map((i) => {
    const len = (i.value / total) * c;
    const a = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${i.color}" stroke-width="26" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`;
    off += len;
    return a;
  }).join('');
  const legend = items.map((i, k) => `<rect x="150" y="${40 + k * 24}" width="12" height="12" rx="2" fill="${i.color}"/><text x="170" y="${50 + k * 24}" font-size="12" fill="#1c2a24">${esc(i.label)}: ${fmt(i.value, 2)} t (${fmt((i.value / total) * 100, 1)}%)</text>`).join('');
  return `<svg viewBox="0 0 420 140" width="100%" role="img">${arcs}<text x="70" y="66" text-anchor="middle" font-size="11" fill="#62706a">Total</text><text x="70" y="84" text-anchor="middle" font-size="15" font-weight="700" fill="#1c2a24">${fmt(total, 2)}</text>${legend}</svg>`;
}

export function svgHBars(rows) {
  const max = Math.max(...rows.map((r) => r[1]), 0) || 1, rowH = 26, L = 190, W = 420;
  const bars = rows.map(([label, v, col], k) => {
    const y = k * rowH + 4, w = Math.max(2, (v / max) * (W - L - 60));
    const t = label.length > 33 ? label.slice(0, 32) + '…' : label;
    return `<text x="0" y="${y + 12}" font-size="11" fill="#1c2a24">${esc(t)}</text><rect x="${L}" y="${y}" width="${w}" height="16" rx="3" fill="${col}"/><text x="${L + w + 6}" y="${y + 12}" font-size="11" fill="#62706a">${fmt(v, 2)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${rows.length * rowH + 8}" width="100%" role="img">${bars}</svg>`;
}

export function svgColumns(rows) {
  const W = 420, H = 160, top = 14, base = 128, max = Math.max(...rows.map((r) => r[1]), 0) || 1;
  const slot = (W - 20) / rows.length, bw = Math.min(36, slot - 6);
  const cols = rows.map(([m, v], i) => {
    const x = 10 + i * slot + (slot - bw) / 2, ht = Math.max(1, (v / max) * (base - top - 12)), y = base - ht;
    return `<rect x="${x}" y="${y}" width="${bw}" height="${ht}" rx="2" fill="#1f7a55"/><text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" font-size="9" fill="#62706a">${fmt(v, 2)}</text><text x="${x + bw / 2}" y="${base + 14}" text-anchor="middle" font-size="9" fill="#62706a">${esc(m.slice(2))}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img"><line x1="10" y1="${base}" x2="${W - 10}" y2="${base}" stroke="#dfe4de"/>${cols}</svg>`;
}
