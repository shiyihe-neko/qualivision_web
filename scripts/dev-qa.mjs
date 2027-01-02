// Load live Vite modules in a namespaced QA page on the existing OAuth-approved
// static origin. The ordinary dist entry and real project storage stay intact.
import {createServer} from 'vite';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const name=process.env.QV_QA_NAME??'local-dev';
if(!/^[a-z0-9-]+$/.test(name))throw Error('QV_QA_NAME must contain lowercase letters, numbers or hyphens.');
const path='/__qa__/'+name+'/';
const port=Number(process.env.QV_QA_PORT??5198);
const moduleOrigin='http://127.0.0.1:'+port;
const appOrigin='http://127.0.0.1:5187';
const target=resolve(root,'dist','__qa__',name,'index.html');
let previous;
try{previous=await readFile(target,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
// Reload source edits, but keep OAuth sessions stable during config-file checks.
// Restart this helper deliberately after changing development environment values.
const server=await createServer({root,mode:'development',define:{__QV_TEST_NAMESPACE__:JSON.stringify(name)},server:{host:'127.0.0.1',port,strictPort:true,cors:{origin:appOrigin},origin:moduleOrigin,watch:{ignored:['**/.env*']}}});
await server.listen();
try{
  let html=await server.transformIndexHtml(path,await readFile(resolve(root,'index.html'),'utf8'));
  html=html.replace(/\b(src|href)="\/(?!\/)/g,'$1="'+moduleOrigin+'/')
    .replace(/from "\/@react-refresh"/g,'from "'+moduleOrigin+'/@react-refresh"')
    .replace(/<title>.*?<\/title>/,'<title>QualiVision · Isolated development QA</title>');
  if(!html.includes(moduleOrigin+'/@vite/client')||!html.includes(moduleOrigin+'/index.tsx'))throw Error('Could not prepare the live development entry.');
  await mkdir(dirname(target),{recursive:true});await writeFile(target,html);
  await copyFile(resolve(root,'public/favicon.svg'),resolve(dirname(target),'favicon.svg'));
}catch(e){await server.close();throw e}
console.log('Live development QA: '+appOrigin+path);
console.log('Storage namespace: qualivision-test:'+name+':');
console.log('Keep the existing static server at '+appOrigin+' running. Ordinary static entry files are unchanged.');
let closing=false;
async function close(){
  if(closing)return;closing=true;
  await server.close();
  if(previous!==undefined)await writeFile(target,previous);
  console.log('QA development server stopped.');process.exit(0);
}
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
