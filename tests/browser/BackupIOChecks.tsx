// An explicit integration check, never included by a production app entry.
// Real browser FileSystemDirectoryHandles in OPFS; not a native picker test.
import React,{useState} from 'react';
import {readLibrary} from '../../prototype/libraryStorage';
import {loadLibrary} from '../../prototype/projectHistory';
import {readFile} from '../../prototype/fileStore';
import {writeDirectoryBackup,readDirectoryBackup,originalCRC,type BackupDirectory} from '../../prototype/directoryBackup';
import {download} from '../../prototype/model';

function located(blob:Blob,path:string,root:string){
 const file=new File([blob],path.split('/').at(-1)!);Object.defineProperty(file,'webkitRelativePath',{value:root+'/'+path});return file;
}
async function fileAt(root:FileSystemDirectoryHandle,path:string){
 const pieces=path.split('/');let dir=root;
 for(const part of pieces.slice(0,-1))dir=await dir.getDirectoryHandle(part);
 return (await dir.getFileHandle(pieces.at(-1)!)).getFile();
}
export function BackupIOChecks(){
 const [busy,work]=useState(false),[status,message]=useState(''),[result,setResult]=useState<unknown>(),[prepared,prepare]=useState<File[]>([]);
 async function run(){
  work(true);message('Checking browser folder writes…');setResult(undefined);
  try{
   const library=loadLibrary((await readLibrary()).json),study=library.projects.find(s=>s.id===library.active);
   if(!study||study.id!=='sample-live-sheets-qa-20261230-01'||!study.title.startsWith('SYNTHETIC ONLY'))throw Error('Restore the independent synthetic QA project first.');
   const privateRoot=await navigator.storage.getDirectory(),name='qualivision-backup-qa-'+crypto.randomUUID();
   const parent=await privateRoot.getDirectoryHandle(name,{create:true});
   const saved=await writeDirectoryBackup(study,parent as unknown as BackupDirectory,readFile,message);
   const root=await parent.getDirectoryHandle(saved.name),manifest=JSON.parse(await (await fileAt(root,'manifest.json')).text());
   const paths=['project.json','manifest.json',...manifest.files.map((f:{entry:string})=>f.entry)];
   const files:File[]=await Promise.all(paths.map(async path=>located(await fileAt(root,path),path,saved.name)));
   const restored=await readDirectoryBackup(files);
   if(JSON.stringify(restored.study)!==JSON.stringify(study))throw Error('Restored project differs.');
   const hashes=[];
   for(const item of restored.files){
    const original=await readFile(item.key);if(!original||original.size!==item.file.size||await originalCRC(original)!==await originalCRC(item.file))throw Error('Restored original differs.');
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await item.file.arrayBuffer()))).map(b=>b.toString(16).padStart(2,'0')).join('');
    hashes.push({key:item.key,bytes:item.file.size,sha256:hash});
   }
   let incompleteRejected=false;try{await readDirectoryBackup(files.filter(f=>!f.webkitRelativePath.endsWith('/manifest.json')))}catch{incompleteRejected=true}
   const first=files.find(f=>f.webkitRelativePath.includes('/originals/'))!,bytes=new Uint8Array(await first.arrayBuffer());bytes[0]^=1;
   let damageRejected=false;try{await readDirectoryBackup(files.map(f=>f===first?located(new Blob([bytes]),f.webkitRelativePath.split('/').slice(1).join('/'),saved.name):f))}catch{damageRejected=true}
   if(!incompleteRejected||!damageRejected)throw Error('Damaged/incomplete backup was accepted.');
   prepare(files);
   setResult({passed:true,method:'Real browser OPFS handles; native external directory picker is not covered',projectId:study.id,people:study.participants.length,tasks:study.observations.length,marks:study.assignments.length,exactProject:true,files:hashes,incompleteRejected,damageRejected,sandboxDirectory:name+'/'+saved.name});
   message('Passed: project and '+hashes.length+' originals match. Damaged and incomplete backups rejected.');
  }catch(e){message('Failed: '+(e as Error).message)}finally{work(false)}
 }
 async function preview(){
  // A test fixture feeds the real file-input change handler. This does not
  // exercise or grant access through the operating system directory picker.
  const button=document.querySelector<HTMLButtonElement>('button[aria-label="Export project"]');
  if(!button||button.disabled){message('Wait for the independent project to finish saving.');return}
  button.click();await new Promise(requestAnimationFrame);
  const input=document.querySelector<HTMLInputElement>('input[aria-label="Folder backup to restore"]');
  if(!input){message('Backup dialog is unavailable.');return}
  const transfer=new DataTransfer();prepared.forEach(file=>transfer.items.add(file));input.files=transfer.files;
  input.closest('details')?.setAttribute('open','');input.dispatchEvent(new Event('change',{bubbles:true}));
 }
 return <aside style={{padding:16,margin:20,border:'1px solid #9dbce9',background:'#edf4ff'}} aria-label="Independent browser folder IO checks"><strong>Independent QA · browser sandbox IO (not the native folder picker)</strong><p>{status||'Uses only the imported synthetic project in this test namespace.'}</p><button onClick={()=>void run()} disabled={busy}>Check browser folder IO</button>{!!result&&<><button onClick={()=>download('qv-browser-folder-io-20270101.json',JSON.stringify(result,null,2),'application/json')}>Download folder IO results</button><button onClick={()=>void preview()}>Preview verified folder · test Files</button></>}</aside>;
}
