import type {DriveOriginal} from './originals';
import {projectTables,readTables,tableProject,writeTables,type Workbook} from './projectSheets';
import {storagePrefix} from './site';
import {projectBackup,type Revision} from './projectHistory';
import type {Study} from './model';
import {readSheetSync,writeSheetSync} from './sheetSyncStorage';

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
export type HistoricalSource=SheetBaseline&{revisionId:string};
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
  const timeout=AbortSignal.timeout(90000);
  let res:Response;
  try{res=await fetch(url,{...init,headers,redirect:'error',signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout})}
  catch(e){
    if(init.signal?.aborted)throw e;
    if(timeout.aborted)throw Error('Google did not respond in time. Local saving continues. Try again.');
    if(e instanceof TypeError)throw Error('Could not reach Google. Local saving continues. Reconnect to the internet and try again.');
    throw e;
  }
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
export async function readDriveBackup(auth:DriveSession,file:DriveFile,signal?:AbortSignal){
  const tables=isSpreadsheet(file)?readTables(await readBook(auth,file.id,signal)):undefined;
  const value=tables?tableProject(tables):
    await decode(await request(auth,api+'files/'+safeId(file.id)+'?alt=media',{signal}));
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
export async function syncBaseline(auth:DriveSession,projectId:string){return readSheetSync(await sheetBinding(auth,projectId))}
// A reviewed remote is an ancestor only after its merged result was saved locally.
// Keep it separate from the verified upload baseline and write approval. A crash
// before local application must not make an older project look authoritative.
export async function acknowledgeAppliedSheetMerge(auth:DriveSession,study:Study,head?:Revision){
  if(!head||head.project!==study.id)return;
  const key=await sheetBinding(auth,study.id);
  const acknowledge=async()=>{
    const prior=await readSheetSync(key),reviewed=prior?.reviewed;
    if(!prior||!reviewed?.remote||canonical(reviewed.study)!==canonical(study))return;
    if(prior.observed?.fingerprint===reviewed.fingerprint)return;
    await writeSheetSync(key,{...prior,observed:{fingerprint:reviewed.fingerprint,study:reviewed.remote}});
  };
  return globalThis.navigator?.locks?navigator.locks.request(key,acknowledge):acknowledge();
}
export async function setSheetEditing(auth:DriveSession,projectId:string,editing:boolean){
  const key=await sheetBinding(auth,projectId),record=await readSheetSync(key);
  if(record)await writeSheetSync(key,{...record,editing});
}
// Approval is not a new common baseline. Only a successful read-back advances it.
// If the browser closes before applying/saving the review, an older local project
// cannot use this approval to overwrite remote edits on the next connection.
export async function approveSheetMerge(auth:DriveSession,baseline:SheetBaseline,remote:Study,reviewed:Study,restoredOriginals?:DriveOriginal[]){
  if(remote.id!==reviewed.id||baseline.projectId!==remote.id||!/^[-\w]+$/.test(baseline.fileId)||! /^[a-f0-9]{64}$/.test(baseline.fingerprint))throw Error('Review the matching spreadsheet again.');
  const key=await sheetBinding(auth,remote.id),prior=await readSheetSync(key),binding=localStorage.getItem(key);
  if(binding&&JSON.parse(binding).id!==baseline.fileId)throw Error('The linked spreadsheet changed.');
  await writeSheetSync(key,{fileId:baseline.fileId,fingerprint:prior?.fingerprint??'',base:prior?.base??remote,
    ...(prior?.observed?{observed:prior.observed}:{}),
    reviewed:{fingerprint:baseline.fingerprint,study:reviewed,remote,...(restoredOriginals?{replace:true,originals:restoredOriginals}:{})}});
}
export async function approveHistoricalRestore(auth:DriveSession,source:HistoricalSource,study:Study,links:DriveOriginal[]=[]){
  if(source.projectId!==study.id||!/^[-\w]+$/.test(source.revisionId))throw Error('Review the matching historical version again.');
  const file:DriveFile=await (await request(auth,api+'files/'+safeId(source.fileId)+'?fields='+fields)).json();
  if(!isSpreadsheet(file)||file.trashed||file.appProperties.qvProject!==await digest(study.id))throw Error('Review the linked Google spreadsheet again.');
  const current=readTables(await readBook(auth,source.fileId));
  if(await tableFingerprint(current)!==source.fingerprint)throw Error('Sheet changed since this preview. Go back and preview the version again before restoring.');
  // An explicit historical restore can also repair invalid current coding links.
  // The raw fingerprint still has to match what was present during preview.
  let base=study;
  try{base=tableProject(current).study}catch{/* Keep the last valid local baseline, if any. */}
  if(base.id!==study.id)throw Error('The linked spreadsheet belongs to another project.');
  await approveSheetMerge(auth,source,base,study,links);
}
export async function checkSheetChanges(auth:DriveSession,projectId:string,signal?:AbortSignal,local?:Study){
  const key=await sheetBinding(auth,projectId),stored=localStorage.getItem(key);
  if(!stored)return;
  const link=JSON.parse(stored) as Link;
  const file:DriveFile=await (await request(auth,api+'files/'+safeId(link.id)+'?fields='+fields,{signal})).json();
  const value=await readDriveBackup(auth,file,signal);
  if(value.study.id!==projectId)throw Error('The linked spreadsheet belongs to another project.');
  const baseline=await readSheetSync(key);
  const reference=baseline?.observed??(baseline?{fingerprint:baseline.fingerprint,study:baseline.base}:undefined);
  const needsApproval=local&&baseline?.reviewed&&canonical(local)!==canonical(baseline.reviewed.study)&&value.baseline?.fingerprint!==baseline.fingerprint;
  if(value.baseline?.fingerprint===reference?.fingerprint&&!needsApproval)return;
  return {file:{...file,fingerprint:value.baseline?.fingerprint},...value,base:reference?.study};
}
// The caller must obtain confirmation before pinning. Listing alone never changes Drive.
export async function readDriveRevision(auth:DriveSession,file:DriveFile,version:DriveRevision,allowPin=false,signal?:AbortSignal):Promise<{study:Study;from?:string;originals?:DriveOriginal[];historical?:HistoricalSource}>{
  if(isSpreadsheet(file)){
    const value=await historicalSheet(auth,file.id,version.id,signal);
    if(await digest(value.study.id)!==file.appProperties.qvProject)throw Error('This version belongs to another project.');
    const fingerprint=await tableFingerprint(readTables(await readBook(auth,file.id,signal)));
    return {...value,historical:{fileId:file.id,projectId:value.study.id,revisionId:version.id,fingerprint}};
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

async function historicalSheet(auth:DriveSession,id:string,revision:string,signal?:AbortSignal){
  const endpoint=import.meta.env?.VITE_GOOGLE_HISTORY_URL?.trim()||(import.meta.env?.DEV?'/api/google-revision':'');
  if(endpoint){
    const bytes=await historicalWorkbook(auth,id,revision,endpoint,signal);
    const {workbookRevision}=await import('./sheetRevision');
    return workbookRevision(bytes);
  }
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
    // Docs/Sheets signed downloads first redirect to the generated workbook.
    // No bearer token, cookies or referrer may accompany this separate request.
    response=await fetch(target.href,{credentials:'omit',redirect:'follow',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000)});
  }
  if(!response.ok)throw Error('Cannot export this version. Use Google Sheets version history.');
  const {workbookRevision}=await import('./sheetRevision');
  return workbookRevision(await response.arrayBuffer());
}
// Local development uses the first-party Vite route. Static deployments can
// configure their own HTTPS reader; never put a Google token in a download URL.
export async function historicalWorkbook(auth:DriveSession,id:string,revision:string,endpoint:string,signal?:AbortSignal){
  if(auth.expires<=Date.now())throw Error('Reconnect Google Sheets to preview this version.');
  const target=new URL(endpoint,typeof location!=='undefined'?location.origin:'http://localhost');
  if(target.username||target.password||target.search||target.hash||
    !(target.protocol==='https:'||target.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(target.hostname)))
    throw Error('Use a trusted HTTPS history reader or the local development server.');
  const active=AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(100000)]);
  let response:Response;
  try{response=await fetch(target.href,{method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:active,
    headers:{Authorization:'Bearer '+auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId:safeId(id),revisionId:safeId(revision)})})}
  catch(e){if(active.aborted)throw e;throw Error('The Google history reader is unavailable. Your project is unchanged. Try again when it is running.')}
  if(!response.ok){
    const message=await response.json().catch(()=>({}));
    throw Error(typeof message.error==='string'?message.error:'The history reader could not load this version.');
  }
  if(Number(response.headers.get('content-length'))>50*1024*1024)throw Error('This version exceeds the 50 MB preview limit.');
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength>50*1024*1024)throw Error('This version exceeds the 50 MB preview limit.');
  return bytes;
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
  project=projectBackup(project).study;
  if(revision.project!==project.id)throw Error('Project changed. Try again.');
  const key=await digest(project.id);
  const binding=await sheetBinding(auth,project.id);
  async function save(){
    signal.throwIfAborted();
    let links:DriveOriginal[]=[];
    const stored=localStorage.getItem(binding);
    const link:Link|undefined=stored?JSON.parse(stored):undefined;
    const sync=await readSheetSync(binding);
    if(sync?.editing)throw Error('Sheet editing is active. Review sheet changes before resuming uploads.');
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
    let equal=false,remoteStudy:Study|undefined;
    if(current.size){
      const fingerprint=await digest(canonical([...current].sort(([a],[b])=>a.localeCompare(b))));
      const restored=sync?.reviewed?.replace&&sync.reviewed.fingerprint===fingerprint&&canonical(sync.reviewed.study)===canonical(project);
      let remote:ReturnType<typeof tableProject>|undefined;
      try{remote=tableProject(current)}catch(e){if(!restored)throw e}
      if(remote&&remote.study.id!==project.id)throw Error('Spreadsheet project ID changed.');
      remoteStudy=remote?.study;
      links=restored?sync!.reviewed!.originals??[]:remote!.originals;
      equal=!!remote&&canonical(remote.study)===canonical(project)&&(!restored||canonical(remote.originals)===canonical(links));
      if(equal){
        localStorage.setItem(binding,JSON.stringify({id,fingerprint}));
        await writeSheetSync(binding,{fileId:id,fingerprint,base:remote!.study});
        if(!media)return id;
      }else if(link?.fingerprint!==fingerprint&&(confirmed?.id!==id||confirmed.fingerprint!==fingerprint)&&
        !(sync?.reviewed?.fingerprint===fingerprint&&canonical(sync.reviewed.study)===canonical(project)))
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
    await writeSheetSync(binding,{fileId:id,fingerprint:sync?.fingerprint??link?.fingerprint??'',base:sync?.base??remoteStudy??project,
      ...(sync?.observed?{observed:sync.observed}:{}),
      ...(sync?.reviewed?{reviewed:sync.reviewed}:{}),
      pending:sync?.pending?.revisionId===revision.id?sync.pending:{operationId:crypto.randomUUID(),revisionId:revision.id}});
    await request(auth,sheets+id+':batchUpdate',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(batch)});
    const written=readTables(await readBook(auth,id,signal));
    const fingerprint=await digest(canonical([...written].sort(([a],[b])=>a.localeCompare(b))));
    if(canonical(tableProject(written))!==canonical(tableProject(next)))
      throw new DriveConflict({...file,fingerprint});
    localStorage.setItem(binding,JSON.stringify({id,fingerprint}));
    await writeSheetSync(binding,{fileId:id,fingerprint,base:tableProject(written).study});
    return id;
  }
  return globalThis.navigator?.locks?navigator.locks.request(binding,{signal},save):save();
}
