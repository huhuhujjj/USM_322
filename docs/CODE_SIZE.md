# Code size

Runtime source: **1416 physical lines**, including blank lines and comments. This is index.html plus the JavaScript and CSS files under src/. Tests and import checks under tools/ add 248 lines, for 1664 lines with tools included. package.json and .gitignore add 15 configuration lines. The project totals **1679 physical lines** including tests, configuration, blank lines and comments. Documentation, screenshots and the externally loaded map SDK are excluded.

CSS uses one component rule per line. Shared view templates handle repeated headings, status labels, fields, options, PDF badges and messages; inserted values are escaped automatically. Business validation and role checks remain in their existing modules.

| Type | Files | Physical lines |
|---|---:|---:|
| .js | 25 | 1246 |
| .css | 2 | 155 |
| .html | 1 | 15 |
| .mjs | 2 | 248 |

## Files

| File | Lines |
|---|---:|
| index.html | 15 |
| src/config/app.js | 11 |
| src/core/bus.js | 20 |
| src/core/store.js | 20 |
| src/core/utils.js | 19 |
| src/data/mutiara.js | 78 |
| src/data/mvp-repository.js | 65 |
| src/domain/access.js | 30 |
| src/domain/feedback.js | 27 |
| src/domain/mvp-actions.js | 175 |
| src/domain/notices.js | 24 |
| src/domain/roles.js | 36 |
| src/domain/workflow.js | 96 |
| src/main.js | 66 |
| src/modules/contractor.js | 75 |
| src/modules/entry.js | 22 |
| src/modules/feedback-mvp.js | 59 |
| src/modules/gov.js | 54 |
| src/modules/home.js | 27 |
| src/modules/nav.js | 16 |
| src/modules/notices.js | 76 |
| src/modules/rolebar.js | 16 |
| src/modules/traffic.js | 151 |
| src/styles/main.css | 72 |
| src/styles/roles.css | 83 |
| src/ui/dom.js | 28 |
| src/ui/layout.js | 11 |
| src/ui/view.js | 44 |
| tools/check.mjs | 29 |
| tools/test.mjs | 219 |
