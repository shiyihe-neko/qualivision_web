import {readFile,writeFile,readdir,stat,mkdir,link,copyFile,open} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
const root=resolve('../outputs/non-ai-closeout-20270102'),source=join(root,'source'),backups=join(root,'backups');
const expected=JSON.parse(await readFile(join(source,'expected.json'),'utf8')),byKey=new Map(expected.files.map(f=>[f.key,f]));
const folders=await readdir(backups),incomplete=[];let complete;
for(const name of folders){try{await stat(join(backups,name,'manifest.json'));complete=name}catch{incomplete.push(name)}}
if(!complete)throw Error('No completed native backup found.');
const folder=join(backups,complete),manifest=JSON.parse(await readFile(join(folder,'manifest.json'),'utf8'));
if(!manifest.complete||manifest.files.length!==106)throw Error('Wrong native backup manifest.');
const exactProject=JSON.stringify(JSON.parse(await readFile(join(folder,'project.json'),'utf8')))===JSON.stringify(JSON.parse(await readFile(join(source,'project.json'),'utf8')));
if(!exactProject)throw Error('Native backup project differs from source.');
const files=[];const start=performance.now();
for(const item of manifest.files){
 const original=byKey.get(item.key);if(!original||original.path!==item.path||original.crc32!==item.crc32||original.bytes!==item.bytes)throw Error('Manifest differs from synthetic original inventory.');
 const hash=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(join(folder,item.entry))){hash.update(chunk);bytes+=chunk.length}
 const sha256=hash.digest('hex');if(sha256!==original.sha256||bytes!==original.bytes)throw Error('Backup original differs: '+item.path);
 files.push({key:item.key,bytes,sha256});
}
// Full-sized negative fixture. Unchanged synthetic files are hardlinked read-only
// inputs; the one damaged entry is a separate copy, so no source is modified.
const corrupt=join(root,'same-size-corrupt-backup');await mkdir(corrupt,{recursive:true});
for(const path of ['project.json','manifest.json',...manifest.files.map(f=>f.entry)]){
 const target=join(corrupt,path);await mkdir(dirname(target),{recursive:true});try{await stat(target);continue}catch{}
 if(path===manifest.files[0].entry){await copyFile(join(folder,path),target);const file=await open(target,'r+');try{const byte=Buffer.alloc(1);await file.read(byte,0,1,0);byte[0]^=1;await file.write(byte,0,1,0)}finally{await file.close()}}
 else await link(join(folder,path),target);
}
const result={passed:true,projectId:expected.projectId,completeDirectory:folder,originals:files.length,bytes:expected.bytes,exactProject,allOriginalsSHA256Match:true,verificationSeconds:(performance.now()-start)/1000,incompleteDirectoriesWithoutManifest:incomplete,negativeFixture:corrupt,files,at:new Date().toISOString()};
await writeFile(join(root,'evidence/native-backup-integrity.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({...result,files:undefined},null,2));
