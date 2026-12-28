import {randomBytes} from 'node:crypto';
import QRCode from 'qrcode';
import {hash,secretBox} from './security.mjs';

export function createEvents({db,dataDir,fail}) {
 const box=secretBox(dataDir),id=()=>randomBytes(16).toString('hex');
 db.exec(`CREATE TABLE IF NOT EXISTS event_org_leads(org TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id));
 CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,org TEXT NOT NULL,lead_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,type TEXT NOT NULL,description TEXT NOT NULL,venue TEXT NOT NULL,start_at TEXT NOT NULL,end_at TEXT NOT NULL,deadline TEXT NOT NULL,capacity INTEGER NOT NULL,status TEXT NOT NULL,review_note TEXT NOT NULL DEFAULT '',reviewer TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL,updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS event_registrations(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id),user_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL,ticket_hash TEXT NOT NULL UNIQUE,ticket_box TEXT NOT NULL,created INTEGER NOT NULL,checked_at INTEGER,checked_by TEXT REFERENCES users(id),UNIQUE(event_id,user_id));
 CREATE TABLE IF NOT EXISTS event_members(event_id TEXT NOT NULL REFERENCES events(id),user_id TEXT NOT NULL REFERENCES users(id),position TEXT NOT NULL,can_checkin INTEGER NOT NULL,status TEXT NOT NULL,expires INTEGER NOT NULL,invited_by TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(event_id,user_id));
 CREATE TABLE IF NOT EXISTS event_tasks(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id),title TEXT NOT NULL,assignee_id TEXT REFERENCES users(id),due TEXT NOT NULL,status TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS event_materials(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id),name TEXT NOT NULL,quantity INTEGER NOT NULL,assignee_id TEXT REFERENCES users(id),status TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS event_messages(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id),user_id TEXT NOT NULL REFERENCES users(id),message TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS event_audit(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id),actor_id TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,detail TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS event_registrations_event ON event_registrations(event_id,status);
 CREATE INDEX IF NOT EXISTS event_messages_owner ON event_messages(user_id,created);`);
 const eventColumns=new Set(db.prepare('PRAGMA table_info(events)').all().map(column=>column.name));
 if(!eventColumns.has('public_cancelled')){
  db.exec('ALTER TABLE events ADD COLUMN public_cancelled INTEGER NOT NULL DEFAULT 0');
  // Preserve previously public cancellations, but never promote a draft through cancellation.
  db.exec(`UPDATE events SET public_cancelled=1 WHERE status='Cancelled' AND
   (SELECT action FROM event_audit a WHERE a.event_id=events.id AND a.action IN
    ('Created','Edited','Submitted','Authority Published','Authority Returned','Seeded simulation')
    ORDER BY a.created DESC,a.rowid DESC LIMIT 1) IN ('Authority Published','Seeded simulation')`);
 }
 const user=uid=>db.prepare('SELECT id,username,role,org FROM users WHERE id=?').get(uid);
 const username=name=>typeof name==='string'?db.prepare('SELECT id,username,role,org FROM users WHERE username=?').get(name.trim()):null;
 function text(v,name,max=200,min=2){if(typeof v!=='string'||v.trim().length<min||v.trim().length>max)fail(400,`${name} must contain ${min}–${max} characters.`);return v.trim();}
 function integer(v,name,max){if(!Number.isInteger(v)||v<1||v>max)fail(400,`${name} must be a whole number from 1 to ${max}.`);return v;}
 function instant(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)fail(400,'Use a valid date and time.');return v;}
 const get=eid=>{if(typeof eid!=='string')fail(400,'Event reference required.');const e=db.prepare('SELECT * FROM events WHERE id=?').get(eid);if(!e)fail(404,'Event not found.');return e;};
 const orgLead=s=>!!s&&s.role==='CONTRACTOR'&&!!db.prepare('SELECT 1 FROM event_org_leads WHERE org=? AND user_id=?').get(s.org,s.user_id);
 const manager=(s,e)=>!!s&&s.role==='CONTRACTOR'&&s.org===e.org&&(s.user_id===e.lead_id||orgLead(s));
 const teamEligible=(s,e)=>!!s&&(['RESIDENT','CONTRACTOR'].includes(s.role))&&(s.role!=='CONTRACTOR'||s.org===e.org);
 const member=(s,e)=>{if(!s)return null;const u=s.role?s:user(s.user_id);if(!teamEligible(u,e))return null;return db.prepare("SELECT * FROM event_members WHERE event_id=? AND user_id=? AND status='Accepted'").get(e.id,s.user_id);};
 const canCheck=(s,e)=>manager(s,e)||!!member(s,e)?.can_checkin;
 const active=e=>e.status==='Published'&&Date.parse(e.end_at)>Date.now();
 function manage(s,e){if(!manager(s,e))fail(403,'Only the assigned event lead or organisation representative can manage this event.');}
 function open(e){if(e.status==='Cancelled'||Date.parse(e.end_at)<=Date.now())fail(409,'This event is cancelled or has ended.');}
 function audit(s,e,action,detail=''){db.prepare('INSERT INTO event_audit VALUES(?,?,?,?,?,?)').run(id(),e.id,s.user_id,action,detail,Date.now());}
 function notify(uid,e,message){db.prepare('INSERT INTO event_messages(id,event_id,user_id,message,created) VALUES(?,?,?,?,?)').run(id(),e.id,uid,message,Date.now());}
 function broadcast(e,message){
  const ids=new Set([e.lead_id,...db.prepare("SELECT user_id FROM event_registrations WHERE event_id=? AND status='Active'").all(e.id).map(r=>r.user_id)]);
  const team=db.prepare("SELECT m.user_id,m.status,m.expires,u.role,u.org FROM event_members m JOIN users u ON u.id=m.user_id WHERE m.event_id=? AND m.status IN ('Accepted','Invited')").all(e.id);
  for(const m of team)if(teamEligible(m,e)&&(m.status==='Accepted'||m.expires>Date.now()))ids.add(m.user_id);
  for(const uid of ids)notify(uid,e,message);
 }
 function assignee(s,e,name){if(!name)return null;const u=username(name);if(!u||!(u.id===e.lead_id||u.id===s.user_id||member({user_id:u.id},e)))fail(400,'Assign an accepted event team member or the event lead.');return u.id;}
 function fields(p){const f={title:text(p.title,'Title',160),type:text(p.type,'Event type',40),description:text(p.description,'Description',2000,10),venue:text(p.venue,'Venue',200),startAt:instant(p.startAt),endAt:instant(p.endAt),deadline:instant(p.deadline),capacity:integer(p.capacity,'Capacity',10000)};
  if(!['Public Consultation','Safety Training','Project Briefing'].includes(f.type))fail(400,'Choose a supported event type.');
  if(Date.parse(f.startAt)<=Date.now()||f.endAt<=f.startAt||f.deadline>f.startAt)fail(400,'Use a future start, an end after the start and a registration deadline no later than the start.');return f;}
 function expose(e){const registrations=db.prepare("SELECT count(*) AS n FROM event_registrations WHERE event_id=? AND status='Active'").get(e.id).n;return {...e,lead_username:user(e.lead_id)?.username||'',displayStatus:e.status==='Published'&&!active(e)?'Completed':e.status,registered:registrations,remaining:Math.max(0,e.capacity-registrations)};}
 function report(s,eid){const e=get(eid);if(!manager(s,e)&&s?.role!=='GOV')fail(403,'Event lead or Authority access required.');
  const regs=db.prepare('SELECT * FROM event_registrations WHERE event_id=?').all(e.id),valid=regs.filter(r=>r.status==='Active'),attended=valid.filter(r=>r.checked_at),tasks=db.prepare('SELECT * FROM event_tasks WHERE event_id=?').all(e.id),materials=db.prepare('SELECT * FROM event_materials WHERE event_id=?').all(e.id);
  return {event:expose(e),totalRegistrations:regs.length,validRegistrations:valid.length,cancelledRegistrations:regs.length-valid.length,checkedIn:attended.length,attendanceRate:valid.length?Math.round(attended.length/valid.length*10000)/100:0,tasks:tasks.length,tasksDone:tasks.filter(t=>t.status==='Done').length,materials:materials.length,materialsReady:materials.filter(m=>m.status==='Ready').length};}
 function state(s){
  const all=db.prepare('SELECT * FROM events ORDER BY start_at,id').all(),managed=all.filter(e=>manager(s,e)||s?.role==='GOV');
  const byId=new Map(all.map(e=>[e.id,e]));
  const memberships=s?db.prepare('SELECT m.*,e.title,e.status AS event_status FROM event_members m JOIN events e ON e.id=m.event_id WHERE m.user_id=?').all(s.user_id).filter(m=>teamEligible(s,byId.get(m.event_id))).map(m=>({...m,status:m.status==='Invited'&&m.expires<=Date.now()?'Expired':m.status})):[];
  const work=all.filter(e=>manager(s,e)||memberships.some(m=>m.event_id===e.id&&['Accepted','Invited'].includes(m.status)));
  const myRegistrations=s?db.prepare('SELECT r.id,r.event_id,r.status,r.created,r.checked_at,e.title,e.start_at,e.end_at,e.venue,e.status AS event_status FROM event_registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=? ORDER BY r.created DESC').all(s.user_id):[];
  const teams=[],tasks=[],materials=[],attendees=[],reports=[],audits=[];
  for(const e of all){const owns=manager(s,e),membership=member(s,e);
   if(owns||s?.role==='GOV')reports.push(report(s,e.id));
   if(owns){teams.push(...db.prepare('SELECT m.*,u.username FROM event_members m JOIN users u ON u.id=m.user_id WHERE m.event_id=?').all(e.id));audits.push(...db.prepare('SELECT a.*,u.username FROM event_audit a JOIN users u ON u.id=a.actor_id WHERE event_id=? ORDER BY created DESC LIMIT 30').all(e.id));}
   if(owns||membership){tasks.push(...db.prepare('SELECT t.*,u.username AS assignee FROM event_tasks t LEFT JOIN users u ON u.id=t.assignee_id WHERE t.event_id=?').all(e.id).filter(t=>owns||t.assignee_id===s.user_id));materials.push(...db.prepare('SELECT m.*,u.username AS assignee FROM event_materials m LEFT JOIN users u ON u.id=m.assignee_id WHERE m.event_id=?').all(e.id).filter(m=>owns||m.assignee_id===s.user_id));}
   if(canCheck(s,e))attendees.push(...db.prepare('SELECT r.id,r.event_id,r.status,r.checked_at,u.username FROM event_registrations r JOIN users u ON u.id=r.user_id WHERE r.event_id=? ORDER BY r.created').all(e.id));
  }
  const publicEvents=all.filter(e=>e.status==='Published'||(e.status==='Cancelled'&&e.public_cancelled===1));
  const visibleIds=new Set([...publicEvents,...managed,...work].map(e=>e.id));for(const r of myRegistrations)visibleIds.add(r.event_id);
  const messages=s?db.prepare('SELECT m.*,e.title FROM event_messages m JOIN events e ON e.id=m.event_id WHERE m.user_id=? ORDER BY m.created DESC,m.rowid DESC LIMIT 50').all(s.user_id).map(m=>({...m,title:visibleIds.has(m.event_id)?m.title:'Activity update'})):[];
  return {publicEvents:publicEvents.map(expose),managedEvents:managed.map(e=>({...expose(e),canManage:manager(s,e),canAssignLead:manager(s,e)&&orgLead(s)})),workEvents:work.map(e=>({...expose(e),canCheckin:canCheck(s,e)})),myRegistrations,memberships,teams,tasks,materials,attendees,reports,audits,canCreate:orgLead(s),messages};
 }
 function handle(s,p){
  if(!s)fail(401,'Sign in required.');if(!p||typeof p!=='object'||Array.isArray(p))fail(400,'Event action required.');
  db.exec('BEGIN IMMEDIATE');try{const result=run(s,p);db.exec('COMMIT');return {ok:true,...result};}catch(error){db.exec('ROLLBACK');throw error;}
 }
 function run(s,p){
  if(p.action==='messages-read'){db.prepare('UPDATE event_messages SET seen=1 WHERE user_id=?').run(s.user_id);return {msg:'Updates marked as read.'};}
  if(p.action==='create'){
   if(!orgLead(s))fail(403,'Only the appointed organisation representative can create events.');const f=fields(p),lead=p.leadUsername?username(p.leadUsername):user(s.user_id);
   if(!lead||lead.role!=='CONTRACTOR'||lead.org!==s.org)fail(400,'Choose a contractor account in your organisation as event lead.');
   const eid=id(),now=Date.now();db.prepare('INSERT INTO events(id,org,lead_id,title,type,description,venue,start_at,end_at,deadline,capacity,status,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(eid,s.org,lead.id,f.title,f.type,f.description,f.venue,f.startAt,f.endAt,f.deadline,f.capacity,'Draft',now,now);const e=get(eid);audit(s,e,'Created');return {eventId:eid,msg:'Draft created. Submit it for Authority approval.'};
  }
  const e=get(p.eventId);
  if(p.action==='edit'){
   manage(s,e);if(!['Draft','Returned','Published'].includes(e.status))fail(409,'Only a draft, returned or published event can be edited.');const f=fields(p),n=db.prepare("SELECT count(*) AS n FROM event_registrations WHERE event_id=? AND status='Active'").get(e.id).n;if(f.capacity<n)fail(409,'Capacity cannot be lower than existing valid registrations.');
   if(e.status==='Published'&&Date.parse(e.end_at)<=Date.now())fail(409,'A completed activity cannot be reopened. Create a new activity instead.');
   if((f.startAt!==e.start_at||f.endAt!==e.end_at)&&db.prepare('SELECT 1 FROM event_registrations WHERE event_id=? AND checked_at IS NOT NULL LIMIT 1').get(e.id))fail(409,'An activity with recorded attendance cannot be rescheduled. Create a replacement activity instead.');
   if(e.status==='Published')broadcast(e,'Event details changed. Registration and check-in are suspended until Authority reapproval.');
   db.prepare("UPDATE events SET title=?,type=?,description=?,venue=?,start_at=?,end_at=?,deadline=?,capacity=?,status='Draft',review_note='',updated=? WHERE id=?").run(f.title,f.type,f.description,f.venue,f.startAt,f.endAt,f.deadline,f.capacity,Date.now(),e.id);audit(s,e,'Edited','Reset to Draft; approval required');return {msg:'Draft saved. Submit for approval to publish these details.'};
  }
  if(p.action==='assign-lead'){manage(s,e);open(e);if(!orgLead(s))fail(403,'Organisation representative access required.');const lead=username(p.username);if(!lead||lead.role!=='CONTRACTOR'||lead.org!==e.org)fail(400,'Choose a contractor account in the same organisation.');db.prepare('UPDATE events SET lead_id=? WHERE id=?').run(lead.id,e.id);audit(s,e,'Lead assigned',lead.username);notify(lead.id,e,'You were appointed as event lead.');return {msg:'Event lead assigned.'};}
  if(p.action==='submit'){manage(s,e);open(e);if(!['Draft','Returned'].includes(e.status))fail(409,'This event is not awaiting submission.');if(Date.parse(e.start_at)<=Date.now())fail(409,'Update the event schedule before submitting.');db.prepare("UPDATE events SET status='Pending',updated=? WHERE id=?").run(Date.now(),e.id);audit(s,e,'Submitted');for(const u of db.prepare("SELECT id FROM users WHERE role='GOV'").all())notify(u.id,e,'An event is awaiting Authority approval.');return {msg:'Event submitted for Authority approval.'};}
  if(p.action==='review'){if(s.role!=='GOV')fail(403,'Government Authority access required.');if(e.status!=='Pending')fail(409,'This event has already changed or been reviewed.');if(!['Published','Returned'].includes(p.decision))fail(400,'Choose Approve or Return.');const note=text(p.note,'Review note',1000,5);if(p.decision==='Published'&&Date.parse(e.start_at)<=Date.now())fail(409,'The event schedule must be updated before approval.');db.prepare('UPDATE events SET status=?,review_note=?,reviewer=?,updated=? WHERE id=?').run(p.decision,note,s.username,Date.now(),e.id);audit(s,e,'Authority '+p.decision,note);broadcast(e,p.decision==='Published'?'Event published. Confirm the latest time and venue.':'Event returned for correction: '+note);return {msg:p.decision==='Published'?'Event approved and published.':'Event returned for correction.'};}
  if(p.action==='cancel'){if(!manager(s,e)&&s.role!=='GOV')fail(403,'Event lead or Authority access required.');open(e);const note=text(p.note,'Cancellation reason',500,5);broadcast(e,'Event cancelled: '+note);db.prepare("UPDATE events SET status='Cancelled',public_cancelled=?,review_note=?,updated=? WHERE id=?").run(e.status==='Published'?1:0,note,Date.now(),e.id);db.prepare("UPDATE event_registrations SET status='Cancelled' WHERE event_id=?").run(e.id);audit(s,e,'Cancelled',note);return {msg:'Event cancelled. Registration has stopped and all e-passes are invalid.'};}
  if(p.action==='register'){
   if(s.role!=='RESIDENT')fail(403,'Use a Community account to register.');if(!active(e)||Date.parse(e.deadline)<=Date.now())fail(409,'Registration is closed.');const previous=db.prepare('SELECT * FROM event_registrations WHERE event_id=? AND user_id=?').get(e.id,s.user_id);if(previous?.status==='Active')fail(409,'You are already registered.');const count=db.prepare("SELECT count(*) AS n FROM event_registrations WHERE event_id=? AND status='Active'").get(e.id).n;if(count>=e.capacity)fail(409,'This event is full.');const raw=randomBytes(32).toString('hex'),rid=previous?.id||id();if(previous)db.prepare("UPDATE event_registrations SET status='Active',ticket_hash=?,ticket_box=?,created=?,checked_at=NULL,checked_by=NULL WHERE id=?").run(hash(raw),box.seal(raw),Date.now(),rid);else db.prepare('INSERT INTO event_registrations(id,event_id,user_id,status,ticket_hash,ticket_box,created) VALUES(?,?,?,?,?,?,?)').run(rid,e.id,s.user_id,'Active',hash(raw),box.seal(raw),Date.now());notify(s.user_id,e,'Registration confirmed. Your QR e-pass is available in My registrations.');audit(s,e,'Registered');return {registrationId:rid,msg:'Registration confirmed. Open your QR e-pass below.'};
  }
  if(p.action==='cancel-registration'){const r=db.prepare("SELECT * FROM event_registrations WHERE event_id=? AND user_id=? AND status='Active'").get(e.id,s.user_id);if(!r)fail(404,'Active registration not found.');if(r.checked_at)fail(409,'A checked-in registration cannot be cancelled.');db.prepare("UPDATE event_registrations SET status='Cancelled' WHERE id=?").run(r.id);notify(s.user_id,e,'Your registration was cancelled and the e-pass is invalid.');audit(s,e,'Registration cancelled');return {msg:'Registration cancelled. Your seat has been released.'};}
  if(p.action==='invite'){manage(s,e);open(e);const u=username(p.username);if(!u||!['RESIDENT','CONTRACTOR'].includes(u.role)||(u.role==='CONTRACTOR'&&u.org!==e.org)||u.id===e.lead_id)fail(400,'Invite a Community user or an employee in your organisation.');if(!['Staff','Committee','Volunteer'].includes(p.position)||typeof p.canCheckin!=='boolean')fail(400,'Choose a team position and check-in permission.');const existing=db.prepare('SELECT * FROM event_members WHERE event_id=? AND user_id=?').get(e.id,u.id);if(existing&&(existing.status==='Accepted'||(existing.status==='Invited'&&existing.expires>Date.now())))fail(409,'This account is already on the team or has a current invitation.');db.prepare("INSERT INTO event_members VALUES(?,?,?,?,?,?,?) ON CONFLICT(event_id,user_id) DO UPDATE SET position=excluded.position,can_checkin=excluded.can_checkin,status='Invited',expires=excluded.expires,invited_by=excluded.invited_by").run(e.id,u.id,p.position,p.canCheckin?1:0,'Invited',Date.now()+7*86400000,s.user_id);notify(u.id,e,'You were invited to the event team. Accept in Staff / Committee workspace within seven days.');audit(s,e,'Team invited',u.username);return {msg:'Invitation sent. The member must accept before receiving work access.'};}
  if(p.action==='accept-invite'){open(e);if(!['RESIDENT','CONTRACTOR'].includes(s.role)||(s.role==='CONTRACTOR'&&s.org!==e.org))fail(403,'This account is not eligible for the activity team.');const m=db.prepare('SELECT * FROM event_members WHERE event_id=? AND user_id=?').get(e.id,s.user_id);if(!m||m.status!=='Invited'||m.expires<=Date.now())fail(409,'This invitation is unavailable or expired.');db.prepare("UPDATE event_members SET status='Accepted' WHERE event_id=? AND user_id=?").run(e.id,s.user_id);audit(s,e,'Invitation accepted');return {msg:'Invitation accepted. Your assigned work is available below.'};}
  if(p.action==='remove-member'){manage(s,e);const u=username(p.username);if(!u)fail(404,'Member not found.');const changed=db.prepare("UPDATE event_members SET status='Removed',can_checkin=0 WHERE event_id=? AND user_id=? AND status<>'Removed'").run(e.id,u.id);if(!changed.changes)fail(404,'Member not found.');for(const table of ['event_tasks','event_materials'])db.prepare(`UPDATE ${table} SET assignee_id=NULL WHERE event_id=? AND assignee_id=?`).run(e.id,u.id);notify(u.id,e,'Your event team access was removed.');audit(s,e,'Team removed',u.username);return {msg:'Member removed. Their assignments are now unassigned.'};}
  if(p.action==='task-add'){manage(s,e);open(e);const title=text(p.title,'Task',180),due=instant(p.due),uid=assignee(s,e,p.assignee);db.prepare('INSERT INTO event_tasks VALUES(?,?,?,?,?,?)').run(id(),e.id,title,uid,due,'Todo');audit(s,e,'Task added',title);if(uid)notify(uid,e,'A committee task was assigned to you: '+title);return {msg:'Task created.'};}
  if(p.action==='material-add'){manage(s,e);open(e);const name=text(p.name,'Material or venue item',180),qty=integer(p.quantity,'Quantity',100000),uid=assignee(s,e,p.assignee);db.prepare('INSERT INTO event_materials VALUES(?,?,?,?,?,?)').run(id(),e.id,name,qty,uid,'Needed');audit(s,e,'Logistics added',name);if(uid)notify(uid,e,'A logistics item was assigned to you: '+name);return {msg:'Logistics item created.'};}
  if(['task-status','material-status','reassign'].includes(p.action)){
   open(e);const table=(p.action==='reassign'?p.kind==='task':p.action==='task-status')?'event_tasks':'event_materials';if(p.action==='reassign'&&!['task','material'].includes(p.kind))fail(400,'Choose task or material.');const item=db.prepare(`SELECT * FROM ${table} WHERE id=? AND event_id=?`).get(typeof p.id==='string'?p.id:'',e.id);if(!item)fail(404,'Assignment not found.');
   if(p.action==='reassign'){manage(s,e);const uid=assignee(s,e,p.assignee);db.prepare(`UPDATE ${table} SET assignee_id=? WHERE id=?`).run(uid,item.id);audit(s,e,'Assignment changed',item.id);if(uid)notify(uid,e,'An event assignment was reassigned to you.');return {msg:'Assignment updated.'};}
   if(!manager(s,e)&&!(member(s,e)&&item.assignee_id===s.user_id))fail(403,'Only the assigned member or event lead can update this item.');const statuses=table==='event_tasks'?['Todo','InProgress','Done']:['Needed','Ready'];if(!statuses.includes(p.status))fail(400,'Choose a valid progress status.');db.prepare(`UPDATE ${table} SET status=? WHERE id=?`).run(p.status,item.id);audit(s,e,p.action,item.id+': '+p.status);return {msg:'Progress saved.'};
  }
  if(p.action==='checkin'){
   if(!canCheck(s,e))fail(403,'You do not have check-in permission for this event.');if(!active(e))fail(409,'Check-in is unavailable for this event.');let r;
   if(p.token){if(typeof p.token!=='string'||!/^MC-EVENT:[a-f0-9]{64}$/.test(p.token.trim()))fail(400,'Invalid QR e-pass.');r=db.prepare('SELECT * FROM event_registrations WHERE ticket_hash=?').get(hash(p.token.trim().slice(9)));}
   else r=db.prepare('SELECT * FROM event_registrations WHERE id=?').get(typeof p.registrationId==='string'?p.registrationId:'');
   if(!r||r.event_id!==e.id)fail(400,'The e-pass or registration does not belong to this event.');if(r.status!=='Active')fail(409,'This registration was cancelled.');const result=db.prepare("UPDATE event_registrations SET checked_at=?,checked_by=? WHERE id=? AND status='Active' AND checked_at IS NULL").run(Date.now(),s.user_id,r.id);if(!result.changes)fail(409,'This participant has already checked in.');audit(s,e,'Checked in',r.id);notify(r.user_id,e,'Your event check-in was recorded.');return {msg:'Check-in successful: '+user(r.user_id).username};
  }
  fail(400,'Unknown event action.');
 }
 async function ticket(s,rid){if(!s)fail(401,'Sign in required.');const r=db.prepare('SELECT * FROM event_registrations WHERE id=? AND user_id=?').get(typeof rid==='string'?rid:'',s.user_id);if(!r)fail(404,'Registration not found.');const e=get(r.event_id);if(r.status!=='Active'||!active(e))fail(409,'This e-pass is unavailable until the event is published, or has been cancelled/ended.');const token='MC-EVENT:'+box.open(r.ticket_box);return {ok:true,registrationId:r.id,eventId:e.id,token,qr:await QRCode.toDataURL(token,{width:320,margin:4,errorCorrectionLevel:'M'})};}
 function appoint(name){const u=username(name);if(!u||u.role!=='CONTRACTOR'||!['CTR-01','CTR-02'].includes(u.org))fail(400,'Choose a contractor account with a valid organisation.');db.prepare('INSERT INTO event_org_leads VALUES(?,?) ON CONFLICT(org) DO UPDATE SET user_id=excluded.user_id').run(u.org,u.id);return u;}
 return {state,handle,ticket,report,appoint};
}
