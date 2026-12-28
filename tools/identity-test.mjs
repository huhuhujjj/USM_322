import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
const artifact=process.env.IDENTITY_TEST_ARTIFACT_DIR;
if(artifact)mkdirSync(artifact,{recursive:true});
const directory=mkdtempSync(join(artifact?resolve(artifact):tmpdir(),'mutiara-identities-'));
const password='Synthetic-identity-test-2026',env={...process.env,DATA_DIR:directory,PORT:'0',HOST:'127.0.0.1',MC_PASSWORD:password,NODE_ENV:'test',AV_ENGINE:'test-clean',ENABLE_DEV_MAILBOX:'1'};
let child,base,count=0;
const check=(name,test)=>{test();count++;console.log('PASS '+name);};
async function call(path,data,session={}){const response=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{Origin:base,'Content-Type':'application/json',Cookie:session.cookie||'','X-CSRF-Token':session.csrf||''},body:data===undefined?undefined:JSON.stringify(data)});const bytes=Buffer.from(await response.arrayBuffer());return {status:response.status,body:(response.headers.get('content-type')||'').includes('json')?JSON.parse(bytes):bytes,cookie:response.headers.get('set-cookie')};}
const session=r=>({cookie:r.cookie.split(';')[0],csrf:r.body.state.csrf});
const login=async(username,portal)=>call('login',{username,password,portal});
const proof=async(s)=>call('identity/proof',{name:'synthetic-authorization.pdf',base64:Buffer.from('%PDF-1.7\nSynthetic authorization fixture for HTTP authorization testing only.').toString('base64')},s);
const application=(proofId,requestedRole='CONTRACTOR')=>({requestedRole,proofId,fullName:'Synthetic Applicant',organisation:'Synthetic Test Company',reference:'TEST-AUTHORIZATION-001',reason:'Project employee needs access to submit construction declarations.'});
try{
 for(const [name,role,org] of [['admin','ADMIN',''],['authority','GOV',''],['builder','CONTRACTOR','CTR-02']]){const p=spawnSync(process.execPath,['server/server.mjs','--create-user',name,role,org],{env,encoding:'utf8'});assert.equal(p.status,0,p.stderr);}
 child=spawn(process.execPath,['server/server.mjs'],{env,stdio:['ignore','pipe','pipe']});child.stderr.on('data',b=>process.stderr.write(b));
 const output=await new Promise((resolve,reject)=>{child.stdout.once('data',b=>resolve(b.toString()));child.once('exit',()=>reject(Error('Server exited')));});base='http://127.0.0.1:'+JSON.parse(output.match(/listening on (.*)/)[1]).port;
 let admin=session(await login('admin','ADMIN')),authority=session(await login('authority','GOV')),builder=session(await login('builder','CONTRACTOR'));
 for(const name of ['applicant','rival']){
  const r=await call('register',{username:name,email:name+'@example.test',password,requestedRole:'CONTRACTOR'});assert.equal(r.body.ok,true);
  const messages=(await call('dev/mailbox')).body.messages,mail=messages.find(m=>m.recipient===name+'@example.test');const token=mail.body.match(/token=([a-f0-9]{64})/)[1];assert.equal((await call('verify-email',{token})).body.ok,true);
 }
 let result=await login('applicant','RESIDENT'),applicant=session(result),rival=session(await login('rival','RESIDENT'));
 check('requested identity never grants project permissions at registration',()=>{assert.equal(result.body.state.role,'RESIDENT');assert.equal(result.body.state.account.requestedRole,'CONTRACTOR');});
 result=await login('applicant','CONTRACTOR');check('pending applicant cannot use the contractor portal',()=>assert.equal(result.status,403));
 result=await call('identity/proof',{name:'bad.exe',base64:'eA=='},applicant);check('proof upload rejects non-PDF input',()=>assert.equal(result.status,400));
 const uploaded=await proof(applicant);check('proof upload requires a clean scan result',()=>assert.equal(uploaded.body.ok,true));const proofId=uploaded.body.proof.id;
 result=await call('identity/submit',application(proofId),rival);check('another user cannot attach the applicant proof',()=>assert.equal(result.status,400));
 result=await call('identity/submit',application(proofId,'ADMIN'),applicant);check('public application cannot request system administrator',()=>assert.equal(result.status,400));
 result=await call('identity/submit',application(proofId),applicant);check('valid proof creates a Pending application with Community access',()=>{assert.equal(result.body.state.role,'RESIDENT');assert.equal(result.body.state.identityApplication.status,'Pending');});
 const requestId=result.body.state.identityApplication.id;
 result=await call('identity/submit',application(proofId),applicant);check('duplicate Pending application is rejected',()=>assert.equal(result.status,409));
 result=await call('identity/files/'+proofId);check('anonymous proof download is denied',()=>assert.equal(result.status,401));
 result=await call('identity/files/'+proofId,undefined,rival);check('other Community user cannot download proof',()=>assert.equal(result.status,404));
 result=await call('identity/files/'+proofId,undefined,authority);check('government construction approver cannot download identity proof',()=>assert.equal(result.status,404));
 result=await call('identity/files/'+proofId,undefined,admin);check('system administrator can inspect submitted proof',()=>assert.equal(result.status,200));
 result=await call('state',undefined,rival);check('identity queue and applicant details stay private',()=>{assert.deepEqual(result.body.identityRequests,[]);assert.equal(result.body.identityApplication,null);});
 const decision={id:requestId,decision:'Approved',assignedOrg:'CTR-01',note:'Authorization document checked.',password};
 result=await call('identity/review',decision,authority);check('government role cannot grant account identities',()=>assert.equal(result.status,403));
 result=await call('identity/review',decision,rival);check('applicant cannot approve an application',()=>assert.equal(result.status,403));
 result=await call('identity/review',{...decision,password:'incorrect'},admin);check('administrator must reauthenticate to save a decision',()=>assert.equal(result.status,403));
 result=await call('identity/review',{...decision,assignedOrg:'forged'},admin);check('contractor approval must bind a valid organisation',()=>assert.equal(result.status,400));
 result=await call('identity/review',{...decision,decision:'Returned',note:'Please add the project authorization reference.'},admin);check('return keeps Community access and records reviewer and reason',()=>{const r=result.body.state.identityRequests.find(r=>r.id===requestId);assert.equal(r.status,'Returned');assert.equal(r.reviewer_name,'admin');assert.ok(r.review_note);});
 result=await call('identity/review',decision,admin);check('reviewed applications cannot be decided again',()=>assert.equal(result.status,409));
 result=await call('identity/submit',application(proofId),applicant);check('resubmission requires fresh proof',()=>assert.equal(result.status,400));
 const replacement=(await proof(applicant)).body.proof.id;
 result=await call('identity/submit',application(replacement),applicant);const nextId=result.body.state.identityApplication.id;check('returned applicant can resubmit corrected details and new proof',()=>assert.equal(result.body.state.identityApplication.status,'Pending'));
 result=await call('identity/review',{...decision,id:nextId},admin);check('administrator approval sets contractor identity and organisation',()=>assert.equal(result.body.ok,true));
 result=await call('refresh',{},applicant);check('approval revokes the applicant previous session',()=>assert.equal(result.status,401));
 result=await login('applicant','RESIDENT');check('old portal rejects the newly approved contractor',()=>assert.equal(result.status,403));
 result=await login('applicant','CONTRACTOR');applicant=session(result);check('approved contractor enters the assigned organisation',()=>{assert.equal(result.body.state.role,'CONTRACTOR');assert.equal(result.body.state.actorId,'CTR-01');});
 result=await call('action',{method:'reviewDeclaration',args:['MN-004',true,'Checked authorization.']},admin);const governmentState=(await call('state',undefined,authority)).body;check('system administrator does not inherit government construction approval',()=>{assert.equal(result.body.ok,false);assert.equal(governmentState.notices.find(n=>n.id==='MN-004').status,'Pending');});
 result=await call('identity/files/'+replacement,undefined,builder);check('another contractor cannot download identity proof',()=>assert.equal(result.status,404));
 const govProof=(await proof(rival)).body.proof.id;result=await call('identity/submit',application(govProof,'GOV'),rival);const govId=result.body.state.identityApplication.id;
 result=await call('identity/review',{...decision,id:govId},admin);check('government identity follows the same administrator review workflow',()=>assert.equal(result.body.ok,true));
 result=await login('rival','GOV');check('approved government applicant can sign in to Authority portal',()=>assert.equal(result.body.state.role,'GOV'));
 result=await call('state',undefined,admin);check('review history preserves returned and approved submissions',()=>assert.equal(result.body.identityRequests.length,3));
 const db=new DatabaseSync(join(directory,'mutiara.sqlite'));db.prepare('UPDATE users SET requested_role=? WHERE username=?').run('GOV','authority');db.close();
 console.log(`Identity integration checks: ${count} passed.`);
 if(artifact)writeFileSync(join(artifact,'manifest.json'),JSON.stringify({directory,password,users:['admin','authority','builder','applicant','rival']},null,2),{mode:0o600});
}finally{if(child&&child.exitCode===null){const done=once(child,'exit');child.kill();await done;}if(!artifact)rmSync(directory,{recursive:true,force:true});}
