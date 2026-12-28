import {Batch, Layout, Purpose, Source, splitPath, targetFor, unique} from './assignment';
import {materialKind} from './materials';
import {mediaDuration} from './fileStore';
import {uid} from './model';
import fixtures from './paletteFixtures.json';

export const titles:Record<Purpose,string>={camera:'Additional camera',shared:'Participant outcome',interview:'Interview script','interview-outcome':'Interview outcome',pending:'Unassigned',recording:'Recording',transcript:'Transcript',outcome:'Outcome',palette:'HEX palette',reference:'Participant reference'};
export function createBatch(sources:Source[],label:string):Batch{
  return {sources,label,condition:'',tasks:unique(sources.map(f=>f.taskFolder).filter(Boolean)),sequences:{}};
}
export async function readSource(file:File,layout:Layout,path=file.webkitRelativePath):Promise<Source>{
  const group=splitPath(path,layout);
  const kind=/\.(json|csv)$/i.test(file.name)?'text':materialKind(file.name);
  if(kind==='text'&&file.size>2*1024*1024)throw Error(file.name+' exceeds the 2 MB text limit.');
  const text=kind==='text'?await file.text():undefined;
  const duration=['video','audio'].includes(kind)?await mediaDuration(file):0;
  const suggested:Purpose=kind==='video'||kind==='audio'?'recording':kind==='pdf'||kind==='image'||/\.json$/i.test(file.name)?'outcome':/\.srt$|\.vtt$/i.test(file.name)?'transcript':/^palette\.txt$/i.test(file.name)?'palette':'pending';
  const general=/^(interview|debrief)([_. -]|$)/i.test(file.name);
  return {...group,path,label:file.name,id:uid('material'),fileKey:uid('file'),kind,text,duration,
    purpose:general?(kind==='text'?'interview':'reference'):group.taskFolder?suggested:'pending',target:group.taskFolder?targetFor(group.taskFolder):''};
}
export async function readOnline(line:string){
  const [person,condition,task,role,name,link,...rest]=line.split('\t').map(v=>v.trim());
  if(!person||!name||!link||rest.length||/[\\/]/.test(person+name)||!Object.hasOwn(titles,role))throw Error('Use six tab-separated fields and a filename with its extension.');
  const url=new URL(link);
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&url.origin===location.origin))throw Error('Use HTTPS file links.');
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  if(!response.ok||response.headers.get('content-type')?.includes('text/html'))throw Error('Cannot read '+name+'. Use a direct file URL, not a sign-in page.');
  const blob=await response.blob();
  const file=new File([blob],name,{type:blob.type});
  const source=await readSource(file,'participant','Links/'+person+'/'+name);
  return {file,source:{...source,condition,taskFolder:task,purpose:role as Purpose,target:task?targetFor(task):''}};
}
export function demoBatch():Batch{
  const tasks=['Freestyle','Contrast','Theme'], sources:Source[]=[], sequences:Batch['sequences']={};
  const permutations=['012','210','102','120','021','201'];
  for(let n=0;n<40;n++){
    const participant='D'+String(n+1).padStart(2,'0'),condition=['Color Buddy','QualPal','Viz Palette','ColorExplorer'][Math.floor(n/10)];
    const order=permutations[n%6].split('').map(i=>tasks[Number(i)]);
    if(n!==2)sequences[JSON.stringify([participant,condition])]=order;
    const add=(label:string,purpose:Purpose,target:string,kind:Source['kind'],extra:Partial<Source>)=>sources.push({label,purpose,target,kind,duration:0,id:uid('material'),participant,condition,taskFolder:'',relative:label,path:[condition,participant,label].join('/'),...extra});
    order.forEach((t,j)=>{
      const fixture=fixtures.find(f=>f.person===Math.floor(n/10)*2+n%2&&f.task===t)!;
      const key='order:'+(j+1);
      add('take'+(j+1)+'.mp4','recording',key,'video',{duration:fixture.duration,src:'/samples/color/'+fixture.key+'.mp4'});
      add('take'+(j+1)+'.srt','transcript',key,'text',{text:'1\n00:00:00,000 --> 00:00:05,000\nLet me try these colors.'});
      add(t+'.txt','palette',targetFor(t),'text',{text:fixture.colors.join(' ')});
    });
    add('interview.txt','reference','','text',{text:'Sample interview · '+participant});
  }
  return {label:'Color Study · 400 simulated files',condition:'',demo:true,sources,sequences,tasks};
}
