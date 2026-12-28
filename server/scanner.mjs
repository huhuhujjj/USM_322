import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createConnection } from 'node:net';
function unavailable(){return Object.assign(new Error('Virus scanning is unavailable. The attachment was not accepted; please try again later.'),{status:503});}
let active=0;
export async function scanAttachment(bytes,dataDir){if(active>=2)throw unavailable();active++;try{return await performScan(bytes,dataDir);}finally{active--;}}
async function performScan(bytes,dataDir){
 const engine=process.env.AV_ENGINE||'clamav';
 if(engine==='test-clean'&&process.env.NODE_ENV==='test')return {engine:'test-double',status:'clean-test-only',at:Date.now()};
 if(engine==='clamd'){
  return await new Promise((resolve,reject)=>{
   const socket=createConnection({host:process.env.CLAMD_HOST||'127.0.0.1',port:Number(process.env.CLAMD_PORT||3310)});let response='';
   socket.setTimeout(60000,()=>socket.destroy(unavailable()));socket.on('error',()=>reject(unavailable()));
   socket.on('connect',()=>{socket.write('zINSTREAM\0');for(let i=0;i<bytes.length;i+=65536){const chunk=bytes.subarray(i,i+65536),size=Buffer.alloc(4);size.writeUInt32BE(chunk.length);socket.write(size);socket.write(chunk);}socket.write(Buffer.alloc(4));});
   socket.on('data',data=>{response+=data.toString();if(response.includes('\0'))socket.end();});
   socket.on('end',()=>{if(/ FOUND/.test(response))reject(Object.assign(new Error('The attachment was rejected by the virus scanner.'),{status:422}));else if(/: OK\0/.test(response))resolve({engine:'ClamAV daemon',status:'clean',at:Date.now()});else reject(unavailable());});
  });
 }
 if(engine!=='clamav')throw unavailable();
 const dir=await mkdtemp(resolve(dataDir,'scan-')),file=resolve(dir,'attachment.pdf');
 try{
  await writeFile(file,bytes,{mode:0o600});
  const args=['--no-summary','--stdout','--infected','--max-filesize=6M','--max-scansize=25M','--alert-exceeds-max=yes','--alert-encrypted=yes',...(process.env.CLAMAV_DATABASE?['--database='+process.env.CLAMAV_DATABASE]:[]),file];
  const code=await new Promise((resolve,reject)=>{const child=spawn(process.env.CLAMSCAN_PATH||'clamscan',args,{windowsHide:true,stdio:'ignore'});const timer=setTimeout(()=>{child.kill();reject(unavailable());},60000);child.on('error',()=>{clearTimeout(timer);reject(unavailable());});child.on('exit',code=>{clearTimeout(timer);resolve(code);});});
  if(code===1)throw Object.assign(new Error('The attachment was rejected by the virus scanner.'),{status:422});
  if(code!==0)throw unavailable();
  return {engine:'ClamAV',status:'clean',at:Date.now()};
 }finally{await rm(dir,{recursive:true,force:true});}
}
