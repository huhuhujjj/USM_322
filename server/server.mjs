import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noticeSeed, feedbackSeed } from '../src/data/mutiara.js';
import { createMvpActions } from '../src/domain/mvp-actions.js';
import { createMail } from './mail.mjs';
import { createAuth } from './auth.mjs';
import { createIdentity } from './identity.mjs';
import { createEvents } from './events.mjs';
import { eventCsv,eventPdf } from './event-report.mjs';
import { scanAttachment } from './scanner.mjs';
import { buildAnalyticsPdf } from './report.mjs';
import { visibleNotices, canOpenView } from '../src/domain/access.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dataDir = resolve(process.env.DATA_DIR || resolve(root, 'data'));
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(resolve(dataDir, 'mutiara.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, role TEXT NOT NULL, org TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id));
 CREATE TABLE IF NOT EXISTS subscriptions(user_id TEXT PRIMARY KEY REFERENCES users(id), body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, body BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);`);
const token = () => randomBytes(32).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const idle = Number(process.env.SESSION_MINUTES || 15) * 60000;
const secure = process.env.NODE_ENV === 'production';
if(secure && (!process.env.APP_ORIGIN || new URL(process.env.APP_ORIGIN).origin!==process.env.APP_ORIGIN || !process.env.APP_ORIGIN.startsWith('https://'))) throw Error('APP_ORIGIN must be an exact HTTPS origin in production.');
const cookie = value => `mc_session=${value}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
const mail=createMail(db,dataDir);
const auth=createAuth({db,dataDir,mail,fail});
const identities=createIdentity({db,dataDir,auth,mail,fail});
const events=createEvents({db,dataDir,fail});
const attachmentColumns=new Set(db.prepare('PRAGMA table_info(attachments)').all().map(c=>c.name));
if(!attachmentColumns.has('scan')) db.exec('ALTER TABLE attachments ADD COLUMN scan TEXT');
const putRecord = db.prepare('INSERT OR REPLACE INTO records(kind,id,body) VALUES(?,?,?)');
function seed() {
 for (const [kind, rows] of Object.entries({ notices: noticeSeed, feedbacks: feedbackSeed }))
  for (const row of rows) putRecord.run(kind, row.id, JSON.stringify(row));
}
if (!db.prepare('SELECT 1 FROM records LIMIT 1').get()) seed();
if(process.argv[2]==='--appoint-org-lead'){const u=events.appoint(process.argv[3]);console.log('Organisation representative appointed:',u.username,u.org);db.close();process.exit(0);}

// Provision accounts explicitly; passwords are never included in source or API responses.
if (process.argv[2] === '--create-user') {
 const [username, role, org = ''] = process.argv.slice(3);
 const password = process.env.MC_PASSWORD;
 if (!username || !['RESIDENT','CONTRACTOR','GOV','ADMIN'].includes(role) || !password || password.length < 12 || (role === 'CONTRACTOR' && !['CTR-01','CTR-02'].includes(org))) {
  console.error('Set MC_PASSWORD (12+ characters), then: node server/server.mjs --create-user USER RESIDENT|CONTRACTOR|GOV|ADMIN [CTR-01|CTR-02]'); process.exit(1);
 }
 const salt = token();
 db.prepare('INSERT INTO users(id,username,salt,hash,role,org) VALUES(?,?,?,?,?,?)').run(token(), username, salt, scryptSync(password,salt,64).toString('hex'),role,org);
 console.log('Account created:', username); db.close(); process.exit(0);
}
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function json(res, status, body, headers = {}) { res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store', ...headers}); res.end(JSON.stringify(body)); }
async function body(req, limit = 7 * 1024 * 1024) {
 let length = 0, parts = [];
 for await (const part of req) { length += part.length; if (length > limit) fail(413,'Request too large.'); parts.push(part); }
 try { const parsed=JSON.parse(Buffer.concat(parts).toString()); if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) fail(400,'JSON object required.'); return parsed; } catch { fail(400,'Invalid JSON object.'); }
}
function validate(value, depth = 0) {
 if (depth > 6) fail(400,'Invalid input.');
 if (typeof value === 'string' && value.length > 4000) fail(400,'Text exceeds allowed length.');
 if (value && typeof value === 'object') for (const [key,item] of Object.entries(value)) {
  if (['__proto__','prototype','constructor'].includes(key)) fail(400,'Invalid field.'); validate(item,depth+1);
 }
}
function identity(req) {
 const raw = /(?:^|;\s*)mc_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
 if (!raw) return null;
 const session = db.prepare('SELECT sessions.*, users.role, users.org, users.username FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=?').get(digest(raw));
 if (!session) return null;
 if (session.expires <= Date.now()) { db.prepare('DELETE FROM sessions WHERE id=?').run(session.id); return null; }
 return session;
}
function load(session) {
 const s = { notices:[], feedbacks:[], changeRequests:[], auditLog:[], subscriptions:[], role:session?.role || 'RESIDENT', actorId:session?.org || '', entered:!!session };
 for (const row of db.prepare('SELECT kind,body FROM records ORDER BY rowid ASC').all()) if (Array.isArray(s[row.kind])) s[row.kind].push(JSON.parse(row.body));
 s.subscriptions = JSON.parse(db.prepare('SELECT body FROM subscriptions WHERE user_id=?').get(session?.user_id || '')?.body || '[]');
 return s;
}
function publicState(session, state = load(session)) {
 return { ...state, ...identities.state(session), eventData:events.state(session), notices:visibleNotices(state.role,state.notices,state.actorId),
  feedbacks: session?.role === 'GOV' ? state.feedbacks : state.feedbacks.filter(f => session && f.userId === session.user_id),
  changeRequests:session?.role === 'GOV' ? state.changeRequests : state.changeRequests.filter(c => session?.role === 'CONTRACTOR' && c.requestedBy === session.org),
  auditLog: session?.role === 'GOV' ? state.auditLog : [],
  username:session?.username || '', csrf:session?.csrf || '', account:auth.profile(session), services:{registration:mail.configured||auth.demoSignup,emailDelivery:mail.configured,demoSignup:auth.demoSignup,localTestMail:mail.local} };
}
function save(state, session) {
 db.exec('DELETE FROM records');
 for (const kind of ['notices','feedbacks','changeRequests','auditLog']) for (const row of state[kind]) putRecord.run(kind,row.id,JSON.stringify(row));
 db.prepare('INSERT OR REPLACE INTO subscriptions VALUES(?,?)').run(session.user_id, JSON.stringify(state.subscriptions));
}
const allowed = new Set(['submitFeedback','toggleSubscribe','declareWork','submitForReview','submitChangeRequest','reviewDeclaration','reviewChangeRequest','updateFeedbackStatus']);
function action(session, input) {
 validate(input);
 if (!allowed.has(input.method) || !Array.isArray(input.args)) fail(400,'Unknown action.');
 const arities={submitFeedback:1,toggleSubscribe:1,declareWork:1,submitForReview:1,submitChangeRequest:2,reviewDeclaration:3,reviewChangeRequest:3,updateFeedbackStatus:3};
 if(input.args.length!==arities[input.method]) fail(400,'Invalid arguments.');
 if(!['submitFeedback','declareWork'].includes(input.method) && typeof input.args[0]!=='string') fail(400,'Record identifier required.');
 if(input.method==='submitFeedback') {
  const payload=input.args[0];
  if(!payload || ['type','location','message'].some(key=>typeof payload[key]!=='string')) fail(400,'Feedback fields must be text.');
 }
 if(['reviewDeclaration','reviewChangeRequest','updateFeedbackStatus'].includes(input.method) && typeof input.args[2]!=='string') fail(400,'Invalid response text.');
 if(input.method==='updateFeedbackStatus' && typeof input.args[1]!=='string') fail(400,'Invalid status.');
 const state = load(session);
 const store = { get:()=>state, set:patch=>Object.assign(state,patch), update:fn=>fn(state) };
 const actions = createMvpActions({store,repo:{save:()=>true}});
 if (['reviewDeclaration','reviewChangeRequest'].includes(input.method) && typeof input.args[1] !== 'boolean') fail(400,'Invalid decision.');
 if (['declareWork','submitChangeRequest'].includes(input.method)) {
  const payload = input.args[input.method === 'declareWork' ? 0 : 1];
  if (!payload || typeof payload !== 'object') fail(400,'Invalid submission.');
  for (const key of ['title','area','impact','advice','reason','kind','startDate','endDate','newEnd']) if (payload[key] != null && typeof payload[key] !== 'string') fail(400,'Invalid field type.');
  for (const key of ['startDate','endDate','newEnd']) if (payload[key] != null && (!/^\d{4}-\d{2}-\d{2}$/.test(payload[key]) || !Number.isFinite(Date.parse(payload[key])) || new Date(payload[key]).toISOString().slice(0,10) !== payload[key])) fail(400,'Invalid date.');
  if (payload.pdfReport) {
   const file = db.prepare('SELECT id,name,length(body) AS size,owner_id,scan FROM attachments WHERE id=?').get(payload.pdfReport.id || '');
   if (!file || file.owner_id !== session.user_id) fail(400,'Upload a valid PDF first.');
   const scan=file.scan?JSON.parse(file.scan):null;
   if(scan?.status!=='clean'&&!(process.env.NODE_ENV==='test'&&scan?.status==='clean-test-only'))fail(400,'Upload the PDF again so it can be virus-scanned.');
   payload.pdfReport = { id:file.id, name:file.name, sizeKb:Math.ceil(file.size/1024) };
  }
 }
 if (input.method === 'toggleSubscribe' && !visibleNotices(state.role,state.notices,state.actorId).some(n=>n.id===input.args[0])) fail(404,'Notice not found.');
 if(input.method==='reviewChangeRequest' && input.args[1]===true) {
  const change=state.changeRequests.find(c=>c.id===input.args[0]);
  const notice=state.notices.find(n=>n.id===change?.noticeId);
  if(session.role==='GOV' && change && notice && notice.endDate!==change.previousEnd) fail(409,'Schedule changed after this request. Ask the contractor to submit an updated request.');
 }
 db.exec('BEGIN IMMEDIATE');
 try {
  const result = actions[input.method](...input.args);
  if (result.ok) {
   if (input.method === 'submitFeedback') state.feedbacks.find(f=>f.id===result.item.id).userId=session.user_id;
   if (input.method === 'declareWork') state.notices.find(n=>n.id===result.item.id).pdfReport = input.args[0].pdfReport;
   if (input.method === 'submitChangeRequest') state.changeRequests.find(c=>c.id===result.item.id).pdfReport=input.args[1].pdfReport;
   if (state.auditLog[0]) state.auditLog[0].actor=session.username;
   save(state,session);
  }
  db.exec('COMMIT'); return { ...result, state:publicState(session,state) };
 } catch (error) { db.exec('ROLLBACK'); throw error; }
}
function notifyAction(session,input,result,origin){
 const state=load(session),method=input.method;
 let recipients=[],reference=input.args[0],subject='Mutiara Connect update';
 if(['declareWork','submitChangeRequest','submitFeedback','submitForReview'].includes(method)){
  recipients=db.prepare("SELECT * FROM users WHERE role='GOV'").all();reference=result.item?.id||reference;subject='New submission awaiting review';
 }else if(method==='reviewDeclaration'||method==='reviewChangeRequest'){
  const change=method==='reviewChangeRequest'?state.changeRequests.find(c=>c.id===reference):null;
  const notice=state.notices.find(n=>n.id===(change?.noticeId||reference));
  recipients=db.prepare("SELECT * FROM users WHERE role='CONTRACTOR' AND org=?").all(notice?.ownerId||'');subject='Authority decision recorded';
  if(input.args[1]===true&&notice){for(const row of db.prepare('SELECT * FROM subscriptions').all())if(JSON.parse(row.body).includes(notice.id)){const u=auth.user(row.user_id);if(u)recipients.push(u);}}
 }else if(method==='updateFeedbackStatus'){
  const feedback=state.feedbacks.find(f=>f.id===reference);if(feedback?.userId){const u=auth.user(feedback.userId);if(u)recipients=[u];}subject='Your feedback has an update';
 }
 for(const u of new Map(recipients.map(u=>[u.id,u])).values())if(u.email&&u.email_verified&&u.notifications)mail.queue(u.id,u.email,subject,`An update is available in Mutiara Connect. Reference: ${reference}. Sign in to view its details:\n${origin}/index.html`);
}
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
export const server = http.createServer(async (req,res) => {
 res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('X-Frame-Options','DENY'); res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://maps.googleapis.com https://maps.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https://*.googleapis.com https://*.gstatic.com https://*.google.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.googleapis.com https://*.gstatic.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
 if (secure) res.setHeader('Strict-Transport-Security','max-age=31536000');
 try {
  const url = new URL(req.url,'http://localhost');
  if(req.method==='GET'&&url.pathname==='/healthz'){db.prepare('SELECT 1').get();return json(res,200,{ok:true,service:'Mutiara Connect'});}
  if (secure && req.headers['x-forwarded-proto'] !== 'https') fail(400,'HTTPS required. Configure the trusted reverse proxy.');
  if (url.pathname.startsWith('/api/')) {
   if (secure && req.headers['x-forwarded-proto'] !== 'https') fail(400,'HTTPS required. Configure the trusted reverse proxy.');
   const session = identity(req);
   if(req.method==='GET'&&url.pathname==='/api/dev/mailbox'){
    if(!mail.local || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))fail(404,'Not found.');
    return json(res,200,{mode:'local-test',messages:mail.listLocal()});
   }
   if(req.method==='GET'&&url.pathname==='/api/export.pdf'){
    if(session?.role!=='GOV')fail(403,'Authority access required.');
    const bytes=await buildAnalyticsPdf(load(session));res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="construction-report.pdf"','Cache-Control':'no-store'});return res.end(bytes);
   }
   if (req.method === 'GET' && url.pathname === '/api/state') return json(res,200,publicState(session));
   if(req.method==='GET'&&url.pathname==='/api/events/ticket')return json(res,200,await events.ticket(session,url.searchParams.get('id')));
   if(req.method==='GET'&&url.pathname==='/api/events/ticket.png'){
    const ticket=await events.ticket(session,url.searchParams.get('id'));const bytes=Buffer.from(ticket.qr.split(',')[1],'base64');res.writeHead(200,{'Content-Type':'image/png','Content-Disposition':'attachment; filename="mutiara-event-e-pass.png"','Cache-Control':'no-store'});return res.end(bytes);
   }
   if(req.method==='GET'&&['/api/events/export.csv','/api/events/export.pdf'].includes(url.pathname)){
    const report=events.report(session,url.searchParams.get('eventId')),pdf=url.pathname.endsWith('.pdf');const bytes=pdf?await eventPdf(report):eventCsv(report);
    res.writeHead(200,{'Content-Type':pdf?'application/pdf':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="event-report.${pdf?'pdf':'csv'}"`,'Cache-Control':'no-store'});return res.end(bytes);
   }
   if (req.method === 'POST') {
    const expectedOrigin = process.env.APP_ORIGIN || `http://${req.headers.host}`;
    if (req.headers.origin !== expectedOrigin) fail(403,'Origin rejected.');
    const publicAuth=['register','forgot-password','resend-verification','verify-email','reset-password'];
    const route=url.pathname.slice('/api/'.length);
    if(publicAuth.includes(route))return json(res,200,await auth.publicRoute(route,await body(req,8192),expectedOrigin,req.socket.remoteAddress));
    if (url.pathname === '/api/login' || url.pathname === '/api/mfa/login') {
     const input = await body(req,4096); validate(input);
     let user;
     if(url.pathname==='/api/mfa/login')user=auth.completeChallenge(input);
     else {
      if (typeof input.username !== 'string' || typeof input.password !== 'string') fail(400,'Username and password required.');
      const key=digest(`${req.socket.remoteAddress}:${input.username.toLowerCase()}`), now=Date.now();
      const attempt=db.prepare('SELECT * FROM attempts WHERE key=?').get(key);
      if (attempt && attempt.expires>now && attempt.count>=8) fail(429,'Too many attempts. Try again in 15 minutes.');
      user=db.prepare('SELECT * FROM users WHERE username=?').get(input.username);
      const actual=scryptSync(input.password,user?.salt || 'invalid-account',64);
      if (!user || !timingSafeEqual(actual,Buffer.from(user.hash,'hex'))) {
       db.prepare('INSERT OR REPLACE INTO attempts VALUES(?,?,?)').run(key,attempt?.expires>now ? attempt.count+1 : 1,attempt?.expires>now ? attempt.expires : now+900000);
       fail(401,'Invalid username or password.');
      }
      if (input.portal != null && input.portal !== user.role && !(input.portal==='STAFF'&&['RESIDENT','CONTRACTOR'].includes(user.role))) fail(403,'This account belongs to a different portal. Go back and select the correct role.');
      if(!user.email_verified)fail(403,'Verify your email before signing in. Use Resend verification if needed.');
      db.prepare('DELETE FROM attempts WHERE key=?').run(key);
      if(user.mfa_secret)return json(res,200,{ok:true,mfaRequired:true,challenge:auth.challenge(user)});
     }
     if (session) db.prepare('DELETE FROM sessions WHERE id=?').run(session.id);
     const raw=token(); db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(digest(raw),user.id,token(),Date.now()+idle);
     req.headers.cookie=`mc_session=${raw}`;
     return json(res,200,{ok:true,state:publicState(identity(req))},{'Set-Cookie':cookie(raw)});
    }
    if (!session) fail(401,'Your session ended. Please sign in.');
    if (req.headers['x-csrf-token'] !== session.csrf) fail(403,'Invalid CSRF token.');
    db.prepare('UPDATE sessions SET expires=? WHERE id=?').run(Date.now()+idle,session.id);
    if (url.pathname === '/api/refresh') return json(res,200,{ok:true,state:publicState(session)});
    if (url.pathname === '/api/logout') { db.prepare('DELETE FROM sessions WHERE id=?').run(session.id); return json(res,200,{ok:true,state:publicState(null)},{'Set-Cookie':cookie('')+'; Max-Age=0'}); }
    if(route==='events/action'){const input=await body(req,16384);validate(input);const result=events.handle(session,input);return json(res,200,{...result,state:publicState(session)});}
    if(route.startsWith('identity/')){
     const input=await body(req,route==='identity/proof'?7*1024*1024:8192);let result;
     if(route==='identity/proof')result=await identities.upload(session,input,()=>identity(req));
     else if(route==='identity/submit')result=identities.submit(session,input);
     else if(route==='identity/review')result=identities.review(session,input,expectedOrigin);
     else fail(404,'Identity route not found.');
     return json(res,200,{...result,state:publicState(session)});
    }
    if(route.startsWith('account/')||['mfa/setup','mfa/enable','mfa/disable'].includes(route)){const result=await auth.accountRoute(route,session,await body(req,8192),expectedOrigin);return json(res,200,{...result,state:publicState(session)});}
    if (url.pathname === '/api/action') {const input=await body(req,65536),result=action(session,input);if(result.ok){try{notifyAction(session,input,result,expectedOrigin);}catch{console.error('Notification queue failed after committed action. Check mail_outbox and database storage.');}}return json(res,200,result);}
    if (url.pathname === '/api/upload') {
     if (session.role !== 'CONTRACTOR') fail(403,'Contractor access required.');
     const file=await body(req);
     if (typeof file.name !== 'string' || file.name.length>150 || !/\.pdf$/i.test(file.name) || typeof file.base64 !== 'string') fail(400,'PDF required.');
     const bytes=Buffer.from(file.base64,'base64');
     if (bytes.length>5*1024*1024 || bytes.subarray(0,5).toString()!=='%PDF-') fail(400,'A PDF up to 5 MB is required.');
     const scan=await scanAttachment(bytes,dataDir);
     if(!identity(req))fail(401,'Session expired while scanning. Sign in and upload again.');
     const id=token(); db.prepare('INSERT INTO attachments(id,owner_id,name,body,scan) VALUES(?,?,?,?,?)').run(id,session.user_id,file.name,bytes,JSON.stringify(scan));
     return json(res,201,{id,name:file.name,sizeKb:Math.ceil(bytes.length/1024),scanStatus:scan.status});
    }
   }
   if(req.method==='GET'&&url.pathname.startsWith('/api/identity/files/')){
    const file=identities.file(session,url.pathname.split('/').pop());res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Cache-Control':'no-store'});return res.end(file.body);
   }
   if (req.method === 'GET' && url.pathname.startsWith('/api/files/')) {
    if (!session) fail(401,'Sign in required.');
    const file=db.prepare('SELECT * FROM attachments WHERE id=?').get(url.pathname.split('/').pop());
    if (!file || !(session.role==='GOV' || file.owner_id===session.user_id)) fail(404,'File not found.');
    if(!file.scan){const scan=await scanAttachment(file.body,dataDir);if(!identity(req))fail(401,'Session expired during scanning.');db.prepare('UPDATE attachments SET scan=? WHERE id=?').run(JSON.stringify(scan),file.id);}
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Cache-Control':'no-store'}); return res.end(file.body);
   }
   if (req.method==='GET' && url.pathname==='/api/export.csv') {
    if (session?.role!=='GOV') fail(403,'Authority access required.');
    const rows=load(session).notices;
    const cell=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
    res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="construction-report.csv"','Cache-Control':'no-store'});
    return res.end('\ufeff'+[['ID','Title','Status','Organisation','Start','End'],...rows.map(n=>[n.id,n.title,n.status,n.ownerId,n.startDate,n.endDate])].map(r=>r.map(cell).join(',')).join('\r\n'));
   }
   fail(404,'API route not found.');
  }
  if (req.method!=='GET' && req.method!=='HEAD') fail(405,'Method not allowed.');
  const pathname=decodeURIComponent(url.pathname);
  if (!(pathname==='/' || pathname==='/index.html' || /^\/src\/[\w./-]+\.(js|css)$/.test(pathname)) || pathname.includes('..')) fail(404,'Not found.');
  const file=resolve(root,'.'+(pathname==='/' ? '/index.html':pathname));
  const bytes=readFileSync(file); res.writeHead(200,{'Content-Type':types[extname(file)] || 'application/octet-stream','Cache-Control':'no-cache'}); res.end(req.method==='HEAD' ? undefined : bytes);
 } catch(error) { json(res,error.status || (error.code==='ENOENT' ? 404 : 500),{ok:false,msg:error.status ? error.message : 'Request failed.',errors:[error.status ? error.message : 'Request failed.']}); if (!error.status && error.code!=='ENOENT') console.error(error); }
});
server.requestTimeout=15000;
server.headersTimeout=10000;
server.maxHeadersCount=100;
server.listen(Number(process.env.PORT || 8100),process.env.HOST || '127.0.0.1',()=>console.log(`Mutiara Connect listening on ${JSON.stringify(server.address())}`));
