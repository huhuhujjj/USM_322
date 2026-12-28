import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PDFDocument} from 'pdfkit';
import {scanAttachment} from '../server/scanner.mjs';

// Requires real ClamAV and current virus definitions; no clean-result test double.
const directory=mkdtempSync(join(tmpdir(),'mutiara-scanner-'));
function pdf(infected=false){return new Promise((resolve,reject)=>{
 const doc=new PDFDocument(),chunks=[];
 doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
 doc.text('Synthetic attachment scanner validation.');
 if(infected){const sample='X5O!P%@AP[4'+String.fromCharCode(92)+'PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';doc.file(Buffer.from(sample),{name:'eicar.com'});}
 doc.end();
});}
const env={...process.env};
try{
 const clean=await pdf();
 assert.equal((await scanAttachment(clean,directory)).status,'clean');console.log('PASS real ClamAV accepts a normal PDF');
 const infected=await pdf(true);
 await assert.rejects(()=>scanAttachment(infected,directory),e=>e.status===422);console.log('PASS real ClamAV rejects EICAR embedded in a valid PDF');
 process.env.AV_ENGINE='clamav';process.env.CLAMSCAN_PATH=join(directory,'missing-scanner');
 await assert.rejects(()=>scanAttachment(clean,directory),e=>e.status===503);console.log('PASS missing scanner fails closed');
 process.env.NODE_ENV='production';process.env.AV_ENGINE='test-clean';
 await assert.rejects(()=>scanAttachment(clean,directory),e=>e.status===503);console.log('PASS test double cannot accept files in production');
}finally{process.env=env;rmSync(directory,{recursive:true,force:true});}
