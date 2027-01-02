import {test} from 'node:test';import assert from 'node:assert/strict';
import {generalizationFixture} from './fixtures/generalizationStudy';
import {reportAliasMap,reportDisplayStudy,canAliasRecipe} from '../prototype/reportAliases';
import {prepareReview} from '../prototype/reviewer';
import {attach,defaultReportOptions} from '../prototype/reporting';
import {evidenceResult} from '../prototype/reporting';
import {collectEvidence} from '../prototype/sourceEvidence';
test('anonymous display projections preserve IDs, raw measures, filters and consistent evidence aliases',()=>{
 const s=generalizationFixture(),before=JSON.stringify(s),projection=reportDisplayStudy(s);
 assert.deepEqual(projection.study.datasets.map(d=>d.rows),s.datasets.map(d=>d.rows));assert.deepEqual(projection.study.observations,s.observations);
 assert.deepEqual(projection.study.participants.map(p=>p.id),s.participants.map(p=>p.id));assert.equal(projection.study.participants[3].name,'R04');
 const source=collectEvidence(s).find(r=>r.clip?.observationId==='task-4')!;
 const withFinding=attach(s,'','A source-based finding',evidenceResult(source,undefined,s));
 assert.equal(prepareReview(withFinding,defaultReportOptions).traces[0].all.rows[0].person,projection.aliases.get(source.participant));assert.equal(JSON.stringify(s),before);
});
test('numeric identifiers and alias-looking real names never alter measurements or collide with pseudonyms',()=>{
 const s=generalizationFixture(true);s.participants[0].name='R01';const aliases=reportAliasMap(s);assert.notEqual(aliases.get(s.participants[0].id),'R01');assert.equal(new Set(aliases.values()).size,4);
 s.participants[0].id='12';s.datasets[0].rows[0].device_id='12';s.datasets[0].rows[0].temperature=12;
 const projection=reportDisplayStudy(s);assert.equal(projection.study.datasets[0].rows[0].temperature,12);assert.equal(projection.study.datasets[0].rows[0].device_id,'12');assert.notEqual(projection.study.participants[0].name,'12');
});
test('only deterministic aggregate/tree renderers can bypass image withholding after anonymous replay',()=>{
 const recipe={version:1 as const,figure:'explore',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',statsTab:'Clustering',group:'overall'}};
 assert.ok(canAliasRecipe(recipe));assert.equal(canAliasRecipe({...recipe,figure:'sql'}),false);assert.equal(canAliasRecipe({...recipe,settings:{...recipe.settings,group:'participant'}}),false);assert.equal(canAliasRecipe({...recipe,settings:{...recipe.settings,statsTab:'Relationships'}}),false);
});
