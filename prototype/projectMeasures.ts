import {isStudy,newStudy,parseCsv,uid,type Dataset,type Row} from './model';
import {applyMeasureImport,measureImportPlan} from './measureImport';
import {numericColumns} from './measureSchema';

export async function readMeasures(file:File,fallback:Dataset['grain']='participant'):Promise<Dataset>{
  if(!/\.csv$/i.test(file.name)&&file.type!=='text/csv')throw Error('Choose a CSV file.');
  if(file.size>5*1024*1024)throw Error('Choose a CSV smaller than 5 MB.');
  const rows=parseCsv(await file.text());
  if(rows.length>10000)throw Error('Split the file into tables of up to 10,000 rows.');
  const grain='observation_id' in rows[0]?'observation':'participant_id' in rows[0]?'participant':fallback;
  const id=grain==='observation'?'observation_id':'participant_id';
  return {name:file.name.replace(/\.csv$/i,''),grain,id:uid('dataset'),rows,key:id in rows[0]?id:'',importedAt:new Date().toISOString()};
}

// At setup the rows define the roster. An optional task column also defines
// empty task slots so later uploads can keep stable observation IDs.
export function projectWithMeasures(source:Dataset,personKey:string){
  const study=newStudy('New project');
  const byTask='task' in source.rows[0];
  if(!personKey)throw Error('Select the participant ID column.');
  if(!byTask&&'observation_id' in source.rows[0])throw Error('Include a task column for task scores.');
  const reserved=new Set([personKey,'participant_id','observation_id','task','condition','Condition','trial','name','group']);
  const measures=numericColumns(source).filter(k=>!reserved.has(k)&&source.rows.some(r=>Number.isFinite(r[k])));
  if(!measures.length)throw Error('Include a numeric column such as score or time.');
  const people=new Set<string>(),slots=new Set<string>(),ids=new Set<string>();
  const rows:Row[]=source.rows.map((row,i)=>{
    const participantId=String(row[personKey]??'');
    if(!participantId)throw Error('Missing participant ID in row '+(i+2)+'.');
    if(!people.has(participantId)){
      people.add(participantId);
      study.participants.push({id:participantId,name:String(row.name??participantId),group:String(row.group??'Ungrouped')});
    }else if(!byTask)throw Error('Repeated participant ID in row '+(i+2)+'. Add a task column for task scores.');
    if(!byTask)return {...row,[personKey]:participantId};
    const task=String(row.task??''),condition=String(row.condition??row.Condition??'Unspecified');
    const trial=Number(row.trial??1);
    const slot=JSON.stringify([participantId,condition,task,trial]);
    if(!task||!Number.isSafeInteger(trial)||trial<1)throw Error('Check task and trial in row '+(i+2)+'.');
    if(slots.has(slot))throw Error('Repeated task in row '+(i+2)+'. Use condition or trial to distinguish repeats.');
    slots.add(slot);
    const sessionId=uid('session'),id=String(row.observation_id??uid('obs'));
    if(ids.has(id))throw Error('Repeated observation ID in row '+(i+2)+'.');
    ids.add(id);
    study.sessions.push({id:sessionId,participantId,label:task,duration:0,recordings:[]});
    study.observations.push({id,sessionId,participantId,task,condition,trial,start:0,end:0,reviewed:false,awaitingMaterials:true});
    return {...row,[personKey]:participantId,observation_id:id};
  });
  const next=applyMeasureImport(study,measureImportPlan(study,{...source,grain:byTask?'observation':'participant',key:byTask?'observation_id':personKey,rows}));
  if(!isStudy(next))throw Error('Check participant and task IDs.');
  return {study:next,measures};
}
