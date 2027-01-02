// Recheck only app-exported synthetic F03 artifacts. No account access/writes.
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const temp=await mkdtemp(join(tmpdir(),'qv-f03-backup-'));
try{
 await build({stdin:{contents:`
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {isStudy} from './prototype/model';
import {localArchive,readLocalArchive} from './prototype/projectArchive';
import {writeDirectoryBackup,readDirectoryBackup} from './prototype/directoryBackup';
import {inspectionStatus} from './prototype/evidenceInspection';
import {findingStatus} from './prototype/claimDependencies';
const output=process.argv[2],json=async f=>JSON.parse(await readFile(join(output,f),'utf8'));
const baseline=await json('before-inspection.json'),canceled=await json('after-cancel.json'),project=await json('final-uploaded-project.json'),restored=await json('fresh-web-restored-project.json');
assert.equal(project.id,'synthetic-f03-inspection-20270101');assert.ok(isStudy(project));assert.deepEqual(baseline,canceled);assert.deepEqual(project,restored);
assert.deepEqual(project.evidence,baseline.evidence);assert.deepEqual(project.assignments,baseline.assignments);
assert.equal(project.evidenceInspections.length,2);assert.equal(project.reportVersions.length,1);
assert.equal(inspectionStatus(project,project.evidenceInspections[0]),'current');assert.equal(inspectionStatus(project,project.evidenceInspections[1]),'review');
assert.match(project.evidenceInspections[0].note,/Remote concurrent/);assert.equal(project.evidenceInspections[0].stance,'counter');
assert.equal(project.evidenceInspections[1].stance,'undecided');assert.equal(project.report.findings[0].items.length,1);assert.equal(project.report.findings[0].items[0].counter,true);
assert.equal(findingStatus(project,project.report.findings[0]).state,'current');
assert.ok(JSON.stringify(project.reportVersions[0]).includes('Synthetic check of 00:30'));assert.ok(!JSON.stringify(project.reportVersions[0]).includes('Remote concurrent'));
const originals=new Map();for(const s of project.sessions)for(const r of s.recordings)if(r.fileKey)originals.set(r.fileKey,new Blob([await readFile('/tmp/qv-synthetic-recording.mp4')],{type:'video/mp4'}));
for(const m of project.materials??[])if(m.fileKey)originals.set(m.fileKey,new Blob([m.text??''],{type:'text/plain'}));
const zip=await localArchive(project,async key=>originals.get(key));await writeFile(join(output,'verified-project-backup.zip'),new Uint8Array(await zip.arrayBuffer()));
const archive=await readLocalArchive(zip);assert.deepEqual(archive.study,project);assert.equal(archive.files.length,2);
class Directory{constructor(path){this.path=path}async getDirectoryHandle(name){const path=join(this.path,name);await mkdir(path,{recursive:true});return new Directory(path)}async getFileHandle(name){return {createWritable:async()=>({write:async data=>writeFile(join(this.path,name),typeof data==='string'?data:new Uint8Array(await data.arrayBuffer())),close:async()=>{}})}}}
const parent=join(output,'folder-codec');await mkdir(parent,{recursive:true});const saved=await writeDirectoryBackup(project,new Directory(parent),async key=>originals.get(key));
async function files(path,relative){const result=[];for(const entry of await readdir(path,{withFileTypes:true})){if(entry.isDirectory())result.push(...await files(join(path,entry.name),relative+'/'+entry.name));else{const f=new File([await readFile(join(path,entry.name))],entry.name);Object.defineProperty(f,'webkitRelativePath',{value:relative+'/'+entry.name});result.push(f)}}return result}
const folder=await readDirectoryBackup(await files(join(parent,saved.name),saved.name));assert.deepEqual(folder.study,project);
for(const f of [...archive.files,...folder.files])assert.deepEqual(new Uint8Array(await f.file.arrayBuffer()),new Uint8Array(await originals.get(f.key).arrayBuffer()));
await writeFile(join(output,'verification.json'),JSON.stringify({passed:true,projectId:project.id,sheetId:'1rOjriEhnQID9oZEXNtpPXUoTWhRJ686AeuG76bHlCk8',cancelAndPlaybackNoMutation:true,webCloudRestoreExact:true,webNoteConflictCount:1,choiceRequired:true,codingUnchanged:true,frozenEditionUnchanged:true,zipExact:true,directoryExact:true,originalCount:2,backupBoundary:'Actual webpage JSON/cloud recovery; ZIP and physical-directory codecs with generated originals. No new native picker claim.'},null,2));
console.log('PASS: actual F03 webpage exports/recovery, distinct inspection states, original coding, frozen edition, ZIP/directory project and original bytes.');
`,resolveDir:process.cwd(),loader:'ts'},outfile:join(temp,'verify.mjs'),bundle:true,platform:'node',format:'esm'});
 const run=spawnSync(process.execPath,[join(temp,'verify.mjs'),resolve('../outputs/f03-20270101')],{stdio:'inherit'});process.exitCode=run.status??1;
}finally{await rm(temp,{recursive:true,force:true})}
