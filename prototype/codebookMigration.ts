import type {Code,Study,StreamReview} from './model';
import {bookOf,defaultBook} from './codeGroups';
import {progress} from './streamReviews';

// Prior backups used "track" in Main and "book / track" elsewhere. Resolve
// against actual codes, never split names supplied by the researcher.
function oldKey(c:Code){
  const track=c.stream?.trim()||'General';
  return bookOf(c)===defaultBook?track:bookOf(c)+' / '+track;
}
function withoutTrack({stream,...code}:Code):Code{
  return {...code,book:bookOf(code)};
}

export function upgradeCodebooks(s:Study):Study{
  if(s.codebookModel===1)return s;
  const books=new Map<string,string>();
  const active=new Map<string,Set<string>>();
  for(const c of s.codes){
    const book=bookOf(c),key=oldKey(c);
    books.set(key,book);
    if(c.archived||c.textOnly||c.synthesizedFrom||c.variantOf)continue;
    if(!active.has(book))active.set(book,new Set());
    active.get(book)!.add(key);
  }
  const scope=(key:string)=>books.get(key)??key;
  const next:Study={...s,codebookModel:1,codes:s.codes.map(withoutTrack),
    revisions:s.revisions.map(r=>({...r,before:r.before&&withoutTrack(r.before),after:withoutTrack(r.after)})),
    views:s.views.map(v=>{
      const key=v.stream;
      if(!key)return v;
      if(s.streamPairs?.some(p=>key===p.id+':0'||key===p.id+':1'))return v;
      const clip=key.match(/^clip-choices:(.*):([01])$/);
      return {...v,stream:clip?'clip-choices:'+scope(clip[1])+':'+clip[2]:scope(key)};
    }),
    streamPairs:s.streamPairs?.map(p=>{
      const stream=scope(p.stream),keys=active.get(stream);
      // A single pair only reviewed its original subset of a merged book.
      const expanded=keys&&(keys.size>1||!keys.has(p.stream));
      return {...p,stream,tasks:expanded?p.tasks.map(t=>({...t,reviewed:false})):p.tasks};
    })
  };
  next.observations=s.observations.map(o=>{
    if(!o.streamReviews)return o;
    // Keep the old review log. A complete book needs a current snapshot for
    // every active code. Partial snapshots remain stale until reviewed.
    const history=o.streamReviews.map(r=>({...r,stream:scope(r.stream)}));
    const last=new Map(o.streamReviews.map(r=>[r.stream,r]));
    for(const [book,keys] of active){
      if(keys.size===1&&last.get([...keys][0])===o.streamReviews.findLast(r=>scope(r.stream)===book))continue;
      const records=[...keys].map(k=>last.get(k)).filter((r):r is StreamReview=>!!r?.complete);
      const versions=records.flatMap(r=>r.versions).sort((a,b)=>a.id.localeCompare(b.id));
      history.push({stream:book,complete:records.length>0,versions});
    }
    const updated={...o,streamReviews:history};
    return {...updated,reviewed:progress(next,updated).complete};
  });
  return next;
}
