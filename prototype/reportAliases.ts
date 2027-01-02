import type {Study} from './model';
import type {ReportRecipe} from './reportRecipe';
// One deterministic, project-wide display map for chart pixels and evidence
// rows. Stable IDs and numeric cells never change in the analytical projection.
export function reportAliasMap(study:Study,extra:string[]=[]){
 const occupied=new Set(study.participants.flatMap(p=>[p.id,p.name]).concat(extra).map(v=>v.toLowerCase()));
 const map=new Map<string,string>();let n=1;
 for(const id of [...study.participants.map(p=>p.id),...extra])if(id&&!map.has(id)){
   let value:string;do{value='R'+String(n++).padStart(2,'0')}while(occupied.has(value.toLowerCase()));map.set(id,value);
 }
 return map;
}
export function reportDisplayStudy(study:Study){
 const aliases=reportAliasMap(study),identities=new Map(study.participants.flatMap(p=>[[p.id.toLowerCase(),p.id],[p.name.toLowerCase(),p.id]] as [string,string][]));
 const names=[...identities.keys()].filter(s=>s&&!/^(\d+|[a-z])$/i.test(s)).sort((a,b)=>b.length-a.length);
 const pattern=names.length?new RegExp('(?<![\\p{L}\\p{N}])(?:'+names.map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}\\p{N}])','giu'):null;
 const label=(value:string)=>identities.has(value.toLowerCase())?aliases.get(identities.get(value.toLowerCase())!)!:pattern?value.replace(pattern,s=>aliases.get(identities.get(s.toLowerCase())!)!):value;
 const display:Study={...study,participants:study.participants.map(p=>({...p,name:aliases.get(p.id)!})),
   codes:study.codes.map(c=>({...c,label:label(c.label)})),
   datasets:study.datasets.map(d=>({...d,name:label(d.name),measures:d.measures?.map(m=>({...m,label:label(m.label)}))})),
   taskAliases:Object.fromEntries(study.observations.map(o=>[o.task,label(study.taskAliases?.[o.task]??o.task)]))};
 return {study:display,label,aliases};
}
// Only deterministic aggregate and tree/matrix renderers use this display
// projection. SQL/DSL, arbitrary images and grouped legacy charts stay protected.
export function canAliasRecipe(recipe:ReportRecipe){
 if(recipe.settings.group&&recipe.settings.group!=='overall')return false;
 return recipe.figure==='explore'&&recipe.settings.mode==='Statistics'&&['Clustering','Matrix'].includes(String(recipe.settings.statsTab))||
   recipe.figure==='streams'&&!!recipe.settings.planComparison||
   recipe.figure==='statistics'&&recipe.settings.mode==='Statistics'&&['Descriptive','Correlation'].includes(String(recipe.settings.statsTab))||
   recipe.figure==='relationships'&&recipe.settings.mode==='Statistics'&&recipe.settings.statsTab==='Relationships'||
   ['frequency','share','transitions'].includes(recipe.figure)&&['Frequency','Share','Transitions'].includes(String(recipe.settings.mode));
}
