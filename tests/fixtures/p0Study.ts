import {workflowFixture} from './workflowStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import type {Study} from '../../prototype/model';

// Independent fictional fixture. No study outcomes, accounts or originals.
export function p0Fixture(overlap=false):Study{
 let s=workflowFixture();s.id='test-p0-'+(overlap?'overlap':'independent');s.title='SYNTHETIC · P0 '+(overlap?'partial overlap':'independent groups');
 s.aiReviews=[];s.views=[];s.analysisResults=[];s.workspaceNotes=[];
 s.datasets[0].name='Fictional participant scores';
 s.datasets[0].rows.forEach((r,i)=>{r.score=[0,4,7,12,16,20][i]});
 s.datasets.push({id:'task-scores',name:'Fictional task scores',grain:'observation',key:'task_id',importedAt:'2027-01-01',rows:s.observations.map((o,i)=>({task_id:o.id,score:[0,4,7,12,16,20][i]}))});
 if(overlap)for(let i=0;i<3;i++){
   const o=s.observations[i],id='repeat-'+(i+1),sessionId='repeat-session-'+i;
   s.sessions.push({id:sessionId,participantId:o.participantId,label:'Synthetic repeated session',duration:60,recordings:[]});
   s.observations.push({...o,id,sessionId,condition:'B',trial:2});
   s.datasets[1].rows.push({task_id:id,score:[3,3,11][i]});
 }
 s.clusterSets=[{id:'cluster_p0',name:'Synthetic score partition',created:'2027-01-01',source:'Synthetic score values for guardrail testing',variables:['score'],groups:[{name:'Cluster 1',ids:s.participants.slice(0,3).map(p=>p.id)},{name:'Cluster 2',ids:s.participants.slice(3).map(p=>p.id)}]}];
 s=upgradeProject(s);
 s.views=[{id:'reading-view',name:'Compare readings',planComparison:{version:1,bookId:s.books!.find(b=>b.label==='Main')!.id,first:'',second:'plan-more-checking'},bookFilter:'Main',stream:'Main',group:'overall',metric:'mark_count',participant:'',task:'',condition:'',weighting:'participant',codeId:'all',datasetId:'',spec:'',query:''}];
 return s;
}
