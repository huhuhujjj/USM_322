import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const dir=mkdtempSync(join(tmpdir(),'mutiara-test-'));
const password='Test-only-password!2026';
const env={...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1',MC_PASSWORD:password,SESSION_MINUTES:'0.02',NODE_ENV:'test',AV_ENGINE:'test-clean'};
let child, base, checks=0;
async function start() {
 child=spawn(process.execPath,['server/server.mjs'],{env,stdio:['ignore','pipe','pipe']});
 child.stderr.on('data',b=>process.stderr.write(b));
 const output=await new Promise((resolve,reject)=>{let s=''; child.stdout.on('data',b=>{s+=b;if(s.includes('listening'))resolve(s);});child.once('exit',()=>reject(Error(s)));});
 base='http://127.0.0.1:'+JSON.parse(output.match(/listening on (.*)/)[1]).port;
}
async function stop(){const done=once(child,'exit');child.kill();await done;}
async function call(path,data,auth={},headers={}) {
 const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{Origin:base,...(data===undefined?{}:{'Content-Type':'application/json'}),Cookie:auth.cookie||'','X-CSRF-Token':auth.csrf||'',...headers},body:data===undefined?undefined:JSON.stringify(data)});
 const type=r.headers.get('content-type')||'';
 return {status:r.status,body:type.includes('json')?await r.json():await r.text(),cookie:r.headers.get('set-cookie')};
}
async function login(username) {const r=await call('login',{username,password});assert.equal(r.status,200);return {cookie:r.cookie.split(';')[0],csrf:r.body.state.csrf};}
function check(name,fn){fn();checks++;console.log('PASS '+name);}
try {
 for (const [user,role,org] of [['citizen','RESIDENT',''],['other','RESIDENT',''],['builder','CONTRACTOR','CTR-01'],['rival','CONTRACTOR','CTR-02'],['authority','GOV','']]) {
  const r=spawnSync(process.execPath,['server/server.mjs','--create-user',user,role,org],{env,encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 }
 await start();
 let r=await call('state');check('anonymous response contains only public records',()=>{assert.ok(r.body.notices.every(n=>['Published','Completed'].includes(n.status)));assert.equal(r.body.auditLog.length,0);assert.equal(r.body.feedbacks.length,0);});
 r=await call('action',{method:'reviewDeclaration',args:['MN-001',true,'']});check('anonymous writes rejected',()=>assert.equal(r.status,401));
 r=await call('login',{username:"' OR 1=1 --",password});check('SQL-like login cannot bypass authentication',()=>assert.equal(r.status,401));
 r=await call('login',{username:'citizen',password,portal:'GOV'});check('wrong portal does not create privileged session',()=>{assert.equal(r.status,403);assert.equal(r.cookie,null);});
 let citizen=await login('citizen');r=await call('login',{username:'citizen',password});check('HttpOnly and SameSite session flags',()=>{assert.match(r.cookie,/HttpOnly/);assert.match(r.cookie,/SameSite=Strict/);});
 r=await call('action',{method:'submitFeedback',args:[]},citizen,{'X-CSRF-Token':''});check('missing CSRF rejected',()=>assert.equal(r.status,403));
 r=await call('action',{method:'submitFeedback',args:[]},citizen,{Origin:'https://evil.invalid'});check('foreign Origin rejected',()=>assert.equal(r.status,403));
 r=await call('action',{method:'enterAs',args:['GOV']},citizen);check('role switching API unavailable',()=>assert.equal(r.status,400));
 r=await call('action',{method:'reviewDeclaration',args:['MN-001',true,'']},citizen);check('community cannot approve',()=>assert.equal(r.body.ok,false));
 r=await call('action',{method:'submitFeedback',args:[{type:'Traffic',location:'USM',message:'<script>alert(1)</script> please check signs'}]},citizen);assert.equal(r.body.ok,true);const feedbackId=r.body.item.id;
 const other=await login('other');r=await call('state',undefined,other);check('feedback isolated between users',()=>assert.ok(!r.body.feedbacks.some(f=>f.id===feedbackId)));
 r=await call('action',{method:'submitFeedback',args:[{type:'Traffic',location:[],message:'Invalid type example'}]},citizen);check('malformed input rejected as client error',()=>assert.equal(r.status,400));
 r=await call('login',{username:'community-missing',password:'wrong'});for(let i=0;i<8;i++)r=await call('login',{username:'community-missing',password:'wrong'});check('repeated failed logins rate limited',()=>assert.equal(r.status,429));
 citizen=await login('citizen');
 let builder=await login('builder');
 r=await call('action',{method:'submitChangeRequest',args:['MN-001',{kind:'toString',newEnd:'2026-11-01',reason:'Reject inherited object key.'}]},builder);check('inherited object keys are not change types',()=>assert.equal(r.body.ok,false));r=await call('upload',{name:'fake.pdf',base64:Buffer.from('not a PDF').toString('base64')},builder);check('invalid PDF rejected',()=>assert.equal(r.status,400));
 r=await call('upload',{name:'permit.pdf',base64:Buffer.from('%PDF-1.4\n%%EOF').toString('base64')},builder);assert.equal(r.status,201);const file=r.body;
 r=await call('action',{method:'declareWork',args:[{title:'Integration construction',area:'USM corridor',startDate:'2026-12-05',endDate:'2026-12-20',impact:'Temporary lane narrowing.',pdfReport:file}]},builder);assert.equal(r.body.ok,true);const noticeId=r.body.item.id;
 r=await call('action',{method:'declareWork',args:[{title:'Missing PDF declaration',area:'USM',startDate:'2026-12-05',endDate:'2026-12-20',impact:'No attachment provided.'}]},builder);check('required attachment enforced on server',()=>assert.equal(r.body.ok,false));
 r=await call('action',{method:'declareWork',args:[{title:'Forged PDF declaration',area:'USM',startDate:'2026-12-05',endDate:'2026-12-20',impact:'Forged attachment test.',pdfReport:{id:'invented',name:'fake.pdf'}}]},builder);check('forged attachment reference rejected',()=>assert.equal(r.status,400));
 r=await call('action',{method:'declareWork',args:[{title:'Invalid date declaration',area:'USM',startDate:'2026-02-30',endDate:'2026-12-20',impact:'Invalid calendar date.',pdfReport:file}]},builder);check('invalid calendar date rejected',()=>assert.equal(r.status,400));
 r=await call('action',{method:'submitForReview',args:['MN-005']},builder);check('own draft enters Pending state',()=>{assert.equal(r.body.ok,true);assert.equal(r.body.state.notices.find(n=>n.id==='MN-005').status,'Pending');});
 r=await call('state');check('pending declaration hidden from public API',()=>assert.ok(!r.body.notices.some(n=>n.id===noticeId)));
 const rival=await login('rival');r=await call('action',{method:'submitChangeRequest',args:[noticeId,{kind:'EXTENSION',newEnd:'2026-12-25',reason:'Need more time for works.'}]},rival);check('organisation isolation enforced on server',()=>assert.equal(r.body.ok,false));
 r=await call('files/'+file.id,undefined,rival);check('attachment IDOR blocked',()=>assert.equal(r.status,404));
 let gov=await login('authority');r=await call('files/'+file.id,undefined,gov);check('authority can download stored PDF bytes',()=>{assert.equal(r.status,200);assert.match(r.body,/%PDF-/);});
 r=await call('action',{method:'reviewDeclaration',args:[noticeId,true,'Approved after review']},gov);assert.equal(r.body.ok,true);
 r=await call('state');check('approved declaration publicly visible',()=>assert.ok(r.body.notices.some(n=>n.id===noticeId && n.status==='Published')));
 builder=await login('builder');
 const change1=await call('action',{method:'submitChangeRequest',args:[noticeId,{kind:'EXTENSION',newEnd:'2027-01-20',reason:'Integration extension request one.'}]},builder);
 const change2=await call('action',{method:'submitChangeRequest',args:[noticeId,{kind:'EXTENSION',newEnd:'2027-01-25',reason:'Integration extension request two.'}]},builder);
 assert.equal(change1.body.ok,true);assert.equal(change2.body.ok,true);
 gov=await login('authority');r=await call('action',{method:'reviewChangeRequest',args:[change1.body.item.id,true,'Approved']},gov);assert.equal(r.body.ok,true);
 r=await call('action',{method:'reviewChangeRequest',args:[change2.body.item.id,true,'Approved']},gov);check('stale schedule approval rejected',()=>assert.equal(r.status,409));
 builder=await login('builder');
 const rejected=await call('action',{method:'submitChangeRequest',args:[noticeId,{kind:'EXTENSION',newEnd:'2027-02-01',reason:'Schedule rejection verification.'}]},builder);assert.equal(rejected.body.ok,true);
 const early=await call('action',{method:'submitChangeRequest',args:['MN-001',{kind:'EARLY',newEnd:'2026-11-01',reason:'Works have completed ahead of plan.'}]},builder);assert.equal(early.body.ok,true);
 gov=await login('authority');
 r=await call('action',{method:'reviewChangeRequest',args:[rejected.body.item.id,false,'no']},gov);check('short rejection note does not decide request',()=>{assert.equal(r.body.ok,false);assert.equal(r.body.state.changeRequests.find(c=>c.id===rejected.body.item.id).status,'Pending');});
 r=await call('action',{method:'reviewChangeRequest',args:[rejected.body.item.id,false,'Not approved after review.']},gov);check('rejected change leaves schedule unchanged',()=>{assert.equal(r.body.ok,true);assert.equal(r.body.state.notices.find(n=>n.id===noticeId).endDate,'2027-01-20');});
 r=await call('action',{method:'reviewChangeRequest',args:[early.body.item.id,true,'Completion verified.']},gov);check('early completion sets actualEnd and Completed status',()=>{assert.equal(r.body.ok,true);const n=r.body.state.notices.find(n=>n.id==='MN-001');assert.equal(n.status,'Completed');assert.equal(n.actualEnd,'2026-11-01');});
 r=await call('action',{method:'reviewChangeRequest',args:[early.body.item.id,true,'Repeated approval.']},gov);check('decided request cannot be approved again',()=>assert.equal(r.body.ok,false));
 r=await call('export.csv',undefined,gov);check('authority CSV report contains persisted work',()=>{assert.equal(r.status,200);assert.match(r.body,/Integration construction/);});
 r=await call('export.csv',undefined,citizen);check('CSV export forbidden for community',()=>assert.equal(r.status,403));
 r=await call('logout',{},gov);assert.equal(r.status,200);r=await call('action',{method:'reviewDeclaration',args:[noticeId,true,'']},gov);check('logout invalidates server session',()=>assert.equal(r.status,401));
 await stop();await start();r=await call('state');check('database survives process restart',()=>assert.ok(r.body.notices.some(n=>n.id===noticeId)));
 gov=await login('authority');await new Promise(resolve=>setTimeout(resolve,1400));r=await call('action',{method:'reviewDeclaration',args:[noticeId,true,'']},gov);check('idle session expires',()=>assert.equal(r.status,401));
 const privateResponse=await fetch(base+'/data/mutiara.sqlite');check('database file not served',()=>assert.equal(privateResponse.status,404));
 console.log(`\nServer integration checks: ${checks} passed.`);
} finally {if(child?.exitCode===null)await stop();rmSync(dir,{recursive:true,force:true});}
