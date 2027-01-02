import {originals,readOriginals,type DriveOriginal} from './originals';
import type {Study} from './model';
import {projectBackup,type Revision} from './projectHistory';

type Cell=string|number|boolean|null;
export type Tables=Map<string,Cell[][]>;
type RecordRow=Record<string,unknown>;
const tabs:Record<string,string>={
  evidenceInspections:'Inspection checks',
  operations:'Operations',books:'Codebook identities',sourceVersions:'Source versions',participants:'Participants',observations:'Tasks',codes:'Codebook',evidence:'Clips',assignments:'Coding',
  datasets:'Datasets',workspaceNotes:'Notes',aiReviews:'AI reviews',aiProposals:'AI proposals',sessions:'Sessions',materials:'Materials',
  transcripts:'Transcripts',revisions:'Code revisions',streamPairs:'Coding tracks',views:'Saved views',
  analysisResults:'Results',reportVersions:'Report versions',clipEvents:'Clip events',clusterSets:'Clusters',codingPlans:'Coding plans',alternativeBooks:'Alternative books'
};
const invalid='This spreadsheet is incomplete or has invalid columns. Check the original in Sheets.';
const reserved='@qv:';
const allowed=(name:string)=>!!name&&!['__proto__','constructor','prototype'].includes(name);
const names=['Project','Originals',...Object.values(tabs),'Measures','Version','_Text'];
export const managedSheet=(name:string)=>names.includes(name);
const one=(rows:RecordRow[])=>{if(rows.length!==1)throw Error(invalid);return rows[0]};

// Each entity occupies one row. Only nested fields and oversized strings need a codec.
// String values are written literally, including leading "=" and IDs with leading zeros.
export function projectTables(study:Study,revision:Revision,links:DriveOriginal[]=[]):Tables{
  const project=JSON.parse(JSON.stringify(study)) as RecordRow;
  const result:Tables=new Map(),text:Cell[][]=[['ref','part','text']];
  function cell(value:unknown):Cell{
    if(value===undefined)return null;
    if(typeof value==='boolean')return value;
    if(typeof value==='number'&&Number(value.toPrecision(15))===value)return value;
    let str=typeof value==='string'&&value!==''&&!value.startsWith(reserved)&&!/[\r\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)
      ?value:reserved+JSON.stringify(value);
    if(str.length<=40000)return str;
    const ref='t'+text.length;
    let part=0;
    while(str){
      let n=Math.min(str.length,40000);
      if(/[\ud800-\udbff]/.test(str[n-1])&&n<str.length)n--;
      text.push([ref,part++,str.slice(0,n)]);str=str.slice(n);
    }
    return reserved+'ref:'+ref+':'+part;
  }
  function table(name:string,rows:RecordRow[],fallback='id'){
    const headers=[...new Set(rows.flatMap(r=>Object.keys(r)))];
    if(!headers.length)headers.push(fallback);
    if(headers.some(h=>!allowed(h)||h.length>40000))throw Error('Unsupported column in '+name);
    result.set(name,[headers,...rows.map(r=>headers.map(h=>cell(Object.hasOwn(r,h)?r[h]:undefined)))]);
  }
  const measures:RecordRow[]=[];
  const arrays=Object.keys(tabs).filter(key=>Array.isArray(project[key]));
  const fields=Object.fromEntries(Object.entries(project).filter(([key])=>!arrays.includes(key)));
  table('Project',[fields]);
  for(const key of arrays){
    let records=project[key] as RecordRow[];
    if(key==='datasets')records=records.map(({rows,...dataset})=>{
      for(const row of rows as RecordRow[]){
        if(Object.hasOwn(row,'_datasetId'))throw Error('Rename the reserved _datasetId column before connecting to Sheets.');
        measures.push({_datasetId:dataset.id,...row});
      }
      return dataset;
    });
    table(tabs[key],records,key==='aiReviews'?'interaction':'id');
  }
  table('Measures',measures,'_datasetId');
  const byKey=new Map(links.map(l=>[l.fileKey,l]));
  const files=originals(study);
  if(files.length)table('Originals',files.map(f=>({...byKey.get(f.fileKey),...f})));
  table('Version',[{format:'qualivision-sheets-v1',tables:arrays,...revision,...(files.length?{originals:true,originalsVersion:2}:{})}]);
  result.set('_Text',text);
  return result;
}
export function tableProject(tables:Tables){
  const chunks=new Map<string,Map<number,string>>();
  for(const [id,part,value] of (tables.get('_Text')??[]).slice(1)){
    if(typeof id!=='string'||typeof part!=='number'||typeof value!=='string')throw Error(invalid);
    if(!chunks.has(id))chunks.set(id,new Map());
    chunks.get(id)!.set(part,value);
  }
  function unpack(v:Cell){
    if(typeof v!=='string')return v;
    const ref=/^@qv:ref:(t\d+):(\d+)$/.exec(v);
    if(ref){
      const parts=chunks.get(ref[1]);
      if(!parts||parts.size!==Number(ref[2]))throw Error(invalid);
      let joined='';
      for(let i=0;i<parts.size;i++){
        if(!parts.has(i))throw Error(invalid);
        joined+=parts.get(i);
      }
      v=joined;
    }
    return v.startsWith(reserved)?JSON.parse(v.slice(reserved.length)):v;
  }
  function records(name:string){
    const grid=tables.get(name);
    if(!grid?.[0]?.length)throw Error(invalid);
    const [keys,...rows]=grid;
    if(keys.some(k=>typeof k!=='string'||!allowed(k))||new Set(keys).size!==keys.length)throw Error(invalid);
    return rows.filter(row=>row.some(v=>v!=null)).map(row=>{
      if(row.length>keys.length)throw Error(invalid);
      return Object.fromEntries(keys.flatMap((k,i)=>row[i]==null?[]:[[String(k),unpack(row[i])]])) as RecordRow;
    });
  }
  const project=one(records('Project')),revision=one(records('Version'));
  if(revision.format!=='qualivision-sheets-v1'||!Array.isArray(revision.tables))throw Error(invalid);
  const declared=new Set(['Project','Version','Measures','_Text',...revision.tables.map(k=>tabs[k])]);
  if(revision.originals===true)declared.add('Originals');
  for(const [name,rows] of tables){
    if(managedSheet(name)&&!declared.has(name)&&rows.length)throw Error('Reserved sheet name. Rename your custom tab '+name+' before syncing.');
  }
  for(const key of revision.tables){
    if(typeof key!=='string'||!Object.hasOwn(tabs,key))throw Error(invalid);
    project[key]=records(tabs[key]);
  }
  if(!Array.isArray(project.datasets))throw Error(invalid);
  const data=new Map<string,RecordRow[]>();
  for(const dataset of project.datasets){dataset.rows=[];data.set(dataset.id,dataset.rows)}
  for(const {_datasetId,...values} of records('Measures')){
    const rows=data.get(String(_datasetId));
    if(!rows)throw Error(invalid);
    rows.push(values);
  }
  const backup=projectBackup({format:'qualivision-backup-v1',revision,project});
  if(revision.originalsVersion!==undefined&&revision.originalsVersion!==1&&revision.originalsVersion!==2)throw Error('Unsupported original inventory version.');
  const links=revision.originals===true?readOriginals(backup.study,records('Originals'),revision.originalsVersion===2?2:1):[];
  return {...backup,originals:links};
}

