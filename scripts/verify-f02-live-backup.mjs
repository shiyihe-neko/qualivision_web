// Recover only the new synthetic Sheet's exact, bounded connector reads through
// the application's real Sheet/ZIP/directory codecs. No OAuth tokens or writes.
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const temp=await mkdtemp(join(tmpdir(),'qv-f02-live-'));
try{
 await build({stdin:{contents:`
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tableProject} from './prototype/projectSheets';
import {localArchive,readLocalArchive} from './prototype/projectArchive';
import {writeDirectoryBackup,readDirectoryBackup} from './prototype/directoryBackup';
import {replayComparisonInputs,currentComparison,comparisonMetrics} from './prototype/comparisonInputs';
import {pairedMetrics} from './prototype/pairedStreams';
import {mergeSheetProject,sheetConflictLabel} from './prototype/sheetSync';
const output=process.argv[2],json=async name=>JSON.parse(await readFile(join(output,name),'utf8'));
const baseline=await json('ui-after-coding-edit-project.json'),remote=await json('remote-google-tables.json');
// Blank native cells have no value. Intentional empty strings use @qv:\"\".
const tables=new Map(remote.map(t=>[t.name,t.values.map(row=>row.map(v=>v===''?null:v))]));
const cloud=tableProject(tables).study;assert.equal(cloud.id,'synthetic-f02-live-20270101-01');
const item=cloud.analysisResults.find(a=>a.comparisonInputs),initial=baseline.analysisResults.find(a=>a.id===item.id);
assert.deepEqual({...item.comparisonInputs,capturedAt:initial.comparisonInputs.capturedAt},initial.comparisonInputs);
assert.equal(item.comparisonInputs.capturedAt,'2027-01-02T00:03:30.000Z');
const expected=structuredClone(baseline);expected.analysisResults.find(a=>a.id===item.id).comparisonInputs.capturedAt=item.comparisonInputs.capturedAt;assert.deepEqual(cloud,expected);
const before=replayComparisonInputs(item.comparisonInputs).data,now=currentComparison(item,cloud);
const count=d=>pairedMetrics([...d.pairs.values()],d.codes,'Count').find(r=>r.key==='code-1').values;
assert.deepEqual(count(before),[12,11]);assert.deepEqual(count(now),[11,11]);
const local=await json('conflict-local-project.json'),merge=mergeSheetProject(baseline,local,cloud);
assert.equal(merge.unresolved.length,1);assert.match(sheetConflictLabel(local,merge.unresolved[0]),/Saved comparison inputs/);
const resolved=mergeSheetProject(baseline,local,cloud,{[merge.unresolved[0].path]:'remote'});assert.ok(resolved.valid);assert.deepEqual(resolved.study,cloud);
const donor=await readLocalArchive(new Blob([await readFile(join(output,'../p0-live-20270101/final-project-backup.zip'))]));
const originals=new Map(donor.files.map(f=>[f.key,f.file]));
const archive=await localArchive(cloud,async key=>originals.get(key));await writeFile(join(output,'cloud-inputs-backup.zip'),new Uint8Array(await archive.arrayBuffer()));
const zip=await readLocalArchive(archive);assert.deepEqual(zip.study,cloud);assert.equal(zip.files.length,2);
class Directory{
 constructor(public path:string){}
 async getDirectoryHandle(name:string){const path=join(this.path,name);await mkdir(path,{recursive:true});return new Directory(path)}
 async getFileHandle(name:string){const path=join(this.path,name);return {createWritable:async()=>({write:async(data:Blob|string)=>writeFile(path,typeof data==='string'?data:new Uint8Array(await data.arrayBuffer())),close:async()=>{}})}}
}
const parent=new Directory(join(output,'folder-backups'));await mkdir(parent.path,{recursive:true});
const saved=await writeDirectoryBackup(cloud,parent,async key=>originals.get(key)),root=join(parent.path,saved.name),manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
const files=await Promise.all(['project.json','manifest.json',...manifest.files.map(f=>f.entry)].map(async path=>{const f=new File([await readFile(join(root,path))],path.split('/').at(-1));Object.defineProperty(f,'webkitRelativePath',{value:saved.name+'/'+path});return f}));
const folder=await readDirectoryBackup(files);assert.deepEqual(folder.study,cloud);
for(const f of folder.files)assert.deepEqual(new Uint8Array(await f.file.arrayBuffer()),new Uint8Array(await originals.get(f.key).arrayBuffer()));
for(const restored of [zip.study,folder.study])for(const metric of comparisonMetrics){const d=replayComparisonInputs(restored.analysisResults.find(a=>a.id===item.id).comparisonInputs).data;assert.deepEqual(pairedMetrics([...d.pairs.values()],d.codes,metric),pairedMetrics([...before.pairs.values()],before.codes,metric))}
assert.deepEqual(cloud.reportVersions,baseline.reportVersions);
await writeFile(join(output,'recovered-google-project.json'),JSON.stringify(cloud,null,2));
const webGate=await json('web-gate-verification.json');assert.ok(webGate.passed&&webGate.freshWebCloudRestoreExact&&webGate.wholeRemoteEditionExact&&webGate.frozenReportExact);
await writeFile(join(output,'verification.json'),JSON.stringify({passed:true,projectId:cloud.id,sheetId:'1TvmwSU47mCbTlSbEC76eZP-v5GG311F0vg7J2LUmhGQ',realAppWriteIndependentlyRead:true,externalSnapshotUpdateRecoveredByApplicationReader:true,conflict:{method:'Three-way application merge using actual local/cloud snapshots; not a new live UI-conflict claim',count:1,wholeInputEdition:true},savedCount:count(before),currentCount:count(now),zipExact:true,folderExact:true,backupMethod:'Application codecs and filesystem adapter; not a new native picker claim',frozenEditionUnchanged:true,emptyStorageCloudUIRecovery:'PASS: actual webpage recovery and conflict gate; see web-gate-verification.json'},null,2));
console.log('Actual new Sheet inputs, atomic conflict, ZIP/directory codecs, six-metric replay and frozen edition passed.');
`,resolveDir:process.cwd(),loader:'ts'},outfile:join(temp,'verify.mjs'),bundle:true,platform:'node',format:'esm'});
 const run=spawnSync(process.execPath,[join(temp,'verify.mjs'),resolve('../outputs/f02-20270101')],{stdio:'inherit'});process.exitCode=run.status??1;
}finally{await rm(temp,{recursive:true,force:true})}
