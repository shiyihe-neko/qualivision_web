import React from 'react';
import type {Row,AnalysisResult} from './model';

export type AddResult=(result:Omit<AnalysisResult,'scope'|'created'|'id'>,figure?:string,settings?:Record<string,unknown>)=>void;
export function ResultTable({rows}:{rows:Row[]}){
  const columns=[...new Set(rows.flatMap(Object.keys))];
  return <div className="qa-scroll qs-table"><table>
    <thead><tr>{columns.map(key=><th key={key}>{key}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{columns.map(key=><td key={key}>{row[key]===null||row[key]===undefined?'—':String(row[key])}</td>)}</tr>)}</tbody>
  </table></div>;
}
