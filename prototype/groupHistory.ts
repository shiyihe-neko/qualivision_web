import type {Study,ClipEvent,Evidence} from './model';
import {clipActionKind,entries,type Entry} from './clipRelations';
import {codedIds,recordingNames} from './recordingEvidence';

type Item=ClipEvent['items'][number];
export type GroupChange={id:string;at:string;title:string;clip?:Evidence};

// Read a concise history from the append-only log. A task can have several
// groups with identical codes, so never associate events by name alone.
export function groupHistory(study:Study,groupId:string,members:Entry[]):GroupChange[]{
  if(!members.length)return [];
  const task=members[0].clip.observationId;
  const session=study.observations.find(o=>o.id===task)?.sessionId;
  const rs=study.sessions.find(s=>s.id===session)?.recordings??[];
  const labels=new Map(study.codes.map(c=>[c.id,c.label]));
  const name=(i:Item)=>labels.get(i.codeId)??i.label;
  const key=(i:Item)=>i.assignmentId??JSON.stringify([i.codeId,i.start,i.end,i.source]);
  const changes:GroupChange[]=[];
  let previous:Item[]=[];
  let candidates:Entry[]|undefined;
  function legacy(i:Item){
    candidates??=entries(study).filter(e=>e.clip.observationId===task);
    const matches=candidates.filter(e=>e.code.id===i.codeId&&e.clip.start===i.start&&e.clip.end===i.end&&
      (!i.source||recordingNames(rs,codedIds(rs,e.clip))===i.source));
    if(matches.length!==1||matches[0].tag.relation?.id!==groupId)return;
    return {...i,assignmentId:matches[0].tag.id,clipId:matches[0].clip.id};
  }
  for(const event of study.clipEvents??[]){
    if(event.task!==task)continue;
    const choice=clipActionKind(event.action)==='choice';
    let items=event.items.filter(i=>i.groupId===groupId);
    if(!event.items.some(i=>i.groupId||i.assignmentId)){
      if(!choice&&!['Ungrouped','Removed alternative relationship'].includes(event.action))continue;
      const matched=event.items.map(legacy).filter((i):i is NonNullable<typeof i>=>!!i);
      if(matched.length!==event.items.length||matched.length<2||new Set(matched.map(key)).size!==matched.length)continue;
      if(!choice){previous=[];changes.length=0;continue}
      items=matched;
    }
    if(!items.length)continue;
    const push=(title:string,item:Item)=>{
      const clip=study.evidence.find(c=>c.id===item.clipId&&c.observationId===task&&c.start===item.start&&c.end===item.end);
      changes.push({id:event.id+'-'+changes.length,at:event.at,title,clip});
    };
    if(choice){
      const lead=items[0];
      if(!previous.length)push('Grouped as alternatives · '+items.map(name).join(', '),lead);
      else{
        if(key(previous[0])!==key(lead))push('Primary changed · '+name(previous[0])+' → '+name(lead),lead);
        for(const i of items.slice(1))if(!previous.some(p=>key(i)===key(p)))push('Alternative added · '+name(i),i);
        for(const p of previous)if(!items.some(i=>key(i)===key(p)))push('Removed from group · '+name(p),p);
      }
      previous=items;
    }else if(event.action==='Replaced mark'){
      for(const i of items)if(i.replacementId){
        const label=labels.get(i.replacementId)??i.replacementLabel??'Another code';
        push('Code replaced · '+name(i)+' → '+label,i);
        previous=previous.map(p=>key(p)===key(i)?{...p,codeId:i.replacementId!,label}:p);
      }
    }else if(event.action==='Separated mark'||event.action==='Deleted mark'){
      for(const i of items){
        push('Removed from group · '+name(i),i);
        const wasPrimary=previous.length&&key(previous[0])===key(i);
        previous=previous.filter(p=>key(p)!==key(i));
        if(wasPrimary&&previous.length>1)push('Primary changed · '+name(i)+' → '+name(previous[0]),previous[0]);
      }
    }
  }
  return changes.reverse();
}
