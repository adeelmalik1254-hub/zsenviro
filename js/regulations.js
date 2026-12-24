// ZSEnviro: Regulatory mapping data and its getters/setters (verify dates before relying on it)
import { S } from './core.js';
import { render } from './render.js';
import { sget, ssave } from './settings.js';

// ── Regulatory mapping (status as researched on 15 Dec 2026; verify before relying on it)
export const REGS = {
  csrd: {
    name: 'CSRD value-chain data requests (EU)',
    status: 'Omnibus I (Directive (EU) 2026/470) entered into force on 18 March 2026. CSRD now applies only to companies with more than 1,000 employees and EUR 450m turnover. Suppliers with up to 1,000 employees can decline requests that go beyond the voluntary SME standard (VSME). Member States transpose by 19 March 2027; revised ESRS apply from FY2027.',
    meaning: 'Large EU buyers still ask suppliers for data, but a small supplier can limit the answer to VSME-style information: Scope 1, Scope 2 and energy use, with Scope 3 as optional.',
  },
  cbam: {
    name: 'CBAM (EU importers of cement, iron and steel, aluminium, fertilisers, electricity, hydrogen)',
    status: 'The definitive regime applies from 1 January 2026. EU importers above 50 tonnes of CBAM goods a year must be authorised declarants. Certificates for 2026 imports are bought and surrendered from February 2027, and the first annual declaration is due by 30 September 2027. Actual embedded emissions can be used only if verified by an accredited verifier; otherwise default values apply.',
    meaning: 'The obligation sits with the EU importer, who needs installation-level direct and indirect embedded emissions per tonne of product from the non-EU producer.',
  },
  buyer: {
    name: 'Buyer, brand and lender requests (SBTi, CDP, bank questionnaires)',
    status: 'Voluntary but commercially binding for exporters and suppliers to large brands.',
    meaning: 'Usually asks for Scope 1 and 2 totals, a Scope 3 screening, the method and emission factors used, and data quality.',
  },
  ukcbam: {
    name: 'UK CBAM (UK importers of aluminium, cement, fertiliser, hydrogen, iron and steel)',
    status: 'Starts 1 January 2027 for specified goods only. UK importers register with HMRC if imports exceed GBP 50,000 in 12 months. Verified actual emissions or default values can be used. Indirect emissions are not included before 2029 at the earliest. The first accounting period is calendar 2027, with payment due end of May 2028. Applies to this client only if it exports these goods to the UK.',
    meaning: 'The UK importer will ask the producer for direct embedded emissions per tonne of product, ideally verified.',
  },
  ca253: {
    name: 'California climate disclosure (SB 253) - data requests from US buyers',
    status: 'Applies to US companies with global revenue above USD 1 billion that do business in California; it does not bind foreign suppliers directly. First Scope 1 and 2 reports were due around 10 November 2026. On 9 November 2026 the Ninth Circuit left the Scope 1 and 2 requirement in place but blocked the Scope 3 requirement of SB 253 and all of SB 261 while the litigation continues, so no Scope 3 mandate currently stands behind US buyer requests. Litigation is ongoing; check for updates.',
    meaning: 'Large US brands buying from this client may still request Scope 1 and 2 data. Supplier data for their Scope 3 is voluntary for now, but buyers may keep asking, with documented method and data quality.',
  },
  dpp: {
    name: 'EU Digital Product Passport for textiles (ESPR)',
    status: 'The Commission plans to adopt the ESPR delegated act for textiles in Q4 2027 (indicative; may change). No date yet when passport duties apply to apparel. Likely data: product identification, fibre composition, origin, repair, reuse and recycling information, and the economic operators involved.',
    meaning: 'Not yet an obligation. EU buyers will later need product-level data from suppliers, so factory data kept per product now will help.',
  },
  csddd: {
    name: 'EU supply-chain due diligence (CSDDD)',
    status: 'After Omnibus I, it covers only companies with more than 5,000 employees and EUR 1.5 billion turnover. Member States transpose by 26 July 2028. The duty to adopt climate transition plans was repealed. Information requests to partners with fewer than 5,000 employees must be necessary and proportionate.',
    meaning: 'About human rights and environmental due diligence rather than emissions. Large EU buyers may still send questionnaires to textile and leather suppliers.',
  },
  eudr: {
    name: 'EU Deforestation Regulation (EUDR) - wood, rubber, cattle, soy, palm oil, cocoa, coffee and derived products',
    status: 'Applies from 30 December 2026 to large and medium operators and from 30 June 2027 to micro and small operators. Exception: micro and small operators already covered by the EU Timber Regulation (wood) also start on 30 December 2026. EU buyers must show their products are deforestation-free (land cleared after 31 December 2020), legally produced and traceable to plot geolocation. Scope of derived products such as leather was being revised in 2026, so confirm the final list. Checked 25 Dec 2026; verify before advising.',
    meaning: 'The obligation sits with EU operators and traders, who will pass requests down to suppliers for commodity origin, plot coordinates and legality evidence. This is separate from carbon reporting.',
  },
  issb: {
    name: 'National climate disclosure based on IFRS S2 (ISSB)',
    status: 'As of April 2026, 28 jurisdictions had adopted the ISSB standards on a voluntary or mandatory basis and 12 more planned to. Scope, dates and assurance rules differ by country (usually listed companies first), so check the local regulator for this client.',
    meaning: 'Applies mainly to listed or regulated companies. Others may be asked for the same data by banks, investors or listed customers. IFRS S2 expects Scope 1, 2 and 3 emissions, with climate risks and governance.',
  },
  pksecp: {
    name: 'Pakistan SECP sustainability reporting (IFRS S1 and S2)',
    status: 'SECP is adopting IFRS S1 and S2 in phases for listed companies, based on total assets, turnover and employees: Phase 1 from periods beginning on or after 1 July 2025, Phase 2 from July 2026, and Phase 3 from 2027, when unlisted licensed and public interest companies are also covered. Assurance starts in the second year of reporting. Check the SECP notification for which phase and which companies apply.',
    meaning: 'Applies to listed or regulated companies. Others may be asked for the same data by banks or listed customers. IFRS S2 expects Scope 1, 2 and 3 emissions, with climate risks and governance.',
  },
};

