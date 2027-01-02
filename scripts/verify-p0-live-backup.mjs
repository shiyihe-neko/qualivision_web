// Verify the actual app-downloaded, synthetic-only P0 cloud/ZIP artifacts.
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const temp=await mkdtemp(join(tmpdir(),'qv-p0-live-'));
try{
 await build({stdin:{contents:`
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readLocalArchive} from './prototype/projectArchive';
import {writeDirectoryBackup,readDirectoryBackup} from './prototype/directoryBackup';
import {reportFacts} from './prototype/reportChecks';
const output=process.argv[2];
const json=async name=>JSON.parse(await readFile(join(output,name),'utf8'));
const current=await json('final-local-project.json'),cloud=await json('fresh-cloud-project.json'),baseline=await json('baseline-project.json');
assert.equal(current.id,'synthetic-p0-live-20270101-01');assert.deepEqual(current,cloud);
const zip=await readLocalArchive(new Blob([await readFile(join(output,'final-project-backup.zip'))]));
assert.deepEqual(zip.study,current);assert.equal(zip.files.length,2);
const original=new Map(zip.files.map(f=>[f.key,f.file]));
class Directory{
 constructor(public path:string){}
 async getDirectoryHandle(name:string){const path=join(this.path,name);await mkdir(path,{recursive:true});return new Directory(path)}
 async getFileHandle(name:string){const path=join(this.path,name);return {createWritable:async()=>({write:async(data:Blob|string)=>writeFile(path,typeof data==='string'?data:new Uint8Array(await data.arrayBuffer())),close:async()=>{}})}}
}
const parent=new Directory(join(output,'folder-backups'));await mkdir(parent.path,{recursive:true});
const saved=await writeDirectoryBackup(current,parent,async key=>original.get(key)),root=join(parent.path,saved.name);
const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
const files=await Promise.all(['project.json','manifest.json',...manifest.files.map(f=>f.entry)].map(async path=>{const file=new File([await readFile(join(root,path))],path.split('/').at(-1));Object.defineProperty(file,'webkitRelativePath',{value:saved.name+'/'+path});return file}));
const folder=await readDirectoryBackup(files);assert.deepEqual(folder.study,current);
const hashes=[];for(const f of folder.files){const bytes=new Uint8Array(await f.file.arrayBuffer());assert.deepEqual(bytes,new Uint8Array(await original.get(f.key)!.arrayBuffer()));hashes.push({key:f.key,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})}
for(const k of ['evidence','assignments','codes','participants','observations','sessions','datasets','sourceVersions','reportVersions'])assert.deepEqual(current[k],baseline[k],k+' unchanged');
const stats=current.analysisResults.find(a=>a.id==='analysis_69c24cb0-9985-4552-a9bc-a0fb1eeba989');
const result=reportFacts(cloud,stats);assert.equal(result.reason,undefined);
const value=label=>result.facts.find(f=>f.label===label)?.value;
assert.equal(value('N A'),3);assert.equal(value('N B'),3);assert.equal(value('Difference A − B'),-2);
assert.ok(Math.abs(value('p')-0.3206337795)<1e-8);assert.ok(Math.abs(value('t')+1.3093073414)<1e-8);
const reading=current.analysisResults.find(a=>a.id==='analysis_39ec2046-1155-4d28-8889-948177a98e4a');
assert.equal(reading.recipe.settings.planComparison.intent.reason,'SYNTHETIC interface final reading reason');
assert.equal(reading.recipe.settings.planComparison.intent.decision,'both');assert.ok(reportFacts(cloud,reading).facts.length);
await writeFile(join(output,'backup-statistics-verification.json'),JSON.stringify({passed:true,projectId:current.id,zipExact:true,folderExact:true,folderMethod:'Application writer/reader with filesystem adapter; not a new native picker test',files:hashes,frozenEditionUnchanged:true,coreDataUnchanged:true,pairedStatistics:{nA:value('N A'),nB:value('N B'),difference:value('Difference A − B'),p:value('p'),t:value('t')},readingIntentExact:true},null,2));
console.log('P0 actual ZIP, directory writer/reader, cloud statistics and immutable edition passed.');
`,resolveDir:process.cwd(),loader:'ts'},outfile:join(temp,'verify.mjs'),bundle:true,platform:'node',format:'esm'});
 const run=spawnSync(process.execPath,[join(temp,'verify.mjs'),resolve('../outputs/p0-live-20270101')],{stdio:'inherit'});process.exitCode=run.status??1;
}finally{await rm(temp,{recursive:true,force:true})}
