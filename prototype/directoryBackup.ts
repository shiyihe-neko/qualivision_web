import type {Study} from './model';
import {projectBackup} from './projectHistory';
import {backupInventory,type BackupFile} from './projectArchive';
type Writable={write:(data:Blob|string)=>Promise<void>;close:()=>Promise<void>;abort?:()=>Promise<void>};
export type BackupDirectory={getDirectoryHandle:(name:string,options?:{create:boolean})=>Promise<BackupDirectory>;getFileHandle:(name:string,options?:{create:boolean})=>Promise<{createWritable:()=>Promise<Writable>}>};
const format='qualivision-project-directory-v1';
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
// Streaming CRC is for accidental file corruption, not authentication.
export async function originalCRC(file:Blob,signal?:AbortSignal){
 const reader=file.stream().getReader();let crc=0xffffffff;
 try{while(true){signal?.throwIfAborted();const {value,done}=await reader.read();if(done)break;for(const byte of value)crc=crcTable[(crc^byte)&255]^(crc>>>8)}}finally{reader.releaseLock()}
 return ((crc^0xffffffff)>>>0).toString(16).padStart(8,'0');
}
async function write(dir:BackupDirectory,name:string,data:Blob|string,signal?:AbortSignal){
 signal?.throwIfAborted();const file=await dir.getFileHandle(name,{create:true}),stream=await file.createWritable();
 const cancel=()=>{void stream.abort?.().catch(()=>{})};signal?.addEventListener('abort',cancel,{once:true});
 try{signal?.throwIfAborted();await stream.write(data);signal?.throwIfAborted();await stream.close()}
 catch(e){try{await stream.abort?.()}catch{}signal?.throwIfAborted();throw e}
 finally{signal?.removeEventListener('abort',cancel)}
}
// Each original is handed directly to the browser writer as a Blob. No combined
// archive, ArrayBuffer copy or total-media-sized allocation is constructed.
export async function writeDirectoryBackup(study:Study,parent:BackupDirectory,read:(key:string)=>Promise<Blob|undefined>,progress:(s:string)=>void=()=>{},signal?:AbortSignal){
 projectBackup(study);const json=JSON.stringify(study,null,2),projectFile=new Blob([json],{type:'application/json'});if(projectFile.size>128*1024*1024)throw Error('Project JSON exceeds 128 MB. Export smaller report editions separately before creating a folder backup.');
 const name='QualiVision-'+study.id.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,60)+'-'+Date.now()+'-'+crypto.randomUUID().slice(0,8);
 signal?.throwIfAborted();const root=await parent.getDirectoryHandle(name,{create:true});await write(root,'project.json',projectFile,signal);
 const originals=await root.getDirectoryHandle('originals',{create:true}),files=[];
 for(const [i,item] of backupInventory(study).entries()){
   signal?.throwIfAborted();progress('Saving original '+(i+1));const file=await read(item.key);if(!file)throw Error('Original unavailable: '+item.path+'. This folder is incomplete; the project is unchanged.');
   const entry=String(i+1).padStart(5,'0')+'.bin',crc32=await originalCRC(file,signal);await write(originals,entry,file,signal);files.push({...item,entry:'originals/'+entry,bytes:file.size,type:file.type,crc32});
 }
 signal?.throwIfAborted();const projectCrc32=await originalCRC(projectFile,signal);await write(root,'manifest.json',JSON.stringify({format,project:'project.json',projectCrc32,complete:true,files},null,2),signal);return {name,files:files.length};
}
export async function readDirectoryBackup(files:File[],options:{signal?:AbortSignal;progress?:(message:string)=>void}={}){
 const {signal,progress}=options;signal?.throwIfAborted();
 if(!files.length)throw Error('Choose the complete backup folder.');
 const root=files[0].webkitRelativePath.split('/')[0],entries=new Map<string,File>();
 for(const file of files){const path=file.webkitRelativePath.split('/');if(path.shift()!==root||path.some(p=>p==='..'||p==='.'||!p))throw Error('Invalid backup folder paths.');const key=path.join('/');if(entries.has(key))throw Error('Duplicate backup entry.');entries.set(key,file)}
 const manifest=entries.get('manifest.json'),project=entries.get('project.json');if(!manifest||!project||manifest.size>16*1024*1024||project.size>128*1024*1024)throw Error('Choose a completed QualiVision folder backup with project.json and manifest.json.');
 const doc=JSON.parse(await manifest.text());if(doc.format!==format||doc.complete!==true||doc.project!=='project.json'||!Array.isArray(doc.files))throw Error('This folder backup is incomplete or unsupported.');
 if(typeof doc.projectCrc32!=='string'||await originalCRC(project,signal)!==doc.projectCrc32)throw Error('The project data in this folder is damaged.');
 const value=projectBackup(JSON.parse(await project.text())),expected=new Map(backupInventory(value.study).map(f=>[f.key,f])),originals:BackupFile[]=[];
 for(const [i,item] of doc.files.entries()){
   signal?.throwIfAborted();progress?.('Checking original '+(i+1)+' of '+doc.files.length);
   if(!item||!expected.has(item.key)||item.path!==expected.get(item.key)!.path||item.entry!=='originals/'+String(i+1).padStart(5,'0')+'.bin'||!Number.isSafeInteger(item.bytes)||item.bytes<0||typeof item.type!=='string')throw Error('Invalid original in this backup.');
   const file=entries.get(item.entry);if(!file||file.size!==item.bytes||typeof item.crc32!=='string'||await originalCRC(file,signal)!==item.crc32)throw Error('Missing or damaged original: '+item.path);expected.delete(item.key);originals.push({key:item.key,path:item.path,file:new Blob([file],{type:item.type})});
 }
 if(expected.size)throw Error('This folder is missing original files.');return {...value,files:originals};
}
