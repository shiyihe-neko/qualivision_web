import {Document,HeadingLevel,ImageRun,Packer,Paragraph,Table,TableCell,TableRow,TextRun,WidthType} from 'docx';
import type {ReportContent} from './reporting';
import type {Review} from './reviewer';

export async function saveWord(doc:ReportContent,name:string,edition?:string,traces?:Review['traces']){
  const out:(Paragraph|Table)[]=[];
  function line(text:string,muted=false){
    if(!text)return;
    for(const part of text.split(/\r?\n/))out.push(new Paragraph({spacing:{after:85},children:[new TextRun({text:part,size:muted?19:22,color:muted?'526978':'19313A'})]}));
  }
  line('QualiVision · Report · '+doc.date+(edition?' · '+edition:''),true);
  if(doc.preliminary)line('Preliminary · Includes coding in progress');
  out.push(new Paragraph({heading:HeadingLevel.TITLE,text:doc.title}));line(doc.question);
  for(const [i,f] of doc.findings.entries()){
    out.push(new Paragraph({heading:HeadingLevel.HEADING_1,text:f.title?(i+1)+'. '+f.title:'Finding '+(i+1)}));line(f.coverage,true);line(f.interpretation);
    for(const [j,a] of f.items.entries()){
      out.push(new Paragraph({heading:HeadingLevel.HEADING_2,text:(a.counter?'Counterexample · ':'')+a.title}));
      line(a.source,true);line(a.details,true);line(a.quote);
      if(a.image){
        const image=new Image();image.src=a.image;await image.decode();
        const scale=Math.min(590/image.naturalWidth,800/image.naturalHeight,1);
        out.push(new Paragraph({children:[new ImageRun({type:'png',data:Uint8Array.from(atob(a.image.split(',')[1]),c=>c.charCodeAt(0)),transformation:{width:Math.round(scale*image.naturalWidth),height:Math.round(scale*image.naturalHeight)}})]}));
      }
      if(a.rows.length){
        const cols=[...new Set(a.rows.flatMap(Object.keys))];
        const body=[cols,...a.rows.map(row=>cols.map(k=>String(row[k]??'—')))];
        if(cols.length)out.push(new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:body.map((cells,i)=>new TableRow({tableHeader:!i,children:cells.map(text=>new TableCell({children:[new Paragraph({children:[new TextRun({text,bold:!i,size:18})]})]}))}))}));
      }
      line(a.note,true);line(a.caption);line(a.definition,true);line(a.method,true);
      const comparison=traces?.[i]?.items[j]?.comparison;
      if(comparison){
        line('Saved readings · '+comparison.labels.join(' / '));line(comparison.basis,true);
        const rows=[['Measure',comparison.labels[0],comparison.labels[1],'B − A'],...comparison.values.map(r=>[String(r.Measure),String(r.A??'Missing')+' '+r.Unit,String(r.B??'Missing')+' '+r.Unit,String(r['B − A']??'Missing')+' '+r['Difference unit']])];
        out.push(new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:rows.map((cells,i)=>new TableRow({tableHeader:!i,children:cells.map(text=>new TableCell({children:[new Paragraph({children:[new TextRun({text,bold:!i,size:18})]})]}))}))}));
      }
    }
  }
  if(doc.aiStatement){out.push(new Paragraph({heading:HeadingLevel.HEADING_1,text:'AI use statement'}));line(doc.aiStatement);}
  const blob=await Packer.toBlob(new Document({sections:[{children:out}]}));
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name+'.docx';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
