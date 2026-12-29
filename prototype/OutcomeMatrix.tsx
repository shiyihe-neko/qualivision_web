import React,{useMemo,useState,useRef,useLayoutEffect} from 'react';
import {ChevronDown,ChevronRight,Maximize2,Minimize2} from 'lucide-react';
import {participantLabel,taskLabel,type Observation,type Study} from './model';
import {scopeNames} from './scopes';
import {taskCount,repeatLabel,repeatedTasks} from './taskRepetitions';
import {conditionTask} from './taskContext';
import {SingleResult} from './Outcome';
import {matrixRows,outcomePreviews,jsonPreview,type PreviewItem} from './outcomeLayout';
import './outcomeMatrix.css';

export function usePreviews(study:Study,tasks:Observation[],localOnly=false){
  const position=useRef({top:0,left:0});
  const [collapsed,collapse]=useState<string[]>([]);
  const items=useMemo(()=>new Map(tasks.map(t=>[t.id,outcomePreviews(study,t,localOnly)])),[study,tasks,localOnly]);
  return {items,position,collapsed,collapse} as const;
}

type Previews=ReturnType<typeof usePreviews>;
function FilePreview({study,item,large=false,original=false,chart}:{study:Study;item:PreviewItem;large?:boolean;original?:boolean;chart?:boolean}){
  const value=item.value;
  const text=item.kind==='Data'&&study.materials?.find(m=>m.id===value?.materialId)?.text;
  const fields=useMemo(()=>text?jsonPreview(text):undefined,[text]);
  if(fields&&!original){
    const limit=large?5:3;
    return <span className="om-fields" data-large={large}>
      {fields.slice(0,limit).map(({name,label})=><span key={name} title={name+' · '+label}>
        <span>{name.replaceAll('_',' ')}</span><b>{label}</b>
      </span>)}
      {fields.length>limit&&<small>+{fields.length-limit} more</small>}
    </span>;
  }
  return <SingleResult study={study} large={large} chart={chart}
    value={!large&&item.kind==='Palette'&&value?{...value,materialId:undefined}:value}/>;
}

export function OutcomeDetail({study,task,previews}:{study:Study;task:Observation;previews:Previews}){
  const items=previews.items.get(task.id)??[];
  const [expanded,expand]=useState('');
  if(!items.length)return <div className="om-missing">No task outcome</div>;
  return <div className="om-gallery" aria-label={'Outcomes for '+participantLabel(study,task.participantId)+' · '+conditionTask(task,study)}>
    {items.map(item=>{
      const wide=expanded===item.id,action=wide?'Collapse':'Expand';
      const label=scopeNames[item.scope]+' · '+item.label;
      return <div className="om-detail" key={item.id} data-expanded={wide}>
        <div className="om-file-title"><span title={label}>{label}</span>
          {(items.length>1||item.value?.materialId)&&<button className="qv-icon-button" title={action}
            aria-label={action+' '+item.label} aria-expanded={wide} onClick={()=>expand(wide?'':item.id)}>
            {wide?<Minimize2 size={14}/>:<Maximize2 size={14}/>}
          </button>}
        </div>
        <FilePreview study={study} item={item} large original={wide}/>
        {item.value?.note&&<p>{item.value.note}</p>}
      </div>;
    })}
  </div>;
}

function Thumbnail({study,item,chart}:{study:Study;item:PreviewItem;chart?:boolean}){
  const value=item.value;
  return <span className="om-thumbnail" title={item.label}>
    <FilePreview {...{study,item,chart}}/>
    {!value?.materialId&&!value?.colors.length&&<span className="om-note">{value?.note}</span>}
  </span>;
}

type Props={
  study:Study;tasks:Observation[];previews:Previews;selected:string[];toggle:(id:string)=>void;inspect:(id:string)=>void;
  groupBy?:(o:Observation)=>string;transpose?:boolean;chart?:boolean;edit?:(id:string)=>void;
  footer:(o:Observation)=>React.ReactNode;
};
export function OutcomeMatrix({study,tasks,previews,selected,toggle,inspect,groupBy,transpose,chart,edit,footer}:Props){
  const {position,collapsed,collapse}=previews;
  const scroll=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{scroll.current?.scrollTo(position.current)},[position]);
  const {columns,sections}=matrixRows(study,tasks,groupBy);
  const repeats=repeatedTasks(study.observations);
  function cell(o:Observation){
    const items=previews.items.get(o.id)??[];
    const attempt=repeatLabel(repeats,o.id);
    const name=[participantLabel(study,o.participantId),conditionTask(o,study),attempt].filter(Boolean).join(' · ');
    return <div key={o.id} className="om-cell" data-checked={selected.includes(o.id)}>
      <div className="om-thumb">
        <input type="checkbox" aria-label={'Select '+name} checked={selected.includes(o.id)} onChange={()=>toggle(o.id)}/>
        <button className="om-inspect" aria-label={'Inspect '+name} title={name} onClick={()=>!items.length&&edit?edit(o.id):inspect(o.id)}>
          {items.length?<span className="om-thumbnails">{items.map(item=><Thumbnail key={item.id} {...{study,item,chart}}/>)}</span>:
            <span className="om-missing">{edit?'+ Add outcome':'No outcome'}</span>}
          <Maximize2 size={13} aria-hidden="true"/>
        </button>
      </div>
      <div className="om-meta">
        {attempt&&<b>{attempt}</b>}
        {items.length>1&&<button className="om-files" onClick={()=>inspect(o.id)}>{items.length} outcomes</button>}
        {footer(o)}
      </div>
    </div>;
  }
  const people=sections.flatMap(section=>section.rows);
  const absent=<span className="om-absent" aria-label="No matching task">—</span>;
  return <div className="om-scroll" ref={scroll}
    onScroll={({currentTarget:el})=>{position.current={top:el.scrollTop,left:el.scrollLeft}}}
    role="region" aria-label="Outcomes by participant and task" tabIndex={0}>
    <table className="om-table" style={{minWidth:125+(transpose?people:columns).length*202}}>
      {transpose?<><thead><tr><th scope="col">Task</th>{people.map(([id,row])=>
        <th key={id} scope="col">{participantLabel(study,row.person)}<small>{row.condition}</small></th>)}</tr></thead>
        <tbody>{columns.map(t=><tr key={t}><th scope="row">{taskLabel(study,t)}</th>
          {people.map(([id,row])=><td key={id}>{row.cells.get(t)?.map(cell)??absent}</td>)}</tr>)}</tbody>
      </>:<>
      <thead><tr><th scope="col">Participant</th>{columns.map(t=><th key={t} scope="col">{taskLabel(study,t)}</th>)}</tr></thead>
      {sections.map(({key,name,rows,count})=>{
        const folded=collapsed.includes(key);
        return <tbody key={key}>
          {(name||sections.length>1)&&<tr className="om-group"><th colSpan={columns.length+1} scope="rowgroup">
            <button aria-expanded={!folded} onClick={()=>collapse(folded?collapsed.filter(k=>k!==key):[...collapsed,key])}>
              {folded?<ChevronRight size={14}/>:<ChevronDown size={14}/>}{name||'No condition'}<small>{taskCount(count)}</small>
            </button>
          </th></tr>}
          {!folded&&rows.map(([id,row])=><tr key={id}>
            <th scope="row">{participantLabel(study,row.person)}{groupBy&&row.condition!==name&&<small>{row.condition}</small>}</th>
            {columns.map(t=><td key={t}>{row.cells.get(t)?.map(cell)??absent}</td>)}
          </tr>)}
        </tbody>;
      })}
      </>}
    </table>
  </div>;
}
