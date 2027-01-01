# ZSEnviro modules

`index.html` holds the page shell and styles and loads `js/main.js`. Everything else is an ES module (no build step).

| File | What it holds |
|---|---|
| `core.js` | Supabase connection, shared state `S`, DOM helper `h`, `fmt`, `say`, `msgBox` |
| `run.js` | `run(fn)`: run an action, show errors, re-render |
| `render.js` | `render()`: chooses which screen to show |
| `data.js`, `actions.js`, `settings.js` | Loading data, changing data, per-client settings |
| `auth.js`, `header.js`, `org.js` | Sign-in, registration and password reset, header, create organization |
| `plans.js` | Client plans and optional online billing (`BILLING` at the top) |
| `requests.js`, `portfolio.js` | Access requests (admin), portfolio dashboard |
| `inventory.js`, `energy.js`, `sectors.js` | Periods, entries, totals, energy conversions, sectors |
| `regulations.js`, `regulatory.js` | Regulatory data and the checklist screen |
| `import.js`, `report.js`, `report-view.js`, `charts.js` | CSV import, reports, charts |
| `history.js`, `method.js`, `cbam.js`, `targets.js` | Change history, boundary policy, CBAM estimator, targets |
| `verifier.js` | Module 1: invite a verifier (Pro), the read-only verifier screen, evidence pack ZIP |
| `verification.js` | Module 2: verification status record with the signed statement (Standard and up) |
| `regulatory-page.js` | Regulatory readiness section: what applies, VSME, questionnaire, climate narrative, buyer packs, CBAM tools |
| `vsme.js` | EU Voluntary Standard (formerly VSME) report screen, B1 to B11, with exports, Pro and up |
| `vsme-data.js` | Its fields, automatic values and readiness checks (pure logic) |
| `vsme-visuals.js` | Shared dashboard and printable report charts, observations and review actions |
| `questionnaire-v2.js` | Supplier due-diligence questionnaire with file attachments, Pro and up |
| `climate-narrative.js`, `climate-model.js` | Climate disclosure drafts, inventory charts, target calculations and review workflow, Pro and up |
| `buyer-export.js` | Buyer data packs: CDP-style emissions CSV and EcoVadis-style practices CSV, Pro and up |
| `cbam-installations.js`, `cbam-importer.js` | CBAM installation data and importer workings, Pro and up |
| `verifier-extras.js` | Read-only questionnaire and climate narrative sections shown in the verifier screen |
| `util.js` | Small shared selectors and file helpers |

New features: add a new file, import what you need from `core.js`/`data.js`, and call its view from `render.js`.
| `planning-logic.js`, `planning-ui.js` | Calculations and shared controls for the boundary and target tools |
| `boundary-tools.js` | Drafted boundary text and ready policy (free); register, Scope 3 screening, recalculation check (Pro and up) |
| `target-tools.js` | Target path chart (Standard and up); SBTi guide, intensity target, action plan (Pro and up) |
| `planning-card.js` | Puts the boundary and target sections in one card that can be minimised |
| `output-helper.js` | Guided output unit, monthly totals and revenue inputs for intensity |
| `target-guide.js` | Base-year directions, year-by-year limits and how to read results |
| `target-auto.js` | Automatic target from the client's data and the all-periods progress table |
| `output-sources.js` | Fills the yearly output from app data or an uploaded records file |
| `fold.js` | Headings that open and close a section |

### Sustainability report visuals

The VSME screen and downloaded HTML report share charts derived from the selected period. Prior-period comparisons use the most recent earlier period with recorded activities and show common recorded scopes. Check boundaries and coverage before comparing. The export covers the Basic Module. Comprehensive disclosures require separate preparation. Use the report's Print / Save as PDF button for a printable copy.

Run the visual and disclosure checks with `node --experimental-default-type=module --test tests/vsme-visuals.test.mjs`.

### Climate disclosure drafts

Select the client and period, then use Generate / refresh unedited draft sections. Generated text remains a draft until reviewed. Existing shared text can be copied into empty sections for the selected period. Manual edits and reviewed sections are preserved on refresh. Download HTML for printing or TXT for editing. Confirm material risks, governance, scenarios and financial effects with the client. This tool does not establish IFRS S2 or SECP compliance.

Run `node --experimental-default-type=module --test tests/climate-model.test.mjs` for the climate calculation tests.
