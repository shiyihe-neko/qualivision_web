import {storagePrefix} from './site';
import type {Study} from './model';
import type {DriveOriginal} from './originals';

export type SheetSyncRecord={fileId:string;fingerprint:string;base:Study;editing?:boolean;observed?:{fingerprint:string;study:Study};reviewed?:{fingerprint:string;study:Study;remote?:Study;replace?:boolean;originals?:DriveOriginal[]};pending?:{operationId:string;revisionId:string}};
// Separate from research snapshots: account binding and local sync bookkeeping only.
async function access<T>(key:string,write?:SheetSyncRecord):Promise<T|undefined>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(storagePrefix+'qualivision_sheet_sync_v1',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('projects');
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  try{return await new Promise<T|undefined>((resolve,reject)=>{
    const tx=db.transaction('projects',write?'readwrite':'readonly'),store=tx.objectStore('projects');
    const request=write?store.put(write,key):store.get(key);
    tx.oncomplete=()=>resolve(write?undefined:request.result);tx.onabort=tx.onerror=()=>reject(tx.error??Error('Sync storage unavailable.'));
  })}finally{db.close()}
}
export const readSheetSync=(key:string)=>access<SheetSyncRecord>(key);
export const writeSheetSync=(key:string,value:SheetSyncRecord)=>access(key,value);
