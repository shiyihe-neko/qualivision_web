import type {DriveOriginal} from './originals';
import {projectTables,readTables,tableProject,writeTables,type Workbook} from './projectSheets';
import {storagePrefix} from './site';
import {projectBackup,type Revision} from './projectHistory';
import type {Study} from './model';

const sheets='https://sheets.googleapis.com/v4/spreadsheets/';
const mime='application/vnd.google-apps.spreadsheet';
export const isSpreadsheet=(file:DriveFile)=>file.mimeType===mime;
const scope='https://www.googleapis.com/auth/drive.file';
const api='https://www.googleapis.com/drive/v3/';
export type DriveSession={token:string;expires:number;account:string};
export type DriveFile={id:string;name:string;modifiedTime:string;headRevisionId?:string;mimeType?:string;fingerprint?:string;
  appProperties:{qvVersion:string;qvProject?:string;revision?:string};trashed?:boolean};
export type DriveRevision={id:string;modifiedTime:string;keepForever?:boolean;size?:string};
export type SheetBaseline={fileId:string;projectId:string;fingerprint:string};
export class DriveConflict extends Error{
  constructor(public file:DriveFile){
    super('Google Sheets has a different version. Review it before saving from this browser.');
  }
}
type Token={access_token:string;expires_in:number;scope:string;error?:string};
type GIS={accounts:{oauth2:{initTokenClient:(config:{
  client_id:string;scope:string;include_granted_scopes:boolean;prompt:string;
  callback:(result:Token)=>void;error_callback:()=>void;
})=>{requestAccessToken:()=>void}}}};
const google=()=> (window as Window&{google?:GIS}).google;
let loading:Promise<void>|undefined;
export function loadGoogle(){
  if(google()?.accounts?.oauth2)return Promise.resolve();
  return loading??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.async=true;script.src='https://accounts.google.com/gsi/client';
    script.onload=()=>resolve();
    script.onerror=()=>{loading=undefined;reject(Error('Google sign-in could not load.'))};
    document.head.append(script);
  });
}
export async function connectDrive(clientId:string):Promise<DriveSession>{
  const result=await new Promise<Token>((resolve,reject)=>{
    const fail=()=>reject(Error('Drive was not connected. Allow the Google window and try again.'));
    google()!.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
      prompt:'select_account',error_callback:fail,callback:r=>{
        if(r.error||!r.access_token||!r.scope?.split(' ').includes(scope))fail();else resolve(r);
      }}).requestAccessToken();
  });
  const data={token:result.access_token,expires:Date.now()+Number(result.expires_in)*1000,account:''};
  const about=await request(data,api+'about?fields=user(emailAddress)');
  const account=(await about.json()).user?.emailAddress;
  if(!account)throw Error('Check your Google account and reconnect.');
  return {...data,account};
}
export async function request(auth:DriveSession,url:string,init:RequestInit={},upload=false){
  const expired='Reconnect Google Drive. Local saving continues.';
  if(!(auth.expires>Date.now()))throw Error(expired);
  const target=new URL(url);
  if(!(target.origin==='https://www.googleapis.com'&&(target.pathname.startsWith('/drive/v3/')||upload&&target.pathname==='/upload/drive/v3/files'))&&
    !(target.origin==='https://sheets.googleapis.com'&&target.pathname.startsWith('/v4/spreadsheets/')))throw Error('Invalid Google API address.');
  const headers=new Headers(init.headers);
  headers.set('Authorization','Bearer '+auth.token);
  const res=await fetch(url,{...init,headers,redirect:'error',signal:init.signal??AbortSignal.timeout(90000)});
  if(upload&&res.status===308)return res;
  if(res.status===429)throw Error('Google quota reached. Wait a minute, then try again. Local saving continues.');
  if(res.status===404)throw Error('Drive file or version unavailable. Check the account, access and Trash.');
  if(!res.ok)throw Error(res.status===401?expired:'Google request failed ('+res.status+'). Check access, connection and available storage.');
  return res;
}
const fields='id,name,mimeType,modifiedTime,headRevisionId,appProperties,trashed';
function safeId(id:string){
  if(typeof id!=='string'||!/^[-\w]+$/.test(id))throw Error('Invalid Drive ID.');
  return id;
}
export async function pages<T>(auth:DriveSession,path:string,key:'files'|'revisions',params:URLSearchParams){
  const rows:T[]=[];
  do{
    const result=await (await request(auth,api+path+'?'+params)).json();
    if(result.incompleteSearch||!Array.isArray(result[key]))throw Error('Incomplete Drive response. Try again.');
    rows.push(...result[key]);
    if(!result.nextPageToken)break;
    params.set('pageToken',result.nextPageToken);
  }while(true);
  return rows;
}
// Fixed-length, query-safe identifier, independent of title, browser and account.
export async function digest(text:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function list(auth:DriveSession,key:'qvFolder'|'qvVersion'|'qvProject',value='1'){
  return pages<DriveFile>(auth,'files','files',new URLSearchParams({
    spaces:'drive',pageSize:'100',orderBy:'modifiedTime desc',
    fields:'nextPageToken,incompleteSearch,files('+fields+')',
    q:"trashed = false and appProperties has { key='"+key+"' and value='"+value+"' }"
  }));
}
export async function listBackups(auth:DriveSession,projectId?:string){
  if(projectId===undefined)return list(auth,'qvVersion');
  return list(auth,'qvProject',await digest(projectId));
}
export async function listRevisions(auth:DriveSession,file:DriveFile){
  const rows=await pages<DriveRevision>(auth,'files/'+safeId(file.id)+'/revisions','revisions',
    new URLSearchParams({pageSize:'100',fields:'nextPageToken,revisions(id,modifiedTime,keepForever,size)'}));
  return rows.filter(r=>r.id!==file.headRevisionId).sort((a,b)=>Date.parse(b.modifiedTime)-Date.parse(a.modifiedTime));
}
async function decode(res:Response){
  const raw=await res.json();
  if(raw?.format!=='qualivision-backup-v1')throw Error('This file is not a QualiVision backup.');
  return projectBackup(raw);
}
export async function readDriveBackup(auth:DriveSession,file:DriveFile){
  const tables=isSpreadsheet(file)?readTables(await readBook(auth,file.id)):undefined;
  const value=tables?tableProject(tables):
    await decode(await request(auth,api+'files/'+safeId(file.id)+'?alt=media'));
  if(file.appProperties.qvProject&&await digest(value.study.id)!==file.appProperties.qvProject)
    throw Error('This file belongs to another project.');
  return {...value,baseline:tables?{fileId:file.id,projectId:value.study.id,fingerprint:await tableFingerprint(tables)}:undefined};
}
async function sheetBinding(auth:DriveSession,projectId:string){
  return storagePrefix+'qv-sheets:'+await digest(auth.account.toLowerCase())+':'+await digest(projectId);
}
// Review alone is read-only. A baseline is accepted only when that project is restored locally.
export async function acceptReviewedSheet(auth:DriveSession,baseline:SheetBaseline,projectId:string){
  if(baseline.projectId!==projectId||!/^[-\w]+$/.test(baseline.fileId)||! /^[a-f0-9]{64}$/.test(baseline.fingerprint))throw Error('Review the matching spreadsheet again.');
  const key=await sheetBinding(auth,projectId),prior=localStorage.getItem(key);
  if(prior&&JSON.parse(prior).id!==baseline.fileId)throw Error('Review the linked spreadsheet before restoring.');
  localStorage.setItem(key,JSON.stringify({id:baseline.fileId,fingerprint:baseline.fingerprint}));
}
// The caller must obtain confirmation before pinning. Listing alone never changes Drive.
export async function readDriveRevision(auth:DriveSession,file:DriveFile,version:DriveRevision,allowPin=false){
  if(isSpreadsheet(file)){
    const value=await historicalSheet(auth,file.id,version.id);
    if(await digest(value.study.id)!==file.appProperties.qvProject)throw Error('This version belongs to another project.');
    return value;
  }
  const url=api+'files/'+safeId(file.id)+'/revisions/'+safeId(version.id);
  if(!version.keepForever){
    if(!allowPin)throw Error('Confirm Keep forever to read this version.');
    const pin=await request(auth,url+'?fields=id,keepForever',{method:'PATCH',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({keepForever:true})});
    const result=await pin.json();
    if(result.id!==version.id||result.keepForever!==true)throw Error('Drive could not keep this version.');
  }
  const value=await decode(await request(auth,url+'?alt=media'));
  if(file.appProperties.qvProject&&await digest(value.study.id)!==file.appProperties.qvProject)
    throw Error('This version belongs to another project.');
  return value;
}

async function historicalSheet(auth:DriveSession,id:string,revision:string){
  const params=new URLSearchParams({revisionId:safeId(revision),mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  let op=await (await request(auth,api+'files/'+safeId(id)+'/download?'+params,{method:'POST'})).json();
  for(let n=0;!op.done&&!op.error&&n<5;n++){
    const name=String(op.name??'').replace(/^operations\//,'');
    if(!name)break;
    await new Promise(r=>setTimeout(r,Math.min(10000,1000*2**n)));
    op=await (await request(auth,api+'operations/'+encodeURIComponent(name))).json();
  }
  if(!op.done||!op.response?.downloadUri)throw Error('Open version history in Google Sheets to review this revision.');
  const target=new URL(op.response.downloadUri);
  let response:Response;
  if(target.origin==='https://www.googleapis.com'&&target.pathname.startsWith('/drive/v3/')){
    response=await request(auth,target.href);
  }else{
    // Signed Google download links never receive the OAuth bearer token.
    if(target.protocol!=='https:'||!/(^|\.)googleusercontent\.com$/.test(target.hostname)&&
       !['drive.usercontent.google.com','drive.google.com','docs.google.com','content.googleapis.com'].includes(target.hostname))
      throw Error('Unexpected revision download address.');
    response=await fetch(target.href,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(90000)});
  }
  if(!response.ok)throw Error('Cannot export this version. Use Google Sheets version history.');
  const {workbookRevision}=await import('./sheetRevision');
  return workbookRevision(await response.arrayBuffer());
}
async function readBook(auth:DriveSession,id:string,signal?:AbortSignal):Promise<Workbook>{
  const params=new URLSearchParams({fields:'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),data(rowData(values(userEnteredValue))))'});
  return (await request(auth,sheets+safeId(id)+'?'+params,{signal})).json();
}
const canonical=(value:unknown)=>JSON.stringify(value,(_,v)=>!v||typeof v!=='object'||Array.isArray(v)?v:
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
const tableFingerprint=(tables:ReturnType<typeof readTables>)=>digest(canonical([...tables].sort(([a],[b])=>a.localeCompare(b))));
type Link={id:string;fingerprint?:string};
export async function uploadVersion(auth:DriveSession,project:Study,revision:Revision,signal:AbortSignal,confirmed?:DriveFile,media?:(links:DriveOriginal[])=>Promise<DriveOriginal[]>){
  if(revision.project!==project.id)throw Error('Project changed. Try again.');
  const key=await digest(project.id);
  const binding=await sheetBinding(auth,project.id);
  async function save(){
    signal.throwIfAborted();
    let links:DriveOriginal[]=[];
    const stored=localStorage.getItem(binding);
    const link:Link|undefined=stored?JSON.parse(stored):undefined;
    let file:DriveFile;
    if(link){
      file=await (await request(auth,api+'files/'+safeId(link.id)+'?fields='+fields,{signal})).json();
    }else{
      const matches=(await list(auth,'qvProject',key)).filter(isSpreadsheet);
      if(matches.length>1)throw Error('Multiple spreadsheets match this project. Check the files in Drive.');
      if(!matches.length){
        if(confirmed)throw Error('The spreadsheet is no longer available.');
        // Create a native spreadsheet with a discoverable project ID in the same request.
        file=await (await request(auth,api+'files?fields='+fields,{method:'POST',signal,headers:{'Content-Type':'application/json'},
          body:JSON.stringify({name:project.title,mimeType:mime,appProperties:{qvVersion:'1',qvProject:key}})})).json();
      }else file=matches[0];
    }
    if(!isSpreadsheet(file)||file.trashed||file.appProperties?.qvProject!==key||link&&link.id!==file.id)
      throw Error('Check the linked spreadsheet and its permissions.');
    const id=safeId(file.id);
    if(!link)localStorage.setItem(binding,JSON.stringify({id}));
    const book=await readBook(auth,id,signal),current=readTables(book);
    let equal=false;
    if(current.size){
      const remote=tableProject(current);
      if(remote.study.id!==project.id)throw Error('Spreadsheet project ID changed.');
      const fingerprint=await digest(canonical([...current].sort(([a],[b])=>a.localeCompare(b))));
      links=remote.originals;
      equal=canonical(remote.study)===canonical(project);
      if(equal){
        localStorage.setItem(binding,JSON.stringify({id,fingerprint}));
        if(!media)return id;
      }else if(link?.fingerprint!==fingerprint&&(confirmed?.id!==id||confirmed.fingerprint!==fingerprint))
        throw new DriveConflict({...file,fingerprint});
    }else if(link?.fingerprint||book.sheets.length!==1||book.sheets[0].data?.[0]?.rowData?.length){
      throw Error('The linked workbook is incomplete. Check Google Sheets version history.');
    }
    if(media){
      const updated=await media(links);
      signal.throwIfAborted();
      if(equal&&canonical(updated)===canonical(links))return id;
      // A video transfer can take minutes. Never write over an intervening edit.
      const latest=readTables(await readBook(auth,id,signal));
      if(canonical([...latest])!==canonical([...current]))throw new DriveConflict({...file,
        fingerprint:await digest(canonical([...latest].sort(([a],[b])=>a.localeCompare(b))))});
      links=updated;
    }
    const next=projectTables(project,revision,links);
    const batch=writeTables(book,current,next,project.title);
    await request(auth,sheets+id+':batchUpdate',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(batch)});
    const written=readTables(await readBook(auth,id,signal));
    const fingerprint=await digest(canonical([...written].sort(([a],[b])=>a.localeCompare(b))));
    if(canonical(tableProject(written))!==canonical(tableProject(next)))
      throw new DriveConflict({...file,fingerprint});
    localStorage.setItem(binding,JSON.stringify({id,fingerprint}));
    return id;
  }
  return globalThis.navigator?.locks?navigator.locks.request(binding,{signal},save):save();
}