type Entered={stringValue?:string;numberValue?:number;boolValue?:boolean;formulaValue?:string};
type Grid={properties:{sheetId?:number;title:string;gridProperties:{rowCount:number;columnCount:number}};
  data?:{rowData?:{values?:{userEnteredValue?:Entered}[]}[]}[]};
export type Workbook={sheets:Grid[]};
export function readTables(book:Workbook):Tables{
  const result:Tables=new Map();
  for(const sheet of book.sheets){
    const name=sheet.properties.title;
    if(!managedSheet(name))continue;
    const rows=(sheet.data?.[0]?.rowData??[]).map(row=>{
      const values=(row.values??[]).map(c=>{
        const v=c.userEnteredValue;
        if(v?.formulaValue!==undefined)throw Error('Move formulas to a separate tab before syncing '+name+'.');
        return v?.stringValue??v?.numberValue??v?.boolValue??null;
      });
      while(values.length&&values.at(-1)===null)values.pop();
      return values;
    });
    while(rows.length&&!rows.at(-1)?.length)rows.pop();
    result.set(name,rows);
  }
  return result;
}
export function writeTables(book:Workbook,old:Tables,next:Tables,title:string){
  const requests:unknown[]=[{updateSpreadsheetProperties:{properties:{title},fields:'title'}}];
  const ids=new Set(book.sheets.map(s=>s.properties.sheetId??0));
  let nextId=1;
  const fresh=!old.size&&book.sheets.length===1&&!book.sheets[0].data?.[0]?.rowData?.length;
  for(const [name,grid] of next){
    // The API strips trailing empty cells. Ignore those differences when deciding what to write.
    if(JSON.stringify(old.get(name))===JSON.stringify(grid.map(row=>{
      let end=row.length;
      while(end&&row[end-1]===null)end--;
      return row.slice(0,end);
    })))continue;
    const sheet=fresh&&name==='Project'?book.sheets[0]:book.sheets.find(s=>s.properties.title===name);
    while(ids.has(nextId))nextId++;
    const sheetId=sheet?(sheet.properties.sheetId??0):nextId++;
    const size=sheet?.properties.gridProperties;
    const gridProperties={rowCount:Math.max(2,grid.length,size?.rowCount??0),
      columnCount:Math.max(grid[0].length,size?.columnCount??0),frozenRowCount:1};
    const properties={sheetId,title:name,gridProperties,hidden:name==='_Text'};
    if(sheet)requests.push({updateSheetProperties:{properties,fields:'title,gridProperties(rowCount,columnCount,frozenRowCount),hidden'}});
    else requests.push({addSheet:{properties}});
    const rows=grid.map(row=>({values:row.map(v=>v===null?{}:{userEnteredValue:typeof v==='number'?{numberValue:v}:
      typeof v==='boolean'?{boolValue:v}:{stringValue:v}})}));
    // A bounded range also clears any old rows left by deletions, in the same atomic batch.
    requests.push({updateCells:{range:{sheetId},rows,fields:'userEnteredValue'}});
    requests.push({repeatCell:{range:{sheetId,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{
      backgroundColor:{red:0.89,green:0.94,blue:1},textFormat:{bold:true}}},fields:'userEnteredFormat(backgroundColor,textFormat)'}});
  }
  for(const s of book.sheets){
    const {title,sheetId=0}=s.properties;
    if(old.get(title)?.length&&!next.has(title))requests.push({updateCells:{range:{sheetId},rows:[],fields:'userEnteredValue'}});
  }
  return {requests};
}
