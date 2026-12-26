// ZSEnviro: US and German facility environmental obligations (questionnaire, screening results, deadlines).
// Needs the ems_* tables. The database decides what applies (ems_assess_facility); this file collects answers and shows results.
import { S, fmt, h, sb, today } from './core.js';
import { COUNTRIES } from './org.js';
import { evidenceList, evidencePaths, loadEvidence, removeFiles } from './ems-evidence.js';

const QUESTIONS = [
  ['Chemicals', [
    ['hazchem_max_lb', 'Largest amount of any one hazardous chemical on site at one time (lb)'],
    ['ehs_max_lb', 'Largest amount of any one extremely hazardous substance on site (lb)'],
    ['fte', 'Full-time equivalent employees'],
    ['tri_covered_sector', 'Is the facility in a TRI-covered industry sector?', 'bool'],
    ['tri_made_or_processed_lb', 'Most of any one TRI chemical manufactured or processed in a year (lb)'],
    ['tri_otherwise_used_lb', 'Most of any one TRI chemical otherwise used in a year (lb)']]],
  ['Hazardous waste (use the highest month)', [
    ['hw_month_kg', 'Hazardous waste generated, not counting acute (kg)'],
    ['acute_hw_month_kg', 'Acute hazardous waste generated (kg)'],
    ['acute_residue_month_kg', 'Spill clean-up residue from acute hazardous waste (kg)']]],
  ['Oil storage and wastewater', [
    ['oil_aboveground_gal', 'Aboveground oil storage, containers of 55 gal or more (US gal)'],
    ['oil_buried_gal', 'Completely buried oil storage (US gal)'],
    ['oil_could_reach_water', 'Could a spill reasonably reach a river, lake, drain to water or shoreline?', 'bool'],
    ['discharges_to_waters', 'Does the facility discharge wastewater directly to surface water?', 'bool']]],
  ['Air emissions', [
    ['direct_tco2e', 'Direct greenhouse gas emissions in the year (tCO2e)'],
    ['pte_pollutant_tpy', 'Potential to emit, highest single air pollutant (tons/year)'],
    ['pte_single_hap_tpy', 'Potential to emit, highest single hazardous air pollutant (tons/year)'],
    ['pte_total_hap_tpy', 'Potential to emit, all hazardous air pollutants together (tons/year)']]],
];
// extra questions, asked only for facilities in that state
const STATE_QUESTIONS = {
  'US-TX': [['Texas', [
    ['class1_month_kg', 'Class 1 industrial nonhazardous waste, highest month (kg)'],
    ['hgb_county', 'Is the site in Brazoria, Chambers, Fort Bend, Galveston, Harris, Liberty, Montgomery or Waller County?', 'bool'],
    ['voc_tpy', 'Actual VOC emissions (tons/year)'],
    ['nox_tpy', 'Actual NOx emissions (tons/year)'],
    ['pte_voc_tpy', 'Potential to emit VOC (tons/year)'],
    ['pte_nox_tpy', 'Potential to emit NOx (tons/year)'],
    ['lead_tpy', 'Lead emissions or potential to emit, whichever is higher (tons/year)'],
    ['industrial_stormwater', 'Does stormwater from a permit-covered industrial activity discharge to surface water?', 'bool'],
    ['msgp_needs_renewal', 'Is there existing TXR050000 coverage that has not been renewed yet?', 'bool']]]],
};
// any country can have a facility; legal screening rules exist only for these
const SCREENED = ['US', 'DE'];
const DE_QUESTIONS = [
  ['Permit and industrial emissions', [
    ['de_permit_installation', 'Does the site have an installation that needs a permit under the BImSchG (listed in Annex 1 of the 4. BImSchV)?', 'bool'],
    ['de_ied_installation', 'Is any installation marked "E" (IED installation) in Annex 1 of the 4. BImSchV?', 'bool'],
    ['de_ied_livestock', 'Is the IED installation for rearing pigs or poultry?', 'bool'],
    ['de_declaration_exempt', 'Is the installation exempt or released from the emission declaration (11. BImSchV)?', 'bool']]],
  ['Reporting schemes', [
    ['de_prtr_over_threshold', 'Is the site over a PRTR reporting threshold (activity, plus releases or waste transfers)?', 'bool'],
    ['de_ets_installation', 'Does the site have an installation in EU emissions trading (ETS 1)?', 'bool']]],
];

