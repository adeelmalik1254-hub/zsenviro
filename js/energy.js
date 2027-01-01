// ZSEnviro: Energy in kWh and fuel conversions
import { fmt } from './core.js';
import { factorOf } from './util.js';

// ── Energy in kWh. Fuel conversions use the US EPA GHG Emission Factors Hub (Jan 2025) heat contents (higher heating value):
// diesel 0.138 mmBtu/gal, motor gasoline 0.125 mmBtu/gal, natural gas 0.001026 mmBtu/scf; 1 mmBtu = 293.071 kWh, 1 gal = 3.78541 L, 1 scf = 0.0283168 m3
const KWH_PER = { diesel_litre: 10.684, petrol_litre: 9.677, gas_m3: 10.619 };

export function energySummary(acts, isMkt) {
  const by = {}, add = (k, v) => { by[k] = (by[k] || 0) + v; };
  let unconverted = 0, biofuel = 0, renewableElec = 0;
  const skipped = new Set();
  const skip = (name) => { unconverted++; skipped.add(name); };
  for (const a of acts) {
    const f = factorOf(a), cat = f?.category ?? '', type = f?.activity_type ?? '', q = +a.quantity || 0, u = a.unit;
    // market-based Scope 2 repeats the same electricity: only note what is covered by a renewable certificate or PPA
    if (isMkt(a)) { if (u === 'kWh' && /renewable_certificate|ppa/.test(type)) renewableElec += q; continue; }
    if (a.scope === 2 && cat === 'purchased_electricity') { if (u === 'kWh') add('Electricity', q); else skip('electricity'); continue; }
    if (a.scope === 2 && cat === 'purchased_heat') { if (u === 'GJ') add('Purchased heat', q * 277.778); else if (u === 'mmBtu') add('Purchased heat', q * 293.071); else skip('purchased heat'); continue; }
    if (a.scope !== 1 || !/combustion/.test(cat)) continue;
    const name = /aviation|natural_gasoline/.test(type) ? type.replaceAll('_', ' ') : /diesel/i.test(type) && !/biodiesel/.test(type) ? 'Diesel' : /petrol|gasoline/i.test(type) ? 'Petrol' : /natural_gas/i.test(type) ? 'Natural gas' : type.replace(/_biomass_ch4_n2o_only|_vehicles_co2/, '').replaceAll('_', ' ');
    const litres = u === 'litre' ? q : u === 'gallon' ? q * 3.78541 : null, m3 = u === 'm3' ? q : u === 'scf' ? q * 0.0283168 : null;
    let kwh = null;
    if (u === 'kWh' || u === 'kWh_gross') kwh = q;
    else if (litres != null && name === 'Diesel') kwh = litres * KWH_PER.diesel_litre;
    else if (litres != null && name === 'Petrol') kwh = litres * KWH_PER.petrol_litre;
    else if (m3 != null && name === 'Natural gas') kwh = m3 * KWH_PER.gas_m3;
    if (kwh == null) { skip(`${name} (${u})`); continue; }
    add(name, kwh);
    if (/biodiesel|biogas|biomass|ethanol|vegetable_oil|animal_fat|landfill_gas/.test(type)) biofuel += kwh;
  }
  return { by, total: Object.values(by).reduce((n, v) => n + v, 0), unconverted, skipped: [...skipped], biofuel, renewableElec: Math.min(renewableElec, by.Electricity || 0) };
}

export function energyItem(acts, isMkt) {
  const e = energySummary(acts, isMkt), parts = Object.entries(e.by).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v, 0)}`);
  const note = e.total > 0
    ? `Total ${fmt(e.total, 0)} kWh (${parts.join('; ')}).${e.unconverted ? ` ${e.unconverted} energy entries could not be converted to kWh.` : ''} Fuels use EPA heat contents (higher heating value); The EU voluntary standard (formerly VSME) asks for energy in MWh.`
    : 'No electricity or fuel entries found for this period.';
  return { label: 'Total energy consumption (kWh) by source', kind: 'auto', ok: e.total > 0 && e.unconverted === 0, note };
}