// exposure per sector: [csrd, cbam, buyer] as L = likely, P = possible, N = unlikely
const EXPOSURE = {
  textile_apparel: ['L','N','L'], dyeing_finishing: ['L','N','L'], home_textiles: ['L','N','L'], leather_footwear: ['L','N','L'], garment_accessories: ['L','N','L'],
  food_beverage: ['L','N','L'], packaging_paper_printing: ['L','N','L'], plastics_chemicals: ['L','P','L'], metal_auto_engineering: ['L','L','L'], iron_steel: ['L','L','L'], aluminium: ['L','L','L'], cement_clinker: ['L','L','L'], fertilisers: ['L','L','L'],
  furniture_wood: ['L','N','L'], sports_surgical_light: ['L','N','L'], logistics_freight: ['P','N','P'], hospitality_retail: ['P','N','P'],
  agriculture_agri: ['P','P','P'], construction_real_estate: ['P','P','P'], it_offices: ['P','N','P'], energy_env_services: ['P','N','P'], other: ['P','N','P'],
};

const US_SECTORS = new Set(['textile_apparel','dyeing_finishing','home_textiles','leather_footwear','garment_accessories','sports_surgical_light','furniture_wood','food_beverage']);

const DPP_SECTORS = new Set(['textile_apparel','dyeing_finishing','home_textiles']);

const DD_SECTORS = new Set(['textile_apparel','dyeing_finishing','home_textiles','leather_footwear','garment_accessories','food_beverage','agriculture_agri']);

const EUDR_SECTORS = new Set(['furniture_wood','packaging_paper_printing','leather_footwear','food_beverage','agriculture_agri']);

export const EXTRA_REGS = [['eudr', 'EU Deforestation Regulation'], ['ukcbam', 'UK CBAM'], ['ca253', 'California SB 253 buyer data requests'], ['dpp', 'EU textile product passport'], ['csddd', 'EU supply-chain due diligence'], ['pksecp', 'Pakistan SECP sustainability reporting'], ['issb', 'National climate disclosure (IFRS S2 based)']];

// Rules by the client's own country. Add a country here (data only) and it appears in that client's readiness tab.
const ISSB_COUNTRIES = ['AU','BD','BR','CA','CL','CN','GB','GH','HK','ID','JO','JP','KE','KR','LK','MX','MY','NG','PH','QA','RW','SG','TH','TR','TW','TZ','ZM'];

export const HOME_REGS = Object.fromEntries([['PK', ['pksecp']], ...ISSB_COUNTRIES.map((c) => [c, ['issb']])]);

export const HOME_NOTES = {
  AU: 'Australia: climate reporting based on IFRS S2 (AASB S2) applies from 1 January 2025, phased in by company size.',
  GB: 'United Kingdom: UK SRS S1 and S2 were issued on 25 February 2026 and are voluntary for now. The FCA has proposed making them mandatory for listed companies.',
  SG: 'Singapore: IFRS S2 only, phased in for listed companies over 2025 to 2027.',
};

