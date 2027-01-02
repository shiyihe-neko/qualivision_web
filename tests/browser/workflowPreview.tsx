import {inspectionFixture} from '../fixtures/inspectionStudy';
import {p0LiveFixture} from '../fixtures/p0LiveStudy';
import {f02Concurrent} from '../fixtures/f02Concurrent';
import {p0Fixture} from '../fixtures/p0Study';
import {proposalInput,proposalEvent,appendProposalEvent} from '../../prototype/aiProposals';
import {generalizationFixture} from '../fixtures/generalizationStudy';
import React from 'react';
import {createRoot} from 'react-dom/client';
import PrototypeApp,{ProjectApp} from '../../prototype/PrototypeApp';
import {workflowFixture} from '../fixtures/workflowStudy';
import {impactFixture} from '../fixtures/impactStudy';
import {reportFixture} from '../fixtures/reportStudy';
import {aiReportFixture} from '../fixtures/aiReportStudy';
import {reportCheckFixture} from '../fixtures/reportCheckStudy';
import {definitionSentenceFixture} from '../fixtures/definitionSentenceStudy';
import {loadLibrary,upgradeProject} from '../../prototype/projectHistory';
import {readLibrary} from '../../prototype/libraryStorage';
import {readFile,storeMissingFile} from '../../prototype/fileStore';
import {replaceRecording} from '../../prototype/workspaceData';
import {BackupIOChecks} from './BackupIOChecks';
import {nonAiCloseoutFixture} from '../fixtures/nonAiCloseoutStudy';
declare const __QV_TEST_CLOSEOUT__:boolean;
declare const __QV_TEST_INSPECTION__:boolean;
declare const __QV_TEST_P0_LIVE__:boolean;
declare const __QV_TEST_F02_CONCURRENT__:boolean;
declare const __QV_TEST_NAMESPACE__:string;
declare const __QV_TEST_P0__:boolean;
declare const __QV_TEST_P0_OVERLAP__:boolean;
declare const __QV_TEST_BACKUP_IO__:boolean;
declare const __QV_TEST_PROPOSALS__:boolean;
declare const __QV_TEST_EMPTY__:boolean;
declare const __QV_TEST_GENERAL__:boolean;
declare const __QV_TEST_NUMERIC__:boolean;
declare const __QV_TEST_IMPACT__:boolean;
declare const __QV_TEST_REPORT__:boolean;
declare const __QV_TEST_AI_PROVENANCE__:boolean;
declare const __QV_TEST_REPORT_CHECKS__:boolean;
declare const __QV_TEST_DEFINITION_SENTENCES__:boolean;
declare const __QV_TEST_MEDIA_URL__:string|undefined;

