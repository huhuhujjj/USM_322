import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { base32, hash, secretBox, otpStep } from './security.mjs';
export function createAuth({db,dataDir,mail,fail}){
 const columns=new Set(db.prepare('PRAGMA table_info(users)').all().map(c=>c.name));
 for(const [column,type] of Object.entries({email:'TEXT',email_verified:'INTEGER NOT NULL DEFAULT 1',pending_email:'TEXT',mfa_secret:'TEXT',mfa_pending:'TEXT',mfa_pending_expires:'INTEGER',mfa_last_step:'INTEGER NOT NULL DEFAULT -1',notifications:'INTEGER NOT NULL DEFAULT 1'}))if(!columns.has(column))db.exec(`ALTER TABLE users ADD COLUMN ${column} ${type}`);
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL;
 CREATE TABLE IF NOT EXISTS auth_tokens(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),purpose TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS mfa_challenges(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS recovery_codes(user_id TEXT NOT NULL REFERENCES users(id),hash TEXT NOT NULL,PRIMARY KEY(user_id,hash));`);
 const box=secretBox(dataDir),random=()=>randomBytes(32).toString('hex');
 const demoSignup=process.env.ENABLE_DEMO_SIGNUP==='1'&&!mail.configured;
 const user=id=>db.prepare('SELECT * FROM users WHERE id=?').get(id);
 const passwordOK=(u,password)=>typeof password==='string'&&password.length<=200&&timingSafeEqual(scryptSync(password,u.salt,64),Buffer.from(u.hash,'hex'));
 function strong(password){if(typeof password!=='string'||password.length<12||password.length>200)fail(400,'Use a password between 12 and 200 characters.');}
 function email(value){if(typeof value!=='string'||value.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(value)||/[\r\n]/.test(value))fail(400,'Enter a valid email address.');return value.toLowerCase();}
 function rate(key,max=8){key=hash('auth:'+key);const row=db.prepare('SELECT * FROM attempts WHERE key=?').get(key),now=Date.now();if(row?.expires>now&&row.count>=max)fail(429,'Too many attempts. Try again in 15 minutes.');db.prepare('INSERT OR REPLACE INTO attempts VALUES(?,?,?)').run(key,row?.expires>now?row.count+1:1,row?.expires>now?row.expires:now+900000);}
 function issue(u,purpose,origin){const raw=random();db.prepare('DELETE FROM auth_tokens WHERE user_id=? AND purpose=?').run(u.id,purpose);db.prepare('INSERT INTO auth_tokens VALUES(?,?,?,?)').run(hash(raw),u.id,purpose,Date.now()+(purpose==='reset'?30:60)*60000);return `${origin}/index.html#${purpose==='reset'?'reset-password':'verify-email'}?token=${raw}`;}
 function token(raw,purpose){if(typeof raw!=='string'||!/^[a-f0-9]{64}$/.test(raw))fail(400,'Invalid or expired link.');const t=db.prepare('SELECT * FROM auth_tokens WHERE id=? AND purpose=? AND expires>?').get(hash(raw),purpose,Date.now());if(!t)fail(400,'Invalid or expired link.');return t;}
 function verifyFactor(u,code){
  if(!u.mfa_secret)return true;
  const step=otpStep(box.open(u.mfa_secret),code,u.mfa_last_step);
  if(step!==null){db.prepare('UPDATE users SET mfa_last_step=? WHERE id=? AND mfa_last_step<?').run(step,u.id,step);return true;}
  if(typeof code==='string'&&/^[a-f0-9]{24}$/i.test(code)){const r=db.prepare('DELETE FROM recovery_codes WHERE user_id=? AND hash=?').run(u.id,hash(u.id+':'+code.toLowerCase()));return r.changes===1;}
  return false;
 }
 function reauth(session,input){rate('reauth:'+session.user_id);const u=user(session.user_id);if(!passwordOK(u,input.password)||!verifyFactor(u,input.code))fail(403,'Password or verification code is incorrect.');return u;}
 return {user,passwordOK,verifyFactor,rate,reauth,demoSignup,
  challenge(u){const raw=random();db.prepare('INSERT INTO mfa_challenges(id,user_id,expires) VALUES(?,?,?)').run(hash(raw),u.id,Date.now()+300000);return raw;},
  completeChallenge(input){const row=db.prepare('SELECT * FROM mfa_challenges WHERE id=?').get(hash(String(input.challenge||'')));if(!row||row.expires<=Date.now()||row.attempts>=5)fail(401,'Verification expired. Sign in again.');rate('mfa:'+row.user_id);db.prepare('UPDATE mfa_challenges SET attempts=attempts+1 WHERE id=?').run(row.id);const u=user(row.user_id);if(!verifyFactor(u,input.code))fail(401,'Invalid or already-used verification code.');db.prepare('DELETE FROM mfa_challenges WHERE id=?').run(row.id);return u;},
  async publicRoute(path,input,origin,ip){
   rate(path+':'+ip);
   if(path==='register'&&demoSignup){
    if(typeof input.username!=='string'||!/^[a-zA-Z0-9_-]{3,40}$/.test(input.username))fail(400,'Username must contain 3–40 letters, numbers, underscores or hyphens.');
    strong(input.password);const username=input.username.toLowerCase();
    if(db.prepare('SELECT 1 FROM users WHERE username=?').get(username))fail(409,'This username is unavailable.');
    const salt=random(),id=random(),requested=['CONTRACTOR','GOV'].includes(input.requestedRole)?input.requestedRole:'RESIDENT';
    // Username-only demo accounts have no email to claim or verify, like provisioned accounts.
    db.prepare('INSERT INTO users(id,username,salt,hash,role,org,email,email_verified,notifications,requested_role) VALUES(?,?,?,?,?,?,NULL,1,0,?)').run(id,username,salt,scryptSync(input.password,salt,64).toString('hex'),'RESIDENT','',requested);
    return {ok:true,requiresEmailVerification:false,msg:'Account created. Sign in through Community User. Project identities still require proof and administrator approval.'};
   }
   if(!mail.configured)fail(503,'Email service is not configured. Contact the administrator.');
   if(path==='register'){
    if(typeof input.username!=='string'||!/^[a-zA-Z0-9_-]{3,40}$/.test(input.username))fail(400,'Username must contain 3–40 letters, numbers, underscores or hyphens.');strong(input.password);const address=email(input.email),username=input.username.toLowerCase();
    if(db.prepare('SELECT 1 FROM users WHERE username=?').get(username))fail(409,'This username is unavailable.');
    if(!db.prepare('SELECT 1 FROM users WHERE email=?').get(address)){
     const salt=random(),id=random();db.prepare('INSERT INTO users(id,username,salt,hash,role,org,email,email_verified,notifications) VALUES(?,?,?,?,?,?,?,?,?)').run(id,username,salt,scryptSync(input.password,salt,64).toString('hex'),'RESIDENT','',address,0,input.notifications===true?1:0);
     const requested=['CONTRACTOR','GOV'].includes(input.requestedRole)?input.requestedRole:'RESIDENT';db.prepare('UPDATE users SET requested_role=? WHERE id=?').run(requested,id);
     const u=user(id);mail.queue(id,address,'Verify your Mutiara Connect account',`Confirm your email within 60 minutes:\n${issue(u,'verify',origin)}\n\nIf you did not request this account, ignore this message.`);
    }
    return {ok:true,msg:mail.local?'Registration received. Check the local test mailbox to verify your email.':'Registration received. Check your email to verify the account.'};
   }
   if(path==='forgot-password'||path==='resend-verification'){
    const address=email(input.email),u=db.prepare('SELECT * FROM users WHERE email=?').get(address);
    if(u&&(path==='forgot-password'?u.email_verified:!u.email_verified))mail.queue(u.id,u.email,path==='forgot-password'?'Reset your Mutiara Connect password':'Verify your Mutiara Connect account',`${path==='forgot-password'?'Reset within 30 minutes':'Verify within 60 minutes'}:\n${issue(u,path==='forgot-password'?'reset':'verify',origin)}\n\nIgnore this message if you did not request it.`);
    return {ok:true,msg:mail.local?'If an eligible account exists, its link is in the local test mailbox.':'If an eligible account exists, an email has been queued.'};
   }
   if(path==='verify-email'){
    const t=token(input.token,'verify'),u=user(t.user_id);
    if(u.pending_email&&db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').get(u.pending_email,u.id))fail(409,'Email is already in use.');
    db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET email=COALESCE(pending_email,email),pending_email=NULL,email_verified=1 WHERE id=?').run(u.id);db.prepare('DELETE FROM auth_tokens WHERE id=?').run(t.id);if(u.pending_email)db.prepare("DELETE FROM auth_tokens WHERE user_id=? AND purpose='reset'").run(u.id);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
    return {ok:true,msg:'Email verified. You can now sign in.'};
   }
   if(path==='reset-password'){
    strong(input.password);const t=token(input.token,'reset'),u=user(t.user_id);
    if(!verifyFactor(u,input.code))fail(401,'An authenticator or unused recovery code is required.');
    const salt=random();db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt,scryptSync(input.password,salt,64).toString('hex'),u.id);db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(u.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);db.prepare('DELETE FROM mfa_challenges WHERE user_id=?').run(u.id);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
    mail.queue(u.id,u.email,'Mutiara Connect password changed','Your password was changed and previous sessions were signed out. If this was not you, contact the administrator.');return {ok:true,msg:'Password changed. Sign in with your new password.'};
   }
   fail(404,'Unknown authentication route.');
  },
  async accountRoute(path,session,input,origin){
   if(path==='account/preferences'){if(typeof input.notifications!=='boolean')fail(400,'Choose a notification preference.');db.prepare('UPDATE users SET notifications=? WHERE id=?').run(input.notifications?1:0,session.user_id);return {ok:true,msg:'Notification preference saved.'};}
   if(path==='account/email'){if(!mail.configured)fail(503,'Email service is not configured.');const u=reauth(session,input),address=email(input.email);if(db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').get(address,u.id))fail(409,'Email unavailable.');db.prepare('UPDATE users SET pending_email=? WHERE id=?').run(address,u.id);mail.queue(u.id,address,'Verify your Mutiara Connect email',`Verify the new address within 60 minutes:\n${issue(u,'verify',origin)}`);return {ok:true,msg:mail.local?'Verification link saved to the local test mailbox.':'Verification email queued.'};}
   if(path==='mfa/setup'){const u=reauth(session,input);if(u.mfa_secret)fail(409,'MFA is already enabled.');const secret=base32(randomBytes(20));db.prepare('UPDATE users SET mfa_pending=?,mfa_pending_expires=? WHERE id=?').run(box.seal(secret),Date.now()+600000,u.id);const uri=`otpauth://totp/${encodeURIComponent('Mutiara Connect:'+u.username)}?secret=${secret}&issuer=Mutiara%20Connect&algorithm=SHA1&digits=6&period=30`;return {ok:true,secret,qr:await QRCode.toDataURL(uri),msg:'Scan the QR code, then enter its six-digit code to enable MFA.'};}
   if(path==='mfa/enable'){rate('enable:'+session.user_id);const u=user(session.user_id);if(!u.mfa_pending||u.mfa_pending_expires<Date.now())fail(400,'Setup expired. Start again.');const step=otpStep(box.open(u.mfa_pending),input.code);if(step===null)fail(400,'Invalid authenticator code.');const codes=Array.from({length:8},()=>randomBytes(12).toString('hex'));db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET mfa_secret=mfa_pending,mfa_pending=NULL,mfa_last_step=? WHERE id=?').run(step,u.id);db.prepare('DELETE FROM recovery_codes WHERE user_id=?').run(u.id);for(const code of codes)db.prepare('INSERT INTO recovery_codes VALUES(?,?)').run(u.id,hash(u.id+':'+code));db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(u.id,session.id);db.prepare('DELETE FROM mfa_challenges WHERE user_id=?').run(u.id);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return {ok:true,codes,msg:'MFA enabled. Save these one-use recovery codes privately.'};}
   if(path==='mfa/disable'){const u=reauth(session,input);db.prepare('UPDATE users SET mfa_secret=NULL,mfa_pending=NULL,mfa_last_step=-1 WHERE id=?').run(u.id);db.prepare('DELETE FROM recovery_codes WHERE user_id=?').run(u.id);db.prepare('DELETE FROM mfa_challenges WHERE user_id=?').run(u.id);db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(u.id,session.id);return {ok:true,msg:'MFA disabled. Other sessions have been signed out.'};}
   fail(404,'Unknown account route.');
  },
  profile(session){if(!session)return null;const u=user(session.user_id);return {email:u.email_verified?u.email||'':'',pendingEmail:u.pending_email||'',mfaEnabled:!!u.mfa_secret,notifications:!!u.notifications,requestedRole:u.requested_role||'RESIDENT'};}
 };
}
