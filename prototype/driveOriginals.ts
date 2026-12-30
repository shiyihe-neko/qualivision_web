import {digest,pages,request,type DriveSession} from './driveBackup';
import {driveLink,type Original,type DriveOriginal} from './originals';
import {readFile,storeMissingFile} from './fileStore';

const api='https://www.googleapis.com/drive/v3/files';
const upload='https://www.googleapis.com/upload/drive/v3/files';
const folder='application/vnd.google-apps.folder';
const fields='id,mimeType,size,headRevisionId,trashed,appProperties';
type Remote={id:string;mimeType:string;size?:string;headRevisionId?:string;trashed?:boolean;appProperties?:{qvMedia?:string;qvKey?:string}};
type Progress=(message:string)=>void;
const headers={'Content-Type':'application/json'};
const assetKey=(project:string,key:string)=>digest(JSON.stringify([project,key]));
const validId=(s:string)=>/^[-\w]+$/.test(s);
function linked(file:Remote,o:Original,owner:string,key:string):DriveOriginal{
  const bytes=Number(file.size);
  if(!file.id||!validId(file.id)||file.trashed||file.appProperties?.qvMedia!==owner||file.appProperties.qvKey!==key||
    !file.headRevisionId||!validId(file.headRevisionId)||!Number.isSafeInteger(bytes)||bytes<0)
    throw Error('Original unavailable or belongs to another project. Check Drive permissions.');
  return {...o,driveId:file.id,revision:file.headRevisionId,bytes,link:driveLink(file.id)};
}

// Send slices directly from the local Blob. Only the in-memory session URL sees upload chunks.
export async function uploadBlob(auth:DriveSession,blob:Blob,body:object,signal:AbortSignal,progress:(sent:number)=>void):Promise<Remote>{
  const mime=blob.type||'application/octet-stream';
  const start=await request(auth,upload+'?uploadType=resumable&fields='+fields,{method:'POST',signal,
    headers:{...headers,'X-Upload-Content-Type':mime,'X-Upload-Content-Length':String(blob.size)},body:JSON.stringify(body)},true);
  const url=start.headers.get('Location');
  if(!url||new URL(url).origin!=='https://www.googleapis.com'||new URL(url).pathname!=='/upload/drive/v3/files')throw Error('Unexpected Drive upload session.');
  let offset=0,retries=0,probe=false;
  while(true){
    signal.throwIfAborted();
    const end=Math.min(offset+8*1024*1024,blob.size);
    let res:Response;
    try{
      res=await request(auth,url,{method:'PUT',signal:AbortSignal.any([signal,AbortSignal.timeout(180000)]),
        headers:{'Content-Type':mime,'Content-Range':probe||!blob.size?'bytes */'+blob.size:'bytes '+offset+'-'+(end-1)+'/'+blob.size},
        body:probe?null:blob.slice(offset,end)},true);
    }catch(e){
      if(signal.aborted||!(e instanceof TypeError||e instanceof Error&&(/\(5\d\d\)/.test(e.message)||e.name==='TimeoutError'))||++retries>3)throw e;
      await new Promise(r=>setTimeout(r,500*2**retries));
      probe=true;continue;
    }
    if(res.status!==308)return res.json();
    const range=/^bytes=0-(\d+)$/i.exec(res.headers.get('Range')??'');
    const next=range?Number(range[1])+1:0;
    if(next>blob.size||next<offset||next===offset&&++retries>3)throw Error('Drive could not confirm upload progress. Retry the upload.');
    if(next>offset)retries=0;
    offset=next;probe=offset===blob.size;progress(offset);
  }
}

export async function uploadOriginals(auth:DriveSession,project:string,title:string,files:Original[],prior:DriveOriginal[],signal:AbortSignal,progress:Progress){
  const owner=await digest(project);
  const inventory=await pages<Remote>(auth,'files','files',new URLSearchParams({
    spaces:'drive',pageSize:'100',fields:'nextPageToken,incompleteSearch,files('+fields+')',
    q:"trashed = false and appProperties has { key='qvMedia' and value='"+owner+"' }"
  }));
  let parent=inventory.find(x=>x.mimeType===folder&&!x.appProperties?.qvKey)?.id;
  const known=new Map(inventory.filter(f=>f.appProperties?.qvKey).map(f=>[f.appProperties!.qvKey!,f]));
  const active=new Set(files.map(f=>f.fileKey));
  const links=new Map(prior.filter(x=>active.has(x.fileKey)).map(x=>[x.fileKey,x]));
  let missing=0;
  for(const [i,o] of files.entries()){
    signal.throwIfAborted();
    const key=await assetKey(project,o.fileKey),found=known.get(key),saved=links.get(o.fileKey);
    if(found){
      const match=linked(found,o,owner,key);
      if(saved&&(saved.revision!==match.revision||saved.driveId!==match.driveId))throw Error('An original changed in Drive. Check '+o.path+' before syncing.');
      links.set(o.fileKey,match);
      continue;
    }
    const blob=await readFile(o.fileKey);
    if(!blob){
      if(saved)throw Error('Original unavailable here and in Drive. Check Drive access or reconnect '+o.path+'.');
      missing++;continue;
    }
    if(!parent){
      parent=(await (await request(auth,api+'?fields=id',{method:'POST',signal,headers,
        body:JSON.stringify({name:'QualiVision · '+title+' · Originals',mimeType:folder,appProperties:{qvMedia:owner}})})).json()).id;
    }
    if(!parent||!validId(parent))throw Error('Could not create the Drive folder.');
    const status=(sent:number)=>progress('Uploading '+(i+1)+' of '+files.length+' · '+Math.floor(sent*100/Math.max(1,blob.size))+'%');
    status(0);
    const file=await uploadBlob(auth,blob,{name:o.path.split(/[\\/]/).pop(),parents:[parent],
      appProperties:{qvMedia:owner,qvKey:key}},signal,status);
    const link=linked(file,o,owner,key);
    if(blob.size!==link.bytes)throw Error('The uploaded size did not match. Retry the upload.');
    links.set(o.fileKey,link);
  }
  progress(missing?missing+' missing locally. Reconnect the original folder and retry.':'');
  return [...links.values()];
}

export async function downloadOriginals(auth:DriveSession,project:string,links:DriveOriginal[],signal:AbortSignal,progress:Progress){
  const owner=await digest(project);
  for(const [i,o] of links.entries()){
    signal.throwIfAborted();
    progress('Restoring originals · '+(i+1)+' of '+links.length);
    if(await readFile(o.fileKey))continue;
    if(!validId(o.driveId))throw Error('Invalid Drive file.');
    const url=api+'/'+o.driveId;
    const key=await assetKey(project,o.fileKey);
    async function check(){
      const info:Remote=await (await request(auth,url+'?fields='+fields,{signal})).json();
      const match=linked(info,o,owner,key);
      if(match.driveId!==o.driveId||match.bytes!==o.bytes||match.revision!==o.revision)
        throw Error('The original changed in Drive. Check '+o.path+'.');
    }
    await check();
    const blob=await (await request(auth,url+'?alt=media',{signal})).blob();
    if(blob.size!==o.bytes)throw Error('Incomplete download. Retry to continue.');
    await check();
    signal.throwIfAborted();
    await storeMissingFile(o.fileKey,blob);
  }
}
