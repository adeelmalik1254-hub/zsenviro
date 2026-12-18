// ZSEnviro: SME sectors and typical emission sources
import { h } from './core.js';
import { EXTRA_REGS, LEVEL, regLevels } from './regulations.js';

// ── SME sectors (group, label, priority, buyer/export pressure, typical emission sources)
// Priority: 1 = target first (buyer/export pressure + reuse of existing energy/environment expertise), 2 = next, 3 = entry-level / simple
const SECTORS = [
  ['textile_apparel', 'Textiles & apparel (spinning, weaving, knitting, garments)', 'Textiles & related (core target)', 1, 'Export buyers and brands request supplier data (EU CSRD, SBTi supply chains).', 'Boilers and steam, electricity, diesel generators, purchased fabric/yarn/fibre, transport, wastewater.'],
  ['dyeing_finishing', 'Dyeing, printing & finishing units', 'Textiles & related (core target)', 1, 'Tier-2 suppliers to garment exporters; heavy wet-processing energy.', 'Boiler fuel (gas/coal/biomass), steam, electricity, chemicals, wastewater treatment.'],
  ['home_textiles', 'Home textiles & towels', 'Textiles & related (core target)', 1, 'Export-driven; same buyer data requests as apparel.', 'Process heat, electricity, cotton/yarn purchases, packaging, freight.'],
  ['leather_footwear', 'Leather, tanning & footwear', 'Textiles & related (core target)', 1, 'Brand and retailer supply-chain pressure; tanning process heat.', 'Process heat and steam, electricity, chemicals, wastewater, purchased hides/materials.'],
  ['garment_accessories', 'Garment accessories & trims (buttons, zips, labels, packaging)', 'Textiles & related (core target)', 2, 'Suppliers to garment makers asked for product-level data.', 'Electricity, metals/plastics purchased, packaging, transport.'],

  ['food_beverage', 'Food & beverage processing', 'Other manufacturing', 2, 'Retailer and export buyer requirements.', 'Refrigeration refrigerants, boilers, electricity, packaging, transport.'],
  ['packaging_paper_printing', 'Packaging, paper & printing', 'Other manufacturing', 2, 'Supply brand owners; energy-intensive.', 'Electricity, boilers/dryers, purchased paper/board, solvents, transport.'],
  ['plastics_chemicals', 'Plastics & chemicals', 'Other manufacturing', 2, 'Tier-2/3 suppliers; chemicals regulation and buyer audits.', 'Process energy, electricity, purchased resins/chemicals, process emissions.'],
  ['metal_auto_engineering', 'Metal fabrication, auto parts & engineering', 'Other manufacturing', 2, 'Tier-2/3 suppliers to OEMs; EU importers of CBAM goods (iron, steel, aluminium) need verified embedded-emissions data.', 'Electricity, natural gas, furnaces, purchased metals, transport.'],
  ['furniture_wood', 'Furniture & wood products', 'Other manufacturing', 3, 'Export-oriented; materials-heavy Scope 3.', 'Electricity, boilers/kilns, purchased timber/board, transport.'],
  ['sports_surgical_light', 'Sports goods, surgical instruments & light manufacturing', 'Other manufacturing', 2, 'Export buyers; relevant for Pakistan clusters (Sialkot).', 'Electricity, gas, purchased metals/synthetics, packaging, freight.'],
  ['iron_steel', 'Iron & steel (mills, re-rolling, foundries, castings)', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Electricity (arc furnaces), natural gas, coal/coke, process emissions, purchased scrap/ore/alloys, transport.'],
  ['aluminium', 'Aluminium (smelting, casting, extrusion, products)', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Electricity, natural gas, process emissions (anodes, PFCs), purchased alumina/scrap, transport.'],
  ['cement_clinker', 'Cement & clinker', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Kiln fuel (coal, petcoke, gas), calcination process emissions, electricity, transport.'],
  ['fertilisers', 'Fertilisers (ammonia, nitric acid, urea, mixed)', 'Heavy industry (CBAM goods)', 2, 'EU importers of CBAM goods need verified embedded-emissions data per tonne of product.', 'Natural gas feedstock and fuel, process N2O and CO2, electricity, transport.'],

  ['logistics_freight', 'Logistics, freight & warehousing', 'Services & logistics', 2, 'Customers need transport emissions for their Scope 3.', 'Fleet fuel, warehouse energy, refrigerated transport refrigerants, subcontracted freight.'],
  ['hospitality_retail', 'Hospitality, restaurants & retail', 'Services & logistics', 3, 'Chain and franchise reporting; simple inventory.', 'Electricity, gas, refrigerants, waste, purchased goods.'],
  ['agriculture_agri', 'Agriculture & agri-processing', 'Services & logistics', 3, 'Export and retailer requirements; needs specialised factors.', 'Fertiliser, irrigation energy, diesel, livestock, land use, processing energy.'],
  ['construction_real_estate', 'Construction & real estate', 'Services & logistics', 3, 'Tender and green-building requirements.', 'Equipment fuel, electricity, purchased cement/steel (embodied), transport.'],
  ['it_offices', 'IT, consulting & other offices', 'Services & logistics', 3, 'Entry-level package; low complexity, enterprise client requests.', 'Electricity, business travel, commuting, cloud/IT purchases.'],

  ['energy_env_services', 'Energy & environmental services', 'Existing client base', 1, 'Current client base; reuse existing expertise and factors.', 'Fuel, electricity, fleet, field operations, purchased services.'],
  ['other', 'Other', 'Other', 3, '', ''],
];

export const SECTOR = (k) => SECTORS.find((x) => x[0] === k);

const PRIORITY = { 1: 'High priority', 2: 'Medium priority', 3: 'Entry-level' };

export function sectorSelect(props = {}, current = '') {
  const groups = [...new Set(SECTORS.map((x) => x[2]))];
  return h('select', props, h('option', { value: '' }, 'Select sector…'),
    groups.map((g) => h('optgroup', { label: g },
      SECTORS.filter((x) => x[2] === g).map((x) => h('option', { value: x[0], selected: x[0] === current }, x[1])))));
}

export function sectorNote(key) {
  const x = SECTOR(key);
  if (!x || !x[4]) return null;
  const lv = regLevels(key);
  return h('p', { class: 'muted', style: 'margin:6px 0 0;font-size:13px' },
    h('strong', {}, PRIORITY[x[3]]), ` - ${x[4]} Typical sources: ${x[5]}`,
    lv ? ` Regulation: CSRD value-chain ${LEVEL[lv.csrd].toLowerCase()}, CBAM ${LEVEL[lv.cbam].toLowerCase()}, buyer requests ${LEVEL[lv.buyer].toLowerCase()}.${EXTRA_REGS.filter(([k]) => lv[k] !== 'N').map(([k, n]) => ` ${n} ${LEVEL[lv[k]].toLowerCase()}.`).join('')}` : '');
}
