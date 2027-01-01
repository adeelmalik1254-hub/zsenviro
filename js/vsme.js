// ZSEnviro: EU Voluntary Standard (formerly VSME) report, Basic Module B1 to B11: filled from the app's data, answers saved per period
import { S, fmt, h, sb, today } from './core.js';
import { allActivities } from './data.js';
import { energySummary } from './energy.js';
import { parseCsv } from './import.js';
import { COUNTRIES } from './org.js';
import { upgradeCard } from './plans.js';
import { coGet, empGet, regLevels } from './regulations.js';
import { SECTOR } from './sectors.js';
import { sget, ssave } from './settings.js';
import { canManage, download, esc, factorOf, isMarket, toCsv } from './util.js';
import { sustainabilityVisuals, visualCss } from './vsme-visuals.js';
import { CONFIRM, POLLUTANTS, SECTIONS, emissions, evaluate, mediumOf, pollutionRows, pollutionWarnings, usualMedium, readAnswers, waste } from './vsme-data.js';

const STANDARD = 'EU Voluntary Standard, Commission Delegated Regulation (EU) 2026/1560, Basic Module';
const COLOR = { Ready: 'var(--ok)', Voluntary: 'var(--muted)', Check: 'var(--s3)', Missing: 'var(--err)' };

export function viewVsme() {
  const org = S.orgs.find((o) => o.id === S.orgId), lv = org && regLevels(org.industry, org.id);
  if (!lv || lv.csrd === 'N' || !S.periodId) return null;
  // shown unless the plan flag allow_vsme is explicitly false (administrators always see it)
  if (S.plan && !S.isAdmin && S.plan.limits?.allow_vsme === false) return upgradeCard('The voluntary standard report', 'Pro');
  const orgId = S.orgId, p = S.periods.find((x) => x.id === S.periodId), edit = canManage();
  // answers live in the client's 'questionnaire' setting (key vs, by period), so no database change is needed
  const data = sget(orgId, 'questionnaire', null); data.vs = data.vs || {};
  const saved = (data.vs[p.id] = data.vs[p.id] || {});
  const context = () => ({ c: emissions(S.activities, isMarket), e: energySummary(S.activities, isMarket), w: waste(S.activities, factorOf), hasData: S.activities.length > 0,
    scopes: [1, 2, 3].filter((scope) => S.activities.some((a) => a.scope === scope && !isMarket(a))),
    emp: empGet(orgId), country: COUNTRIES.find(([c]) => c === org.country_code)?.[1] || org.country_code || '', name: org.name || '', sector: org.industry, sites,
    results: sget(orgId, 'limits', p.id).list || [], pollrows: saved.pollrows || [], ans: data.ans || {}, target: Object.keys(sget(orgId, 'reduction_target', null)).length > 0 });
  const store = (f, value) => {
    if (f.shared === 'emp') ssave(orgId, 'eu_exports', null, { ...coGet(orgId), emp: value });
    else { if (value === '') delete saved[f.id]; else saved[f.id] = value; ssave(orgId, 'questionnaire', null, data); }
    refresh();
  };

  // ── screen: inputs are built once and updated in place, so typing is never interrupted
  const analytics = h('div', {}), progress = h('div', { style: 'margin:0 0 8px' }), boxes = {}, rows = {};
  let prev = null, sites = '';
  const input = (f) => {
    const off = !edit || f.locked;
    const el = f.type === 'select' ? h('select', { disabled: off }, h('option', { value: '' }, 'Choose'), f.options.map((o) => h('option', { value: o }, o)))
      : h('input', { type: f.type === 'num' ? 'number' : 'text', step: 'any', maxlength: 1000, disabled: off });
    el.addEventListener(f.type === 'select' ? 'change' : 'input', () => store(f, el.value));
    const note = h('div', { class: 'hint' });
    return { el, note, wrap: h('div', { style: 'margin-bottom:10px' }, h('label', {}, f.label), el, note) };
  };
  const refresh = () => {
    const x = context(), r = evaluate(x, saved);
    for (const s of r.sections) {
      const box = (boxes[s.code] ||= (() => {
        const pill = h('span', { class: 'pill', style: 'margin-left:8px' }), body = h('div', { style: 'padding:8px 2px' });
        // all inputs are made in the standard's order; those that do not apply stay hidden
        for (const f of SECTIONS.find(([code]) => code === s.code)[2]) { rows[f.id] = input(f); rows[f.id].wrap.hidden = true; body.append(rows[f.id].wrap); }
        return { pill, body, el: h('details', { class: 'fold fold-3' }, h('summary', {}, h('span', { class: 'fold-title' }, `${s.code} ${s.title}`), pill), body) };
      })());
      box.pill.textContent = s.status === 'Missing' ? `${s.missing} missing` : s.status === 'Check' ? 'Please check' : s.status;
      box.pill.style.color = box.pill.style.borderColor = COLOR[s.status];
      const shown = new Set(s.fields.map((f) => f.id));
      for (const f of s.fields) {
        const row = rows[f.id];
        row.wrap.hidden = false;
        if (document.activeElement !== row.el) row.el.value = f.value;
        row.note.className = f.warn ? 'hint warn' : 'hint';
        row.note.textContent = f.warn || (f.locked ? 'Calculated automatically.' : f.shared ? 'Shared with the company size answer in the rules checklist.'
          : f.typed && f.auto != null && String(f.auto) !== String(f.value) ? `Your entry. Automatic value: ${f.auto} (clear the box to use it).`
          : !f.typed && f.value !== '' ? `Filled automatically. ${f.hint || 'Change it if needed.'}` : f.hint || (f.optional ? 'Optional.' : !f.required ? 'Voluntary for 10 employees or fewer.' : ''));
      }
      for (const id of Object.keys(rows)) if (box.body.contains(rows[id].wrap) && !shown.has(id)) rows[id].wrap.hidden = true;
    }
    const b4 = boxes.B4.body;
    if (!b4.contains(polBox)) { b4.append(polBox, polWarn, polNote); drawPol(); }
    polBox.hidden = polNote.hidden = polWarn.hidden = r.val('pollution') !== 'Yes';
    polWarn.textContent = pollutionWarnings(pollutionRows(x.results, r.val('wwm3'), x.pollrows), x.pollrows).join(' ');
    const lab = pollutionRows(x.results, r.val('wwm3'), []);
    polNote.className = 'hint';
    polNote.textContent = lab.length ? `From lab results: ${lab.map((l) => `${l.p} ${l.kg} kg`).join(', ')}.` : 'Lab results are taken from "Environmental limits and test results" once you enter the wastewater volume.';
    analytics.innerHTML = sustainabilityVisuals(x, r, prev);
    progress.replaceChildren(h('progress', { max: 11, value: r.ready, style: 'width:100%;accent-color:var(--brand)', 'aria-label': 'Disclosures ready' }));
    extras.replaceChildren(...extraRows(x, r).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', { class: 'n' }, v))));
    return { x, r };
  };

  const extraRows = (x, r) => {
    const turnover = +r.val('turnover');
    return [['Scope 2, market-based (tCO2e)', fmt(x.c.s2m, 3)], ['Scope 3 total (tCO2e)', fmt(x.c.s3, 3)], ...x.c.cats.map(([k, v]) => ['   ' + k, fmt(v, 3)]),
      ...(turnover > 0 ? [['GHG intensity, only if a buyer asks (tCO2e per EUR million)', fmt((x.c.s1 + x.c.s2l) / (turnover / 1e6), 2)]] : [])];
  };
  const extras = h('tbody', {});

  // ── pollutant table inside B4: lab results are worked out, other rows are typed
  const polBox = h('div', {}), polNote = h('div', {}), polWarn = h('div', { class: 'hint warn', role: 'status' });
  const savePol = () => { ssave(orgId, 'questionnaire', null, data); refresh(); };
  const IN_WATER = (name) => usualMedium(name) === 'Water';
  const polRow = (r, i) => {
    r.to = mediumOf(r); // repairs older rows that put a wastewater measure in the air
    const sel = (key, options) => { const el = h('select', { disabled: !edit, 'aria-label': key === 'p' ? 'Pollutant' : 'Released to', onchange: () => { r[key] = el.value; const usual = key === 'p' && usualMedium(r.p); if (usual) { r.to = usual; drawPol(); } savePol(); } }, options.map((o) => h('option', { value: o, selected: o === r[key] }, o || 'Pollutant'))); return h('div', { class: 'grow' }, el); };
    const kg = h('input', { type: 'number', min: '0', step: 'any', placeholder: 'kg per year', 'aria-label': 'kg per year', value: r.kg ?? '', disabled: !edit, oninput: () => { r.kg = kg.value; savePol(); } });
    return h('div', { class: 'row', style: 'margin-bottom:6px' }, sel('p', ['', ...POLLUTANTS]), sel('to', IN_WATER(r.p) ? ['Water', 'Soil'] : ['Air', 'Water', 'Soil']), h('div', { class: 'grow' }, kg),
      edit ? h('button', { onclick: () => { saved.pollrows.splice(i, 1); drawPol(); savePol(); } }, 'Remove') : null);
  };
  const drawPol = () => polBox.replaceChildren(h('label', {}, 'Other pollutants (for example air emissions from stack monitoring)'), ...(saved.pollrows || []).map(polRow),
    edit ? h('button', { onclick: () => { (saved.pollrows ||= []).push({ p: '', to: 'Air', kg: '' }); drawPol(); } }, 'Add pollutant') : h('span'));

  // ── filling the gaps: confirm several "none" statements at once, or send one form to whoever has the facts
  const gapNote = h('p', { class: 'muted', role: 'status', style: 'font-size:13px;margin:6px 0 0' });
  const apply = (values) => {
    const { emp, ...rest } = values;
    if (emp) ssave(orgId, 'eu_exports', null, { ...coGet(orgId), emp });
    Object.assign(saved, rest); ssave(orgId, 'questionnaire', null, data); refresh();
  };
  const ticks = CONFIRM.map(([code, text, values]) => ({ values, box: h('input', { type: 'checkbox', style: 'width:auto;margin-top:2px' }), text: `${code}: ${text}.` }));
  const confirm = () => {
    const chosen = ticks.filter((t) => t.box.checked);
    if (!chosen.length) { gapNote.textContent = 'Tick the statements that are true first.'; return; }
    apply(Object.assign({}, ...chosen.map((t) => t.values))); ticks.forEach((t) => { t.box.checked = false; });
    gapNote.textContent = `${chosen.length} confirmed and saved.`;
  };
  const sendForm = () => {
    const { r } = refresh(), open = new Set(r.sections.flatMap((s) => s.fields).filter((f) => f.value === '' && !f.locked).map((f) => f.id));
    const shown = new Set(r.sections.flatMap((s) => s.fields.map((f) => f.id)));
    const list = SECTIONS.flatMap(([code, title, fields]) => fields.filter((f) => !f.locked && (open.has(f.id) || !shown.has(f.id))).map((f) =>
      [f.id, `${code} ${title}`, f.label, f.options ? f.options.join(' / ') : f.type === 'num' ? 'Number' : 'Text', f.optional ? 'Optional' : f.when ? 'Only if it applies' : 'Needed', '']));
    download(file('questions') + '.csv', toCsv([['Field', 'Disclosure', 'Question', 'How to answer', 'Needed?', 'Answer'], ...list]), 'text/csv');
    gapNote.textContent = `${list.length} open questions downloaded. Fill in the Answer column and upload the file here.`;
  };
  const upload = h('input', { type: 'file', accept: '.csv', style: 'width:auto;font-size:12px', 'aria-label': 'Upload the filled question sheet', onchange: async () => {
    const f = upload.files[0]; if (!f) return;
    const got = readAnswers(parseCsv(await f.text())); upload.value = '';
    if (!got) { gapNote.textContent = 'This is not the question sheet. Download it here and keep its columns.'; return; }
    apply(got.good);
    gapNote.textContent = `${Object.keys(got.good).length} answers saved.${got.bad.length ? ' Not accepted, please correct: ' + got.bad.join('; ') + '.' : ''}`;
  } });
  const gaps = edit ? h('details', { class: 'fold fold-3' }, h('summary', {}, h('span', { class: 'fold-title' }, 'Fill the gaps quickly')), h('div', { style: 'padding:8px 2px' },
    h('p', { style: 'margin:0 0 6px;font-weight:600' }, '1. Tick only what is true'),
    ...ticks.map((t) => h('label', { class: 'agree' }, t.box, h('span', {}, t.text))), h('button', { onclick: confirm }, 'Confirm ticked'),
    h('p', { style: 'margin:14px 0 6px;font-weight:600' }, '2. Send the rest to HR or the site manager'),
    h('div', { class: 'row' }, h('button', { onclick: sendForm }, 'Download question sheet'), h('div', {}, h('label', {}, 'Upload the filled sheet'), upload)), gapNote)) : null;

  // ── exports
  const file = (kind) => `voluntary_standard_${kind}_${(org.name || 'client').replace(/\W+/g, '_')}_${(p.label || '').replace(/\W+/g, '_')}`;
  const table = () => {
    const { x, r } = refresh();
    const rowsOut = [];
    for (const s of r.sections) for (const f of s.fields) rowsOut.push([s.code, s.title, f.label, f.value, f.value === '' ? (f.required ? 'Missing' : 'Not provided') : f.warn ? 'Check: ' + f.warn : f.typed || f.shared ? 'Entered' : f.auto != null ? 'Automatic' : 'Entered']);
    const opt = extraRows(x, r).map(([k, v]) => ['Optional', 'Additional information', k.trim(), v, 'Automatic']);
    const info = [['Reporting entity', org.name], ['Sector', org.industry ? SECTOR(org.industry)[1] : ''], ['Reporting period', `${p.label} (${p.start_date} to ${p.end_date})`], ['GWP set', p.gwp_version || 'AR5'], ['Standard', STANDARD]];
    return { info, rowsOut: [...rowsOut, ...opt], r, x };
  };
  const csv = () => { const t = table(); download(file('data') + '.csv', toCsv([...t.info, [], ['Code', 'Disclosure', 'Datapoint', 'Value', 'Status'], ...t.rowsOut]), 'text/csv'); };
  const report = () => {
    const t = table(), open = t.r.sections.filter((s) => s.status === 'Missing' || s.status === 'Check').map((s) => s.code);
    const groups = [...t.r.sections.map((s) => [s.code, s.title]), ['Optional', 'Additional information']];
    const html = `<!doctype html><meta charset="utf-8"><title>${esc(org.name)} sustainability report ${esc(p.label)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:1050px;margin:32px auto;padding:0 20px;color:#1c2a24;background:#f5f8f6}h1,h2{color:#1f7a55}h2{font-size:16px;margin-top:28px;break-after:avoid}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #dfe4de;padding:6px;vertical-align:top}td:first-child{width:55%}tr{break-inside:avoid}.draft{border:1px solid #b7791f;padding:10px;background:#fff5df}h1{font-size:30px}h2{border-bottom:2px solid #1f7a55;padding-bottom:5px}table{background:white}td:last-child{overflow-wrap:anywhere}.report-meta{color:#52665c}.report-actions{margin:12px 0}@media print{body{margin:0;max-width:none;background:white}.report-actions{display:none}h2{break-after:avoid}}${visualCss}</style>
<div class="report-meta">ZSEnviro · Voluntary sustainability reporting</div><h1>Sustainability report: ${esc(org.name)}</h1>${t.info.slice(1).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join('')}
${open.length ? `<p class="draft"><b>Draft.</b> Still incomplete or to be checked: ${open.join(', ')}.</p>` : ''}
<div class="report-actions"><button type="button" onclick="window.print()">Print / Save as PDF</button></div>
<h2>Executive overview</h2>${sustainabilityVisuals(t.x, t.r, prev)}
<h2>Disclosures</h2>
${groups.map(([code, title]) => `<h2>${esc(code)} ${esc(title)}</h2><table><thead><tr><th>Datapoint</th><th>Value</th><th>Status</th></tr></thead><tbody>${t.rowsOut.filter((x) => x[0] === code).map((x) => `<tr><td>${esc(x[2])}</td><td>${x[3] === '' ? '<i>Not provided</i>' : esc(x[3])}</td><td>${esc(x[4])}</td></tr>`).join('')}</tbody></table>`).join('')}
<h2>Method</h2><p>Emissions follow the GHG Protocol and come from the ZSEnviro inventory. Energy is converted to MWh from the activity entries (fuels use US EPA default higher heating values, 40 CFR 98 Table C-1; wood on a dry basis).${t.x.e.unconverted && saved.energy == null ? ` ${t.x.e.unconverted} energy entries are not included in the energy total.` : ''} Prepared ${esc(today())}. The company is responsible for checking and approving this report.</p>`;
    download(file('report') + '.html', html, 'text/html');
  };

  // copy typed descriptions and choices (not figures) from the latest earlier period that has answers
  const earlier = S.periods.filter((x) => x.id !== p.id && x.end_date < p.start_date).sort((a, b) => b.end_date.localeCompare(a.end_date));
  const source = earlier.find((x) => Object.keys(data.vs[x.id] || {}).length);
  const copy = () => {
    const keep = ['option', 'basis', 'subs', 'legal', 'nace', 'country', 'sites', 'certs', 'practices', 'pollution', 'pollutants', 'bio', 'bioarea', 'waterproc', 'circular'];
    let n = 0;
    for (const k of keep) if (saved[k] == null && data.vs[source.id][k] != null) { saved[k] = data.vs[source.id][k]; n++; }
    if (n) ssave(orgId, 'questionnaire', null, data);
    refresh(); copyNote.textContent = n ? `${n} answers copied. Please check they are still true.` : 'Nothing new to copy.';
  };
  const copyNote = h('span', { class: 'muted', style: 'font-size:13px' });

  refresh();
  sb.from('facilities').select('name,country_code').eq('org_id', orgId).order('name').then(({ data: list }) => {
    if (!list?.length) return;
    sites = list.map((f) => `${f.name} (${f.country_code})`).join('; '); refresh();
  });
  // Compare against the latest earlier period with inventory entries.
  if (earlier.length) (async () => {
    for (const prior of earlier) {
      const { data: acts, error } = await allActivities(prior.id);
      if (error) return;
      if (!acts?.length) continue;
      const c = emissions(acts, isMarket);
      prev = { label: prior.label, s1: c.s1, s2l: c.s2l, s3: c.s3,
        scopes: [1, 2, 3].filter((scope) => acts.some((a) => a.scope === scope && !isMarket(a))) };
      refresh();
      return;
    }
  })().catch(() => {});


  return h('div', { class: 'card' }, h('h2', {}, 'Sustainability report for buyers and banks (EU Voluntary Standard, formerly VSME)'),
    h('p', { class: 'muted', style: 'margin:0 0 10px;font-size:13px' }, 'Your inventory and earlier answers are filled in automatically. Open any part marked "missing" and answer it; answers are saved for this period. Using the standard is voluntary. Check what your buyer asks for.'),
    edit ? null : h('p', { class: 'muted', style: 'font-size:13px' }, 'Only an owner or administrator can change the answers.'),
    h('style', {}, visualCss), h('h3', {}, 'Sustainability overview'), analytics,
    h('p', { class: 'muted' }, 'Disclosure completion'), progress, gaps, ...Object.values(boxes).map((b) => b.el),
    h('details', { class: 'fold fold-3' }, h('summary', {}, h('span', { class: 'fold-title' }, 'Optional extras: market-based Scope 2 and Scope 3')), h('div', { class: 'scroll' }, h('table', {}, extras))),
    h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'primary', onclick: report }, 'Download report'), h('button', { onclick: csv }, 'Download data (CSV)'),
      source && edit ? h('button', { onclick: copy }, `Copy answers from ${source.label}`) : null, copyNote),
    h('p', { class: 'muted', style: 'margin:6px 0 0;font-size:12px' }, 'To make a PDF, open the downloaded report and choose Print, then Save as PDF.'));
}