// where the client sells or exports; stored in the same saved setting as the other client answers (no schema change)
export const MARKETS = [['eu', 'EU'], ['uk', 'United Kingdom'], ['us', 'United States']];

export const mkGet = (id) => { const c = coGet(id); return Array.isArray(c.mk) ? c.mk : (c.v === 'yes' ? ['eu'] : []); };

const mkKnown = (id) => { const c = coGet(id); return Array.isArray(c.mk) ? c.mk.length > 0 : (c.v === 'yes' || c.v === 'no'); };

export const mkSave = (id, mk) => { ssave(id, 'eu_exports', null, { ...coGet(id), mk, v: mk.length ? (mk.includes('eu') ? 'yes' : 'no') : '' }); render(); };

export const LEVEL = { L: 'Likely', P: 'Possible', N: 'Unlikely' };

const euGet = (id) => sget(id, 'eu_exports', null).v || '';

// company size and listing are stored beside the EU-export answer (same saved setting, no new table)
export const coGet = (id) => sget(id, 'eu_exports', null);

export const empGet = (id) => { const n = Number(coGet(id).emp); return n > 0 ? n : 0; };

export const listedGet = (id) => coGet(id).listed || '';

// inventory boundary and base-year policy live in the same saved setting (no schema change)
export const BOUNDARIES = [['', 'Not set'], ['operational', 'Operational control'], ['financial', 'Financial control'], ['equity', 'Equity share']];

export const bndGet = (id) => coGet(id).bnd || '';

export const bndName = (id) => (BOUNDARIES.find((b) => b[0] === bndGet(id)) || [])[1] || '';

export const baseYearGet = (id) => Number(coGet(id).baseYear) || 0;

export const baseSet = (id) => baseYearGet(id) > 0 && Number(coGet(id).thr) > 0;

export const sizeNotes = (id) => {
  const e = empGet(id), out = [];
  if (e > 0 && e <= 1000) out.push(`With ${e.toLocaleString()} employees this client is below the 1,000-employee CSRD line, so it can decline EU buyer requests beyond the voluntary SME standard (VSME).`);
  if (e > 1000) out.push(`With ${e.toLocaleString()} employees this client may be in CSRD scope itself if turnover also exceeds EUR 450m. Confirm turnover.`);
  if (e > 0 && e <= 5000) out.push('Below the 5,000-employee CSDDD line, so buyer due-diligence requests must be necessary and proportionate.');
  if (e > 5000) out.push(`With ${e.toLocaleString()} employees this client may be in CSDDD scope itself if turnover also exceeds EUR 1.5bn. Confirm turnover.`);
  return out;
};

// orgId is passed only where the client's own EU-export answer (saved in this browser) should adjust the sector exposure
export const regLevels = (key, orgId) => {
  const e = EXPOSURE[key]; if (!e) return null;
  const lv = { csrd: e[0], cbam: e[1], buyer: e[2], ukcbam: e[1], ca253: US_SECTORS.has(key) ? 'P' : 'N', dpp: DPP_SECTORS.has(key) ? 'P' : 'N', csddd: DD_SECTORS.has(key) ? 'P' : 'N', pksecp: 'N', issb: 'N', eudr: EUDR_SECTORS.has(key) ? 'P' : 'N' }, mk = orgId ? mkGet(orgId) : [], known = !!orgId && mkKnown(orgId), eu = known ? (mk.includes('eu') ? 'yes' : 'no') : '';
  const co = orgId && S.orgs.find((o) => o.id === orgId); if (co) for (const k of HOME_REGS[co.country_code] || []) lv[k] = listedGet(orgId) === 'yes' ? 'L' : 'P';
  if (known) { lv.ukcbam = mk.includes('uk') ? lv.ukcbam : 'N'; lv.ca253 = mk.includes('us') ? 'P' : 'N'; if (eu === 'no') lv.dpp = 'N'; }
  const emp = orgId ? empGet(orgId) : 0;
  if (emp > 1000 && lv.csrd !== 'N') lv.csrd = 'L';
  if (emp > 5000 && DD_SECTORS.has(key)) lv.csddd = 'L';
  if (eu === 'yes' && (key === 'furniture_wood' || key === 'packaging_paper_printing')) lv.eudr = 'L';
  if (eu === 'no') { lv.cbam = 'N'; lv.eudr = 'N'; if (lv.csrd === 'L') lv.csrd = 'P'; } else if (eu === 'yes' && lv.csrd === 'P') lv.csrd = 'L';
  return lv;
};
