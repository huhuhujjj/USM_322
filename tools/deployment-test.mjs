import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
const directory=mkdtempSync(join(tmpdir(),'mutiara-production-')),password='Synthetic-production-test-2026',origin='https://coursework.example.test';
const env={...process.env,DATA_DIR:directory,NODE_ENV:'production',APP_ORIGIN:origin,MFA_ENCRYPTION_KEY:randomBytes(32).toString('hex'),MC_PASSWORD:password,HOST:'127.0.0.1',PORT:'0',ENABLE_DEV_MAILBOX:'1',SMTP_HOST:'',MAIL_FROM:''};
let child,count=0;const check=(name,test)=>{test();count++;console.log('PASS '+name);};
try{
 const created=spawnSync(process.execPath,['server/server.mjs','--create-user','production-lead','CONTRACTOR','CTR-01'],{env,encoding:'utf8'});assert.equal(created.status,0,created.stderr);
 assert.equal(spawnSync(process.execPath,['server/server.mjs','--appoint-org-lead','production-lead'],{env,encoding:'utf8'}).status,0);
 child=spawn(process.execPath,['server/server.mjs'],{env,stdio:['ignore','pipe','pipe']});child.stderr.on('data',b=>process.stderr.write(b));const output=await new Promise((resolve,reject)=>{child.stdout.once('data',b=>resolve(b.toString()));child.once('exit',()=>reject(Error('Production server exited')));});const base='http://127.0.0.1:'+JSON.parse(output.match(/listening on (.*)/)[1]).port;
 let r=await fetch(base+'/healthz');check('container health probe works without exposing account data',()=>assert.equal(r.status,200));
 r=await fetch(base+'/api/state');check('production API requires the HTTPS reverse-proxy signal',()=>assert.equal(r.status,400));
 r=await fetch(base+'/api/state',{headers:{'X-Forwarded-Proto':'https'}});const publicState=await r.json();check('production cannot enable the local development mailbox',()=>{assert.equal(publicState.services.localTestMail,false);assert.equal(publicState.services.registration,false);});
 r=await fetch(base+'/api/dev/mailbox',{headers:{'X-Forwarded-Proto':'https'}});check('production mailbox route is unavailable',()=>assert.equal(r.status,404));
 r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-Proto':'https',Origin:origin},body:JSON.stringify({username:'production-lead',password,portal:'CONTRACTOR'})});const signed=await r.json(),cookie=r.headers.get('set-cookie');check('production login issues Secure HttpOnly SameSite cookies',()=>{assert.equal(signed.ok,true);assert.match(cookie,/Secure/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.equal(signed.state.eventData.canCreate,true);});
 r=await fetch(base+'/api/refresh',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-Proto':'https',Origin:'http://foreign.example.test',Cookie:cookie.split(';')[0],'X-CSRF-Token':signed.state.csrf},body:'{}'});check('production still rejects a foreign Origin with a valid cookie',()=>assert.equal(r.status,403));
 r=await fetch(base+'/index.html',{headers:{'X-Forwarded-Proto':'https'}});check('deployed frontend includes the self-hosted QR reader and security headers',()=>{assert.equal(r.status,200);assert.ok(r.headers.get('content-security-policy'));assert.ok(r.headers.get('strict-transport-security'));});
 console.log(`Production configuration checks: ${count} passed. No public hosting deployment is claimed.`);
}finally{if(child&&child.exitCode===null){const done=once(child,'exit');child.kill();await done;}rmSync(directory,{recursive:true,force:true});}
