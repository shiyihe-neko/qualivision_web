import {storagePrefix} from './site';
import { useEffect, useState } from 'react';

let database: Promise<IDBDatabase> | undefined;
function db() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(storagePrefix+'qualivision_materials_v1', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('files'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error ?? new Error('Local file storage is unavailable.')); };
  });
}
export async function storeFiles(files: { key: string; file: Blob }[]) {
  const connection = await db();
  await new Promise<void>((resolve, reject) => {
    const transaction = connection.transaction('files', 'readwrite');
    files.forEach(({ key, file }) => transaction.objectStore('files').put(file, key));
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('Could not store the files. Check available browser storage.'));
  });
}
export async function readFile(key: string): Promise<Blob | undefined> {
  const connection = await db();
  return new Promise((resolve, reject) => { const request = connection.transaction('files').objectStore('files').get(key); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}
const urls = new Map<string, Promise<string>>();
const listeners=new Set<(key:string)=>void>();
// Restores may reattach missing originals, never overwrite an existing local file.
export async function storeMissingFile(key:string,file:Blob){
  const connection=await db();
  await new Promise<void>((resolve,reject)=>{
    const tx=connection.transaction('files','readwrite'),files=tx.objectStore('files');
    const check=files.getKey(key);
    check.onsuccess=()=>{if(check.result===undefined)files.add(file,key)};
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(Error('Could not cache the original. Check available browser storage.'));
  });
  urls.delete(key);
  listeners.forEach(refresh=>refresh(key));
}
export function fileSource(key: string) {
  if (!urls.has(key)) urls.set(key, readFile(key).then(blob => blob ? URL.createObjectURL(blob) : ''));
  return urls.get(key)!;
}
export function useRecordingSource(key: string | undefined, fallback = '') {
  const [epoch,reload]=useState(0);
  const [read,setRead]=useState<{key:string;url:string;error?:boolean}>();
  useEffect(()=>{
    if(!key)return;
    let mounted=true;
    const refresh=(id:string)=>{if(id===key)reload(n=>n+1)};
    listeners.add(refresh);
    fileSource(key).then(url=>{if(mounted)setRead({key,url})}).catch(()=>{if(mounted)setRead({key,url:'',error:true})});
    return ()=>{mounted=false;listeners.delete(refresh)};
  },[key,epoch]);
  const result=read?.key===key?read:undefined;
  return {source:result?.url||fallback,loading:!!key&&!result,error:result?.error};
}
export function useFileSource(key: string | undefined, fallback = '') {
  return useRecordingSource(key,fallback).source;
}
export async function mediaDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  return new Promise(resolve => {
    const media = document.createElement(file.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|flac|aac)$/i.test(file.name) ? 'audio' : 'video');
    let finished = false;
    const done = (value: number) => { if (finished) return; finished = true; clearTimeout(timer); media.removeAttribute('src'); media.load(); URL.revokeObjectURL(url); resolve(value); };
    const timer = setTimeout(() => done(0), 8000);
    media.preload = 'metadata'; media.onloadedmetadata = () => done(Number.isFinite(media.duration) ? media.duration : 0); media.onerror = () => done(0); media.src = url;
  });
}

// Check for stored keys without loading recordings into memory.
export async function storedFileKeys(keys:string[]):Promise<Set<string>> {
  if(!keys.length)return new Set();
  const connection=await db();
  return new Promise((resolve,reject)=>{
    const found=new Set<string>();
    const transaction=connection.transaction('files','readonly');
    const store=transaction.objectStore('files');
    for(const key of new Set(keys)){
      const request=store.getKey(key);
      request.onsuccess=()=>{if(request.result!==undefined)found.add(key)};
    }
    transaction.oncomplete=()=>resolve(found);
    transaction.onabort=transaction.onerror=()=>reject(transaction.error);
  });
}
