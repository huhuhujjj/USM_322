import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {base32,totp,otpStep} from '../server/security.mjs';
const directory=mkdtempSync(join(tmpdir(),'mutiara-auth-')),password='Initial-test-password-2026',nextPassword='Changed-test-password-2026';
const env={...process.env,DATA_DIR:directory,PORT:'0',HOST:'127.0.0.1',MC_PASSWORD:password,ENABLE_DEV_MAILBOX:'1',NODE_ENV:'test',AV_ENGINE:'test-clean'};
let child,base,count=0;
function check(name,run){run();count++;console.log('PASS '+name);}
async function call(path,data,auth={}){const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{Origin:base,'Content-Type':'application/json',Cookie:auth.cookie||'','X-CSRF-Token':auth.csrf||''},body:data===undefined?undefined:JSON.stringify(data)});const buffer=Buffer.from(await r.arrayBuffer());return {status:r.status,body:(r.headers.get('content-type')||'').includes('json')?JSON.parse(buffer):buffer,cookie:r.headers.get('set-cookie')};}
const session=r=>({cookie:r.cookie.split(';')[0],csrf:r.body.state.csrf});
async function messages(){return (await call('dev/mailbox')).body.messages;}
function tokenFrom(message,kind){return message.body.match(new RegExp('#'+kind+'\\?token=([a-f0-9]{64})'))[1];}
try{
 check('RFC 6238 SHA1 reference vectors',()=>{const secret=base32(Buffer.from('12345678901234567890'));for(const [seconds,value] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']])assert.equal(totp(secret,seconds*1000,8),value);assert.equal(otpStep(secret,totp(secret,59000),1,59000),null);});
 const provision=spawnSync(process.execPath,['server/server.mjs','--create-user','admin','GOV'],{env,encoding:'utf8'});assert.equal(provision.status,0,provision.stderr);
 child=spawn(process.execPath,['server/server.mjs'],{env,stdio:['ignore','pipe','pipe']});child.stderr.on('data',b=>process.stderr.write(b));
 const text=await new Promise((resolve,reject)=>{child.stdout.once('data',b=>resolve(b.toString()));child.once('exit',()=>reject(Error('Server exited')));});base='http://127.0.0.1:'+JSON.parse(text.match(/listening on (.*)/)[1]).port;
 let r=await call('register',{username:'newcitizen',email:'citizen@example.test',password,role:'GOV',notifications:true});check('public signup is accepted without granting a privileged role',()=>assert.equal(r.body.ok,true));
 r=await call('login',{username:'newcitizen',password,portal:'RESIDENT'});check('unverified account cannot sign in',()=>assert.equal(r.status,403));
 let mail=(await messages()).find(m=>m.subject.includes('Verify your'));const verifyToken=tokenFrom(mail,'verify-email');
 r=await call('verify-email',{token:verifyToken});check('one-use verification activates the email',()=>assert.equal(r.body.ok,true));
 r=await call('verify-email',{token:verifyToken});check('verification token cannot be replayed',()=>assert.equal(r.status,400));
 r=await call('login',{username:'newcitizen',password,portal:'RESIDENT'});let citizen=session(r);check('registered account is Community and has verified email',()=>{assert.equal(r.body.state.role,'RESIDENT');assert.equal(r.body.state.account.email,'citizen@example.test');});
 r=await call('mfa/setup',{password:'incorrect'},citizen);check('MFA setup requires correct current password',()=>assert.equal(r.status,403));
 r=await call('mfa/setup',{password},citizen);const setup=r.body;check('MFA enrollment returns QR and a manual setup key',()=>{assert.ok(setup.secret);assert.match(setup.qr,/^data:image\/png;base64,/);});
 r=await call('mfa/enable',{code:'bad'},citizen);check('MFA cannot activate with an invalid code',()=>assert.equal(r.status,400));
 const oldPasswordSession=session(await call('login',{username:'newcitizen',password,portal:'RESIDENT'}));
 r=await call('mfa/enable',{code:totp(setup.secret)},citizen);const codes=r.body.codes;check('MFA confirmation creates eight recovery codes',()=>{assert.equal(r.body.state.account.mfaEnabled,true);assert.equal(codes.length,8);});
 r=await call('refresh',{},oldPasswordSession);check('enabling MFA revokes other password-only sessions',()=>assert.equal(r.status,401));
 const inspect=new DatabaseSync(join(directory,'mutiara.sqlite'));let row=inspect.prepare('SELECT * FROM users WHERE username=?').get('newcitizen');check('MFA secret and recovery codes are not stored in plaintext',()=>{assert.notEqual(row.mfa_secret,setup.secret);assert.notEqual(inspect.prepare('SELECT hash FROM recovery_codes LIMIT 1').get().hash,codes[0]);});inspect.close();
 r=await call('login',{username:'newcitizen',password,portal:'RESIDENT'});const challenge=r.body.challenge;check('password alone yields no authenticated session when MFA is enabled',()=>{assert.equal(r.body.mfaRequired,true);assert.equal(r.cookie,null);});
 r=await call('mfa/login',{challenge,code:totp(setup.secret)});check('enrollment OTP cannot be immediately reused for login',()=>assert.equal(r.status,401));
 r=await call('mfa/login',{challenge,code:codes[0]});citizen=session(r);check('unused recovery code completes MFA sign-in',()=>assert.equal(r.body.state.entered,true));
 r=await call('mfa/login',{challenge,code:codes[1]});check('completed MFA challenge cannot be replayed',()=>assert.equal(r.status,401));
 r=await call('login',{username:'newcitizen',password,portal:'RESIDENT'});const secondChallenge=r.body.challenge;
 r=await call('mfa/login',{challenge:secondChallenge,code:codes[0]});check('recovery code cannot be reused',()=>assert.equal(r.status,401));
 const known=await call('forgot-password',{email:'citizen@example.test'}),unknown=await call('forgot-password',{email:'unknown@example.test'});check('password recovery does not reveal account existence',()=>assert.deepEqual(known.body,unknown.body));
 mail=(await messages()).find(m=>m.subject==='Reset your Mutiara Connect password');const resetToken=tokenFrom(mail,'reset-password');
 r=await call('reset-password',{token:resetToken,password:nextPassword});check('email reset cannot bypass existing MFA',()=>assert.equal(r.status,401));
 r=await call('reset-password',{token:resetToken,password:nextPassword,code:codes[2]});check('valid reset and recovery code changes password',()=>assert.equal(r.body.ok,true));
 r=await call('reset-password',{token:resetToken,password:nextPassword,code:codes[3]});check('password reset token cannot be reused',()=>assert.equal(r.status,400));
 r=await call('refresh',{},citizen);check('password reset revokes old sessions',()=>assert.equal(r.status,401));
 r=await call('login',{username:'newcitizen',password,portal:'RESIDENT'});check('old password is rejected after reset',()=>assert.equal(r.status,401));
 r=await call('login',{username:'newcitizen',password:nextPassword,portal:'RESIDENT'});check('new password retains MFA requirement',()=>assert.equal(r.body.mfaRequired,true));
 r=await call('mfa/login',{challenge:r.body.challenge,code:codes[3]});citizen=session(r);
 r=await call('mfa/disable',{password:nextPassword,code:codes[4]},citizen);check('MFA can be disabled only after password and factor verification',()=>assert.equal(r.body.state.account.mfaEnabled,false));
 r=await call('action',{method:'submitFeedback',args:[{type:'Traffic',location:'Test corridor',message:'Please check the new crossing signs.'}]},citizen);assert.equal(r.body.ok,true);const id=r.body.item.id;
 let admin=session(await call('login',{username:'admin',password,portal:'GOV'}));
 const before=(await messages()).length;r=await call('action',{method:'updateFeedbackStatus',args:[id,'Resolved','Checked.']},admin);check('feedback update queues an email notification',()=>assert.equal(r.body.ok,true));let after=await messages();check('notification targets verified author and does not include private feedback',()=>{assert.equal(after.length,before+1);const msg=after[0];assert.equal(msg.recipient,'citizen@example.test');assert.ok(!msg.body.includes('Please check'));});
 await call('account/preferences',{notifications:false},citizen);const quiet=(await messages()).length;await call('action',{method:'updateFeedbackStatus',args:[id,'Resolved','Second check.']},admin);const quietAfter=(await messages()).length;check('email opt-out prevents further business notifications',()=>assert.equal(quietAfter,quiet));
 r=await call('export.pdf',undefined,admin);check('authority export returns a real PDF document',()=>{assert.equal(r.status,200);assert.equal(r.body.subarray(0,5).toString(),'%PDF-');assert.ok(r.body.length>1000);});
 writeFileSync(join(directory,'analytics.pdf'),r.body);
 r=await call('export.pdf',undefined,citizen);check('community account cannot export authority PDF',()=>assert.equal(r.status,403));
 const priorMailIds=new Set((await messages()).map(m=>m.id));await call('forgot-password',{email:'citizen@example.test'});
 const priorAddressReset=tokenFrom((await messages()).find(m=>m.subject==='Reset your Mutiara Connect password'&&!priorMailIds.has(m.id)),'reset-password');
 r=await call('account/email',{email:'new-address@example.test',password:nextPassword},citizen);assert.equal(r.body.ok,true);
 const newAddressVerify=tokenFrom((await messages()).find(m=>m.subject==='Verify your Mutiara Connect email'),'verify-email');
 r=await call('verify-email',{token:newAddressVerify});check('new email address is activated only by its verification link',()=>assert.equal(r.body.ok,true));
 r=await call('reset-password',{token:priorAddressReset,password:nextPassword});check('email change invalidates reset links sent to the previous address',()=>assert.equal(r.status,400));
 console.log(`\nAccount/service integration checks: ${count} passed.`);
}finally{if(child&&child.exitCode===null){const done=once(child,'exit');child.kill();await done;}rmSync(directory,{recursive:true,force:true});}
