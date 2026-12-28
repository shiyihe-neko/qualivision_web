import type {Code,Study,Evidence} from './model';

export const defaultBook='Main';
export const bookOf=(c:Pick<Code,'book'>)=>c.book?.trim()||defaultBook;
export const booksOf=(codes:Code[])=>[...new Set(codes.map(bookOf))];
export const localStream=(c:Code)=>c.stream?.trim()||'General';
// Preserve existing stream keys and saved filters for the original book.
export const streamKey=(c:Code)=>bookOf(c)===defaultBook?localStream(c):bookOf(c)+' / '+localStream(c);
// Keep legacy scope IDs for saved reviews, clip links and analysis views.
// New codebooks do not require a separate timeline setting.
export function groupLabel(c:Code){
  return localStream(c)==='General'?(bookOf(c)===defaultBook?'':bookOf(c)):streamKey(c);
}
export function codeLabel(c:Code,codes:Code[]){
  return codes.some(other=>other.id!==c.id&&other.label===c.label)
    ?c.label+' · '+(groupLabel(c)||bookOf(c)):c.label;
}
export function newCodeScope(study:Study,book?:string){
  if(book?.trim()){
    const name=book.trim();
    const existing=study.codes.filter(c=>!c.deletedAt&&bookOf(c)===name);
    const first=existing[0];
    return {book:name,stream:first&&existing.every(c=>localStream(c)===localStream(first))?localStream(first):'General'};
  }
  const existing=study.codes.filter(c=>!c.deletedAt&&!branchOf(study,bookOf(c)));
  const only=existing[0];
  if(only&&existing.every(c=>streamKey(c)===streamKey(only)))return {book:bookOf(only),stream:localStream(only)};
  const primary=existing.find(c=>bookOf(c)===defaultBook)??only;
  return {book:primary?bookOf(primary):defaultBook,stream:'General'};
}
export function codeSourceLabel(code:Code){
  const sources=['Transcript','Interview','Other text'].filter(k=>!code.textSources||code.textSources.some(s=>s===k));
  if(sources.length===3)return code.textOnly?'Text only':'All sources';
  return [!code.textOnly&&'Recordings',...sources].filter(Boolean).join(' · ');
}

export function streamCollision(codes:Code[],draft:Code){
  return codes.some(c=>c.id!==draft.id&&streamKey(c)===streamKey(draft)&&bookOf(c)!==bookOf(draft));
}

