import {stackTimeline} from './timelineLanes';
import type {Code,Study,Evidence} from './model';

export const defaultBook='Main';
export const bookOf=(c:Pick<Code,'book'>)=>c.book?.trim()||defaultBook;
export const booksOf=(codes:Code[])=>[...new Set(codes.map(bookOf))];
// Review and comparison records keep their existing field names for backup
// compatibility. Their sole scope is the codebook.
export const streamKey=bookOf;
export const groupLabel=(c:Code)=>bookOf(c)===defaultBook?'':bookOf(c);
export function codeLabel(c:Code,codes:Code[]){
  return codes.some(other=>other.id!==c.id&&other.label===c.label)
    ?c.label+' · '+bookOf(c):c.label;
}
export function newCodeScope(study:Study,book?:string){
  const existing=study.codes.filter(c=>!c.deletedAt&&!branchOf(study,bookOf(c)));
  const primary=existing.find(c=>bookOf(c)===defaultBook)??existing[0];
  return {book:book?.trim()||(primary?bookOf(primary):defaultBook)};
}
export function codeSourceLabel(code:Code){
  const sources=['Transcript','Interview','Other text'].filter(k=>!code.textSources||code.textSources.some(s=>s===k));
  if(sources.length===3)return code.textOnly?'Text only':'All sources';
  return [!code.textOnly&&'Recordings',...sources].filter(Boolean).join(' · ');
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
// Some imports assign one color to a whole codebook. Reserve original colors
// before choosing chart-only alternatives so a later unique color stays intact.
export function chartCodes(codes:Code[]){
  const reserved=new Map<string,Set<string>>(),seen=new Set<string>();
  for(const c of codes){
    const book=bookOf(c);
    if(!reserved.has(book))reserved.set(book,new Set());
    reserved.get(book)!.add(c.color.toLowerCase());
  }
  return codes.map(c=>{
    if(c.deletedAt||c.textOnly||c.archived)return c;
    const book=bookOf(c),key=JSON.stringify([book,c.color.toLowerCase()]);
    if(!seen.has(key)){seen.add(key);return c}
    const taken=reserved.get(book)!;
    const color=palette.find(hex=>!taken.has(hex));
    if(!color)return c;
    taken.add(color);
    return {...c,color};
  });
}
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

export const timelineLayouts={stream:'By codebook',type:'By type',code:'By code'} as const;
export const typeLabels={interval:'Time ranges',point:'Single points'} as const;
export type TimelineLayout=keyof typeof timelineLayouts;
export const layoutKeys=Object.keys(timelineLayouts) as TimelineLayout[];
export type TimelineMode=TimelineLayout|'book';
export type Mark={choice?:{id:string;rank:number};assignmentId:string;clip:Evidence;code:Code;lane:number};
export type Lane={source?:string;key:string;book:string;label:string;codes:Code[];marks:Mark[];height:number};
export function timelineRows(study:Study,codes:Code[],clips:Evidence[],mode:TimelineMode,minimum=0,source?:(clip:Evidence)=>string){
  const rows=new Map<string,Lane>(),byCode=new Map<string,{code:Code;row:Lane}>();
  for(const code of codes){
    const book=bookOf(code);
    const key=mode==='code'?code.id:mode==='type'?JSON.stringify([book,code.kind]):book;
    const label=mode==='code'?code.label:mode==='type'?typeLabels[code.kind]:book;
    const row:Lane=rows.get(key)??{key,book,label,codes:[],marks:[],height:1};
    row.codes.push(code);rows.set(key,row);byCode.set(code.id,{code,row});
  }
  const selected=new Map(clips.map(e=>[e.id,e]));
  for(const a of study.assignments){
    const clip=selected.get(a.evidenceId),target=byCode.get(a.codeId);
    if(clip&&target)target.row.marks.push({assignmentId:a.id,clip,code:target.code,lane:0,choice:a.relation?.kind==='choice'?a.relation:undefined});
  }
  const ordered=[...rows.values()];
  if(mode==='type'){
    const order=new Map(booksOf(codes).map((book,i)=>[book,i]));
    ordered.sort((a,b)=>order.get(a.book)!-order.get(b.book)! || Number(a.codes[0].kind==='point')-Number(b.codes[0].kind==='point'));
  }
  const tracks=ordered.flatMap(row=>{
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
    row.marks.sort((a,b)=>a.clip.start-b.clip.start);
    const {positions,count}=stackTimeline(row.marks,minimum);
    row.marks.forEach((m,i)=>{m.lane=positions[i]});
    row.height=Math.max(1,count);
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
  (bookOf(a)===bookOf(b)||!s.assignments.find(x=>x.id===id)?.relation)&&
  (bookOf(a)===bookOf(b)||!s.codingPlans?.some(p=>p.edits.some(e=>e.source===id)));

// Legacy code alternatives stay in their codebook but have independent review checks.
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
    if(!parent||bookOf(parent)!==bookOf(c)){roots.push(c);continue}
    if(!children.has(parent.id))children.set(parent.id,[]);
    children.get(parent.id)!.push(c);
  }
  function visit(c:Code):Code[]{return [c,...(children.get(c.id)??[]).flatMap(visit)]}
  return {roots,children,ordered:roots.flatMap(visit)};
}

// Legacy view preferences named the grouped layout "stream".
export function workspaceRows(study:Study,book:string,clips:Evidence[],mode:TimelineMode,scope='',minimum=0){
  const visibleClips=new Set(clips.map(c=>c.id));
  const marked=new Set(study.assignments.filter(a=>visibleClips.has(a.evidenceId)).map(a=>a.codeId));
  const codes=study.codes.filter(c=>(!book||bookOf(c)===book)&&(!scope||bookOf(c)===scope)&&!c.deletedAt&&!c.textOnly&&!c.archived&&(!c.synthesizedFrom||marked.has(c.id)));
  const ordered=booksOf(codes).flatMap(name=>codeHierarchy(codes.filter(c=>bookOf(c)===name)).ordered);
  return timelineRows(study,ordered,clips,mode,minimum);
}
