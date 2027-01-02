// Re-check the actual downloaded synthetic backup with the application readers.
// No browser storage, network access or production data is involved.
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const output=resolve('../outputs/live-new-fields-20261231');
const temp=await mkdtemp(join(tmpdir(),'qv-downloaded-backup-'));
try{
 await build({stdin:{contents:`
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readLocalArchive} from './prototype/projectArchive';
import {writeDirectoryBackup,readDirectoryBackup} from './prototype/directoryBackup';
const output=process.argv[2];
const restored=await readLocalArchive(new Blob([await readFile(join(output,'fresh-cloud-restored-backup.zip'))]));
assert.equal(restored.study.id,'sample-live-sheets-qa-20261230-01');
assert.ok(restored.study.title?.startsWith('SYNTHETIC ONLY')||restored.study.name?.startsWith('SYNTHETIC ONLY'));
assert.equal(restored.files.length,2);
const original=new Map(restored.files.map(f=>[f.key,f.file]));
// This adapter exercises the same writer against real test-only filesystem files.
class Directory{
 constructor(public path:string){}
 async getDirectoryHandle(name:string){const path=join(this.path,name);await mkdir(path,{recursive:true});return new Directory(path)}
 async getFileHandle(name:string){const path=join(this.path,name);return {createWritable:async()=>({write:async(data:Blob|string)=>writeFile(path,typeof data==='string'?data:new Uint8Array(await data.arrayBuffer())),close:async()=>{}})}}
}
const parent=new Directory(join(output,'folder-backups'));
await mkdir(parent.path,{recursive:true});
const saved=await writeDirectoryBackup(restored.study,parent,async key=>original.get(key));
const root=join(parent.path,saved.name),manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
const paths=['project.json','manifest.json',...manifest.files.map(f=>f.entry)];
const files=await Promise.all(paths.map(async path=>{const file=new File([await readFile(join(root,path))],path.split('/').at(-1));Object.defineProperty(file,'webkitRelativePath',{value:saved.name+'/'+path});return file}));
const folderRestored=await readDirectoryBackup(files);
assert.deepEqual(folderRestored.study,restored.study);
const hashes=[];
for(const f of folderRestored.files){const bytes=new Uint8Array(await f.file.arrayBuffer()),source=new Uint8Array(await original.get(f.key)!.arrayBuffer());assert.deepEqual(bytes,source);hashes.push({key:f.key,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})}
await assert.rejects(readLocalArchive(new Blob([await readFile(join(output,'corrupt-backup-qa.zip'))])),/damaged or incomplete/);
await assert.rejects(readDirectoryBackup(files.filter(f=>!f.webkitRelativePath.endsWith('/manifest.json'))),/completed/);
await writeFile(join(output,'downloaded-backup-reader-verification.json'),JSON.stringify({passed:true,method:'Application ZIP and directory readers; actual filesystem directory adapter, not native folder picker',projectId:restored.study.id,folder:saved.name,files:hashes,corruptZipRejected:true,incompleteFolderRejected:true},null,2));
console.log('Downloaded cloud ZIP, actual test directory round-trip and damaged backup checks passed.');
`,resolveDir:process.cwd(),loader:'ts'},outfile:join(temp,'verify.mjs'),bundle:true,platform:'node',format:'esm'});
 const run=spawnSync(process.execPath,[join(temp,'verify.mjs'),output],{stdio:'inherit'});process.exitCode=run.status??1;
}finally{await rm(temp,{recursive:true,force:true})}
