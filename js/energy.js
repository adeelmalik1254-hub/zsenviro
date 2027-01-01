// ZSEnviro: Energy in kWh and fuel conversions
import { fmt } from './core.js';
import { factorOf } from './util.js';

// ── Energy in kWh. Fuel conversions use default higher heating values (gross) from US EPA: 40 CFR 98 Table C-1, the same values as the
// EPA GHG Emission Factors Hub (Jan 2025). 1 mmBtu = 293.071 kWh, 1 gal = 3.78541 L, 1 scf = 0.0283168 m3, 1 short ton = 907.185 kg.
// A supplier's own heat value is better where there is one. Wood is on a dry basis. LNG has no value in the table, so it is not converted.
const PER_GALLON = { diesel: 0.138, diesel_distillate_no2: 0.138, distillate_fuel_oil_no_1: 0.139, distillate_fuel_oil_no_4: 0.146, residual_fuel_oil: 0.150, residual_fuel_oil_no_5: 0.140, residual_fuel_oil_no_6: 0.150, residual_fuel_oil_no6: 0.150,
  used_oil: 0.138, kerosene: 0.135, lpg: 0.092, liquefied_petroleum_gases_lpg: 0.092, propane: 0.091, propylene: 0.091, ethane: 0.068, ethylene: 0.058, isobutane: 0.099, isobutylene: 0.103, butane: 0.103, butylene: 0.105,
  naphtha_401_deg_f: 0.125, natural_gasoline: 0.110, other_oil_401_deg_f: 0.139, pentanes_plus: 0.110, petrochemical_feedstocks: 0.125, special_naphtha: 0.125, unfinished_oils: 0.139, heavy_gas_oils: 0.148, lubricants: 0.144,
  petrol: 0.125, petrol_gasoline: 0.125, aviation_gasoline: 0.120, kerosene_type_jet_fuel: 0.135, asphalt_and_road_oil: 0.158, crude_oil: 0.138, ethanol_100: 0.084, biodiesel_100: 0.128, rendered_animal_fat: 0.125, vegetable_oil: 0.120 };
const PER_SCF = { natural_gas: 0.001026, natural_gas_cng: 0.001026, propane_gas: 0.002516, blast_furnace_gas: 0.000092, coke_oven_gas: 0.000599, fuel_gas: 0.001388, landfill_gas: 0.000485, other_biomass_gas_biogas: 0.000655, biogas: 0.000655 };
const PER_SHORT_TON = { anthracite: 25.09, bituminous: 24.93, sub_bituminous: 17.25, lignite: 14.21, coal_anthracite: 25.09, coal_bituminous: 24.93, coal_sub_bituminous: 17.25, coal_lignite: 14.21, coal_coke: 24.80,
  mixed_commercial_sector: 21.39, mixed_industrial_coking: 26.28, mixed_industrial_sector: 22.35, mixed_electric_power_sector: 19.73, petroleum_coke: 30.00, petroleum_coke_solid: 30.00, municipal_solid_waste: 9.95, tires: 28.00, plastics: 38.00,
  wood_and_wood_residuals: 17.48, wood: 17.48, agricultural_byproducts: 8.25, peat: 8.00, solid_byproducts: 10.39 };
const LITRES = { litre: 1, gallon: 3.78541 }, M3 = { m3: 1, scf: 0.0283168 }, KG = { kg: 1, tonne: 1000, short_ton: 907.185 };
const RENEWABLE = /^(biodiesel|ethanol_100|vegetable_oil|rendered_animal_fat|biogas|landfill_gas|other_biomass_gas|wood|agricultural_byproducts|solid_byproducts)/;

// heat content of one entry in kWh, or null when the fuel or unit cannot be converted
export function fuelKwh(type, unit, q) {
  if (unit === 'kWh' || unit === 'kWh_gross') return q;
  const key = type.replace(/_biomass_ch4_n2o_only$|_biomass$|_vehicles_co2$|_uk_blend$|_stationary$/, '');
  const mmBtu = LITRES[unit] && PER_GALLON[key] ? (q * LITRES[unit] / 3.78541) * PER_GALLON[key]
    : M3[unit] && PER_SCF[key] ? (q * M3[unit] / 0.0283168) * PER_SCF[key]
    : KG[unit] && PER_SHORT_TON[key] ? (q * KG[unit] / 907.185) * PER_SHORT_TON[key] : null;
  return mmBtu == null ? null : mmBtu * 293.071;
}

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
    if (/_add_on$/.test(type)) continue; // vehicle CH4 and N2O by distance: the fuel itself is a separate entry
    const name = /^diesel/.test(type) ? 'Diesel' : /^petrol(_gasoline|_uk_blend)?(_vehicles_co2)?$/.test(type) ? 'Petrol' : /^natural_gas(_cng|$)/.test(type) ? 'Natural gas' : type.replace(/_biomass_ch4_n2o_only|_biomass$|_vehicles_co2/, '').replaceAll('_', ' ');
    const kwh = fuelKwh(type, u, q);
    if (kwh == null) { skip(`${name} (${u})`); continue; }
    add(name, kwh);
    if (RENEWABLE.test(type)) biofuel += kwh;
  }
  return { by, total: Object.values(by).reduce((n, v) => n + v, 0), unconverted, skipped: [...skipped], biofuel, renewableElec: Math.min(renewableElec, by.Electricity || 0) };
}

export function energyItem(acts, isMkt) {
  const e = energySummary(acts, isMkt), parts = Object.entries(e.by).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v, 0)}`);
  const note = e.total > 0
    ? `Total ${fmt(e.total, 0)} kWh (${parts.join('; ')}).${e.unconverted ? ` ${e.unconverted} energy entries could not be converted to kWh.` : ''} Fuels use US EPA default heat values (higher heating value); The EU voluntary standard (formerly VSME) asks for energy in MWh.`
    : 'No electricity or fuel entries found for this period.';
  return { label: 'Total energy consumption (kWh) by source', kind: 'auto', ok: e.total > 0 && e.unconverted === 0, note };
}
