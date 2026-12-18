// ZSEnviro: Energy in kWh and fuel conversions
import { fmt } from './core.js';
import { factorOf } from './util.js';

// ── Energy in kWh. Fuel conversions use the US EPA GHG Emission Factors Hub (Jan 2025) heat contents (higher heating value):
// diesel 0.138 mmBtu/gal, motor gasoline 0.125 mmBtu/gal, natural gas 0.001026 mmBtu/scf; 1 mmBtu = 293.071 kWh, 1 gal = 3.78541 L, 1 scf = 0.0283168 m3
const KWH_PER = { diesel_litre: 10.684, petrol_litre: 9.677, gas_m3: 10.619 };

function energySummary(acts, isMkt) {
  const by = {}, add = (k, v) => { by[k] = (by[k] || 0) + v; };
  let unconverted = 0;
  for (const a of acts) {
    if (isMkt(a)) continue; // market-based Scope 2 repeats the same electricity
    const f = factorOf(a), cat = f?.category ?? '', type = f?.activity_type ?? '', q = +a.quantity || 0, u = a.unit;
    if (a.scope === 2 && cat === 'purchased_electricity') { if (u === 'kWh') add('Electricity', q); else unconverted++; continue; }
    if (a.scope !== 1 || !/combustion/.test(cat)) continue;
    const name = /diesel/i.test(type) ? 'Diesel' : /petrol|gasoline/i.test(type) ? 'Petrol' : /natural_gas/i.test(type) ? 'Natural gas' : type.replaceAll('_', ' ');
    if (u === 'kWh' || u === 'kWh_gross') add(name, q);
    else if (u === 'litre' && name === 'Diesel') add(name, q * KWH_PER.diesel_litre);
    else if (u === 'litre' && name === 'Petrol') add(name, q * KWH_PER.petrol_litre);
    else if (u === 'm3' && name === 'Natural gas') add(name, q * KWH_PER.gas_m3);
    else unconverted++;
  }
  return { by, total: Object.values(by).reduce((n, v) => n + v, 0), unconverted };
}

export function energyItem(acts, isMkt) {
  const e = energySummary(acts, isMkt), parts = Object.entries(e.by).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v, 0)}`);
  const note = e.total > 0
    ? `Total ${fmt(e.total, 0)} kWh (${parts.join('; ')}).${e.unconverted ? ` ${e.unconverted} energy entries could not be converted to kWh.` : ''} Fuels use EPA heat contents (higher heating value); VSME asks for energy by source.`
    : 'No electricity or fuel entries found for this period.';
  return { label: 'Total energy consumption (kWh) by source', kind: 'auto', ok: e.total > 0 && e.unconverted === 0, note };
}
