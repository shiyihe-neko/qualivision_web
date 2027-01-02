import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workflowFixture} from './fixtures/workflowStudy';
import {originals,driveLink} from '../prototype/originals';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {prepareSave,upgradeProject} from '../prototype/projectHistory';
import {setMeasureSchema} from '../prototype/measureSchema';
import {mergeSheetProject,sheetConflictLabel} from '../prototype/sheetSync';

test('new cloud inventory includes text and arbitrary attachment originals while old media-only Sheets still load',()=>{
 let s=workflowFixture();const first=s.materials![0];
 s.materials!.push({id:'attachment-test',participantId:first.participantId,label:'analysis.py',role:'reference',src:'',kind:'file',path:'analysis.py',fileKey:'script-attachment',text:'print("synthetic fixture")'});s=upgradeProject(s);
 const files=originals(s);assert.equal(files.length,3);assert.ok(files.some(f=>f.kind==='text'));assert.ok(files.some(f=>f.kind==='file'));
 const links=files.map((f,i)=>({...f,driveId:'synthetic-'+i,link:driveLink('synthetic-'+i),bytes:i+1,revision:'revision-'+i}));
 const rev=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0],tables=projectTables(s,rev,links);
 assert.deepEqual(tableProject(tables).originals,links);
 const version=tables.get('Version')!,column=version[0].indexOf('originalsVersion');assert.equal(version[1][column],2);
 const legacy=structuredClone(tables);legacy.get('Version')![1][column]=null;
 const grid=legacy.get('Originals')!,kind=grid[0].indexOf('kind');legacy.set('Originals',[grid[0],...grid.slice(1).filter(r=>!['text','file'].includes(String(r[kind])))]);
 assert.deepEqual(tableProject(legacy).originals,links.filter(l=>l.kind==='video'));
 assert.equal(tableProject(legacy).study.materials!.find(m=>m.id===first.id)!.text,first.text);
 const broken=structuredClone(tables);broken.get('Originals')!.pop();assert.throws(()=>tableProject(broken),/Missing entries/);
 const invalid=structuredClone(tables);invalid.get('Version')![1][column]='2';assert.throws(()=>tableProject(invalid),/Unsupported original inventory version/);
});

test('actual unit and numeric conflicts retain stable paths but display table, person and column names',()=>{
 const base=setMeasureSchema(workflowFixture(),'scores','score','continuous','points');
 const local=setMeasureSchema(base,'scores','score','continuous','local points'),remote=setMeasureSchema(base,'scores','score','continuous','sheet points');
 const units=mergeSheetProject(base,local,remote);assert.equal(units.conflicts.length,1);assert.equal(units.valid,true);assert.equal(units.unresolved.length,1);
 assert.equal(sheetConflictLabel(local,units.conflicts[0]),base.datasets[0].name+' · score · Unit');
 const a=structuredClone(base),b=structuredClone(base);a.datasets[0].rows[0].score=1;b.datasets[0].rows[0].score=2;
 const values=mergeSheetProject(base,a,b);assert.equal(sheetConflictLabel(a,values.conflicts[0]),base.datasets[0].name+' · Test person · score');
 const chosen=mergeSheetProject(base,local,remote,{[units.conflicts[0].path]:'remote'});assert.equal(chosen.study.datasets[0].measures?.find(m=>m.key==='score')?.unit,'sheet points');
});
