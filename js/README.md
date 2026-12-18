# ZSEnviro modules

`index.html` holds the page shell and styles and loads `js/main.js`. Everything else is an ES module (no build step).

| File | What it holds |
|---|---|
| `core.js` | Supabase connection, shared state `S`, DOM helper `h`, `fmt`, `say`, `msgBox` |
| `run.js` | `run(fn)`: run an action, show errors, re-render |
| `render.js` | `render()`: chooses which screen to show |
| `data.js`, `actions.js`, `settings.js` | Loading data, changing data, per-client settings |
| `auth.js`, `header.js`, `org.js` | Sign-in/registration, header, create organization |
| `plans.js` | Client plans and optional online billing (`BILLING` at the top) |
| `requests.js`, `portfolio.js` | Access requests (admin), portfolio dashboard |
| `inventory.js`, `energy.js`, `sectors.js` | Periods, entries, totals, energy conversions, sectors |
| `regulations.js`, `regulatory.js` | Regulatory data and the checklist screen |
| `import.js`, `report.js`, `report-view.js`, `charts.js` | CSV import, reports, charts |
| `history.js`, `method.js`, `cbam.js`, `targets.js` | Change history, boundary policy, CBAM estimator, targets |
| `verifier.js` | Module 1: invite a verifier (Pro), the read-only verifier screen, evidence pack ZIP |
| `verification.js` | Module 2: verification status record with the signed statement (Standard and up) |
| `util.js` | Small shared selectors and file helpers |

New features: add a new file, import what you need from `core.js`/`data.js`, and call its view from `render.js`.
