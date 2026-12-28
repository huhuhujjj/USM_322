import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createEvents} from '../server/events.mjs';
if(process.env.NODE_ENV==='production')throw Error('Demo event setup is disabled in production. Use the explicit representative appointment CLI.');
const directory=resolve(process.env.DATA_DIR||'data');mkdirSync(directory,{recursive:true});
const db=new DatabaseSync(resolve(directory,'mutiara.sqlite'));
if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").get())throw Error('Run tools/setup-demo.mjs before event setup.');
createEvents({db,dataDir:directory,fail(status,message){throw Error(message);}});
function command(args,extra={}){const r=spawnSync(process.execPath,['server/server.mjs',...args],{env:{...process.env,DATA_DIR:directory,...extra},encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);}
// Existing demo users are appointed explicitly; arbitrary contractors get no event management grant.
for(const [name,org] of [['contractor1','CTR-01'],['contractor2','CTR-02']])if(db.prepare('SELECT 1 FROM users WHERE username=? AND role=? AND org=?').get(name,'CONTRACTOR',org)&&!db.prepare('SELECT 1 FROM event_org_leads WHERE org=?').get(org))command(['--appoint-org-lead',name]);
if(!db.prepare('SELECT 1 FROM users WHERE username=?').get('staff1')){const password=randomBytes(18).toString('base64url');command(['--create-user','staff1','RESIDENT'],{MC_PASSWORD:password});writeFileSync(resolve(directory,'event-accounts.txt'),`LOCAL EVENT DEMONSTRATION ACCOUNT - do not publish\nUsername: staff1\nPassword: ${password}\nSign in through Staff / Committee workspace. Main identity remains Community.\n`,{mode:0o600});}
if(process.argv.includes('--sample')){
 const owner=db.prepare("SELECT id FROM users WHERE username='contractor1' AND role='CONTRACTOR'").get(),gov=db.prepare("SELECT id FROM users WHERE username='authority' AND role='GOV'").get(),staff=db.prepare("SELECT id FROM users WHERE username='staff1'").get();
 if(owner&&gov&&!db.prepare("SELECT 1 FROM events WHERE id='demo-public-consultation'").get()){
  const now=Date.now(),date=hours=>new Date(now+hours*3600000).toISOString(),eid='demo-public-consultation';
  db.exec('BEGIN IMMEDIATE');try{
   db.prepare('INSERT INTO events(id,org,lead_id,title,type,description,venue,start_at,end_at,deadline,capacity,status,review_note,reviewer,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(eid,'CTR-01',owner.id,'DEMO — Project public consultation','Public Consultation','A simulated community consultation for the coursework demonstration. Create a fresh event during assessment to demonstrate the real approval workflow.','Demo project community hall',date(24),date(26),date(20),50,'Published','Seeded simulated approval for local demonstration only.','authority',now,now);
   db.prepare('INSERT INTO event_audit VALUES(?,?,?,?,?,?)').run(randomBytes(16).toString('hex'),eid,gov.id,'Seeded simulation','Local sample; not evidence of a real approval',now);
   if(staff)db.prepare('INSERT INTO event_members VALUES(?,?,?,?,?,?,?)').run(eid,staff.id,'Committee',1,'Invited',now+7*86400000,owner.id);
   db.prepare('INSERT INTO event_tasks VALUES(?,?,?,?,?,?)').run(randomBytes(16).toString('hex'),eid,'Prepare the registration desk',null,date(22),'Todo');
   db.prepare('INSERT INTO event_materials VALUES(?,?,?,?,?,?)').run(randomBytes(16).toString('hex'),eid,'Chairs and registration table',30,null,'Needed');db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
 }
}
db.close();console.log('Demo organisation representatives and staff account ready. Private credentials: data/event-accounts.txt.');
