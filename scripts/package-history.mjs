// Copy only this service's two sources and Dockerfile. No project data, frontend
// assets, dependencies, environment files, credentials or Git metadata.
import {mkdir,copyFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const target=process.argv[2];
if(!target)throw new Error('Usage: node scripts/package-history.mjs /absolute/empty/staging-directory');
const dest=resolve(target);
await mkdir(dest,{recursive:false});
for(const [from,to] of [['server/googleHistory.mjs','server/googleHistory.mjs'],['scripts/google-history-server.mjs','scripts/google-history-server.mjs'],['deploy/history/Dockerfile','Dockerfile']]){
  await mkdir(dirname(resolve(dest,to)),{recursive:true});await copyFile(resolve(root,from),resolve(dest,to));
}
console.log('Prepared history-only deployment source: '+dest);
