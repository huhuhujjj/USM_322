import nodemailer from 'nodemailer';
import { randomBytes } from 'node:crypto';
import { secretBox } from './security.mjs';
export function createMail(db,dataDir){
 const box=secretBox(dataDir);
 db.exec(`CREATE TABLE IF NOT EXISTS mail_outbox(id TEXT PRIMARY KEY,user_id TEXT,recipient TEXT NOT NULL,subject TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);`);
 const local=process.env.ENABLE_DEV_MAILBOX==='1'&&process.env.NODE_ENV!=='production';
 const smtp=process.env.SMTP_HOST ? nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',requireTLS:process.env.NODE_ENV==='production'||process.env.SMTP_ALLOW_INSECURE!=='1',auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}:undefined,connectionTimeout:10000,socketTimeout:15000}) : null;
 let working=false;
 async function flush(){
  if(working||!smtp)return;working=true;
  try{for(const row of db.prepare("SELECT * FROM mail_outbox WHERE status IN ('pending','retry') AND next_attempt<=? AND attempts<5 ORDER BY created LIMIT 10").all(Date.now())){
   try{await smtp.sendMail({from:process.env.MAIL_FROM,to:row.recipient,subject:row.subject,text:box.open(row.body),disableFileAccess:true,disableUrlAccess:true});db.prepare("UPDATE mail_outbox SET status='sent',body='',attempts=attempts+1 WHERE id=?").run(row.id);}
   catch{db.prepare("UPDATE mail_outbox SET status='retry',attempts=attempts+1,next_attempt=? WHERE id=?").run(Date.now()+60000*(row.attempts+1),row.id);}
  }}finally{working=false;}
 }
 const timer=setInterval(()=>void flush(),30000);timer.unref();
 return {configured:!!(local||(smtp&&process.env.MAIL_FROM)),local,
  queue(userId,to,subject,text){
   if(!to||/[\r\n]/.test(to)||!this.configured)return false;
   db.prepare('INSERT INTO mail_outbox(id,user_id,recipient,subject,body,status,created) VALUES(?,?,?,?,?,?,?)').run(randomBytes(16).toString('hex'),userId||null,to,subject,box.seal(text),local?'local-test':'pending',Date.now());
   void flush();return true;
  },flush,
  listLocal(){return local?db.prepare('SELECT id,recipient,subject,body,status,created FROM mail_outbox ORDER BY created DESC LIMIT 50').all().map(row=>({...row,body:box.open(row.body)})):[];}
 };
}
