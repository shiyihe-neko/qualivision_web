import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import Codebook from '../../prototype/Codebook';
import MeasureTable from '../../prototype/MeasureTable';
import TextReader from '../../prototype/TextReader';
import {RecordingSourceReview} from '../../prototype/SourceReview';
import {DialogHost} from '../../prototype/dialogs';
import {identityFixture} from '../fixtures/identityStudy';
import {upgradeProject,prepareSave} from '../../prototype/projectHistory';
import {renameFile,replaceFile} from '../../prototype/fileChanges';
import {replaceRecording} from '../../prototype/workspaceData';
import {projectTables,tableProject} from '../../prototype/projectSheets';
import type {Study} from '../../prototype/model';
import '../../prototype/prototype.css';
import '../../prototype/studio.css';
import '../../prototype/workspaceLayout.css';
import '../../prototype/sourceEvidence.css';

// This entry has no library persistence, OAuth calls or file-store writes.
// It mounts real product components against an independent in-memory fixture.
function Preview(){
  const [study,update]=useState(()=>upgradeProject(identityFixture())),[tab,select]=useState('Transcript'),[message,notify]=useState('');
  const setStudy:React.Dispatch<React.SetStateAction<Study>>=change=>update(s=>upgradeProject(typeof change==='function'?change(s):change));
  const m=study.materials![0],recording=study.sessions[0].recordings[0];
  return <div className="prototype" style={{minHeight:'100vh'}}><main className="qv-content" style={{maxWidth:1250,margin:'auto'}}>
    <h1 style={{fontSize:22,margin:'16px 0'}}>Synthetic identity and source QA</h1>
    <p style={{margin:'10px 0'}}>In memory only · no research data · no Google calls</p>
    <nav style={{display:'flex',gap:12,margin:'20px 0'}}>{['Transcript','Codebook','Measures'].map(t=><button key={t} className="qv-button" aria-pressed={tab===t} onClick={()=>select(t)}>{t}</button>)}</nav>
    <div style={{display:'flex',gap:12,margin:'20px 0',flexWrap:'wrap'}}>
      <button className="qv-button" onClick={()=>setStudy(renameFile(study,m,'Renamed transcript').next)}>Rename transcript</button>
      <button className="qv-button" onClick={()=>setStudy(replaceFile(study,m,'synthetic-replacement','revised.srt',0,m.text!.replace('Compare options','Inspect alternatives')).next)}>Replace transcript</button>
      <button className="qv-button" onClick={()=>setStudy(replaceRecording(study,recording.id,'synthetic-replacement-video','replacement.webm',70,'video').next)}>Replace recording</button>
      <button className="qv-button" onClick={()=>{
        const revision=prepareSave(null,{active:study.id,projects:[study]},'synthetic-preview').journals[0].entries[0];
        setStudy(tableProject(projectTables(study,revision)).study);notify('JSON and Sheets codec round trip complete.');
      }}>Codec round trip</button>
      <button className="qv-button" onClick={()=>{setStudy(identityFixture());notify('Fixture reset')}}>Reset fixture</button>
    </div>
    <section className="qv-panel" style={{padding:16,minHeight:380}}>
      {tab==='Transcript'&&<><h2>{m.label}</h2><RecordingSourceReview {...{study,setStudy,notify,recording}}/>
        <div style={{maxWidth:850}}><TextReader {...{study,setStudy,notify}} material={m} observation={study.observations[0]} time={0} seek={()=>{}} stop={()=>{}}/></div></>}
      {tab==='Codebook'&&<Codebook {...{study,setStudy,notify}} openEvidence={()=>notify('Synthetic evidence selected')}/>}
      {tab==='Measures'&&<MeasureTable {...{study,setStudy,notify}} dataset={study.datasets[0]}/>}
    </section>
    <p role="status" style={{margin:'16px 0'}}>{message}</p>
    <details><summary>Test assertions</summary><pre style={{whiteSpace:'pre-wrap',fontSize:12}}>{JSON.stringify({bookId:study.codes[0].bookId,
      book:study.codes[0].book,measureId:study.datasets[0].measures![0].id,measure:study.datasets[0].measures![0].label,
      excerpt:m.annotations![0].quote,sourceRevisions:study.sourceVersions!.length,referenceReview:m.annotations![0].anchor?.review??'current',
      assignmentIds:m.annotations![0].assignmentIds,recipeBook:study.analysisResults![0].recipe!.settings.requestedBook},null,2)}</pre></details>
  </main><DialogHost/></div>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
