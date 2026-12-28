import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
if(process.env.NODE_ENV==='production')throw Error('Provision the production administrator explicitly with --create-user.');
const directory=resolve(process.env.DATA_DIR||'data'),file=resolve(directory,'admin-account.txt');
if(existsSync(file)){console.log('Administrator already provisioned. See data/admin-account.txt privately.');process.exit(0);}
mkdirSync(directory,{recursive:true});const password=randomBytes(18).toString('base64url');
const result=spawnSync(process.execPath,['server/server.mjs','--create-user','sysadmin','ADMIN'],{env:{...process.env,DATA_DIR:directory,MC_PASSWORD:password},encoding:'utf8'});
if(result.status!==0)throw Error(result.stderr);
writeFileSync(file,`LOCAL SYSTEM ADMINISTRATOR - do not publish\nUsername: sysadmin\nPassword: ${password}\n`,{mode:0o600});console.log('Administrator created; credentials saved privately in data/admin-account.txt.');
