import assert from 'node:assert/strict';
import {SMTPServer} from 'smtp-server';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMail} from '../server/mail.mjs';
const dir=mkdtempSync(join(tmpdir(),'mutiara-smtp-')),db=new DatabaseSync(':memory:');let received='';
const smtp=new SMTPServer({authOptional:true,disabledCommands:['STARTTLS'],onData(stream,session,callback){stream.on('data',chunk=>received+=chunk.toString());stream.on('end',callback);}});
try{
 await new Promise(resolve=>smtp.listen(0,'127.0.0.1',resolve));
 Object.assign(process.env,{NODE_ENV:'test',ENABLE_DEV_MAILBOX:'0',SMTP_HOST:'127.0.0.1',SMTP_PORT:String(smtp.server.address().port),SMTP_ALLOW_INSECURE:'1',MAIL_FROM:'no-reply@example.test'});
 const mail=createMail(db,dir);assert.equal(mail.configured,true);mail.queue('test-user','recipient@example.test','SMTP delivery verification','A local SMTP verification message.');
 for(let i=0;i<100 && !db.prepare("SELECT 1 FROM mail_outbox WHERE status='sent'").get();i++)await new Promise(resolve=>setTimeout(resolve,50));
 assert.match(received,/SMTP delivery verification/);assert.match(received,/A local SMTP verification message/);assert.equal(db.prepare('SELECT status FROM mail_outbox').get().status,'sent');assert.equal(db.prepare('SELECT body FROM mail_outbox').get().body,'');console.log('PASS Nodemailer sends through actual local SMTP and clears delivered link content');
}finally{await new Promise(resolve=>smtp.close(resolve));db.close();rmSync(dir,{recursive:true,force:true});}