// other countries: a checklist of topics to verify against local law, not a legal screening
const GENERAL = [
  ['gen_eia', 'Is this a new site, or are you planning a major expansion?', 'Environmental impact assessment or prior approval'],
  ['gen_air', 'Does the site have boilers, generators, furnaces, stacks or process emissions?', 'Air emission permits, limits and monitoring'],
  ['gen_water', 'Does the site discharge wastewater or use groundwater?', 'Discharge and water abstraction permits, limits and testing'],
  ['gen_hazwaste', 'Does the site produce hazardous waste (oil, solvents, chemicals, batteries, e-waste)?', 'Hazardous waste registration, storage, licensed disposal and records'],
  ['gen_chem', 'Does the site store or use hazardous chemicals or fuel?', 'Chemical and fuel storage licences, safety data sheets and spill plans'],
  ['gen_waste', 'Does the site produce solid waste or packaging waste?', 'Waste disposal and producer responsibility rules'],
  ['gen_noise', 'Could noise or odour affect neighbours?', 'Local noise and nuisance limits'],
  ['gen_ghg', 'Does a law or customer require you to report energy or greenhouse gas emissions?', 'Energy and emissions reporting duties'],
];
const GENERAL_QUESTIONS = [['General environmental topics', GENERAL.map(([k, t]) => [k, t, 'bool'])]];

const LABEL = Object.fromEntries([...GENERAL_QUESTIONS, ...QUESTIONS, ...DE_QUESTIONS, ...Object.values(STATE_QUESTIONS).flat()].flatMap(([, qs]) => qs.map(([k, t]) => [k, t])));
const RESULT = { applies: ['Applies', 0], needs_info: ['Needs information', 1], not_applicable: ['Does not apply', 2] };

// remembers which facility was open, per client
const chosen = new Map();

const ok = ({ data, error }) => { if (error) throw error; return data; };

