# Mutiara Connect: Technical Report

## Structure

The application uses native JavaScript modules without a framework or build step. `src/main.js` creates the event bus, state store, repository and actions, then connects them to the screen modules.

`src/ui/` contains the page layout and delegated click, search and form-submit handlers. `src/ui/view.js` supplies escaped templates and shared screen elements. `src/modules/` renders the screens and handles user input. The store in `src/core/store.js` emits state-change events through `src/core/bus.js` so screens can update.

`src/domain/` contains role permissions, validation, work declarations, schedule changes and feedback actions. `src/data/mvp-repository.js` saves state in localStorage under `mutiara-connect.roles.v1`, with initial sample records from `src/data/mutiara.js`.

## Implementation

| Feature | Files and behaviour |
|---|---|
| Role access | `roles.js` defines permissions and the Community User label; the internal RESIDENT identifier is preserved for saved-data compatibility. `access.js` checks navigation, views and record access. Actions also check permissions. All checks run in the browser. |
| Notices | `modules/notices.js` provides keyword, status, affected-date and followed-notice controls. `domain/notices.js` applies combined filters to role-visible records. Dates use an inclusive interval, with actualEnd for completed works when available. |
| Traffic | `traffic.js` loads Google Maps, displays work markers and provides a list of advisories when the map is unavailable. |
| Work declarations | `contractor.js` collects work details and PDF file metadata. `workflow.js` validates declarations and schedule changes. |
| Reviews | `gov.js` displays simulated report summaries, review controls and the audit log. PDF contents are not read or stored. |
| Feedback | `feedback.js` validates entries and status changes; `feedback-mvp.js` provides submission, tracking and authority replies, with an explicit shared demo records notice for all roles. The list is browser-local and has no per-user ownership filter. |

## Limitations

The prototype has no backend, authenticated accounts or shared database. Browser-side role checks demonstrate the intended workflow but cannot enforce access against someone modifying browser state. Records and audit entries belong to the current browser. Locations and construction records are simulated.

## Module check

Run from the project directory:

```sh
node tools/check.mjs
```

The script imports source modules except `main.js` and reports import failures. It does not test browser rendering, map availability or complete user workflows.

Run `node tools/test.mjs` for functional regression checks. The shared date-filter logic is tested at boundary dates, in combination with other filters and after role visibility is applied. See `docs/TEST_REPORT.md` for browser checks and validation scope.
