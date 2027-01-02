// Drive exports earlier Google Sheets revisions as workbooks, not blob revisions.
// Parse only literal cells and sheet relationships. Never evaluate workbook formulas.
import JSZip from 'jszip';
import {xml2js,type Element} from 'xml-js';
import {managedSheet,tableProject,type Tables} from './projectSheets';

const children=(e:Element,name:string)=>(e.elements??[]).filter(n=>n.name?.split(':').at(-1)===name);
function text(e:Element):string{
  return (e.elements??[]).map(n=>n.type==='text'?String(n.text):text(n)).join('');
}
export async function workbookRevision(bytes:ArrayBuffer){
  const zip=await JSZip.loadAsync(bytes);
  const fail='Unable to read this revision. Open version history in Google Sheets.';
  async function xml(path:string){
    const source=await zip.file(path)?.async('string');
    if(!source||/<!DOCTYPE/i.test(source))throw Error(fail);
    const root=xml2js(source,{compact:false,ignoreDeclaration:true,ignoreComment:true,captureSpacesBetweenElements:true}).elements?.find((n:Element)=>n.type==='element');
    if(!root)throw Error(fail);
    return root;
  }
  const sheets=children(await xml('xl/workbook.xml'),'sheets')[0];
  const rels=children(await xml('xl/_rels/workbook.xml.rels'),'Relationship');
  const strings=zip.file('xl/sharedStrings.xml')?children(await xml('xl/sharedStrings.xml'),'si').map(text):[];
  const tables:Tables=new Map();
  for(const sheet of children(sheets,'sheet')){
    const name=String(sheet.attributes?.name);
    if(!managedSheet(name))continue;
    const rel=rels.find(r=>r.attributes?.Id===sheet.attributes?.['r:id']);
    const path=String(rel?.attributes?.Target).replace(/^\/xl\//,'');
    if(!/^worksheets\/sheet\d+\.xml$/.test(path))throw Error(fail);
    const body=children(await xml('xl/'+path),'sheetData')[0];
    const rows=children(body,'row').map(r=>{
      const row:(number|string|boolean|null)[]=[];
      for(const c of children(r,'c')){
        const letters=/^([A-Z]{1,3})\d+$/.exec(String(c.attributes?.r))?.[1];
        if(!letters||children(c,'f').length)throw Error(fail);
        const col=[...letters].reduce((a,l)=>26*a+l.charCodeAt(0)-64,0)-1;
        const t=c.attributes?.t,v=children(c,'v')[0];
        if(!v&&t!=='inlineStr')continue;
        const raw=v?text(v):'';
        const value=t==='s'?strings[Number(raw)]:t==='b'?raw==='1':t==='inlineStr'?text(children(c,'is')[0]):
          t==='str'?raw:!t||t==='n'?Number(raw):undefined;
        if(value===undefined||typeof value==='number'&&!Number.isFinite(value))throw Error(fail);
        while(row.length<col)row.push(null);
        row[col]=value;
      }
      // Google retains styled cells/rows after a managed tab is cleared. Match
      // readTables' literal-cell normalization instead of treating formatting
      // as undeclared project content. Real empty-string values remain values.
      while(row.length&&row.at(-1)==null)row.pop();
      return row;
    });
    while(rows.length&&!rows.at(-1)?.length)rows.pop();
    tables.set(name,rows);
  }
  return tableProject(tables);
}
