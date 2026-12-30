// Local protocol fixture only: it returns deterministic text and performs no AI inference.
import http from 'node:http';
const server=http.createServer(async(req,res)=>{
 const origin=req.headers.origin;
 const allowed=origin && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin);
 if(allowed) res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
 res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Vary','Origin');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
 if(req.method==='GET' && req.url==='/health'){res.end(JSON.stringify({status:'ok',mode:'mock-no-inference',transcriptionEstimate:{model:'mock',currency:'USD',costPerMinute:0,secondsPerMinute:[0,1],basis:'Local deterministic mock · no inference or billing'}}));return;}
 if(req.method==='POST' && req.url==='/transcribe'){
  let body='',size=0;
  for await(const chunk of req){size+=chunk.length;if(size>29*1024*1024){res.writeHead(413);res.end(JSON.stringify({error:'too_large'}));return;}body+=chunk;}
  try {const input=JSON.parse(body);if(!input.file?.base64 || !input.model)throw new Error();
   res.end(JSON.stringify({segments:[{start:4,end:10,text:'[MOCK fixture, not AI transcription] Let me compare these options first.'}]}));
  }catch{res.writeHead(400);res.end(JSON.stringify({error:'invalid_request'}));}
  return;
 }
 res.writeHead(404);res.end(JSON.stringify({error:'not_found'}));
});
server.listen(8787,'127.0.0.1',()=>console.log('Mock adapter: http://localhost:8787 (fixed fixture, no AI inference)'));