// Compare the rendered swatches in OKLab. This is a warning heuristic for small timeline marks.
function lab(hex:string){
  const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const [r,g,b]=channels.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
}
function distance(a:number[],b:number[]){return Math.hypot(...a.map((v,i)=>v-b[i]))}
const threshold=.085;
const peers=(codes:Code[],draft:Code)=>codes.filter(c=>c.id!==draft.id&&!c.archived&&bookOf(c)===bookOf(draft)&&/^#[a-f0-9]{6}$/i.test(c.color));
export function similarColors(codes:Code[],draft:Code){
  const color=lab(draft.color);
  return peers(codes,draft).filter(c=>distance(color,lab(c.color))<threshold);
}
const palette=['#7659cd','#128478','#d87816','#2971bb','#c74277','#68932e','#a23d30','#477d90','#795437','#a34fb7','#218da5','#51597e','#e15759','#358453','#5646ae','#955474','#3a6595','#bb8214','#217055','#a44318'];
export function colorChoices(codes:Code[],draft:Code){
  const used=peers(codes,draft).map(c=>lab(c.color));
  const choices=palette.map(hex=>({hex,color:lab(hex)}));
  const results:string[]=[];
  // Broaden the swatch set for books that already use most palette colors.
  if(used.length>=8){
    for(const r of [32,88,144,200,232])for(const g of [32,88,144,200])for(const b of [32,88,144,200,232]){
      const hex='#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('');
      const color=lab(hex);
      if(color[0]>.4&&color[0]<.76)choices.push({hex,color});
    }
  }
  for(let i=0;i<3;i++){
    const ranked=choices.map(x=>({...x,score:Math.min(...used.map(y=>distance(x.color,y)))})).sort((a,b)=>b.score-a.score);
    const best=ranked[0];
    if(best.score<threshold)break;
    results.push(best.hex);
    used.push(best.color);
  }
  return results;
}

export type TimelineMode='stream'|'code'|'book';
export type Mark={assignmentId:string;clip:Evidence;code:Code;lane:number};
export type Lane={source?:string;key:string;book:string;label:string;codes:Code[];marks:Mark[];height:number};
export function timelineRows(study:Study,codes:Code[],clips:Evidence[],mode:TimelineMode,minimum=0,source?:(clip:Evidence)=>string){
  const rows=new Map<string,Lane>(),byCode=new Map<string,{code:Code;row:Lane}>();
  for(const code of codes){
    const book=bookOf(code);
    const key=mode==='book'?book:mode==='stream'?JSON.stringify([streamKey(code),code.variantOf?code.id:null]):code.id;
    const label=mode==='book'?book:mode==='stream'?localStream(code)+(code.variantOf?' · ↔ '+code.label:''):code.label;
    const row:Lane=rows.get(key)??{key,book,label,codes:[],marks:[],height:1};
    row.codes.push(code);rows.set(key,row);byCode.set(code.id,{code,row});
  }
  const selected=new Map(clips.map(e=>[e.id,e]));
  for(const a of study.assignments){
    const clip=selected.get(a.evidenceId),target=byCode.get(a.codeId);
    if(clip&&target)target.row.marks.push({assignmentId:a.id,clip,code:target.code,lane:0});
  }
  const tracks=[...rows.values()].flatMap(row=>{
    if(!source||!row.marks.length)return [row];
    const groups=new Map<string,Lane>();
    for(const mark of row.marks){
      const label=source(mark.clip);
      if(!groups.has(label))groups.set(label,{...row,key:JSON.stringify([row.key,label]),source:label,marks:[]});
      groups.get(label)!.marks.push(mark);
    }
    return [...groups.values()].sort((a,b)=>a.source!.localeCompare(b.source!,undefined,{numeric:true}));
  });
  for(const row of tracks){
    const ends:number[]=[];
    row.marks.sort((a,b)=>a.clip.start-b.clip.start);
    for(const mark of row.marks){
      const left=mark.clip.start-(mark.clip.end===undefined?minimum/2:0);
      const i=ends.findIndex(end=>end<=left);
      mark.lane=i<0?ends.length:i;
      ends[mark.lane]=Math.max(mark.clip.end??mark.clip.start,left+minimum);
    }
    row.height=Math.max(1,ends.length);
  }
  return tracks;
}

export function evidenceGroups(study:Study,codes:Code[],clips:Evidence[]){
  const tags=new Map<string,Set<string>>();
  for(const a of study.assignments){
    if(!tags.has(a.codeId))tags.set(a.codeId,new Set());
    tags.get(a.codeId)!.add(a.evidenceId);
  }
  return codes.map(code=>({code,clips:clips.filter(e=>tags.get(code.id)?.has(e.id))})).filter(g=>g.clips.length);
}

export const branchOf=(s:Study,name:string)=>s.alternativeBooks?.find(b=>b.name===name);
export const primaryCode=(s:Study,c:Code)=>!c.variantOf&&!branchOf(s,bookOf(c));
// Independent clips ensure that changing timing in a trial cannot change the source.
export const canShareClip=(s:Study,a:Code,b:Code)=>a.id===b.id||(!a.variantOf&&!b.variantOf&&(bookOf(a)===bookOf(b)||(primaryCode(s,a)&&primaryCode(s,b))));

// An assignment referenced by a version must remain in the same book.
export const canRecode=(s:Study,id:string,a:Code,b:Code)=>canShareClip(s,a,b)&&
  (!s.assignments.find(x=>x.id===id)?.relation||bookOf(a)===bookOf(b))&&
  (bookOf(a)===bookOf(b)||!s.codingPlans?.some(p=>p.edits.some(e=>e.source===id)));

// Code alternatives stay in their stream but have independent review checks.
export const reviewKey=(c:Code)=>c.variantOf?'variant:'+c.id:streamKey(c);
export function familyRoot(s:Study,c:Code):Code{
  return c.variantOf?familyRoot(s,s.codes.find(x=>x.id===c.variantOf!.id)!):c;
}
export function together(s:Study,codes:Code[]){
  const roots=new Set(codes.map(c=>familyRoot(s,c).id));
  return [...roots].flatMap(id=>codes.filter(c=>familyRoot(s,c).id===id).sort((a,b)=>Number(!!a.variantOf)-Number(!!b.variantOf)));
}

// Only explicit parent links determine nesting. Alternatives and overlaps are clip-level decisions.
export function codeHierarchy(codes:Code[]){
  const byId=new Map(codes.map(c=>[c.id,c]));
  const roots:Code[]=[],children=new Map<string,Code[]>();
  for(const c of codes){
    const parent=c.parentId&&byId.get(c.parentId);
    if(!parent||bookOf(parent)!==bookOf(c)||localStream(parent)!==localStream(c)){roots.push(c);continue}
    if(!children.has(parent.id))children.set(parent.id,[]);
    children.get(parent.id)!.push(c);
  }
  function visit(c:Code):Code[]{return [c,...(children.get(c.id)??[]).flatMap(visit)]}
  return {roots,children,ordered:roots.flatMap(visit)};
}

// A choice travels with its primary stream. Its own code, recording and times
// remain intact. By code always uses the actual code of each mark.
export function workspaceRows(study:Study,book:string,clips:Evidence[],mode:'stream'|'code',stream='',minimum=0){
  const visibleClips=new Set(clips.map(c=>c.id));
  const marked=new Set(study.assignments.filter(a=>visibleClips.has(a.evidenceId)).map(a=>a.codeId));
  const codes=study.codes.filter(c=>(!book||bookOf(c)===book)&&!c.deletedAt&&!c.textOnly&&!c.archived&&(!c.synthesizedFrom||marked.has(c.id)));
  const ordered=[...new Set(codes.map(streamKey))].flatMap(key=>codeHierarchy(codes.filter(c=>streamKey(c)===key)).ordered);
  const rows=timelineRows(study,ordered,clips,'code',minimum);
  if(mode==='code')return rows.filter(r=>!stream||streamKey(r.codes[0])===stream);
  const byKey=new Map<string,Lane>();
  for(const code of ordered){
    const key=streamKey(code);
    if(!byKey.has(key))byKey.set(key,{key,book:bookOf(code),label:book?localStream(code):groupLabel(code)||bookOf(code),codes:[],marks:[],height:1});
    byKey.get(key)!.codes.push(code);
  }
  const ranks=new Map(study.assignments.flatMap(a=>a.relation?.kind==='choice'?[[a.id,a.relation] as const]:[]));
  const marks=rows.flatMap(row=>row.marks);
  const first=new Map<string,Mark>();
  for(const mark of marks){
    const rel=ranks.get(mark.assignmentId);
    if(!rel)continue;
    const prev=first.get(rel.id);
    if(!prev||rel.rank<ranks.get(prev.assignmentId)!.rank)first.set(rel.id,mark);
  }
  for(const mark of marks){
    const rel=ranks.get(mark.assignmentId);
    const anchor=rel&&first.get(rel.id);
    const lane=byKey.get(streamKey(anchor?.code??mark.code))!;
    lane.marks.push(mark);
    if(!lane.codes.includes(mark.code))lane.codes.push(mark.code);
  }
  return [...byKey.values()].filter(r=>!stream||r.key===stream);
}
