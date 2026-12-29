import React,{useState} from 'react';
import {type Study,type Observation,uid} from './model';
import {addRecording} from './fileChanges';
import {mediaDuration,storeFiles} from './fileStore';
import {recordingTranscriptMaterial} from './recordingTranscripts';
import {EditOutcome} from './Outcome';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;notify:(s:string)=>void};
export function useTaskFiles({study,setStudy,notify}:Props){
  const [edit,setEdit]=useState(''),[busy,setBusy]=useState(false);
  async function attach(o:Observation,file:File,recording:boolean){
    setBusy(true);
    try{
      let copy=structuredClone(study);
      const session=copy.sessions.find(s=>s.id===o.sessionId)!;
      copy.materials??=[];
      if(recording){
        if(session.recordings.length||session.duration!==0)throw Error('Open the workspace to change an existing recording.');
        const duration=await mediaDuration(file),kind=file.type.startsWith('audio/')?'audio':'video';
        if(!duration)throw Error('Unsupported recording or duration.');
        const id=uid('material'),fileKey=uid('file');
        await storeFiles([{key:fileKey,file}]);
        const source={id,label:file.name,path:file.name,src:'',duration,fileKey};
        copy=addRecording(study,o.participantId,o.id,{...source,kind,offset:0});
      }else{
        if(file.size>2*1024*1024)throw Error('Choose a transcript below 2 MB.');
        copy.materials.push({...recordingTranscriptMaterial(copy,session.recordings[0].id,file.name,await file.text(),'uploaded'),label:file.name});
      }
      setStudy(s=>s===study?copy:s);notify('Added '+file.name);
    }catch(e){notify(e instanceof Error?e.message:'Could not add material.')}finally{setBusy(false)}
  }
  const editing=study.observations.find(o=>o.id===edit);
  return {
    add:(o:Observation,recording:boolean)=><label className="qv-file-link">{recording?'+ Video':'+ SRT / VTT'}
      <input disabled={busy} type="file" accept={recording?'audio/*,video/*':'.srt,.vtt'} hidden
        onChange={e=>{const file=e.target.files?.[0];if(file)void attach(o,file,recording);e.target.value=''}}/>
    </label>,
    outcome:(o:Observation,n:number)=><button className="qv-text-button" onClick={()=>setEdit(o.id)}>{n||'+ Outcome'}</button>,
    dialog:editing&&<EditOutcome study={study} setStudy={setStudy} o={editing} close={()=>setEdit('')}/>
  };
}
