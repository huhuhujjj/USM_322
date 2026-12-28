import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAuth} from '../server/auth.mjs';
const directory=mkdtempSync(join(tmpdir(),'mutiara-demo-signup-')),previous=process.env.ENABLE_DEMO_SIGNUP;
const db=new DatabaseSync(':memory:');let passed=0;
const check=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
try{
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,salt TEXT,hash TEXT,role TEXT,org TEXT,requested_role TEXT DEFAULT 'RESIDENT');CREATE TABLE attempts(key TEXT PRIMARY KEY,count INTEGER,expires INTEGER);");
 const mail={configured:false,local:false,queue(){throw Error('No email should be queued');}};
 process.env.ENABLE_DEMO_SIGNUP='0';let auth=createAuth({db,dataDir:directory,mail,fail});
 await assert.rejects(auth.publicRoute('register',{},'https://demo.example','default'),{status:503});check('username-only signup is disabled unless explicitly enabled',()=>assert.equal(auth.demoSignup,false));
 process.env.ENABLE_DEMO_SIGNUP='1';auth=createAuth({db,dataDir:directory,mail,fail});
 await assert.rejects(auth.publicRoute('register',{username:'short',password:'123123'},'https://demo.example','short'),{status:400});check('public signup retains its strong password requirement',()=>{});
 const password='New-community-account-2026';
 const r=await auth.publicRoute('register',{username:'NewPerson',password,requestedRole:'GOV',role:'ADMIN',email:'not-collected@example.test',notifications:true},'https://demo.example','signup');
 const u=db.prepare("SELECT * FROM users WHERE username='newperson'").get();
 check('mail-free signup creates a sign-in-ready account',()=>{assert.equal(r.ok,true);assert.equal(r.requiresEmailVerification,false);assert.equal(u.email_verified,1);});
 check('requested Government identity never grants privileged access',()=>{assert.equal(u.role,'RESIDENT');assert.equal(u.org,'');assert.equal(u.requested_role,'GOV');});
 check('no unverified email is claimed and no notification is enabled',()=>{assert.equal(u.email,null);assert.equal(u.notifications,0);assert.equal(auth.profile({user_id:u.id}).email,'');assert.equal(db.prepare('SELECT count(*) AS n FROM auth_tokens').get().n,0);});
 check('new password is hashed and can be authenticated',()=>{assert.notEqual(u.hash,password);assert.ok(auth.passwordOK(u,password));});
 await assert.rejects(auth.publicRoute('register',{username:'NEWPERSON',password},'https://demo.example','duplicate'),{status:409});check('duplicate usernames are rejected ignoring case',()=>{});
 await assert.rejects(auth.publicRoute('forgot-password',{email:'unused@example.test'},'https://demo.example','recovery'),{status:503});check('mail-free signup does not enable broken email recovery',()=>{});
 console.log(`Demo signup checks: ${passed} passed.`);
}finally{db.close();if(previous===undefined)delete process.env.ENABLE_DEMO_SIGNUP;else process.env.ENABLE_DEMO_SIGNUP=previous;rmSync(directory,{recursive:true,force:true});}
