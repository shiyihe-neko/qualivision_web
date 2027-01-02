import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {spawnSync} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'qv-catalogue-benchmark-'));
try{const outfile=join(dir,'benchmark.mjs');await build({stdin:{loader:'ts',sourcefile:'benchmark.ts',resolveDir:resolve('.'),contents:`
import {newStudy} from './prototype/model';import {upgradeProject} from './prototype/projectHistory';
import {participantMeasures} from './prototype/analysisData';import {statisticsSources,selectionRows} from './prototype/statisticsData';
import {describeGroup,correlation} from './prototype/statistics';import {projectReadiness} from './prototype/projectReadiness';
let s=newStudy('Synthetic scale benchmark');s.participants=Array.from({length:10000},(_,i)=>({id:'sensor-'+i,name:'Synthetic '+i,group:i%2?'A':'B'}));
s.datasets=[{id:'readings',name:'Synthetic sensor values',grain:'participant',key:'sensor_id',importedAt:'synthetic',rows:s.participants.map((p,i)=>({sensor_id:p.id,alpha:i,beta:i*2+1}))}];
s=upgradeProject(s);const begin=performance.now(),base=participantMeasures(s,s.datasets[0],[]),sources=statisticsSources(s,base,[],''),selected=sources[0].variables;
const rows=selectionRows(sources,selected,base),summary=describeGroup(rows,selected[0].binding!,true),r=correlation(rows,selected[0].binding!,selected[1].binding!),readiness=projectReadiness(s);
if(summary.n!==10000||summary.mean!==4999.5||r.estimate?.r!==1||readiness.tableKeys[0].unmatched!==0)throw Error('Incorrect scale result');
console.log(JSON.stringify({environment:'Node · synthetic only',participants:10000,columns:2,mean:summary.mean,pearson:r.estimate.r,catalogueJoinSummaryAndReadinessMs:+(performance.now()-begin).toFixed(1),heapUsedMB:+(process.memoryUsage().heapUsed/1024/1024).toFixed(1),browserOrVideoScaleVerified:false},null,2));
`},outfile,bundle:true,platform:'node',format:'esm'});const r=spawnSync(process.execPath,[outfile],{stdio:'inherit'});process.exitCode=r.status??1}finally{await rm(dir,{recursive:true,force:true})}
