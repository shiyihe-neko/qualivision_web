import {createHash} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative} from 'node:path';
export function buildIdentity(root){
 const files=[];function walk(dir){for(const item of readdirSync(dir,{withFileTypes:true})){const p=join(dir,item.name);if(item.isDirectory())walk(p);else if(/\.(tsx?|css|js)$/.test(item.name))files.push(p)}}
 walk(join(root,'prototype'));
 for(const name of ['package.json','package-lock.json','vite.config.ts'])files.push(join(root,name));
 const hash=createHash('sha256');for(const p of files.sort()){hash.update(relative(root,p));hash.update('\0');hash.update(readFileSync(p));hash.update('\0')}
 return 'qv-'+JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version+'-'+hash.digest('hex').slice(0,16);
}
