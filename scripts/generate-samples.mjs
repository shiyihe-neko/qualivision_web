import { build } from 'esbuild';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir=await mkdtemp(join(tmpdir(),'qv-samples-'));
try {
 const outfile=join(dir,'samples.mjs');
 await build({stdin:{contents:"export {createSample} from './prototype/samples'; export {toCsv} from './prototype/model';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',outfile});
 const {createSample,toCsv}=await import(pathToFileURL(outfile).href);
 for (const type of ['tasks','sessions']) {
  const study=createSample(type);
  await writeFile(`public/samples/${type}-project.json`,JSON.stringify(study,null,2));
  if(type==='tasks') await writeFile('public/samples/task-performance.csv',toCsv(study.datasets.find(d=>d.id==='performance').rows));
  else await writeFile('public/samples/session-background.csv',toCsv(study.datasets[0].rows));
 }
 const files={
  'single-participant.csv':'experience_years,confidence\n4,5\n',
  'invalid-duplicate.csv':'observation_id,score\nO01,7\nO01,9\n',
  'invalid-unknown.csv':'observation_id,score\nO99,7\n',
  'missing-performance.csv':'observation_id,score,errors\nO01,7,3\nO02,,1\nO03,8,1\nO04,5,4\nO05,8,2\nO06,6,3\nO07,6,3\nO08,8,1\n'
 };
 for(const [file,body] of Object.entries(files)) await writeFile(`public/samples/${file}`,body);
 console.log('Sample projects and CSV fixtures generated.');
} finally {await rm(dir,{recursive:true,force:true});}
