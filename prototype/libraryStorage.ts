import {storagePrefix} from './site';
import {useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {prepareSave,parseStored,upgradeProject,type Library,type Journal,type Revision} from './projectHistory';
export type {Library} from './projectHistory';

const drafts=new Set<symbol>();
const subscribers=new Set<()=>void>();
function subscribe(fn:()=>void){
  subscribers.add(fn);
  return ()=>{subscribers.delete(fn)};
}
export function useDraftWarning(dirty:boolean){
  useLayoutEffect(()=>{
    if(!dirty)return;
    const id=Symbol();
    drafts.add(id);
    subscribers.forEach(fn=>fn());
    return ()=>{drafts.delete(id);subscribers.forEach(fn=>fn())};
  },[dirty]);
}
export function useHasDraft(){
  return useSyncExternalStore(subscribe,()=>drafts.size>0);
}
export const STORAGE=storagePrefix+'qualivision_general_library_v1';
const prefix='qv-idb:',recovery='qv:last-readable-library';
export const changed='Another tab changed this library. Export your edits before reloading.';
const failure='Not saved. Check browser storage and export JSON before leaving.';
const unreadable='Cannot read local projects. Local saving paused.';

function openSnapshots(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(storagePrefix+'qualivision_general_snapshots',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=request.onblocked=()=>reject(Error(failure));
  });
}
async function snapshots<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>()=>T){
  const db=await openSnapshots();
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction('snapshots',mode);
      tx.onabort=()=>reject(tx.error??Error(failure));
      try{
        const value=run(tx.objectStore('snapshots'));
        tx.oncomplete=()=>resolve(value());
      }catch(e){tx.abort();reject(e)}
    });
  }finally{db.close()}
}
function read<T=string>(key:string){
  return snapshots('readonly',store=>{
    const request=store.get(key);
    return ()=>request.result as T|undefined;
  });
}
export const readRecovery=()=>read(recovery);
// Large histories often repeat embedded charts and text. Leave the live library
// uncompressed so the existing loader can still read its pointer.
async function pack(json:string){
  if(json.length<64000||typeof CompressionStream==='undefined'||typeof DecompressionStream==='undefined')return json;
  return new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
export async function readVersion(rev:Revision){
  const body=await read<string|Blob>(rev.id);
  const json=body instanceof Blob?await new Response(body.stream().pipeThrough(new DecompressionStream('gzip'))).text():body;
  if(!json)throw Error('This backup is unavailable.');
  const raw=JSON.parse(json);
  if(raw?.id!==rev.project)throw Error(unreadable);
  return {json,study:upgradeProject(raw)};
}
export async function readLibrary(){
  const token=localStorage.getItem(STORAGE);
  if(!token?.startsWith(prefix))return {token,json:token};
  const json=await read(token);
  if(!json)throw Error(unreadable);
  return {token,json};
}
function localActor(){
  const key=STORAGE+':actor';
  let id=localStorage.getItem(key);
  if(!id){
    id=crypto.randomUUID();
    try{localStorage.setItem(key,id)}catch{/* A full legacy library may leave no localStorage space. */}
  }
  return id;
}
type Saved={token:string|null;json:string|null;journals:Journal[]};
export async function commitLibrary(base:Pick<Saved,'token'|'json'>,library:Library):Promise<Saved>{
  const check=()=>{if(localStorage.getItem(STORAGE)!==base.token)throw Error(changed)};
  async function commit(){
    check();
    const {json,journals,additions,remove}=prepareSave(base.json,library,localActor());
    if(json===base.json)return {...base,journals};
    const token=prefix+crypto.randomUUID();
    const packed=new Map<string,string|Blob>();
    for(const [id,data] of additions)packed.set(id,await pack(data));
    // Stage all payloads together. Until publication, old readers still see the original library.
    await snapshots('readwrite',store=>{
      check();
      if(base.json!==null)store.put(base.json,recovery);
      else{const prev=store.getKey(recovery);prev.onsuccess=()=>{if(prev.result===undefined)store.put(json,recovery)}}
      for(const [id,data] of packed)store.add(data,id);
      store.add(json,token);
      return ()=>undefined;
    });
    try{
      check();
      localStorage.setItem(STORAGE,token);
    }catch(e){
      await drop([token,...additions.keys()]);
      throw e;
    }
    // Pruning is never on the critical path. Only delete payloads no longer referenced.
    if(base.token?.startsWith(prefix))remove.push(base.token);
    if(remove.length)await drop(remove);
    return {token,json,journals};
  }
  return globalThis.navigator?.locks? navigator.locks.request(STORAGE,commit):commit();
}
async function drop(keys:string[]){
  await snapshots('readwrite',store=>{
    for(const key of keys)store.delete(key);
    return ()=>undefined;
  }).catch(()=>{});
}

export function useLibrarySave(library:Library,initial:{token:string|null;readOnly:boolean;library:Library;json:string|null}){
  const base=useRef<Saved>({json:initial.json,token:initial.token,journals:[]});
  const lastLibrary=useRef<Library>(),queue=useRef<Library[]>([]);
  const busy=useRef(false),dirty=useRef(false);
  const [error,setError]=useState(initial.readOnly?unreadable:'');
  const [saved,setSaved]=useState<{library:Library;time:string;journals:Journal[]}>();
  const [retryCount,retry]=useState(0);
  useEffect(()=>{
    const warn=(e:BeforeUnloadEvent)=>{if(dirty.current||drafts.size){e.preventDefault();e.returnValue=true}};
    const conflict=(e:StorageEvent)=>{
      if((e.key===null||e.key===STORAGE)&&localStorage.getItem(STORAGE)!==base.current.token)setError(changed);
    };
    window.addEventListener('beforeunload',warn);
    window.addEventListener('storage',conflict);
    return ()=>{window.removeEventListener('beforeunload',warn);window.removeEventListener('storage',conflict)};
  },[]);
  useLayoutEffect(()=>{
    if(initial.readOnly){dirty.current=library.projects!==initial.library.projects;return}
    if(lastLibrary.current===library)return;
    lastLibrary.current=library;
    const pending=queue.current;
    if(pending.length&&!pending.at(-1)?.intent&&!library.intent)pending.pop();
    pending.push(library);
    dirty.current=true;
    if(busy.current)return;
    async function flush(){
      busy.current=true;
      while(pending.length){
        const latest=pending.shift()!;
        try{
          const result=await commitLibrary(base.current,latest);
          base.current=result;
          dirty.current=!!pending.length;
          setSaved({library:latest,time:new Date().toLocaleTimeString(),journals:result.journals});
          setError('');
        }catch(e){
          if(!saved&&base.current.json)try{
            setSaved({library:initial.library,time:'',journals:parseStored(base.current.json).journals??[]});
          }catch{}
          setError(e instanceof Error&&e.message===changed?changed:failure);
        }
      }
      busy.current=false;
    }
    void flush();
  },[library,initial,retryCount]);
  return {error,time:saved?.library===library?saved.time:'',journals:saved?.journals??[],
    retry:()=>{lastLibrary.current=undefined;retry(n=>n+1)}};
}
