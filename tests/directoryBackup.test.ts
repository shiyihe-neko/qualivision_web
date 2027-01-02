import {test} from 'node:test';import assert from 'node:assert/strict';
import {identityFixture} from './fixtures/identityStudy';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';
import {writeDirectoryBackup,readDirectoryBackup,originalCRC,type BackupDirectory} from '../prototype/directoryBackup';
class Directory implements BackupDirectory{
 entries=new Map<string,Blob>();dirs=new Map<string,Directory>();
 async getDirectoryHandle(name:string){if(!this.dirs.has(name))this.dirs.set(name,new Directory());return this.dirs.get(name)!}
 async getFileHandle(name:string){return {createWritable:async()=>({write:async(data:Blob|string)=>{this.entries.set(name,typeof data==='string'?new Blob([data]):data)},close:async()=>{}})}}
}
function files(dir:Directory,root='backup'):File[]{return [...dir.entries].map(([name,blob])=>{const file=new File([blob],name);Object.defineProperty(file,'webkitRelativePath',{value:root+'/'+name});return file}).concat([...dir.dirs].flatMap(([name,child])=>files(child,root+'/'+name)))}
test('invalid and same-size corrupted ZIPs fail with recovery guidance rather than library internals',async()=>{
 await assert.rejects(readLocalArchive(new Blob(['not a ZIP'])),/damaged or incomplete.*current project is unchanged/);
 const archive=await localArchive(identityFixture(),async key=>new Blob(['qa-original-'+key]));
 const bytes=new Uint8Array(await archive.arrayBuffer()),marker=new TextEncoder().encode('qa-original-fake-media-key');
 const offset=bytes.findIndex((_,i)=>marker.every((b,j)=>bytes[i+j]===b));assert.ok(offset>=0);bytes[offset]^=1;
 await assert.rejects(readLocalArchive(new Blob([bytes])),/damaged or incomplete.*current project is unchanged/);
});
test('folder backup streams separate originals, round trips typed project and checks same-size corruption',async()=>{
 const s=identityFixture(),parent=new Directory(),read=async(key:string)=>new Blob([key],{type:'test/synthetic'});
 const saved=await writeDirectoryBackup(s,parent,read);const folder=parent.dirs.get(saved.name)!,all=files(folder);
 assert.equal(folder.entries.has('manifest.json'),true);const restored=await readDirectoryBackup(all);assert.equal(restored.study.id,s.id);assert.equal(restored.files.length,2);assert.equal(await restored.files[0].file.text(),'fake-media-key');
 const damaged=all.map(f=>{if(!f.webkitRelativePath.endsWith('00001.bin'))return f;const replacement=new File(['x'.repeat(f.size)],f.name);Object.defineProperty(replacement,'webkitRelativePath',{value:f.webkitRelativePath});return replacement});
 await assert.rejects(readDirectoryBackup(damaged),/damaged/);
 const changedProject=all.map(f=>{if(!f.webkitRelativePath.endsWith('project.json'))return f;const replacement=new File([' '.repeat(f.size)],f.name);Object.defineProperty(replacement,'webkitRelativePath',{value:f.webkitRelativePath});return replacement});await assert.rejects(readDirectoryBackup(changedProject),/damaged/);
 assert.equal(await originalCRC(new Blob(['123456789'])),'cbf43926');
});
test('missing and canceled folder backups never write a completion manifest and do not mutate project data',async()=>{
 const s=identityFixture(),before=JSON.stringify(s),parent=new Directory();await assert.rejects(writeDirectoryBackup(s,parent,async()=>undefined),/incomplete/);
 assert.equal([...parent.dirs.values()][0].entries.has('manifest.json'),false);assert.equal(JSON.stringify(s),before);
 const aborted=new AbortController();aborted.abort();const other=new Directory();await assert.rejects(writeDirectoryBackup(s,other,async()=>new Blob(['x']),undefined,aborted.signal));assert.equal(other.dirs.size,0);
});
test('canceling a folder integrity check stops before restoration and reports per-original progress',async()=>{
 const s=identityFixture(),parent=new Directory(),saved=await writeDirectoryBackup(s,parent,async key=>new Blob([key]));
 const all=files(parent.dirs.get(saved.name)!),abort=new AbortController(),progress:string[]=[];
 await assert.rejects(readDirectoryBackup(all,{signal:abort.signal,progress:msg=>{progress.push(msg);abort.abort()}}),{name:'AbortError'});
 assert.deepEqual(progress,['Checking original 1 of 2']);assert.equal(s.id,identityFixture().id);
});
test('interruption during a file write aborts the writer and never completes its manifest',async()=>{
 const abort=new AbortController(),s=identityFixture(),root=new Directory();let wasAborted=false;
 const originals={getDirectoryHandle:async()=>originals,getFileHandle:async()=>({createWritable:async()=>({write:async()=>{abort.abort()},close:async()=>{throw Error('Should not close canceled write')},abort:async()=>{wasAborted=true}})})};
 const parent={getFileHandle:root.getFileHandle.bind(root),getDirectoryHandle:async()=>({...root,getFileHandle:root.getFileHandle.bind(root),getDirectoryHandle:async()=>originals})};
 await assert.rejects(writeDirectoryBackup(s,parent,async()=>new Blob(['x']),undefined,abort.signal),{name:'AbortError'});
 assert.equal(wasAborted,true);assert.equal(root.entries.has('manifest.json'),false);
});
