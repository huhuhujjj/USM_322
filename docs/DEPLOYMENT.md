# Deployment notes

## Current verified hosting

The coursework site runs on Alibaba Cloud Simple Application Server in Singapore, on Ubuntu 24.04 with a single unprivileged Node.js process, persistent SQLite and local ClamAV. Cloudflare Tunnel runs on the cloud VM and forwards the HTTPS domain to the loopback origin at 127.0.0.1:8100. It does not depend on a Windows computer remaining online.

Public site: https://mutiara-connect.corvuspack.com/#entry

Application code, persistent data and private configuration are stored separately on the server. The application and tunnel use systemd services with automatic restart. Daily backups retain seven snapshots on the same VM; an off-site copy and restore drill remain follow-up work. Server renewal and availability must be monitored.

## Configure another deployment

1. Install the required Node.js runtime, locked npm dependencies, ClamAV and updated virus definitions.
2. Choose a persistent DATA_DIR outside a replaceable code directory. Provision accounts separately. The demonstration seeder refuses production execution.
3. Use `.env.example` as a template. Set NODE_ENV=production, an exact HTTPS APP_ORIGIN, an appropriate origin listener and a stable randomly generated 64-hex MFA_ENCRYPTION_KEY. Never commit the resulting environment file.
4. Place the app behind a trusted HTTPS proxy. With a local tunnel, bind the origin to 127.0.0.1. The app expects the HTTPS indication from that trusted proxy and uses Secure cookies in production.
5. Keep ENABLE_DEV_MAILBOX=0. ENABLE_DEMO_SIGNUP=1 explicitly permits mail-free coursework signup if SMTP is absent; otherwise configure an approved SMTP service for verified-email onboarding and recovery.
6. Preserve the database and its encryption key for recovery, restrict access to backups, and test a restore. Never replace existing production account data with a fresh demonstration database.
7. Verify /healthz, role boundaries, secure cookies, origin/CSRF rejection, uploads, exports and persistence after restart before handover.

The scanner accepts at most two concurrent scans and applies a timeout. Availability and memory must be monitored. The current single-VM architecture provides no failover or horizontal scaling.

## Optional container

The supplied Dockerfile packages the same application. Mount persistent data and supply private environment values at runtime. Configure a real scanner and trusted HTTPS reverse proxy. A successful local production-configuration test alone is not evidence that a public deployment is accessible.

No SSH keys, tunnel tokens, account passwords, SMTP credentials, live database or MFA encryption key are distributed here.
