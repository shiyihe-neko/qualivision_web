// Native folder selection, production backup IO/storage, independent synthetic namespace.
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ProjectApp} from '../../prototype/PrototypeApp';
import {readLibrary} from '../../prototype/libraryStorage';
import {loadLibrary,projectBackup} from '../../prototype/projectHistory';
import {readDirectoryBackup,originalCRC} from '../../prototype/directoryBackup';
import {restoreBackupFiles} from '../../prototype/ProjectForm';
import {readFile,storeMissingFile,fileSource} from '../../prototype/fileStore';
import {backupInventory} from '../../prototype/projectArchive';
import {download,type Study} from '../../prototype/model';
import {largeBackupId} from '../fixtures/largeBackupStudy';
type Initial=Parameters<typeof ProjectApp>[0]['initial'];
type Expected={projectId:string;bytes:number;files:{key:string;path:string;bytes:number;crc32:string;sha256:string}[]};
function Checks(){
 const [initial,setInitial]=useState<Initial>(),[busy,work]=useState(false),[status,message]=useState('Choose only the generated F07 test folder.'),[preview,setPreview]=useState<Awaited<ReturnType<typeof readDirectoryBackup>>>(),[results,setResults]=useState<unknown>(),[video,setVideo]=useState('');
 const [controller,setController]=useState<AbortController>();
 useEffect(()=>{void readLibrary().then(({json,token})=>{const library=loadLibrary(json);if(library.projects.length){if(library.projects.some(s=>s.id!==largeBackupId))throw Error('Unexpected project in isolated F07 namespace.');setInitial({json,token,library,readOnly:false})}}).catch(e=>message(e.message))},[]);
 const safe=(s:Study)=>{if(s.id!==largeBackupId||!s.title.startsWith('SYNTHETIC ONLY'))throw Error('This runner only accepts its independent F07 synthetic project.');return s};
 async function activate(study:Study){const {json,token}=await readLibrary();setInitial({json,token,library:{active:study.id,projects:[safe(study)]},readOnly:false})}
 async function source(files:File[]){
  if(!files.length)return;work(true);const start=performance.now();
  try{
   const byName=new Map(files.map(f=>[f.name,f])),project=byName.get('project.json');if(!project)throw Error('Choose the generated source folder.');
   const study=safe(projectBackup(JSON.parse(await project.text())).study),inventory=backupInventory(study);
   if(inventory.length!==106)throw Error('Expected 106 synthetic originals.');
   for(const [i,item] of inventory.entries()){const file=byName.get(item.path);if(!file)throw Error('Missing '+item.path);message('Caching synthetic original '+(i+1)+' of '+inventory.length);await storeMissingFile(item.key,file)}
   await activate(study);message('Source ready · '+inventory.length+' originals · '+((performance.now()-start)/1000).toFixed(1)+' s');
  }catch(e){message((e as Error).message)}finally{work(false)}
 }
 async function checkFolder(files:File[]){
  if(!files.length)return;work(true);setPreview(undefined);const abort=new AbortController();setController(abort);const start=performance.now();
  try{const value=await readDirectoryBackup(files,{signal:abort.signal,progress:message});safe(value.study);setPreview(value);message('Verified folder · '+value.files.length+' originals · '+((performance.now()-start)/1000).toFixed(1)+' s. Restore requires the button below.');}
  catch(e){message((e as Error).name==='AbortError'?'Check canceled · no project changed':(e as Error).message)}finally{work(false);setController(undefined)}
 }
 async function restore(){
  if(!preview)return;work(true);const start=performance.now();
  try{await restoreBackupFiles(preview);await activate(preview.study);message('Restored into this test profile · '+((performance.now()-start)/1000).toFixed(1)+' s');setPreview(undefined)}catch(e){message((e as Error).message)}finally{work(false)}
 }
 async function verify(){
  work(true);const start=performance.now();
  try{
   const expected:Expected=await (await fetch('./expected.json')).json(),saved=loadLibrary((await readLibrary()).json),study=saved.projects.find(s=>s.id===largeBackupId);
   if(!study)throw Error('Wait for the restored project to finish saving.');safe(study);
   const wanted=projectBackup(await (await fetch('./expected-project.json')).json()).study;
   if(JSON.stringify(study)!==JSON.stringify(wanted))throw Error('Project differs from the generated source.');
   const files=[];for(const [i,item] of expected.files.entries()){
    message('Verifying cached original '+(i+1)+' of '+expected.files.length);const file=await readFile(item.key);
    if(!file||file.size!==item.bytes||await originalCRC(file)!==item.crc32)throw Error('Cached original differs: '+item.path);
    files.push({key:item.key,bytes:file.size,crc32:item.crc32});
   }
   setVideo(await fileSource('f07-video'));
   const result={passed:true,projectId:study.id,method:'Native selected folder; production reader and IndexedDB storage',userAgent:navigator.userAgent,originals:files.length,bytes:expected.bytes,exactProject:true,files,seconds:(performance.now()-start)/1000,storage:await navigator.storage.estimate(),at:new Date().toISOString()};setResults(result);message('PASS · exact project and all '+files.length+' cached originals verified. Play the recovered recording below.');
  }catch(e){message('FAIL · '+(e as Error).message)}finally{work(false)}
 }
 return <><aside style={{padding:20,background:'#f4f6f8',borderBottom:'1px solid #d8dde4',fontFamily:'system-ui'}}><h1 style={{fontSize:20}}>Independent F07 · large folder recovery</h1><p>106 generated originals · 2.50 GiB · no research data or Google connection.</p><p role="status">{status}</p>
  <label>Load synthetic source folder <input aria-label="F07 synthetic source folder" disabled={busy||!!initial} type="file" multiple {...{webkitdirectory:''}} onChange={e=>void source([...e.target.files??[]])}/></label>{' '}
  <label>Preview native backup folder <input aria-label="F07 backup folder" disabled={busy} type="file" multiple {...{webkitdirectory:''}} onChange={e=>void checkFolder([...e.target.files??[]])}/></label>{' '}
  {controller&&<button onClick={()=>controller.abort()}>Cancel check</button>}
  {preview&&<><p>Preview only: {preview.study.title} · {preview.files.length} originals. No project has been restored yet.</p><button disabled={busy} onClick={()=>{setPreview(undefined);message('Preview canceled · no project changed')}}>Cancel restore</button> <button disabled={busy} onClick={()=>void restore()}>Restore verified folder</button></>}
  {initial&&<button disabled={busy} onClick={()=>void verify()}>Verify restored project and originals</button>}
  {!!results&&<button onClick={()=>download('f07-browser-result.json',JSON.stringify(results,null,2),'application/json')}>Download F07 result</button>}
  {video&&<video aria-label="Recovered synthetic recording" src={video} controls width={480} onPlaying={()=>message('Playback verified · recovered synthetic recording is playing')}/>}
 </aside>{initial&&<ProjectApp key={initial.library.active} initial={initial}/>}</>;
}
createRoot(document.getElementById('root')!).render(<Checks/>);
