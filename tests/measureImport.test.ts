import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newStudy,isStudy,toCsv,parseCsv,type Dataset} from '../prototype/model';
import {readMeasures,projectWithMeasures} from '../prototype/projectMeasures';
import {prepareMeasureImport,measureImportPlan,applyMeasureImport,suggestedMeasureTarget,measureUpdateSummary,importMeasureColumns} from '../prototype/measureImport';
import {upgradeProject} from '../prototype/projectHistory';
import {renameMeasure,upgradeIdentities} from '../prototype/identityRegistry';
import {setMeasureSchema,numericColumns} from '../prototype/measureSchema';
import {editDatasetCell} from '../prototype/datasetEditing';
import {identityFixture} from './fixtures/identityStudy';

const csv=(text:string,name='scores.csv')=>readMeasures(new File([text],name,{type:'text/csv'}));
test('I01 setup and existing-project imports share matching, preserving IDs, zero, missing, raw columns and metadata',async()=>{
  let source=await csv('participant_id,score,time,cohort\n001,0,,2\n002,8,12,1');
  const staging={...newStudy('Staging'),datasets:[source]};
  source=upgradeIdentities(staging).datasets[0];source=setMeasureSchema({...staging,datasets:[source]},source.id,'cohort','category','').datasets[0];
  const setup=projectWithMeasures(source,'participant_id').study;
  const existing={...newStudy('Existing'),participants:setup.participants};
  const linked=applyMeasureImport(existing,measureImportPlan(existing,source));
  assert.deepEqual(linked.datasets,setup.datasets);assert.equal(linked.observations.length,0);
  assert.equal(linked.datasets[0].rows[0].participant_id,'001');assert.equal(linked.datasets[0].rows[0].score,0);assert.equal(linked.datasets[0].rows[0].time,null);
  assert.ok(!numericColumns(linked.datasets[0]).includes('cohort'));assert.deepEqual(parseCsv(toCsv(linked.datasets[0].rows)),source.rows);assert.ok(isStudy(linked));
});
test('I01 all entry points share CSV file limits and duplicate/unknown/missing ID rejection',async()=>{
  await assert.rejects(readMeasures(new File(['a,b\nx,1'],'scores.txt')),/CSV/);
  await assert.rejects(readMeasures(new File(['x'.repeat(5*1024*1024+1)],'scores.csv')),/5 MB/);
  await assert.rejects(csv('participant_id,x\n'+Array.from({length:10001},(_,i)=>i+',1').join('\n')),/10,000/);
  const s={...newStudy('Existing'),participants:[{id:'001',name:'One',group:'A'}]};
  for(const text of ['participant_id,score\n001,0\n001,8','participant_id,score\n999,0','pid,score\n,0']){
    const source=await csv(text);assert.equal(prepareMeasureImport(s,source).canImport,false);assert.throws(()=>measureImportPlan(s,source),/Resolve/);
  }
});
test('I01 only compatible unambiguous table names suggest update targets',async()=>{
  const source=await csv('participant_id,score\n001,0');
  const s={...newStudy('Target'),datasets:[{...source,id:'old'}, {...source,id:'task-data',grain:'observation' as const,key:'observation_id'}]};
  assert.equal(suggestedMeasureTarget(s,source),'old');assert.equal(suggestedMeasureTarget(s,source,'task-data'),'old');
  assert.equal(suggestedMeasureTarget({...s,datasets:[...s.datasets,{...source,id:'other'}]},source),'new');
  assert.equal(suggestedMeasureTarget({...s,datasets:[{...source,id:'old',key:'custom_id'}]},source),'new');
});
test('I01 participant-scoped imports preserve single-row no-ID binding and reject wrong scope without changing data',async()=>{
  const s=upgradeProject(identityFixture()),source=await csv('score\n0');
  const options={grain:'participant' as const,key:'__context',scope:'person-001'};
  const preview=prepareMeasureImport(s,source,options);assert.equal(preview.canImport,true);assert.equal(source.rows[0].participant_id,undefined);
  const next=applyMeasureImport(s,measureImportPlan(s,source,'new',options));assert.equal(next.datasets.at(-1)!.rows[0].participant_id,'person-001');assert.equal(next.datasets.at(-1)!.rows[0].score,0);
  for(const opts of [{...options,scope:'all'},{...options,scope:'missing'},{...options,grain:'observation' as const}])assert.equal(prepareMeasureImport(s,source,opts).canImport,false);
  assert.equal(prepareMeasureImport(s,await csv('participant_id,score\nwrong,0'),options).canImport,false);
  assert.equal(prepareMeasureImport(s,await csv('score\n0\n1'),options).canImport,false);
  const before=structuredClone(s);assert.throws(()=>measureImportPlan(s,source,'new',{...options,scope:'missing'}));assert.deepEqual(s,before);
});
test('I01 update keeps renamed measure IDs, correction log, references and explicitly set new-column roles/units',async()=>{
  let s=renameMeasure(upgradeProject(identityFixture()),'scores','score','Task score');
  s=editDatasetCell(s,'scores','person-001','score',1,'Synthetic correction',0);
  const before=structuredClone(s),scoreId=s.datasets[0].measures!.find(m=>m.key==='score')!.id;
  let incoming=await csv('person_id,Task score,missing,duration\nperson-001,0,,12');incoming={...incoming,key:'person_id'};
  incoming=upgradeProject({...newStudy('Staging'),datasets:[incoming],participants:s.participants}).datasets[0];
  const stage={...s,datasets:[incoming]};incoming=setMeasureSchema(stage,incoming.id,'duration','duration','seconds').datasets[0];
  incoming=setMeasureSchema({...stage,datasets:[incoming]},incoming.id,'Task score','ordinal','points').datasets[0];
  const summary=measureUpdateSummary(s,incoming,'scores')!;assert.deepEqual(summary.renamed,[['Task score','score']]);
  const next=applyMeasureImport(s,measureImportPlan(s,incoming,'scores')),d=next.datasets[0];
  assert.equal(d.id,'scores');assert.equal(d.rows[0].score,0);assert.equal(d.rows[0]['Task score'],undefined);
  assert.equal(d.measures!.find(m=>m.key==='score')!.id,scoreId);assert.equal(d.measures!.find(m=>m.key==='score')!.role,'ordinal');
  assert.equal(d.measures!.find(m=>m.key==='duration')!.role,'duration');assert.equal(d.measures!.find(m=>m.key==='duration')!.unit,'seconds');
  assert.deepEqual(d.edits,s.datasets[0].edits);assert.deepEqual(next.views,s.views);assert.ok(isStudy(next));assert.deepEqual(s,before);
});
test('I01 omitted referenced columns fail preflight; updates describe row additions/removals before confirmation',async()=>{
  const s=upgradeProject(identityFixture());
  const omitted={...await csv('person_id,other\nperson-001,8'),key:'person_id'};
  assert.throws(()=>measureImportPlan(s,omitted,'scores'),/omits referenced/);
  const two={...s,participants:[...s.participants,{id:'person-002',name:'Two',group:'B'}]};
  const incoming={...await csv('person_id,score\nperson-002,8'),key:'person_id'};
  const change=measureUpdateSummary(two,incoming,'scores')!;assert.deepEqual([change.retained,change.added,change.removed],[0,1,1]);
});
test('I01 update previews inherit actual roles and units; editing a new column does not reset earlier metadata',async()=>{
  let s=upgradeProject(identityFixture());s=setMeasureSchema(s,'scores','score','ordinal','points');
  const raw={...await csv('person_id,score,latency\nperson-001,0,12'),key:'person_id'},display=importMeasureColumns(s,raw,'scores');
  assert.equal(raw.measures,undefined);assert.equal(display.measures!.find(m=>m.key==='score')!.role,'ordinal');assert.equal(display.measures!.find(m=>m.key==='score')!.unit,'points');
  const modified=setMeasureSchema({...s,datasets:[display]},display.id,'latency','duration','seconds').datasets[0];
  const next=applyMeasureImport(s,measureImportPlan(s,modified,'scores'));assert.equal(next.datasets[0].measures!.find(m=>m.key==='score')!.unit,'points');assert.equal(next.datasets[0].measures!.find(m=>m.key==='latency')!.unit,'seconds');
});
test('I01 delayed approvals preserve unrelated work and reject changed/deleted targets, changed roster and repeat imports',async()=>{
  const s=upgradeProject(identityFixture()),incoming={...await csv('person_id,score\nperson-001,8'),key:'person_id'},plan=measureImportPlan(s,incoming,'scores');
  const next=applyMeasureImport({...s,subtitle:'Unrelated work while confirming'},plan);assert.equal(next.subtitle,'Unrelated work while confirming');assert.equal(next.datasets[0].rows[0].score,8);
  const changed=editDatasetCell(s,'scores','person-001','score',2,'Concurrent synthetic correction',0);
  assert.throws(()=>applyMeasureImport(changed,plan),/table changed/);assert.equal(changed.datasets[0].rows[0].score,2);
  assert.throws(()=>applyMeasureImport({...s,datasets:[]},plan),/table changed/);
  assert.throws(()=>applyMeasureImport({...s,participants:[]},plan),/IDs or participant scope changed/);
  assert.throws(()=>applyMeasureImport({...s,id:'another'},plan),/project changed/);
  const separate=measureImportPlan(s,incoming),once=applyMeasureImport(s,separate);assert.throws(()=>applyMeasureImport(once,separate),/already linked/);
});
