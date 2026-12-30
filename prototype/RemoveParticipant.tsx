import React,{useLayoutEffect,useRef,useState} from 'react';
import {Trash2} from 'lucide-react';
import {participantRemoval} from './participantRemoval';
import {participantLabel,type Study} from './model';

type Props={study:Study;participantId:string;remove:(next:Study)=>void;blocked?:string};
export default function RemoveParticipant({study,participantId,remove,blocked}:Props){
  const [preview,show]=useState<ReturnType<typeof participantRemoval>>();
  const [error,fail]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const open=!!preview||!!error;
  useLayoutEffect(()=>{
    if(!open)return;
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[open]);
  useLayoutEffect(()=>{show(undefined);fail('')},[study,participantId]);
  function inspect(){
    try{show(participantRemoval(study,participantId))}
    catch(err){fail((err as Error).message)}
  }
  const close=()=>{show(undefined);fail('')};
  const name=participantLabel(study,participantId);
  return <>
    <button className="qv-icon-button pf-remove" aria-label={'Delete participant '+name} title={blocked||'Delete participant'} disabled={!!blocked}
      onClick={inspect}><Trash2 size={15}/></button>
    {open&&<dialog className="rc-dialog pf-removal" ref={dialog} aria-labelledby="pf-remove-title" onCancel={close}>
      <header><h2 id="pf-remove-title">Delete participant?</h2></header>
      <div className="rc-list">
        <strong>{name}</strong>{name!==participantId&&<small>Original ID · {participantId}</small>}
        {error?<p role="alert">{error}</p>:preview&&<>
          <p>This removes the participant and their data across all tasks and conditions in this project.</p>
          <ul>{preview.impact.filter(([n])=>n>0).map(([n,label])=><li key={label}><b>{n}</b> {label}{n===1?'':'s'}</li>)}</ul>
          {preview.next.analysisResults?.length!==study.analysisResults?.length&&
            <p>Saved results that include this participant will also be removed from reports, including shared charts.</p>}
          {!!(preview.checkResults||study.report?.findings.length)&&<p>Check written findings and results without participant IDs separately.</p>}
          <p>Earlier versions, backups and original media may still contain this participant’s data. You can undo until the next project edit or reload.</p>
        </>}
      </div>
      <footer><button className="qv-button" autoFocus onClick={close}>Cancel</button>
        {preview&&<button className="qv-button fm-delete" disabled={!!blocked} onClick={()=>{close();remove(preview.next)}}>Delete participant</button>}
      </footer>
    </dialog>}
  </>;
}
