import {identityFixture} from './identityStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import type {Study,VersionMark} from '../../prototype/model';
export function impactFixture():Study{
  const s=identityFixture();s.id='synthetic-impact-20261231';s.title='SYNTHETIC · coding impact';
  s.sessions[0].duration=120;s.sessions[0].recordings[0].duration=120;s.observations[0].end=120;
  s.evidence[0].start=0;s.evidence[0].end=66;s.materials=[];s.workspaceNotes=[];s.analysisResults=[];s.views=[];
  s.codes.push({...s.codes[0],id:'check',label:'Check',color:'#c87c24'});
  const mark=(id:string,end:number):VersionMark=>({clip:{...s.evidence[0],id,start:0,end},tag:{...s.assignments[0],id:'tag-'+id,evidenceId:id}});
  s.codingPlans=[{id:'plan-a',book:'Main',name:'Interpretation A',edits:[{id:'edit-a',observationId:'task-1',source:'assignment-1',marks:[mark('clip-a',36)]}]},
    {id:'plan-b',book:'Main',name:'Interpretation B',edits:[{id:'edit-b',observationId:'task-1',source:'assignment-1',marks:[mark('clip-b',24)]}]}];
  return upgradeProject(s);
}