export function viewEmsFacility() {
  const orgId = S.orgId;
  if (!orgId) return null;
  // the database only lets owners, admins and members of this client write
  const canWrite = ['owner', 'admin', 'member'].includes(S.roles?.get(orgId));
  const body = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  const note = h('p', { role: 'status', style: 'margin:8px 0 0' });
  const tell = (text, bad) => { note.textContent = text; note.style.color = bad ? 'var(--err)' : 'var(--ok)'; };

  // run a button action once, showing any database error next to the form
  const act = (button, fn) => async (e) => {
    e?.preventDefault(); button.disabled = true; tell('');
    try { await fn(); } catch (x) { tell(x.message || String(x), true); }
    button.disabled = false;
  };

  const canDelete = ['owner', 'admin'].includes(S.roles?.get(orgId));
  // a delete the database does not allow removes no rows and raises no error
  const remove = async (from, column, id) => {
    if (!ok(await sb.from(from).delete().eq(column, id).select('id')).length) throw new Error('Nothing was deleted. You may not have permission.');
  };
  const red = (text, fn) => {
    const button = h('button', { style: 'color:var(--err);margin-left:6px', type: 'button' }, text);
    button.addEventListener('click', act(button, fn));
    return button;
  };

  function deleteFacility(f) {
    return red('Delete facility', async () => {
      const typed = window.prompt(`This permanently deletes "${f.name}" with its screening, deadlines and all management records, including approved policies and final reviews. Download the facility report first.\n\nType the facility name to delete it:`);
      if (typed === null) return;
      if (typed.trim() !== f.name.trim()) throw new Error('The name did not match. Nothing was deleted.');
      const paths = await evidencePaths('facility_id', f.id);
      await remove('facilities', 'id', f.id);
      await removeFiles(paths);
      chosen.delete(orgId);
      window.location.reload();
    });
  }

  async function draw() {
    const facilities = ok(await sb.from('facilities').select('id,name,country_code').eq('org_id', orgId).order('name'));
    const profiles = ok(await sb.from('ems_facility_profiles').select('facility_id,region_code,attributes').eq('org_id', orgId));
    if (!facilities.some((f) => f.id === chosen.get(orgId))) chosen.set(orgId, facilities[0]?.id);
    const fid = chosen.get(orgId);
    const out = [];

    if (facilities.length) {
      const pick = h('select', { onchange: (e) => { chosen.set(orgId, e.target.value); tell(''); safeDraw(); } },
        facilities.map((f) => h('option', { value: f.id, selected: f.id === fid }, `${f.name} (${f.country_code})`)));
      out.push(h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { style: 'width:360px;max-width:100%' }, h('label', {}, 'Facility'), pick),
        S.isAdmin ? deleteFacility(facilities.find((f) => f.id === fid)) : null));
    }
    if (canWrite) out.push(addForm(!facilities.length));
    else out.push(h('p', { class: 'muted' }, 'Only an owner, admin or member of this client can add facilities or change answers.'));
    const code = facilities.find((f) => f.id === fid)?.country_code;
    if (fid && !SCREENED.includes(code)) {
      const profile = profiles.find((p) => p.facility_id === fid);
      out.push(questionnaire(fid, code, profile), checklist(profile?.attributes ?? {}));
    } else if (fid) {
      const [rules, obligations, tasks, files] = await Promise.all([
        sb.from('ems_rules').select('id,title,citation,criteria,notes,source_url,verified_on,legal_status').then(ok),
        sb.from('ems_obligations').select('id,rule_id,result,assessed_at').eq('facility_id', fid).then(ok),
        sb.from('ems_tasks').select('id,obligation_id,due_date,status').eq('org_id', orgId).order('due_date').then(ok),
        loadEvidence(fid),
      ]);
      const evidence = { rows: files, orgId, facilityId: fid, column: 'task_id', canWrite, canDelete, tell,
        done: async (text) => { await draw(); tell(text); } };
      const profile = profiles.find((p) => p.facility_id === fid);
      out.push(questionnaire(fid, code, profile), results(rules, obligations, profile?.attributes ?? {}),
        canDelete && obligations.length ? h('p', {}, clearScreening(fid, obligations, tasks)) : null, deadlines(rules, obligations, tasks, evidence));
    } else if (!facilities.length && !canWrite) out.push(h('p', { class: 'muted' }, 'No facility has been added.'));
    body.replaceChildren(...out.filter(Boolean));
  }

  const safeDraw = () => draw().catch((x) => body.replaceChildren(h('p', { class: 'muted' }, 'Could not load facility obligations: ' + (x.message || x))));

  function addForm(open) {
    const name = h('input', { required: true, placeholder: 'e.g. Houston plant' });
    const home = S.orgs.find((o) => o.id === orgId)?.country_code;
    const country = h('select', { required: true }, h('option', { value: '' }, 'Select country…'),
      COUNTRIES.map(([v, t]) => h('option', { value: v, selected: v === home }, t)));
    const state = h('input', { required: true, placeholder: 'TX', maxlength: 2, pattern: '[A-Za-z]{2}', title: 'Two-letter state code' });
    const stateBox = h('div', { style: 'width:90px' }, h('label', {}, 'State'), state);
    // only US facilities have a state
    const showState = () => { const us = country.value === 'US'; stateBox.hidden = !us; state.disabled = !us; };
    country.addEventListener('change', showState);
    showState();
    const button = h('button', { class: 'primary' }, 'Add facility');
    const form = h('form', { class: 'row', style: 'margin-top:8px' },
      h('div', { class: 'grow' }, h('label', {}, 'Facility name'), name),
      h('div', { style: 'width:160px' }, h('label', {}, 'Country'), country), stateBox, button);
    form.addEventListener('submit', act(button, async () => {
      const code = country.value;
      const row = ok(await sb.from('facilities').insert({ org_id: orgId, name: name.value.trim(), country_code: code }).select('id').single());
      const region = code === 'US' ? 'US-' + state.value.trim().toUpperCase() : null;
      ok(await sb.from('ems_facility_profiles').insert({ facility_id: row.id, org_id: orgId, region_code: region }));
      chosen.set(orgId, row.id);
      await draw();
    }));
    return h('details', { open, style: 'margin-bottom:12px' }, h('summary', {}, 'Add a facility'), form);
  }

  function questionnaire(fid, country, profile) {
    const saved = profile?.attributes ?? {};
    const inputs = new Map();
    const field = ([key, text, type]) => {
      const value = saved[key];
      const el = type === 'bool'
        ? h('select', { disabled: !canWrite }, [['', 'Not answered'], ['true', 'Yes'], ['false', 'No']].map(([v, t]) => h('option', { value: v, selected: v === String(value ?? '') }, t)))
        : h('input', { type: 'number', min: '0', step: 'any', value: value ?? '', disabled: !canWrite, placeholder: 'Not answered' });
      inputs.set(key, [el, type]);
      return h('div', { class: 'grow', style: 'flex-basis:280px' }, h('label', {}, text), el);
    };
    const button = h('button', { class: 'primary', disabled: !canWrite }, 'Save and check');
    const form = h('form', {}, (!SCREENED.includes(country) ? GENERAL_QUESTIONS : country === 'DE' ? DE_QUESTIONS : [...QUESTIONS, ...(STATE_QUESTIONS[profile?.region_code] ?? [])]).map(([title, qs]) => h('fieldset', { style: 'border:1px solid var(--line);border-radius:8px;margin:0 0 10px' },
      h('legend', {}, title), h('div', { class: 'row' }, qs.map(field)))), button);
    form.addEventListener('submit', act(button, async () => {
      // an empty answer is left out, so the rule shows "Needs information" rather than assuming zero
      const attributes = { ...saved };
      for (const [key, [el, type]] of inputs) {
        if (el.validity?.badInput) throw new Error('Enter a number for: ' + LABEL[key]);
        if (el.value === '') delete attributes[key];
        else attributes[key] = type === 'bool' ? el.value === 'true' : Number(el.value);
      }
      ok(await sb.from('ems_facility_profiles').upsert({ facility_id: fid, org_id: orgId, region_code: profile?.region_code ?? null, attributes, updated_at: new Date().toISOString() }, { onConflict: 'facility_id' }));
      if (SCREENED.includes(country)) ok(await sb.rpc('ems_assess_facility', { p_facility: fid }));
      await draw();
      tell('Saved and checked.');
    }));
    return h('div', {}, h('p', { class: 'muted', style: 'font-size:13px' }, 'Leave a box empty if you do not know. Enter 0 if the answer is none.'), form);
  }

  function checklist(answers) {
    const rows = GENERAL.filter(([k]) => answers[k] !== false);
    return h('div', {}, h('h3', {}, 'Legal topics to check'),
      h('p', { class: 'muted', style: 'font-size:13px' }, 'This is a general checklist, not a legal screening. Confirm the actual local laws with a qualified person, then record each one under the ISO 14001 records below.'),
      rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Topic', 'Why it is listed'].map((t) => h('th', {}, t)))),
        h('tbody', {}, rows.map(([k, , topic]) => h('tr', {}, h('td', {}, topic), h('td', {}, answers[k] === true ? 'You answered Yes' : 'Not answered yet'))))))
        : h('p', { class: 'muted' }, 'You answered No to every topic. Other local laws may still apply.'));
  }

  function results(rules, obligations, answers) {
    if (!obligations.length) return h('p', { class: 'muted' }, 'Answer the questions and choose "Save and check" to see which rules apply.');
    const byId = new Map(rules.map((r) => [r.id, r]));
    const rows = obligations.map((o) => ({ o, r: byId.get(o.rule_id) })).filter((x) => x.r)
      .sort((a, b) => RESULT[a.o.result][1] - RESULT[b.o.result][1] || a.r.title.localeCompare(b.r.title));
    const missing = (r) => [...(r.criteria.all ?? []), ...(r.criteria.any ?? [])].map((c) => c.attr).filter((k) => answers[k] == null);
    return h('div', {}, h('h3', {}, 'Screening results'), h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Rule', 'Result', 'Notes'].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map(({ o, r }) => h('tr', {},
        h('td', {}, r.title, h('div', { class: 'muted' }, r.citation ?? '')),
        h('td', {}, h('span', { class: 'pill' }, RESULT[o.result][0])),
        h('td', {}, r.notes ?? '',
          o.result === 'needs_info' ? h('div', {}, 'Answer: ' + [...new Set(missing(r))].map((k) => LABEL[k] ?? k).join('; ')) : null,
          h('div', { class: 'muted' }, r.source_url ? h('a', { href: r.source_url, target: '_blank', rel: 'noopener', style: 'color:inherit' }, 'Source') : null,
            r.verified_on ? ` checked ${r.verified_on}` : ' Not yet checked against an official source.'))))))));
  }

  function clearScreening(fid, obligations, tasks) {
    return red('Clear screening results and deadlines', async () => {
      const ids = new Set(obligations.map((o) => o.id));
      const done = tasks.filter((t) => ids.has(t.obligation_id) && t.status === 'done').length;
      const paths = await evidencePaths('task_id', tasks.filter((t) => ids.has(t.obligation_id)).map((t) => t.id));
      const files = paths.length ? ` ${paths.length} file(s) attached to them are deleted too.` : '';
      if (!window.confirm(`Delete this facility's screening results and all its deadlines, including ${done} marked Done?${files} Your answers are kept.`)) return;
      await remove('ems_obligations', 'facility_id', fid);
      await removeFiles(paths);
      await draw(); tell('Screening cleared. Choose "Save and check" to run it again.');
    });
  }

  function deadlines(rules, obligations, tasks, evidence) {
    // only dates for rules that currently apply, plus work already marked done
    const byObligation = new Map(obligations.map((o) => [o.id, o]));
    const titles = new Map(rules.map((r) => [r.id, r.title]));
    const rows = tasks.filter((t) => { const o = byObligation.get(t.obligation_id); return o && (t.status === 'done' || (t.status === 'open' && o.result === 'applies')); });
    if (!rows.length) return null;
    const row = (t) => {
      const button = h('button', { disabled: !canWrite }, t.status === 'done' ? 'Reopen' : 'Mark done');
      button.addEventListener('click', act(button, async () => {
        const done = t.status !== 'done';
        ok(await sb.from('ems_tasks').update({ status: done ? 'done' : 'open', completed_at: done ? new Date().toISOString() : null }).eq('id', t.id));
        await draw();
      }));
      const late = t.status === 'open' && t.due_date < today();
      return h('tr', {}, h('td', { style: late ? 'color:var(--err)' : '' }, t.due_date + (late ? ' (overdue)' : '')),
        h('td', {}, titles.get(byObligation.get(t.obligation_id).rule_id) ?? '', evidenceList({ ...evidence, id: t.id })), h('td', {}, t.status === 'done' ? 'Done' : 'Open'), h('td', {}, button, canDelete ? red('Delete', async () => {
          const paths = await evidencePaths('task_id', t.id);
          const files = paths.length ? ` Its ${paths.length} attached file(s) are deleted too.` : '';
          if (!window.confirm((t.status === 'done' ? 'This deadline is marked Done, so it is evidence that you met it. Delete it anyway?' : 'Delete this deadline? "Save and check" may create it again.') + files)) return;
          await remove('ems_tasks', 'id', t.id);
          await removeFiles(paths);
          await draw(); tell('Deleted.');
        }) : null));
    };
    return h('div', {}, h('h3', {}, `Deadlines (${fmt(rows.filter((t) => t.status === 'open').length, 0)} open)`), h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Due', 'Rule', 'Status', ''].map((t) => h('th', {}, t)))), h('tbody', {}, rows.map(row)))));
  }

  safeDraw();
  return h('div', { class: 'card' }, h('h2', {}, 'Facility environmental obligations'),
    h('p', { class: 'muted', style: 'margin-top:0;font-size:13px' }, 'Facilities can be in any country. Rule-based legal screening covers US federal rules, some Texas rules, and German industrial emissions and reporting rules. Other countries get a general checklist of topics to verify. Have a qualified person confirm the results.'),
    body, note);
}
