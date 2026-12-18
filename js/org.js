// ZSEnviro: Create-organization screen
import { createOrg } from './actions.js';
import { S, h } from './core.js';
import { render } from './render.js';
import { sectorNote, sectorSelect } from './sectors.js';

export const COUNTRIES = `AF:Afghanistan|AL:Albania|DZ:Algeria|AD:Andorra|AO:Angola|AG:Antigua and Barbuda|AR:Argentina|AM:Armenia|AU:Australia|AT:Austria|AZ:Azerbaijan|BS:Bahamas|BH:Bahrain|BD:Bangladesh|BB:Barbados|BY:Belarus|BE:Belgium|BZ:Belize|BJ:Benin|BT:Bhutan|BO:Bolivia|BA:Bosnia and Herzegovina|BW:Botswana|BR:Brazil|BN:Brunei|BG:Bulgaria|BF:Burkina Faso|BI:Burundi|CV:Cabo Verde|KH:Cambodia|CM:Cameroon|CA:Canada|CF:Central African Republic|TD:Chad|CL:Chile|CN:China|CO:Colombia|KM:Comoros|CG:Congo|CD:Congo (Democratic Republic)|CR:Costa Rica|CI:Côte d’Ivoire|HR:Croatia|CU:Cuba|CY:Cyprus|CZ:Czechia|DK:Denmark|DJ:Djibouti|DM:Dominica|DO:Dominican Republic|EC:Ecuador|EG:Egypt|SV:El Salvador|GQ:Equatorial Guinea|ER:Eritrea|EE:Estonia|SZ:Eswatini|ET:Ethiopia|FJ:Fiji|FI:Finland|FR:France|GA:Gabon|GM:Gambia|GE:Georgia|DE:Germany|GH:Ghana|GR:Greece|GD:Grenada|GT:Guatemala|GN:Guinea|GW:Guinea-Bissau|GY:Guyana|HT:Haiti|HN:Honduras|HK:Hong Kong|HU:Hungary|IS:Iceland|IN:India|ID:Indonesia|IR:Iran|IQ:Iraq|IE:Ireland|IL:Israel|IT:Italy|JM:Jamaica|JP:Japan|JO:Jordan|KZ:Kazakhstan|KE:Kenya|KI:Kiribati|KW:Kuwait|KG:Kyrgyzstan|LA:Laos|LV:Latvia|LB:Lebanon|LS:Lesotho|LR:Liberia|LY:Libya|LI:Liechtenstein|LT:Lithuania|LU:Luxembourg|MO:Macao|MG:Madagascar|MW:Malawi|MY:Malaysia|MV:Maldives|ML:Mali|MT:Malta|MH:Marshall Islands|MR:Mauritania|MU:Mauritius|MX:Mexico|FM:Micronesia|MD:Moldova|MC:Monaco|MN:Mongolia|ME:Montenegro|MA:Morocco|MZ:Mozambique|MM:Myanmar|NA:Namibia|NR:Nauru|NP:Nepal|NL:Netherlands|NZ:New Zealand|NI:Nicaragua|NE:Niger|NG:Nigeria|KP:North Korea|MK:North Macedonia|NO:Norway|OM:Oman|PK:Pakistan|PW:Palau|PS:Palestine|PA:Panama|PG:Papua New Guinea|PY:Paraguay|PE:Peru|PH:Philippines|PL:Poland|PT:Portugal|PR:Puerto Rico|QA:Qatar|RO:Romania|RU:Russia|RW:Rwanda|KN:Saint Kitts and Nevis|LC:Saint Lucia|VC:Saint Vincent and the Grenadines|WS:Samoa|SM:San Marino|ST:São Tomé and Príncipe|SA:Saudi Arabia|SN:Senegal|RS:Serbia|SC:Seychelles|SL:Sierra Leone|SG:Singapore|SK:Slovakia|SI:Slovenia|SB:Solomon Islands|SO:Somalia|ZA:South Africa|KR:South Korea|SS:South Sudan|ES:Spain|LK:Sri Lanka|SD:Sudan|SR:Suriname|SE:Sweden|CH:Switzerland|SY:Syria|TW:Taiwan|TJ:Tajikistan|TZ:Tanzania|TH:Thailand|TL:Timor-Leste|TG:Togo|TO:Tonga|TT:Trinidad and Tobago|TN:Tunisia|TR:Türkiye|TM:Turkmenistan|TV:Tuvalu|UG:Uganda|UA:Ukraine|AE:United Arab Emirates|GB:United Kingdom|US:United States|UY:Uruguay|UZ:Uzbekistan|VU:Vanuatu|VA:Vatican City|VE:Venezuela|VN:Vietnam|YE:Yemen|ZM:Zambia|ZW:Zimbabwe`.split('|').map((x) => x.split(':'));

export function viewCreateOrg() {
  const name = h('input', { required: true, placeholder: 'e.g. Acme Textiles Ltd' });
  const country = h('select', {}, h('option', { value: '' }, 'Select country…'),
    COUNTRIES.map(([code, label]) => h('option', { value: code }, `${label} (${code})`)));
  const note = h('div', {});
  const sector = sectorSelect({ onchange: (e) => { note.replaceChildren(sectorNote(e.target.value) || ''); } });
  return h('div', { class: 'card' },
    h('h2', {}, S.addingClient ? 'Add a client company' : 'Create your organization'),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); createOrg(name.value.trim(), country.value.trim().toUpperCase(), sector.value); } },
      h('div', { class: 'grow' }, h('label', {}, 'Company name'), name),
      h('div', { style: 'flex:0 1 260px' }, h('label', {}, 'Country'), country),
      h('div', { style: 'flex:1 1 280px' }, h('label', {}, 'Sector'), sector, note),
      h('button', { class: 'primary' }, S.addingClient ? 'Add client' : 'Create'),
      S.addingClient ? h('button', { type: 'button', onclick: () => { S.addingClient = false; render(); } }, 'Cancel') : null),
    h('details', { style: 'margin-top:12px' },
      h('summary', {}, 'How sectors are prioritised'),
      h('ol', { class: 'muted', style: 'margin:8px 0 0;padding-left:20px' },
        h('li', {}, 'Reuse your existing expertise and factors: stationary combustion, electricity, fuel and refrigerants.'),
        h('li', {}, 'Favour sectors where buyers, banks or regulation drive data requests: CSRD value-chain requests from large EU buyers (capped for suppliers under 1,000 employees) and, for metals and some chemicals, EU CBAM importer requests. These clients pay for reports.'),
        h('li', {}, 'Add sector-specific modules gradually, for example dyeing and wet processing or fabric and spend-based Scope 3 factors for textiles.'))));
}
