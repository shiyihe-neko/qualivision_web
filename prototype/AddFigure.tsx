import {ReportRuntime,useRefresh} from './LiveReport';
import React,{createContext,useContext,useState} from 'react';
import {FilePlus2} from 'lucide-react';
import type {AddResult} from './ResultTable';
import type {Row,EvidenceOrigins} from './model';

export const FigureContext=createContext<AddResult|null>(null);
type Props={settings?:Record<string,unknown>;figure?:string;origins?:()=>EvidenceOrigins;title:string;note:string;rows?:Row[];restricted?:boolean;disabled?:boolean;target?:string};
export function AddFigure({settings,figure,origins,title,note,rows=[],restricted=true,disabled,target='section'}:Props){
  const add=useContext(FigureContext);
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  const runtime=useContext(ReportRuntime);
  const ref=React.useRef<HTMLButtonElement>(null);
  useRefresh(figure??'',()=>{if(ref.current)void capture(ref.current)},!!figure&&!disabled&&!!add);
  if(!add)return null;
  async function capture(button:HTMLButtonElement){
    if(figure&&runtime&&!runtime.replay){
      add?.({title,note,rows:[],restricted},figure,settings);
      return;
    }
    const root=button.closest<HTMLElement>(target);
    if(!root||!add)return;
    setBusy(true);setError(false);
    try{
      const {default:render}=await import('html2canvas');
      if(!root.isConnected)return;
      const source=origins?.();
      const canvas=await render(root,{logging:false,backgroundColor:'#fff',scale:Math.min(2,12000/Math.max(root.scrollHeight,root.scrollWidth,1)),
        onclone:(_,copy)=>{
          copy.querySelectorAll<HTMLElement>('[data-review-heading]').forEach(el=>el.textContent=el.dataset.reviewHeading!);
          copy.querySelectorAll('td button.qv-text-button').forEach(n=>n.replaceWith(n.textContent??''));
          copy.querySelectorAll('.st-result-title,.qs-line,.st-selection,.qx-control,.qx-detail,.qx-method,.qa-options,.qv-icon-button,.qv-text-button,.time-compare-tools,.alt-fields,.book-pair-filter,select,input,.qr-add,.qa-stats button,.help-wrap,.qv-help').forEach(n=>n.remove());
          copy.querySelectorAll<HTMLElement>('.qa-scroll,.qx-panels,.qx-card,.qx-aligned,.overlap-chart,.track-body,.qa-bars,.qx-legend').forEach(n=>{
            n.style.maxHeight='none';n.style.overflow='visible';
          });
          copy.querySelectorAll<HTMLElement>('.qx-export').forEach(n=>n.style.display='inline');
          copy.querySelectorAll<HTMLElement>('.qa-scroll table').forEach(n=>{
            if(n.scrollWidth>copy.clientWidth)copy.style.width=(n.scrollWidth+80)+'px';
          });
          copy.querySelectorAll('svg').forEach(svg=>{
            const bounds=svg.getBoundingClientRect();
            svg.setAttribute('width',String(bounds.width));svg.setAttribute('height',String(bounds.height));
            svg.querySelectorAll('text').forEach(t=>{const style=svg.ownerDocument.defaultView!.getComputedStyle(t);
              t.style.fontSize=style.fontSize;t.style.fontFamily=style.fontFamily;t.style.fontWeight=style.fontWeight;t.style.fill=style.fill;});
          });
          // Measure after the print clone has expanded scroll areas and removed controls.
          const box=copy.getBoundingClientRect();
          if(source&&box.width&&box.height){
            source.zones=[];
            for(const el of copy.querySelectorAll<HTMLElement>('[data-review-code]:enabled,[data-review-pair]:enabled')){
              const r=el.getBoundingClientRect(),value=el.dataset.reviewCode||el.dataset.reviewPair;
              if(!value||!r.width||!r.height||r.left<box.left||r.top<box.top||r.right>box.right||r.bottom>box.bottom)continue;
              source.zones.push({field:el.dataset.reviewCode?'code':'pair',value,x:(r.left-box.left)/box.width,
                y:(r.top-box.top)/box.height,w:r.width/box.width,h:r.height/box.height});
            }
          }
        }});
      const image=canvas.toDataURL('image/png');
      if(!image.startsWith('data:image/png;base64,'))throw Error('Empty image');
      add({origins:source,title,note,rows,restricted,image});
    }catch{
      if(rows.length)add({origins:origins?.(),title,note:note+' · The chart could not be captured. Data table shown instead.',rows,restricted});
      else if(runtime?.replay)runtime.finish?.();else setError(true);
    }finally{setBusy(false)}
  }
  return <><button ref={ref} className="qv-button qr-add" disabled={disabled||busy} onClick={e=>void capture(e.currentTarget)}><FilePlus2 size={14}/>{busy?'Capturing…':'Add to report'}</button>
    {error&&<span role="alert">Could not capture this chart. Try fewer groups.</span>}</>;
}
