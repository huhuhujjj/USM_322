# Mutiara Connect

A CMT322 front-end project for construction notices, traffic advisories and community feedback around the Penang LRT Mutiara Line. The interface uses sky blue, white and yellow. Records and locations are simulated coursework data.

## Run locally

From the project directory:

```sh
python -m http.server 8090 --bind 127.0.0.1
```

Open http://127.0.0.1:8090/index.html. JavaScript modules require HTTP; opening index.html directly will not work.

No dependency installation or build step is needed. package.json declares the module type for Node-based checks.

## Roles

| Role | Features |
|---|---|
| Community User | Browse approved notices, filter by affected date, follow works and submit feedback. Covers residents, businesses, commuters and pedestrians. |
| Contractor | Submit work declarations and schedule changes for the selected organisation. |
| Authority | Review declarations and schedule changes, respond to feedback and view the audit log. |

Roles are selected in the browser. There are no authenticated accounts or server-side access controls. The internal RESIDENT role identifier is retained for compatibility with existing saved records.

## Notices and feedback

Affected on Date includes both the start and end dates. Completed works use actualEnd when recorded, otherwise endDate. Date, keyword, status and Following only filters combine with AND; Reset Filters clears them together. Role visibility applies before filtering.

Feedback records are shared by all demo roles in the current browser. The list includes sample and locally submitted tickets. It is not private to one user and does not synchronize across browsers or devices.

## Appearance

Sky blue navigation and primary actions, white content panels, and yellow notices and pending states. Google Maps retains its original colors.

## Code size

The runtime HTML, CSS and JavaScript total 1397 physical lines, including blank lines and comments. Test tools add 248 lines; package.json and .gitignore add 15, for 1660 lines including tools and configuration. See [the file-by-file count](docs/CODE_SIZE.md) for the counting scope. CSS uses one component rule per line; repeated screen elements share escaped templates in src/ui/view.js.

## Checks

```sh
node tools/check.mjs
node tools/test.mjs
```

The module check excludes main.js because it requires a browser. Functional tests cover date filters, permissions, declarations, feedback, stored-role compatibility and PDF metadata. Browser checks and their limits are recorded in [the test report](docs/TEST_REPORT.md).

## File guide

| Location | Contents |
|---|---|
| index.html | Browser entry point. |
| src/main.js | Application setup and screen updates. |
| src/config/ | Map configuration. |
| src/core/ | Event bus, state store and shared utilities. |
| src/data/ | Sample records and localStorage persistence. |
| src/domain/ | Permissions, validation, workflow and actions. |
| src/ui/ | Shared templates, layout and event handlers. |
| src/modules/ | Community, contractor and authority screens. |
| src/styles/ | Theme, layout and component styles. |
| tools/ | Module checks and functional tests; not loaded by the browser. |
| docs/ | Project introduction, technical notes, test report and line counts. |
| docs/screenshots/ | Current notice-filter and shared-feedback screenshots. |
| package.json | Module type and check commands; no installed dependencies. |
| .gitignore | Keeps local dependencies, environment files and logs out of Git. |

Keep working files under src/, checks under tools/, and supporting material under docs/. Temporary files and previous releases do not belong in the project folder.

## Map configuration

The GitHub copy leaves googleMapsKey empty in src/config/app.js. Add your own browser-restricted Google Maps key locally to load the interactive map. The traffic list works without a key.

## Limits

Records stay in this browser's localStorage. PDF attachments retain names and sizes only; contents are not uploaded, read or stored. Authority report summaries use the entered work details. Google Maps needs a valid API key and network access; the traffic list also works without the map.

See the [project introduction](docs/MUTIARA_PROJECT_INTRO.md) and [technical report](docs/MUTIARA_TECHNICAL_REPORT.md).
