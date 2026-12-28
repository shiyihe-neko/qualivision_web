import {storagePrefix} from './site';
import {useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {isStudy, Study} from './model';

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
export type Library = {active:string;projects:Study[]};
export const STORAGE=storagePrefix+'qualivision_general_library_v1';
const prefix='qv-idb:';
const changed='Another tab changed this library. Export your edits before reloading.';
const failure='Not saved. Export a backup before leaving.';
const unreadable='Cannot read local projects. Local saving paused.';

function openSnapshots(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(storagePrefix+'qualivision_general_snapshots',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=request.onblocked=()=>reject(Error(failure));
  });
}
async function snapshot(id:string,action:'read'|'delete'|'write',json?:string){
  const db=await openSnapshots();
  try{
    return await new Promise<string|undefined>((resolve,reject)=>{
      const tx=db.transaction('snapshots',action==='read'?'readonly':'readwrite');
      const store=tx.objectStore('snapshots');
      const read=action==='read'?store.get(id):undefined;
      if(action==='write')store.put(json,id);
      if(action==='delete')store.delete(id);
      tx.oncomplete=()=>resolve(read?.result);
      tx.onabort=()=>reject(Error(failure));
    });
  }finally{db.close()}
}
export async function readLibrary(){
  const token=localStorage.getItem(STORAGE);
  if(!token?.startsWith(prefix))return {token,json:token};
  const json=await snapshot(token,'read');
  if(!json)throw Error(unreadable);
  return {token,json};
}

// Keep the last readable library until the replacement transaction has committed.
async function persist(token:string|null,json:string){
  const check=()=>{if(localStorage.getItem(STORAGE)!==token)throw Error(changed)};
  check();
  if(!token?.startsWith(prefix)){
    try{localStorage.setItem(STORAGE,json);return json}
    catch(e){if(!(e instanceof DOMException&&e.name==='QuotaExceededError'))throw e}
  }
  const id=prefix+crypto.randomUUID();
  await snapshot(id,'write',json);
  try{check();localStorage.setItem(STORAGE,id)}
  catch(e){void snapshot(id,'delete').catch(()=>{});throw e}
  if(token?.startsWith(prefix))void snapshot(token,'delete').catch(()=>{});
  return id;
}

export function useLibrarySave(library:Library,initial:{token:string|null;readOnly:boolean;library:Library;json:string|null}){
  const lastJSON=useRef(initial.json);
  const lastToken=useRef(initial.token), lastLibrary=useRef<Library>(), pending=useRef<Library>();
  const busy=useRef(false), dirty=useRef(false);
  const [error,setError]=useState(initial.readOnly?unreadable:'');
  const [saved,setSaved]=useState<{library:Library;time:string}>();
  useEffect(()=>{
    const warn=(e:BeforeUnloadEvent)=>{if(dirty.current||drafts.size){e.preventDefault();e.returnValue=true}};
    const conflict=(e:StorageEvent)=>{
      if((e.key===null||e.key===STORAGE)&&localStorage.getItem(STORAGE)!==lastToken.current)setError(changed);
    };
    window.addEventListener('beforeunload',warn);
    window.addEventListener('storage',conflict);
    return ()=>{window.removeEventListener('beforeunload',warn);window.removeEventListener('storage',conflict)};
  },[]);
  useLayoutEffect(()=>{
    if(initial.readOnly){dirty.current=library.projects!==initial.library.projects;return}
    if(lastLibrary.current===library)return;
    lastLibrary.current=library;
    pending.current=library;
    dirty.current=true;
    if(busy.current)return;
    async function flush(){
      busy.current=true;
      while(pending.current){
        const latest=pending.current;
        pending.current=undefined;
        try{
          const json=JSON.stringify(latest);
          if(!latest.projects.every(isStudy))throw Error(failure);
          if(json!==lastJSON.current){lastToken.current=await persist(lastToken.current,json);lastJSON.current=json}
          else if(localStorage.getItem(STORAGE)!==lastToken.current)throw Error(changed);
          dirty.current=!!pending.current;
          setSaved({library:latest,time:new Date().toLocaleTimeString()});
          setError('');
        }catch(e){setError(e instanceof Error&&e.message===changed?changed:failure)}
      }
      busy.current=false;
    }
    void flush();
  },[library,initial]);
  return {error, time:saved?.library===library?saved.time:''};
}
