# Mutiara Connect

Full-stack CMT322 coursework application for Penang LRT community information and project-related events. The original construction notices, traffic advisories, contractor declarations, authority reviews and community feedback remain. Part B adds event publication, registration, QR e-passes, check-in, committee tasks, logistics and exportable analytics. Records and scenarios are simulated coursework data.

Live coursework site: https://mutiara-connect.corvuspack.com/#entry

## Start locally

Requires Node.js 24.11 or later and npm. No frontend build is required.

```powershell
npm ci
Copy-Item .env.local.example .env
node tools/setup-demo.mjs
npm start
```

Open http://127.0.0.1:8100/index.html. On macOS/Linux, use `cp .env.local.example .env` in place of `Copy-Item`. Run the setup script only once per fresh data directory. It creates local demonstration users with newly generated passwords. Read the generated `data/local-accounts.txt`, `data/admin-account.txt` and `data/event-accounts.txt` on your computer. They are not included in this repository or the source ZIP. Local sample accounts do not reproduce the cloud website's accounts or passwords.

The server persists users, sessions, business records and PDF attachments in `data/mutiara.sqlite`. A static file server or GitHub Pages alone cannot run this backend. To reset a local demonstration, first back up the data directory and use a separate fresh DATA_DIR; do not overwrite the live cloud database.

## Roles and workflows

- Community User: browse approved notices and public events, submit private feedback, register for published events and obtain an e-pass.
- Contractor: manage organization-scoped declarations and schedule changes. Appointed organization representatives and event leads manage event submission, teams and logistics.
- Government Authority: review construction declarations and event publication, handle feedback and export reports.
- Staff / Committee: sign in with an existing account and accept an event invitation. Check-in permissions are assigned for that event.
- System Administrator: review identity proof and approve requested account roles, separate from government publication decisions.

Selecting an entrance never grants a role. The backend enforces account roles, organization ownership and event membership independently of browser navigation. Home is removed from logged-in navigation while the main entry page remains available.

## Services and current limits

- Sessions use an opaque cookie, SQLite persistence, CSRF/Origin checks and an inactivity timeout. Optional authenticator TOTP MFA includes one-use recovery codes.
- PDF uploads require ClamAV with current signatures. Missing or failing antivirus rejects uploads; test doubles are restricted to tests.
- Real email sending is disabled on the current coursework deployment. Mail-free community signup is enabled there. Email verification, emailed password reset and the verified-email prerequisite for a new identity-upgrade application need a configured mail provider. Local SMTP regression tests do not enable real external delivery.
- The Google Maps browser key has been removed from this source upload. The live site's existing key is unchanged. Configure an authorized, origin/API-restricted key in `src/config/app.js` for a separate deployment; the traffic advisory list remains usable without it.
- Customer UAT, physical-device QR camera testing and comprehensive multi-browser testing are not claimed complete.

## Verification

```powershell
npm run check
npm test
npm run test:client
npm run test:server
npm run test:auth
npm run test:identity
npm run test:events
npm run test:deployment
npm run test:review
npm run test:demo-signup
npm run test:smtp
# Requires a real installed scanner and current definitions:
npm run test:scanner
```

The ordinary integration suites create disposable test databases and accounts. Source verification recorded 29 module checks and 201 passing assertions across the non-scanner suites. The standalone scanner suite was not run on the Windows verification host; separate real-engine cloud checks accepted a clean PDF and rejected the EICAR test fixture. These are developer checks, not client UAT or sustained-load evidence.

## Deployment and source delivery

See [deployment notes](docs/DEPLOYMENT.md). Current hosting uses an Alibaba Cloud VM with Node.js, persistent SQLite, local ClamAV and a Cloudflare Tunnel connector. The Dockerfile is an optional alternative and is not the live server's runtime.

`322demo.zip` contains the same sanitized project source in a `322demo/` folder. Database files, installed dependencies, generated account/password files, private environment configuration, MFA keys, tunnel credentials and the Google Maps key are excluded. Reports and presentation drafts are not part of this source delivery. The existing private repository visibility is preserved.
