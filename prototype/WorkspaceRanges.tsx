import React from 'react';
import {clock,type Code,type Observation} from './model';
import {workspaceLength} from './workspaceCuts';
import {ChevronDown,RotateCcw} from 'lucide-react';
import type {ClipWindow} from './evidencePlayback';

export type WorkspaceRange={
  selection?:ClipWindow;selectTime:(r?:ClipWindow)=>void;clearSelection:()=>void;
  applied:Set<string>;assignEntireRange:(code:Code)=>void;codes:Code[];playing:boolean;repeat:boolean;setRepeat:(value:boolean)=>void;
  remove:()=>Promise<boolean>;removeProblem:string;
  readTime:()=>number;live?:{start:number;code:Code;cancel:()=>void};
};

export function CutSummary({o,playlistLength,original,toggle,restore}:{o:Observation;playlistLength?:{full:number;kept:number};original:boolean;toggle:()=>void;restore:(index:number)=>void}){
  const cuts=o.workspaceCuts;
  if(!cuts?.length)return null;
  return <div className="ws-cut-summary">
    <div className="ws-cut-line">
      <div className="ws-range-mode" role="group" aria-label="Playback version">
        <button aria-pressed={!original} onClick={()=>{if(original)toggle()}}>Workspace · {clock(playlistLength?.kept??workspaceLength(o))}</button>
        <button aria-pressed={original} onClick={()=>{if(!original)toggle()}}>Original · {clock(playlistLength?.full??o.end-o.start)}</button>
      </div>
      <details>
        <summary>{cuts.length} excluded <ChevronDown size={13}/></summary>
        <div className="ws-cut-items">
          {cuts.map((c,index)=><div key={c.start+'-'+c.end}>
            <span>{clock(c.start)}–{clock(c.end)}</span>
            <button className="qv-text-button" aria-label={'Restore playback '+clock(c.start)+'–'+clock(c.end)} onClick={()=>restore(index)}>
              <RotateCcw size={13}/>Restore playback
            </button>
          </div>)}
        </div>
      </details>
    </div>
  </div>;
}
