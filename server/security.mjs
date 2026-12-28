import { randomBytes, createHmac, createCipheriv, createDecipheriv, timingSafeEqual, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
export const hash=value=>createHash('sha256').update(value).digest('hex');
export function base32(bytes) {
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0,out='';
 for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){out+=alphabet[(value>>>(bits-5))&31];bits-=5;}}
 if(bits)out+=alphabet[(value<<(5-bits))&31];return out;
}
function decode32(text){let bits=0,value=0,out=[];for(const c of text.toUpperCase().replace(/=+$/,'')){const n='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);if(n<0)throw Error('Invalid secret');value=(value<<5)|n;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}}return Buffer.from(out);}
export function totp(secret,time=Date.now(),digits=6){const step=BigInt(Math.floor(time/30000));const counter=Buffer.alloc(8);counter.writeBigUInt64BE(step);const mac=createHmac('sha1',decode32(secret)).update(counter).digest();const offset=mac[19]&15;return String((mac.readUInt32BE(offset)&0x7fffffff)%(10**digits)).padStart(digits,'0');}
export function otpStep(secret,code,last=-1,time=Date.now()){
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 const current=Math.floor(time/30000);
 for(const step of [current,current-1,current+1])if(step>last && timingSafeEqual(Buffer.from(code),Buffer.from(totp(secret,step*30000))))return step;
 return null;
}
export function secretBox(dataDir){
 let key;
 if(process.env.MFA_ENCRYPTION_KEY){if(!/^[a-f0-9]{64}$/i.test(process.env.MFA_ENCRYPTION_KEY))throw Error('MFA_ENCRYPTION_KEY must be 64 hex characters.');key=Buffer.from(process.env.MFA_ENCRYPTION_KEY,'hex');}
 else {if(process.env.NODE_ENV==='production')throw Error('MFA_ENCRYPTION_KEY is required in production.');const file=resolve(dataDir,'.mfa-key');if(!existsSync(file))writeFileSync(file,randomBytes(32),{flag:'wx',mode:0o600});key=readFileSync(file);}
 return {seal(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);const ciphertext=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64');},open(value){const bytes=Buffer.from(value,'base64'),decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');}};
}
