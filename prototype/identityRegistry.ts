import type {Code,Dataset,Study} from './model';

export type BookIdentity={id:string;label:string;aliases:string[]};
export type MeasureIdentity={id:string;key:string;label:string;aliases:string[];role?:import('./measureSchema').MeasureRole;unit?:string};
// Deterministic legacy mapping, scoped by the original entity. Never use a new
// random ID on load, or a filename/display label as a foreign key.
export const legacyIdentity=(kind:string,...parts:string[])=>kind+':'+parts.map(encodeURIComponent).join(':');
const bookName=(c:Pick<Code,'book'>)=>c.book?.trim()||'Main';
export function bookIdentity(study:Study,nameOrId:string){
  return study.books?.find(b=>b.id===nameOrId||b.label===nameOrId)??
    study.books?.find(b=>b.aliases.includes(nameOrId));
}
export function measureIdentity(dataset:Dataset,keyOrId:string){
  return dataset.measures?.find(m=>m.id===keyOrId||m.key===keyOrId);
}
export function resolveBookLabel(s:Study,value:string){return bookIdentity(s,value)?.label??value}
export function resolveStreamLabel(s:Study,value:string){
  const m=/^clip-choices:(.*):([01])$/.exec(value);
  return m?`clip-choices:${resolveBookLabel(s,m[1])}:${m[2]}`:resolveBookLabel(s,value);
}
export const measureLabel=(dataset:Dataset|undefined,key:string)=>dataset&&measureIdentity(dataset,key)?.label||key;
export const measureValueKey=(d:Dataset,key:string)=>JSON.stringify([d.id,measureIdentity(d,key)?.id??legacyIdentity('measure',d.id,key)]);
export function measureValueLabel(study:Study,id:string,short=false){
  for(const d of study.datasets)for(const key of columns(d))if(measureValueKey(d,key)===id)
    return (short?'':d.name+' · ')+measureLabel(d,key);
  return id;
}
const columns=(d:Dataset)=>[...new Set(d.rows.flatMap(Object.keys))].filter(k=>k!==d.key);

export function upgradeIdentities(study:Study):Study{
  const books=study.books?.slice()??[];
  // A historical alias can coexist with a new book using the old name: current
  // labels win. IDs are allocated only once and never recycled.
  for(const name of new Set(study.codes.map(bookName))){
    if(books.some(b=>b.label===name))continue;
    let id=legacyIdentity('book',study.id,name),n=1;
    while(books.some(b=>b.id===id))id=legacyIdentity('book',study.id,name,String(n++));
    books.push({id,label:name,aliases:[]});
  }
  const codes=study.codes.map(c=>{
    const id=books.find(b=>b.label===bookName(c))!.id;
    return c.bookId===id?c:{...c,bookId:id};
  });
  const datasets=study.datasets.map(d=>{
    const measures=d.measures?.slice()??[];
    for(const key of columns(d))if(!measures.some(m=>m.key===key))
      measures.push({id:legacyIdentity('measure',d.id,key),key,label:key,aliases:[]});
    return JSON.stringify(measures)===JSON.stringify(d.measures)?d:{...d,measures};
  });
  const bind=(name:string|undefined)=>name?books.find(b=>b.label===name)?.id:undefined;
  const measureRefs=(input:unknown,datasetId:string)=>{
    const d=datasets.find(d=>d.id===datasetId),ids=new Set<string>();
    const visit=(value:unknown)=>{
      if(typeof value==='string'&&value.startsWith('[\"measure\",')){
        try{const [,did,mid]=JSON.parse(value);if(datasets.some(d=>d.id===did&&d.measures?.some(m=>m.id===mid)))ids.add(mid)}catch{}
      }else if(typeof value==='string'&&value.startsWith('external_')){
        const m=d?.measures?.find(m=>m.key===value.slice(9));if(m)ids.add(m.id);
      }else if(Array.isArray(value))value.forEach(visit);
      else if(value&&typeof value==='object')Object.entries(value).filter(([key])=>!['query','spec'].includes(key)).forEach(([,v])=>visit(v));
    };visit(input);return [...ids];
  };
  const views=study.views.map(v=>({...v,bookId:bind(v.bookFilter),streamBookId:bind(v.stream),
    measureIds:v.measureIds??measureRefs(v,v.datasetId)}));
  const analysisResults=study.analysisResults?.map(a=>!a.recipe?a:{...a,recipe:{...a.recipe,
    bookIds:a.recipe.bookIds??[...new Set(['requestedBook','requestedStream'].flatMap(k=>bind(a.recipe!.settings[k] as string)?[bind(a.recipe!.settings[k] as string)!]:[]))],
    measureIds:a.recipe.measureIds??measureRefs(a.recipe.settings,String(a.recipe.settings.datasetId??''))}});
  const next={...study,identityVersion:1 as const,books,codes,datasets,views,analysisResults};
  return JSON.stringify(next)===JSON.stringify(study)?study:next;
}

