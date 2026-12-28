import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createEvents} from '../server/events.mjs';
let passed=0,failed=0;
function fixture(run){const directory=mkdtempSync(join(tmpdir(),'mutiara-review-')),db=new DatabaseSync(':memory:');try{
 db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,role TEXT,org TEXT);');
 for(const [id,role,org] of [['lead','CONTRACTOR','CTR-01'],['gov','GOV',''],['worker','RESIDENT',''],['person','RESIDENT','']])db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id,id,role,org);
 const s=id=>{const u=db.prepare('SELECT * FROM users WHERE id=?').get(id);return {...u,user_id:u.id};};
 const service=createEvents({db,dataDir:directory,fail(status,message){throw Object.assign(Error(message),{status});}});service.appoint('lead');
 const time=n=>new Date(Date.now()+n*3600000).toISOString(),fields={title:'Review fixture',type:'Public Consultation',description:'Synthetic event for focused code-review regressions.',venue:'Synthetic room',startAt:time(3),endAt:time(5),deadline:time(2),capacity:10};
 const eid=service.handle(s('lead'),{action:'create',...fields}).eventId;
 const act=(who,action,extra={})=>service.handle(s(who),{action,eventId:eid,...extra});
 run({db,directory,service,s,fields,eid,act,time});
}finally{db.close();rmSync(directory,{recursive:true,force:true});}}
function test(name,run){try{fixture(run);passed++;console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+': '+error.message);}}
test('completed event cannot be reopened with historical attendance',({db,fields,eid,act,time})=>{
 act('lead','submit');act('gov','review',{decision:'Published',note:'Fixture approved.'});
 db.prepare('UPDATE events SET start_at=?,end_at=? WHERE id=?').run(time(-3),time(-1),eid);
 assert.throws(()=>act('lead','edit',fields),e=>e.status===409);
 assert.equal(db.prepare('SELECT status FROM events WHERE id=?').get(eid).status,'Published');
});
test('changing a schedule after attendance cannot carry check-ins into a different session',({db,fields,eid,act,time})=>{
 act('lead','submit');act('gov','review',{decision:'Published',note:'Fixture approved.'});
 const registration=act('person','register');act('lead','checkin',{registrationId:registration.registrationId});
 assert.throws(()=>act('lead','edit',{...fields,startAt:time(8),endAt:time(10)}),e=>e.status===409);
 assert.equal(db.prepare('SELECT start_at FROM events WHERE id=?').get(eid).start_at,fields.startAt);
});
test('an ineligible former team member cannot read private draft metadata',({db,service,s,eid,act})=>{
 act('lead','invite',{username:'worker',position:'Staff',canCheckin:true});act('worker','accept-invite');
 db.prepare("UPDATE users SET role='CONTRACTOR',org='CTR-02' WHERE id='worker'").run();
 db.prepare('UPDATE events SET title=? WHERE id=?').run('Private title changed after access ended',eid);
 const state=service.state(s('worker'));
 assert.ok(!state.workEvents.some(e=>e.id===eid));assert.ok(!state.memberships.some(m=>m.event_id===eid));
 assert.equal(state.tasks.length,0);assert.equal(state.attendees.length,0);
 assert.ok(!JSON.stringify(state).includes('Private title changed after access ended'));
 act('lead','submit');act('gov','review',{decision:'Returned',note:'Private review note after access ended.'});
 assert.ok(!JSON.stringify(service.state(s('worker'))).includes('Private review note after access ended.'));
});
test('cancelling an unapproved draft cannot publish its private details',({service,act})=>{
 act('lead','cancel',{note:'Private draft no longer needed.'});
 assert.equal(service.state(null).publicEvents.length,0);
});
test('cancelling unpublished edits keeps new details private and informs participants',({service,s,fields,act})=>{
 act('lead','submit');act('gov','review',{decision:'Published',note:'Fixture approved.'});act('person','register');
 act('lead','edit',{...fields,venue:'Private unapproved replacement venue'});act('lead','cancel',{note:'Replacement plan withdrawn.'});
 assert.equal(service.state(null).publicEvents.length,0);
 assert.equal(service.state(s('person')).myRegistrations[0].status,'Cancelled');
 assert.ok(service.state(s('person')).messages.some(m=>m.message.includes('Event cancelled')));
});
test('cancellation of a published activity remains visible to the public',({service,act})=>{
 act('lead','submit');act('gov','review',{decision:'Published',note:'Fixture approved.'});act('lead','cancel',{note:'Published activity cancelled.'});
 assert.equal(service.state(null).publicEvents[0].status,'Cancelled');
});
test('schema upgrade preserves already-public cancellations and private cancelled drafts',({db,directory,service,fields,act})=>{
 act('lead','submit');act('gov','review',{decision:'Published',note:'Fixture approved.'});act('lead','cancel',{note:'Published activity cancelled.'});
 const draft=service.handle({user_id:'lead',role:'CONTRACTOR',org:'CTR-01',username:'lead'},{action:'create',...fields,title:'Private cancelled draft'}).eventId;
 service.handle({user_id:'lead',role:'CONTRACTOR',org:'CTR-01',username:'lead'},{action:'cancel',eventId:draft,note:'Draft withdrawn.'});
 db.exec('ALTER TABLE events DROP COLUMN public_cancelled');
 const upgraded=createEvents({db,dataDir:directory,fail(status,message){throw Object.assign(Error(message),{status});}});
 const publicEvents=upgraded.state(null).publicEvents;assert.equal(publicEvents.length,1);assert.notEqual(publicEvents[0].id,draft);
 assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n,2);
});
console.log(`Focused review regressions: ${passed} passed, ${failed} failed.`);process.exitCode=failed?1:0;
