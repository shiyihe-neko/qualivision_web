import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {historyHandler} from '../server/googleHistory.mjs';

test('Cloud Run entrypoint uses PORT and exposes read-only health while rejecting missing origin',async()=>{
  const child=spawn(process.execPath,['scripts/google-history-server.mjs'],{env:{...process.env,K_SERVICE:'qa-test',PORT:'0',QV_HISTORY_ORIGINS:'http://127.0.0.1:5187',QV_HISTORY_FILE_IDS:'test-sheet'},stdio:['ignore','pipe','pipe']});
  try{
    const [line]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(([code])=>{throw new Error('Reader exited before startup: '+code)})]);
    const port=/0\.0\.0\.0:(\d+)/.exec(String(line))?.[1];
    // PORT=0 is intentionally ephemeral; the startup log reports the bound port.
    assert.ok(port&&port!=='0');
    const health=await fetch('http://127.0.0.1:'+port+'/health');
    assert.deepEqual(await health.json(),{status:'ok',readOnly:true});
    assert.equal((await fetch('http://127.0.0.1:'+port+'/google-revision',{method:'POST'})).status,403);
    assert.equal((await fetch('http://127.0.0.1:'+port+'/other')).status,404);
  }finally{child.kill();await once(child,'exit')}
});

test('HTTP streaming supports exports above Cloud Run non-streaming limit and test-only file gate',async()=>{
  const data=new Uint8Array(33*1024*1024);data.set([0x50,0x4b,3,4]);let requests=0;
  const handler=historyHandler({origins:['http://127.0.0.1:5187'],fileIds:['test-sheet'],fetcher:async(_,init)=>{requests++;return init?.method==='POST'?Response.json({done:true,response:{downloadUri:'https://generated.googleusercontent.com/test'}}):new Response(data)}});
  const server=http.createServer((req,res)=>void handler(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const options=fileId=>({method:'POST',headers:{Origin:'http://127.0.0.1:5187',Authorization:'Bearer synthetic-test-only','Content-Type':'application/json'},body:JSON.stringify({fileId,revisionId:'13'})});
  try{
    const blocked=await fetch(url,options('not-the-test-sheet'));assert.equal(blocked.status,403);assert.equal(requests,0);
    const response=await fetch(url,options('test-sheet'));assert.equal(response.status,200);assert.equal(response.headers.get('content-length'),null);assert.equal(response.headers.get('transfer-encoding'),'chunked');
    assert.equal(response.headers.get('cache-control'),'no-store');assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);assert.equal(requests,2);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});

test('hosted reader fails closed without an explicit origin allowlist',async()=>{
  const env={...process.env,K_SERVICE:'qa-test',PORT:'0'};delete env.QV_HISTORY_ORIGINS;
  const child=spawn(process.execPath,['scripts/google-history-server.mjs'],{env,stdio:'ignore'});
  const [code]=await once(child,'exit');assert.notEqual(code,0);
});

test('production origins remain exact and Google permission failures cannot be bypassed without a test file gate',async()=>{
 let calls=0;
 const handler=historyHandler({origins:['http://127.0.0.1:5187','https://shiyihe-neko.github.io'],fetcher:async()=>{calls++;return new Response('{}',{status:403})}});
 const server=http.createServer((req,res)=>void handler(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 try{
  const preflight=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://shiyihe-neko.github.io'}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'https://shiyihe-neko.github.io');
  const fakeOrigin=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://shiyihe-neko.github.io.attacker.invalid'}});assert.equal(fakeOrigin.status,403);assert.equal(calls,0);
  const missing=await fetch(url,{method:'POST',headers:{Origin:'https://shiyihe-neko.github.io','Content-Type':'application/json'},body:'{}'});assert.equal(missing.status,401);assert.equal(calls,0);
  const denied=await fetch(url,{method:'POST',headers:{Origin:'https://shiyihe-neko.github.io',Authorization:'Bearer synthetic-invalid-google-token','Content-Type':'application/json'},body:JSON.stringify({fileId:'synthetic-other-sheet',revisionId:'13'})});
  assert.equal(denied.status,403);assert.equal(calls,1);assert.equal(denied.headers.get('cache-control'),'no-store');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});