// These are typed compatibility fields, not a find/replace over researcher
// prose, SQL, custom chart specs, quotes, or recorded history.
export function renameCodebook(study:Study,idOrName:string,label:string):Study{
  const s=upgradeIdentities(study),book=bookIdentity(s,idOrName),name=label.trim();
  if(!book)throw Error('This codebook is no longer available.');
  if(!name||name.length>140)throw Error('Enter a codebook name of up to 140 characters.');
  if(s.books!.some(b=>b.id!==book.id&&b.label.toLowerCase()===name.toLowerCase()))throw Error('This codebook name is already in use.');
  if(name===book.label)return s;
  const old=book.label,rename=(v:string)=>v===old?name:v;
  const stream=(v:string)=>v===old?name:v===`clip-choices:${old}:0`?`clip-choices:${name}:0`:v===`clip-choices:${old}:1`?`clip-choices:${name}:1`:v;
  return {...s,books:s.books!.map(b=>b.id===book.id?{...b,label:name,aliases:[...new Set([...b.aliases,old])]}:b),
    codes:s.codes.map(c=>c.bookId===book.id?{...c,book:name}:c),
    observations:s.observations.map(o=>({...o,streamReviews:o.streamReviews?.map(r=>({...r,stream:rename(r.stream)}))})),
    codingPlans:s.codingPlans?.map(p=>({...p,book:rename(p.book)})),
    streamPairs:s.streamPairs?.map(p=>({...p,stream:rename(p.stream)})),
    alternativeBooks:s.alternativeBooks?.map(b=>({...b,name:rename(b.name),source:rename(b.source)})),
    views:s.views.map(v=>({...v,bookFilter:v.bookFilter&&rename(v.bookFilter),stream:v.stream&&stream(v.stream),
      plans:v.plans?.map(([key,value])=>[rename(key),value])})),
    analysisResults:s.analysisResults?.map(a=>{
      if(!a.recipe)return a;
      const settings={...a.recipe.settings};
      for(const key of ['book','bookFilter','stream','sourceStream','requestedBook','requestedStream'])if(typeof settings[key]==='string')settings[key]=stream(settings[key] as string);
      if(Array.isArray(settings.plans))settings.plans=settings.plans.map(([key,value])=>[rename(key),value]);
      return {...a,recipe:{...a.recipe,settings}};
    })};
}

// A measure's key is the stable storage/SQL column. Renaming its label leaves
// imported rows, recipes, zero/missing values and correction history untouched.
export function renameMeasure(study:Study,datasetId:string,idOrKey:string,label:string):Study{
  const s=upgradeIdentities(study),d=s.datasets.find(d=>d.id===datasetId),m=d&&measureIdentity(d,idOrKey),name=label.trim();
  if(!d||!m)throw Error('This measure is no longer available.');
  if(!name||name.length>140)throw Error('Enter a measure name of up to 140 characters.');
  if(d.measures!.some(x=>x.id!==m.id&&x.label.toLowerCase()===name.toLowerCase()))throw Error('This measure name is already in use.');
  return {...s,datasets:s.datasets.map(data=>data.id!==d.id?data:{...data,measures:data.measures!.map(x=>x.id!==m.id?x:
    {...x,label:name,aliases:[...new Set([...x.aliases,x.label])].filter(a=>a!==name)})})};
}

export function validIdentities(study:Study){
  if(study.identityVersion!==undefined&&study.identityVersion!==1)return false;
  const identities=(rows:{id:string;label:string;aliases:string[]}[])=>Array.isArray(rows)&&new Set(rows.map(x=>x?.id)).size===rows.length&&rows.every(x=>
    x&&typeof x.id==='string'&&!!x.id&&typeof x.label==='string'&&!!x.label.trim()&&Array.isArray(x.aliases)&&x.aliases.every(a=>typeof a==='string'));
  if(study.books!==undefined&&(!identities(study.books)||new Set(study.books.map(b=>b.label.toLowerCase())).size!==study.books.length))return false;
  if(study.codes.some(c=>c.bookId!==undefined&&!study.books?.some(b=>b.id===c.bookId&&b.label===bookName(c))))return false;
  return study.datasets.every(d=>d.measures===undefined||identities(d.measures)&&new Set(d.measures.map(m=>m.key)).size===d.measures.length&&d.measures.every(m=>typeof m.key==='string'&&!!m.key&&m.key!==d.key&&
    (m.unit===undefined||typeof m.unit==='string'&&m.unit.length<=80)&&(m.role===undefined||['numeric','continuous','ordinal','count','duration','proportion','category','identifier','exclude'].includes(m.role))));
}
