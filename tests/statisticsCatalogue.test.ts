import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workflowFixture} from './fixtures/workflowStudy';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {observationRows} from '../prototype/analysisData';
import {statisticsSources,selectionRows,executableVariable} from '../prototype/statisticsData';
import {setMeasureSchema,numericColumns} from '../prototype/measureSchema';
import {statisticalPoints} from '../prototype/StatGraphic';
import {analysisDependencies} from '../prototype/analysisDependencies';
import {sourcesAvailable} from '../prototype/reportRecipe';
import {projectTables,tableProject} from '../prototype/projectSheets';
const filters={participant:'',task:'',condition:'',preview:true};
function fixture(){let s=workflowFixture();s.datasets.push({id:'task-ratings',name:'Independent task ratings',grain:'observation',key:'task_id',importedAt:'test',rows:s.observations.map((o,i)=>({task_id:o.id,score:i+3,trial:i+1,cohort:i%2}))});return upgradeProject(s)}
test('source catalogue contains only its own fields and stable bindings disambiguate equal column names',()=>{
 const s=fixture(),rows=observationRows(s,filters,'all',''),sources=statisticsSources(s,rows,s.codes,'Main');
 const participant=sources.find(d=>d.id===s.datasets[0].id)!,task=sources.find(d=>d.id==='task-ratings')!;
 assert.ok(participant.variables.every(v=>v.source===participant.id));assert.ok(task.variables.every(v=>v.source===task.id));
 const a=participant.variables.find(v=>v.key==='external_score')!,b=task.variables.find(v=>v.key==='external_score')!;
 assert.notEqual(a.binding,b.binding);
 const mixed=selectionRows(sources,[a,b],rows),first=mixed[0];
 assert.equal(first[a.binding!],0);assert.equal(first[b.binding!],3);assert.equal(mixed.length,6);
 const only=selectionRows(sources,[a],[...rows,rows[0]]);assert.equal(only.length,6);assert.equal(only[0].observation_id,undefined);
 assert.deepEqual(statisticalPoints(mixed,a.binding!,b.binding).map(p=>p.x),[0,4,7,12,16,20]);
});
test('column roles/units are explicit, exclude trial IDs, preserve raw values and survive Sheets codec',()=>{
 const s=fixture(),d=s.datasets[1];assert.ok(!numericColumns(d).includes('trial'));
 const edited=setMeasureSchema(s,d.id,'cohort','category','');assert.ok(!numericColumns(edited.datasets[1]).includes('cohort'));assert.equal(edited.datasets[1].rows[0].cohort,0);
 const units=setMeasureSchema(edited,d.id,'score','ordinal','points');const restored=tableProject(projectTables(units,prepareSave(null,{active:units.id,projects:[units]},'test').journals[0].entries[0])).study;
 assert.equal(restored.datasets[1].measures?.find(m=>m.key==='score')?.unit,'points');assert.equal(restored.datasets[1].measures?.find(m=>m.key==='score')?.role,'ordinal');
 assert.throws(()=>setMeasureSchema(s,d.id,'absent','numeric',''));
});
test('typed recipe tracks every joined dataset and refuses missing bindings instead of replacing a source',()=>{
 const s=fixture(),rows=observationRows(s,filters,'all',''),sources=statisticsSources(s,rows,s.codes,'Main');
 const vars=sources.filter(d=>d.id!=='coding').map(d=>executableVariable(d.variables.find(v=>v.key==='external_score')!));
 const recipe={version:1 as const,figure:'statistics',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',statsTab:'Correlation',metric:vars[0].id,'stats.bindings':vars}};
 const before=analysisDependencies(s,recipe);assert.ok(before.refs.some(r=>r.id==='task-ratings'));assert.ok(sourcesAvailable(s,recipe));
 const edited={...s,datasets:s.datasets.map(d=>d.id==='task-ratings'?{...d,rows:d.rows.map((r,i)=>i? r:{...r,score:99})}:d)};
 assert.notEqual(analysisDependencies(edited,recipe).values,before.values);
 assert.equal(sourcesAvailable({...s,datasets:s.datasets.slice(0,1)},recipe),false);
});

test('mixed joins omit nonexistent task rows while participant-only data preserves people without tasks',async()=>{
 const {generalizationFixture}=await import('./fixtures/generalizationStudy');const s=generalizationFixture(),rows=observationRows(s,filters,'all','');
 rows.push({participant:'person-without-tasks',group:'B',coding_included:false});
 const sources=statisticsSources(s,rows,s.codes,'Main'),participant=sources.find(d=>d.id==='scores')!.variables[0],task=sources.find(d=>d.id==='responses')!.variables[0];
 assert.equal(selectionRows(sources,[participant],rows).length,7);assert.equal(selectionRows(sources,[participant,task],rows).length,7);
 assert.ok(selectionRows(sources,[participant,task],rows).every(r=>r.observation_id));
});
test('data overview describes numerical-only and missing-media projects without requiring outcomes',async()=>{
 const {projectReadiness}=await import('../prototype/projectReadiness'),{generalizationFixture}=await import('./fixtures/generalizationStudy');
 const s=generalizationFixture(true),r=projectReadiness(s);assert.equal(r.timed,0);assert.equal(r.recorded,0);assert.equal(r.tableKeys[0].columns,2);assert.equal(r.tasks,0);
 const mixed=projectReadiness(generalizationFixture());assert.ok(mixed.withoutRecording.length);assert.ok(!Object.hasOwn(mixed,'missingOutcomes'));
});
test('saved clustering recipes retain exact settings and memberships while source-change status is explicit',async()=>{
 const {clusterSourceStatus,validClusterSets}=await import('../prototype/clusterGroups');const s=fixture();
 const recipe={version:1 as const,figure:'explore',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',statsTab:'Clustering',preview:true,datasetId:s.datasets[0].id,'explore.codeIds':[],'explore.measures':['external_score'],'explore.metric':'Count','explore.count':2}};
 const set={id:'cluster_test',name:'Local profiles',created:'2026-12-31',source:'Synthetic measurements',variables:['score'],groups:[{name:'Low',ids:s.participants.slice(0,3).map(p=>p.id)},{name:'High',ids:s.participants.slice(3).map(p=>p.id)}],analysis:{version:1 as const,algorithm:'average-euclidean-zscore-v1' as const,recipe,dependencies:analysisDependencies(s,recipe)}};
 assert.ok(validClusterSets([set],new Set(s.participants.map(p=>p.id))));assert.equal(clusterSourceStatus(s,set),'Source current · Membership fixed');assert.equal(clusterSourceStatus({...s,clusterSets:[set]},set),'Source current · Membership fixed');
 const next=structuredClone(s);next.datasets[0].rows[0].score=99;assert.equal(clusterSourceStatus(next,set),'Source changed · Membership kept');assert.deepEqual(set.groups[0].ids,s.participants.slice(0,3).map(p=>p.id));
 assert.equal(clusterSourceStatus(s,{...set,analysis:undefined}),'Legacy membership · Original recipe unavailable');
});

test('task-time recipes depend on task boundaries while imported-only results do not depend on coding review',()=>{
 const s=fixture(),rows=observationRows(s,filters,'all',''),sources=statisticsSources(s,rows,s.codes,'Main');
 const time=executableVariable(sources.find(d=>d.id==='coding')!.variables.find(v=>v.id==='observed_seconds')!);
 const recipe={version:1 as const,figure:'statistics',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',statsTab:'Descriptive',metric:time.id,preview:true,'stats.bindings':[time]}};
 const before=analysisDependencies(s,recipe),next=structuredClone(s);next.observations[0].end=30;
 assert.notEqual(analysisDependencies(next,recipe).values,before.values);
});

test('plot points retain exactly their paired source rows and numerical-only selections have no invented task or clip',async()=>{
 const {measureSelection}=await import('../prototype/chartSelection');const s=fixture(),rows=[{participant:s.participants[0].id,x:0,y:3},{participant:s.participants[0].id,x:4,y:null},{participant:s.participants[1].id,x:2,y:7},{participant:s.participants[2].id,x:3,y:9}];
 const points=statisticalPoints(rows,'x','y');assert.equal(points[0].x,0);assert.equal(points[0].rows.length,1);
 const selected=measureSelection(s,points[0].rows,['x','y'],'Actual values');assert.deepEqual(selected.taskIds,[]);assert.deepEqual(selected.items,[]);assert.equal(selected.rows?.[0].x,0);
});

test('large plot thinning retains extrema and only displays original data points',async()=>{
 const {sampledPoints}=await import('../prototype/StatGraphic');const values=Array.from({length:10000},(_,i)=>({x:i,y:2*i}));values[4731]={x:1000000,y:-50000};
 const plotted=sampledPoints(values,64);assert.ok(plotted.length<=64);assert.ok(plotted.includes(values[4731]));assert.ok(plotted.includes(values[0]));assert.ok(plotted.includes(values[9999]));assert.ok(plotted.every(p=>values.includes(p)));
});

test('measurement-only projects reopen on analysis while projects with actual sources keep Workspace',async()=>{
 const {projectLanding}=await import('../prototype/projectLanding'),{generalizationFixture}=await import('./fixtures/generalizationStudy');
 assert.equal(projectLanding(generalizationFixture(true)),'analysis');assert.equal(projectLanding(generalizationFixture()),'workspace');
});
