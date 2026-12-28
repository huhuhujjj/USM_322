import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
if (process.env.NODE_ENV === 'production') throw new Error('Provision production users individually.');
const dir=resolve(process.env.DATA_DIR || 'data');
mkdirSync(dir,{recursive:true});
const file=resolve(dir,'local-accounts.txt');
if(existsSync(file)) throw new Error('Local accounts already provisioned. See data/local-accounts.txt.');
let text='LOCAL COURSEWORK ACCOUNTS - do not publish this file\n\n';
for(const [user,role,org] of [['community','RESIDENT',''],['contractor1','CONTRACTOR','CTR-01'],['contractor2','CONTRACTOR','CTR-02'],['authority','GOV','']]) {
 const password=randomBytes(15).toString('base64url');
 const result=spawnSync(process.execPath,['server/server.mjs','--create-user',user,role,org],{env:{...process.env,DATA_DIR:dir,MC_PASSWORD:password},encoding:'utf8'});
 if(result.status!==0) throw new Error(result.stderr);
 text+=`${user} (${role}${org ? ', '+org:''})\nPassword: ${password}\n\n`;
}
writeFileSync(file,text,{mode:0o600});
const administrator=spawnSync(process.execPath,['tools/setup-admin.mjs'],{env:{...process.env,DATA_DIR:dir},encoding:'utf8'});if(administrator.status!==0)throw Error(administrator.stderr);
const events=spawnSync(process.execPath,['tools/setup-events.mjs','--sample'],{env:{...process.env,DATA_DIR:dir},encoding:'utf8'});if(events.status!==0)throw Error(events.stderr);
console.log('Local account details saved in data/local-accounts.txt (excluded from delivery).');
