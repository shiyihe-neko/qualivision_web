// Generates only disposable, explicitly synthetic files in a new output folder.
import {build} from 'esbuild';
import {mkdir,writeFile,open,stat,readFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
const dest=resolve(process.argv[2]??'../outputs/non-ai-closeout-20270102/source');
await mkdir(dirname(dest),{recursive:true});
// A rerun must use a new folder; never replace a previously verified fixture.
await mkdir(dest,{recursive:false});
const {outputFiles}=await build({stdin:{contents:"export {largeBackupFixture} from './tests/fixtures/largeBackupStudy';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {largeBackupFixture}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const study=largeBackupFixture();
await writeFile(resolve(dest,'project.json'),JSON.stringify(study,null,2));
const movie=resolve(dest,'synthetic-recording.mp4');
try{await stat(movie)}catch{
  const r=spawnSync('/opt/homebrew/bin/ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24','-t','12','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',movie]);
  if(r.status!==0)throw Error(String(r.stderr));
}
await writeFile(resolve(dest,'synthetic.srt'),study.materials[0].text);
const table=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const expected=[];
for(const item of [{key:'f07-video',path:'synthetic-recording.mp4'},{key:'f07-script',path:'synthetic.srt'},...study.materials.slice(1).map(m=>({key:m.fileKey,path:m.path}))]){
  const path=resolve(dest,item.path),i=Number(/integrity-(\d+)/.exec(item.path)?.[1]??0);
  if(i){
    const bytes=i<=80?32*1024*1024:4096,chunk=Buffer.alloc(1024*1024);
    // Deterministic content, not random research material or an encrypted file.
    for(let j=0;j<chunk.length;j++)chunk[j]=(j*31+i*17+(j>>>12))&255;
    let existing;try{existing=await stat(path)}catch{}
    if(existing?.size!==bytes){const file=await open(path,'w');try{for(let n=0;n<bytes;n+=chunk.length)await file.write(chunk,0,Math.min(chunk.length,bytes-n))}finally{await file.close()}}
  }
  let crc=0xffffffff,bytes=0;const hash=createHash('sha256');
  for await(const chunk of createReadStream(path)){bytes+=chunk.length;hash.update(chunk);for(const byte of chunk)crc=table[(crc^byte)&255]^(crc>>>8)}
  expected.push({...item,bytes,crc32:((crc^0xffffffff)>>>0).toString(16).padStart(8,'0'),sha256:hash.digest('hex')});
  if(expected.length%16===0)console.log('Prepared',expected.length,'of 106 synthetic originals');
}
await writeFile(resolve(dest,'expected.json'),JSON.stringify({projectId:study.id,files:expected,bytes:expected.reduce((n,f)=>n+f.bytes,0)},null,2));
console.log(JSON.stringify({directory:dest,originals:expected.length,bytes:expected.reduce((n,f)=>n+f.bytes,0)}));
