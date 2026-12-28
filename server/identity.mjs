import {randomBytes} from 'node:crypto';
import {scanAttachment} from './scanner.mjs';

export function createIdentity({db,dataDir,auth,mail,fail}) {
 const columns=new Set(db.prepare('PRAGMA table_info(users)').all().map(c=>c.name));
 if(!columns.has('requested_role'))db.exec("ALTER TABLE users ADD COLUMN requested_role TEXT NOT NULL DEFAULT 'RESIDENT'");
 db.exec(`CREATE TABLE IF NOT EXISTS identity_documents(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,body BLOB NOT NULL,scan TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS identity_requests(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),requested_role TEXT NOT NULL,full_name TEXT NOT NULL,organisation TEXT NOT NULL,reference TEXT NOT NULL,reason TEXT NOT NULL,proof_id TEXT NOT NULL UNIQUE REFERENCES identity_documents(id),status TEXT NOT NULL,reviewer_id TEXT REFERENCES users(id),review_note TEXT NOT NULL DEFAULT '',assigned_org TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL,reviewed INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS identity_one_pending ON identity_requests(user_id) WHERE status='Pending';`);
 const token=()=>randomBytes(32).toString('hex');
 function identifier(value){if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))fail(400,'Invalid application or proof reference.');return value;}
 function text(value,label,max,min=2){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)fail(400,`${label} must contain ${min}–${max} characters.`);return value.trim();}
 function applicant(session){const u=auth.user(session.user_id);if(u?.role!=='RESIDENT')fail(403,'Only Community accounts can apply for a project role.');if(!u.email||!u.email_verified)fail(403,'Verify an email address in Account & Security first.');return u;}
 const rows=where=>db.prepare(`SELECT r.*,u.username,u.email,d.name AS proof_name,reviewer.username AS reviewer_name FROM identity_requests r JOIN users u ON u.id=r.user_id JOIN identity_documents d ON d.id=r.proof_id LEFT JOIN users reviewer ON reviewer.id=r.reviewer_id ${where} ORDER BY r.created DESC,r.rowid DESC`);
 function publicRow(r){return {...r,proofUrl:'/api/identity/files/'+r.proof_id};}
 function state(session){if(!session)return {identityApplication:null,identityRequests:[]};const all=session.role==='ADMIN'?rows('').all():rows('WHERE r.user_id=?').all(session.user_id);return {identityApplication:session.role==='ADMIN'?null:all[0]?publicRow(all[0]):null,identityRequests:session.role==='ADMIN'?all.map(publicRow):[]};}
 return {state,
  async upload(session,input,stillCurrent){
   applicant(session);auth.rate('identity-upload:'+session.user_id,10);
   if(db.prepare("SELECT 1 FROM identity_requests WHERE user_id=? AND status='Pending'").get(session.user_id))fail(409,'Your application is already awaiting review.');
   if(typeof input.name!=='string'||input.name.length>150||!/^.+\.pdf$/i.test(input.name)||typeof input.base64!=='string')fail(400,'Upload a PDF proof up to 5 MB.');
   const bytes=Buffer.from(input.base64,'base64');if(bytes.length>5*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')fail(400,'Upload a PDF proof up to 5 MB.');
   const scan=await scanAttachment(bytes,dataDir);if(!stillCurrent())fail(401,'Your session ended during scanning. Sign in and try again.');applicant(session);
   const id=token();db.prepare('INSERT INTO identity_documents VALUES(?,?,?,?,?,?)').run(id,session.user_id,input.name,bytes,JSON.stringify(scan),Date.now());return {ok:true,proof:{id,name:input.name},msg:'Proof scanned and ready. Submit the application below.'};
  },
  submit(session,input){
   applicant(session);auth.rate('identity-submit:'+session.user_id);
   if(!['CONTRACTOR','GOV'].includes(input.requestedRole))fail(400,'Choose Contractor or Government Authority.');
   const fullName=text(input.fullName,'Applicant name',100),organisation=text(input.organisation,'Company or department',160),reference=text(input.reference,'Registration or authorization reference',120),reason=text(input.reason,'Application reason',1000,10);
   const file=db.prepare('SELECT * FROM identity_documents WHERE id=? AND owner_id=?').get(identifier(input.proofId),session.user_id);if(!file)fail(400,'Upload your own proof PDF first.');
   const scan=JSON.parse(file.scan);if(scan.status!=='clean'&&!(process.env.NODE_ENV==='test'&&scan.status==='clean-test-only'))fail(400,'Proof must pass virus scanning.');
   if(db.prepare("SELECT 1 FROM identity_requests WHERE user_id=? AND status='Pending'").get(session.user_id))fail(409,'Your application is already awaiting review.');
   if(db.prepare('SELECT 1 FROM identity_requests WHERE proof_id=?').get(file.id))fail(400,'Upload a fresh proof for this application.');
   db.prepare('INSERT INTO identity_requests(id,user_id,requested_role,full_name,organisation,reference,reason,proof_id,status,created) VALUES(?,?,?,?,?,?,?,?,?,?)').run(token(),session.user_id,input.requestedRole,fullName,organisation,reference,reason,file.id,'Pending',Date.now());
   db.prepare('UPDATE users SET requested_role=? WHERE id=?').run(input.requestedRole,session.user_id);return {ok:true,msg:'Application submitted. You keep Community access while the administrator reviews it.'};
  },
  review(session,input,origin){
   if(session.role!=='ADMIN')fail(403,'System administrator access required.');
   if(!['Approved','Returned'].includes(input.decision))fail(400,'Choose Approve or Return for correction.');
   const note=text(input.note,'Review note',1000,5),r=db.prepare('SELECT * FROM identity_requests WHERE id=?').get(identifier(input.id));if(!r)fail(404,'Application not found.');if(r.status!=='Pending')fail(409,'This application has already been reviewed.');
   if(r.user_id===session.user_id)fail(403,'You cannot review your own application.');
   auth.reauth(session,input);const u=auth.user(r.user_id);if(u.role!=='RESIDENT'||!u.email_verified)fail(409,'Applicant account changed. Refresh before reviewing.');
   const org=input.decision==='Approved'&&r.requested_role==='CONTRACTOR'?input.assignedOrg:'';
   if(input.decision==='Approved'&&r.requested_role==='CONTRACTOR'&&!['CTR-01','CTR-02'].includes(org))fail(400,'Assign an existing contractor organisation.');
   const now=Date.now();db.exec('BEGIN IMMEDIATE');try{
    db.prepare('UPDATE identity_requests SET status=?,reviewer_id=?,review_note=?,assigned_org=?,reviewed=? WHERE id=?').run(input.decision,session.user_id,note,org,now,r.id);
    if(input.decision==='Approved'){db.prepare('UPDATE users SET role=?,org=? WHERE id=?').run(r.requested_role,org,u.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);db.prepare('DELETE FROM mfa_challenges WHERE user_id=?').run(u.id);}
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   try{mail.queue(u.id,u.email,'Your Mutiara Connect identity application was reviewed',`Application ${r.id}: ${input.decision}. Sign in to see the review. ${input.decision==='Approved'?'Select your approved project portal.':''}\n${origin}/index.html`);}catch{console.error('Identity review notification could not be queued.');}
   return {ok:true,msg:input.decision==='Approved'?'Identity approved. The applicant must sign in through the approved portal.':'Application returned. The applicant can correct the details and submit new proof.'};
  },
  file(session,id){if(!session)fail(401,'Sign in required.');const file=db.prepare('SELECT * FROM identity_documents WHERE id=?').get(id);if(!file||!(file.owner_id===session.user_id||(session.role==='ADMIN'&&db.prepare('SELECT 1 FROM identity_requests WHERE proof_id=?').get(id))))fail(404,'Proof not found.');return file;}
 };
}
