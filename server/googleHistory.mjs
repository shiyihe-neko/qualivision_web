// First-party, read-only transport for Google revision exports. No disk writes,
// sessions, token logging, arbitrary URL proxying or spreadsheet mutations.
const api='https://www.googleapis.com/drive/v3/';
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const limit=50*1024*1024;
const allowedId=value=>typeof value==='string'&&/^[-\w]{1,256}$/.test(value);
const googleDownload=url=>url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
  (url.hostname==='googleusercontent.com'||url.hostname.endsWith('.googleusercontent.com')||
   ['drive.usercontent.google.com','drive.google.com','docs.google.com','content.googleapis.com'].includes(url.hostname));
function fail(message,status=502){return Object.assign(new Error(message),{status})}
const pause=(ms,signal)=>new Promise((resolve,reject)=>{
  signal.throwIfAborted();
  const cancel=()=>{clearTimeout(timer);reject(signal.reason)};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},ms);
  signal.addEventListener('abort',cancel,{once:true});
});
async function bytes(response){
  if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw fail('This revision exceeds the 50 MB preview limit.',413)}
  if(!response.body)throw fail('Google returned an empty revision.');
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw fail('This revision exceeds the 50 MB preview limit.',413);chunks.push(value)}}
  catch(e){await reader.cancel().catch(()=>{});throw e}
  finally{reader.releaseLock()}
  const output=new Uint8Array(size);let offset=0;for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.length}
  if(output[0]!==0x50||output[1]!==0x4b)throw fail('Google did not return an Excel revision. Reconnect and try again.');
  return output;
}
export async function readGoogleRevision({token,fileId,revisionId,signal},fetcher=fetch){
  if(!allowedId(fileId)||!allowedId(revisionId)||typeof token!=='string'||!token||token.length>8192||/[\r\n]/.test(token))throw fail('Invalid revision request.',400);
  const active=AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(90000)]);
  const auth=async(path,method='GET')=>{
    active.throwIfAborted();
    const response=await fetcher(api+path,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:active});
    if(!response.ok)throw fail(response.status===401?'Reconnect Google Sheets to read this version.':response.status===403?'Google denied access to this version.':response.status===404?'This Google version is no longer available.':response.status===429?'Google quota reached. Try again in a minute.':'Google could not prepare this version.',[401,403,404,429].includes(response.status)?response.status:502);
    return response.json();
  };
  let operation=await auth('files/'+fileId+'/download?'+new URLSearchParams({revisionId,mimeType:mime}),'POST');
  for(let n=0;!operation.done&&!operation.error;n++){
    if(!/^operations\/[-\w]+$/.test(operation.name??''))throw fail('Google returned an invalid download operation.');
    await pause(Math.min(5000,500*2**Math.min(n,4)),active);
    operation=await auth(operation.name);
  }
  if(operation.error||!operation.response?.downloadUri)throw fail('Google could not export this historical version.');
  let url;try{url=new URL(operation.response.downloadUri)}catch{throw fail('Google returned an invalid download address.')}
  for(let redirects=0;redirects<=5;redirects++){
    if(!googleDownload(url))throw fail('Google returned an unsupported download address.');
    // The API's Sheets export URL requires OAuth even though it is not on the
    // API host. Rebuild headers at each hop: only the Google Sheets export
    // endpoint receives authorization; generated content hosts receive none.
    const headers=url.hostname==='docs.google.com'&&url.pathname.startsWith('/spreadsheets/')?{Authorization:'Bearer '+token}:{};
    const response=await fetcher(url.href,{headers,credentials:'omit',redirect:'manual',referrerPolicy:'no-referrer',signal:active});
    if([301,302,303,307,308].includes(response.status)){
      const location=response.headers.get('location');await response.body?.cancel();
      if(!location)throw fail('Google returned an incomplete download redirect.');
      try{url=new URL(location,url)}catch{throw fail('Google returned an invalid download address.')}
      continue;
    }
    if(!response.ok)throw fail('Google could not deliver this historical version (HTTP '+response.status+', '+url.hostname+'). Reconnect and try again.');
    return bytes(response);
  }
  throw fail('Google returned too many download redirects.');
}

export function historyHandler({origins,fileIds,fetcher=fetch}){
  const allowed=new Set(origins);
  const files=fileIds?new Set(fileIds):null;
  return async(req,res)=>{
    const origin=req.headers.origin;
    res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Origin');
    const error=(status,message)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({error:message}))}};
    if(!origin||!allowed.has(origin)){error(403,'This app origin is not allowed.');return}
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
    if(req.method!=='POST'){error(405,'Use POST to preview a version.');return}
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')){error(415,'Use a JSON revision request.');return}
    const token=/^Bearer ([^\r\n]+)$/.exec(req.headers.authorization??'')?.[1];
    if(!token){error(401,'Reconnect Google Sheets.');return}
    const controller=new AbortController();
    const abort=()=>{if(!res.writableEnded)controller.abort()};res.once('close',abort);
    try{
      let size=0,body='';for await(const chunk of req){size+=chunk.length;if(size>2048)throw fail('Revision request is too large.',413);body+=chunk}
      let data;try{data=JSON.parse(body)}catch{throw fail('Invalid revision request.',400)}
      if(!data||Object.keys(data).some(k=>!['fileId','revisionId'].includes(k)))throw fail('Invalid revision request.',400);
      if(files&&!files.has(data.fileId))throw fail('This reader is restricted to approved test spreadsheets.',403);
      const output=await readGoogleRevision({token,fileId:data.fileId,revisionId:data.revisionId,signal:controller.signal},fetcher);
      if(!controller.signal.aborted){
        // Flush chunked HTTP/1 output: Cloud Run limits non-streamed replies to
        // 32 MiB, while this reader deliberately supports exports up to 50 MiB.
        res.writeHead(200,{'Content-Type':mime,'X-Content-Type-Options':'nosniff'});
        for(let offset=0;offset<output.length;offset+=65536){
          if(controller.signal.aborted)break;
          if(!res.write(output.subarray(offset,offset+65536)))await new Promise(resolve=>{const done=()=>{res.removeListener('drain',done);res.removeListener('close',done);resolve()};res.once('drain',done);res.once('close',done)});
        }
        if(!controller.signal.aborted)res.end();
      }
    }catch(e){
      if(!controller.signal.aborted)error(e.name==='TimeoutError'?504:e.status??502,e.name==='TimeoutError'?'Preparing the revision timed out. Try again.':e.status?e.message:'Could not reach Google. Your project is unchanged.');
    }finally{res.removeListener('close',abort)}
  };
}
