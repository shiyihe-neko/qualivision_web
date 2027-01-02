import {identityFixture} from './identityStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import {analysisDependencies} from '../../prototype/analysisDependencies';
import {evidenceResult} from '../../prototype/reporting';
import {collectEvidence} from '../../prototype/sourceEvidence';
import type {Study,AnalysisResult} from '../../prototype/model';
import type {ReportRecipe} from '../../prototype/reportRecipe';

export function reportFixture():Study{
  const raw=identityFixture();raw.id='synthetic-findings-20261231';raw.title='SYNTHETIC · findings and frozen reports';
  raw.analysisResults=[];raw.views=[];
  const s=upgradeProject(raw);
  const recipe=(figure:string,metric:string):ReportRecipe=>({version:1,figure,participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',
    settings:{mode:figure==='statistics'?'Statistics':'Frequency',requestedBook:'Main',requestedStream:'Main',selectedCodeId:'all',preview:true,
      datasetId:figure==='statistics'?'scores':'',metric,statsTab:'Descriptive',group:'overall',weighting:'participant'}});
  const chart=(id:string,title:string,r:ReportRecipe):AnalysisResult=>({id,title,created:'2026-12-31T12:00:00Z',scope:'Synthetic data only',note:'',restricted:false,rows:[],recipe:r,dependencies:analysisDependencies(s,r)});
  const excerpt={...evidenceResult(collectEvidence(s).find(r=>r.material?.id==='script-1')!,undefined,s),id:'excerpt-report'};
  s.analysisResults=[chart('coding-report','Synthetic coding count',recipe('frequency','mark_count')),
    chart('score-report','Synthetic score summary',recipe('statistics','external_score')),excerpt];
  s.report={title:s.title,question:'Independent software test; no research conclusion is assumed.',findings:[
    {id:'finding-coding',title:'Coding interpretation',interpretation:'Synthetic coding evidence for software verification only.',items:[{id:'coding-report'}]},
    {id:'finding-score',title:'Imported score',interpretation:'The synthetic score starts at zero. This is a test statement, not a research finding.',items:[{id:'score-report'}]},
    {id:'finding-excerpt',title:'Quoted source',interpretation:'Check this synthetic excerpt against its original transcript.',items:[{id:'excerpt-report',counter:true}]}]};
  return s;
}
