import {clamp} from './timelineTools';
export const panelNames={video:'Recordings',coding:'Annotations',outcome:'Outcomes',text:'Transcript'};
export type Panel=keyof typeof panelNames;
export type Column=0|1;
export type ResizeKey=Panel|'sidebar'|'notes'|`script:${string}`;
export type Layout={columns:[Panel[],Panel[]];collapsed:Panel[];sizes:Partial<Record<ResizeKey,number>>};
export const defaultLayout:Layout={columns:[['video','coding'],['text','outcome']],collapsed:[],sizes:{}};
export type Drop={column:Column;before?:Panel;swap?:Panel};

export function resizePanel(layout:Layout,id:ResizeKey,pixels:number|undefined,width=0):Layout{
  const sizes={...layout.sizes};
  if(pixels===undefined)delete sizes[id];
  else {
    const min=id==='sidebar'?330:id.startsWith('script:')?100:id==='notes'?34:id==='video'||id==='text'?150:76;
    sizes[id]=clamp(Math.round(pixels),min,id==='sidebar'?width-346:1200);
  }
  return {...layout,sizes};
}

export function parseLayout(raw:string|null):Layout{
  try{
    const value=JSON.parse(raw??'null');
    const all:Panel[]=value.columns.flat();
    if(value.columns.length===2&&value.columns.every(Array.isArray)&&all.length===4&&
      Object.keys(panelNames).every(k=>all.includes(k as Panel))&&Array.isArray(value.collapsed)&&
      value.collapsed.every((k:Panel)=>all.includes(k))&&Object.values(value.sizes).every(n=>Number.isFinite(n)))return value;
  }catch{}
  return defaultLayout;
}
// Keep all panels mounted in the same React tree. Only their visual slots move.
export function placePanel(layout:Layout,id:Panel,drop:Drop):Layout{
  if(drop.swap&&drop.swap!==id&&layout.columns[drop.column].includes(drop.swap)){
    const other=drop.swap;
    const columns=layout.columns.map(col=>col.map(k=>k===id?other:k===other?id:k)) as Layout['columns'];
    const sizes={...layout.sizes};
    if(!layout.columns[drop.column].includes(id)){delete sizes[id];delete sizes[other]}
    return {...layout,columns,sizes};
  }
  const columns=layout.columns.map(col=>col.filter(item=>item!==id)) as Layout['columns'];
  const dest=columns[drop.column];
  const index=drop.before?dest.indexOf(drop.before):-1;
  dest.splice(index<0?dest.length:index,0,id);
  if(columns.every((col,i)=>col.join()===layout.columns[i].join()))return layout;
  const sizes={...layout.sizes};
  if(!layout.columns[drop.column].includes(id))delete sizes[id];
  return {...layout,columns,sizes};
}
export function notesInWorkspace<T extends {participantId:string;observationId?:string;start?:number}>(notes:T[],participant:string,task:string){
  return notes.filter(n=>n.participantId===participant&&(n.start===undefined||n.observationId===task))
    .sort((a,b)=>(a.start??Infinity)-(b.start??Infinity));
}