async function start(){
  if(typeof __QV_TEST_EMPTY__!=='undefined'&&__QV_TEST_EMPTY__){
    createRoot(document.getElementById('root')!).render(<><div style={{padding:'6px 20px',background:'#eaf2fc',fontSize:12,textAlign:'center'}}>Independent recovery test storage · synthetic projects only</div><PrototypeApp/>{typeof __QV_TEST_BACKUP_IO__!=='undefined'&&__QV_TEST_BACKUP_IO__&&<BackupIOChecks/>}</>);return;
  }
  const {json,token}=await readLibrary(),saved=loadLibrary(json);let raw=__QV_TEST_INSPECTION__?inspectionFixture():typeof __QV_TEST_P0_LIVE__!=='undefined'&&__QV_TEST_P0_LIVE__?p0LiveFixture():typeof __QV_TEST_P0__!=='undefined'&&__QV_TEST_P0__?p0Fixture(__QV_TEST_P0_OVERLAP__):typeof __QV_TEST_DEFINITION_SENTENCES__!=='undefined'&&__QV_TEST_DEFINITION_SENTENCES__?definitionSentenceFixture():typeof __QV_TEST_REPORT_CHECKS__!=='undefined'&&__QV_TEST_REPORT_CHECKS__?reportCheckFixture():typeof __QV_TEST_AI_PROVENANCE__!=='undefined'&&__QV_TEST_AI_PROVENANCE__?aiReportFixture():typeof __QV_TEST_GENERAL__!=='undefined'&&__QV_TEST_GENERAL__?generalizationFixture(__QV_TEST_NUMERIC__):__QV_TEST_REPORT__?reportFixture():__QV_TEST_IMPACT__?impactFixture():workflowFixture();
  if(__QV_TEST_P0_LIVE__&&__QV_TEST_NAMESPACE__.startsWith('f02-cloud'))raw=p0LiveFixture('synthetic-f02-live-20270101-01','SYNTHETIC ONLY · Fixed comparison inputs · 2027-01-01');
  if(__QV_TEST_IMPACT__){const clip=raw.codingPlans![1].edits[0].marks[0].clip;clip.start=12;clip.end=36;}
  if(typeof __QV_TEST_MEDIA_URL__==='string'){
    const key='qa-generated-media';
    if(!await readFile(key))await storeMissingFile(key,await (await fetch(__QV_TEST_MEDIA_URL__)).blob());
    const script=raw.materials?.[0];if(script?.fileKey)await storeMissingFile(script.fileKey,new Blob([script.text!],{type:'text/plain'}));
    if(__QV_TEST_INSPECTION__||typeof __QV_TEST_P0_LIVE__!=='undefined'&&__QV_TEST_P0_LIVE__||typeof __QV_TEST_P0__!=='undefined'&&__QV_TEST_P0__||__QV_TEST_REPORT__||typeof __QV_TEST_PROPOSALS__!=='undefined'&&__QV_TEST_PROPOSALS__){
      // Seed a generated original before the independent project's first save.
      // Preserve the transcript's separate source history and evidence anchors.
      const r=raw.sessions[0].recordings[0];Object.assign(r,{fileKey:key,path:'synthetic-recording.mp4',src:''});
      raw.sourceVersions=raw.sourceVersions?.map(v=>v.id===r.sourceRevision?{...v,fileKey:key,path:'synthetic-recording.mp4'}:v);
    }else if(__QV_TEST_IMPACT__){
      const r=raw.sessions[0].recordings[0];Object.assign(r,{fileKey:key,path:'synthetic-recording.mp4',src:'',sourceId:undefined,sourceRevision:undefined});raw.sourceVersions=undefined;
      for(const e of [...raw.evidence,...raw.codingPlans?.flatMap(p=>p.edits.flatMap(e=>e.marks.map(m=>m.clip)))??[]])delete e.sourceAnchors;
    }else raw=replaceRecording(raw,'video-1',key,'synthetic-recording.mp4',60,'video').next;
  }
  if(typeof __QV_TEST_CLOSEOUT__!=='undefined'&&__QV_TEST_CLOSEOUT__)raw=nonAiCloseoutFixture();
  let fixture=upgradeProject(raw);
  if(typeof __QV_TEST_PROPOSALS__!=='undefined'&&__QV_TEST_PROPOSALS__){
    const input=proposalInput(fixture,'coding','Review this fictional clip','Main','task-1');
    fixture=appendProposalEvent(fixture,proposalEvent('synthetic-proposal-ui','received','SYNTHETIC · no model call','https://synthetic-adapter.invalid',input,{artifact:{kind:'coding',suggestions:[{assignmentId:'assignment-1',codeId:'code-2',reason:'Fictional alternate reading for interface verification.'}]}}));
  }

  if(typeof __QV_TEST_PROPOSALS__!=='undefined'&&__QV_TEST_PROPOSALS__){
    const input=proposalInput(fixture,'codebook','Suggest a fictional code for review testing','Main');
    fixture=appendProposalEvent(fixture,proposalEvent('synthetic-codebook-ui','received','SYNTHETIC · no model call','https://synthetic-adapter.invalid',input,{artifact:{kind:'codebook',codes:[{label:'Reconsider',definition:'Revisits an earlier choice. Fictional proposal.',kind:'interval'}]}}));
  }
  const original=saved.projects.length?saved:{active:fixture.id,projects:[fixture]};
  const library=__QV_TEST_F02_CONCURRENT__?f02Concurrent(original,__QV_TEST_NAMESPACE__):original;
  createRoot(document.getElementById('root')!).render(<><div style={{padding:'6px 20px',background:'#eaf2fc',fontSize:12,textAlign:'center'}}>
    Independent synthetic test project · isolated storage · generated or fictional data only
  </div><ProjectApp initial={{library,json,token,readOnly:false}}/></>);
}
void start();
