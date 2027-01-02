import http from 'node:http';
import {historyHandler} from '../server/googleHistory.mjs';
// Cloud Run supplies PORT. Local invocations remain loopback-only by default.
const hosted=Boolean(process.env.K_SERVICE);
const port=Number(process.env.PORT??process.env.QV_HISTORY_PORT??5189);
const host=hosted?'0.0.0.0':'127.0.0.1';
if(hosted&&!process.env.QV_HISTORY_ORIGINS)throw new Error('Hosted history reader requires explicit app origins.');
const origins=(process.env.QV_HISTORY_ORIGINS??'http://127.0.0.1:5187').split(',').map(v=>v.trim()).filter(Boolean);
if(!origins.length||origins.some(value=>{try{const url=new URL(value);return url.origin!==value||!(url.protocol==='https:'||(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))}catch{return true}}))throw new Error('History reader origins must be exact trusted origins.');
const fileIds=process.env.QV_HISTORY_FILE_IDS?.split(',').map(v=>v.trim()).filter(Boolean);
const handler=historyHandler({origins,fileIds});
const server=http.createServer((req,res)=>{
  if(req.url==='/health'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"status":"ok","readOnly":true}');return}
  if(req.url!=='/google-revision'){res.writeHead(404);res.end();return}
  void handler(req,res);
});
server.requestTimeout=100000;server.headersTimeout=10000;
server.listen(port,host,()=>console.log('Google history reader listening on '+host+':'+server.address().port+' (read-only, no credential storage).'));
process.once('SIGTERM',()=>{server.close();setTimeout(()=>process.exit(0),9500).unref()});
