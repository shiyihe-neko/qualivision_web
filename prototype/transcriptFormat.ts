export interface TextCue { id: string; start: number; end: number; text: string }
export function seconds(value: string) {
  const parts = value.replace(',', '.').split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0) || parts.at(-1)! >= 60 || parts.length === 3 && parts[1] >= 60) return NaN;
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}
export function subtitleBlocks(text:string){
  const cues:(TextCue&{from:number;to:number})[]=[];
  const pattern=/^\uFEFF?[ \t]*((?:\d{1,3}:)?\d{1,3}:\d{2}(?:[.,]\d{1,3})?)[ \t]*-->[ \t]*((?:\d{1,3}:)?\d{1,3}:\d{2}(?:[.,]\d{1,3})?)(?:[ \t].*)?\r?\n/gm;
  const boundary=/\r?\n[ \t]*\r?\n|\r?\n?$/g;
  let match:RegExpExecArray|null;
  while((match=pattern.exec(text))){
    const start=seconds(match[1]),end=seconds(match[2]);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
    const from=pattern.lastIndex;
    boundary.lastIndex=from;
    const to=boundary.exec(text)?.index??text.length;
    pattern.lastIndex=to;
    cues.push({id:'cue-'+cues.length,start,end,from,to,text:text.slice(from,to).replaceAll('\r','')});
  }
  return cues;
}
export function parseTimedText(text: string): TextCue[] {
  return subtitleBlocks(text).map(({from,to,...cue})=>cue).sort((a,b)=>a.start-b.start);
}
function timestamp(value: number) {
  const ms = Math.round(value * 1000);
  return `${Math.floor(ms / 3600000).toString().padStart(2, '0')}:${(Math.floor(ms / 60000) % 60).toString().padStart(2, '0')}:${(Math.floor(ms / 1000) % 60).toString().padStart(2, '0')},${(ms % 1000).toString().padStart(3, '0')}`;
}
export const formatTimedText = (cues: TextCue[]) => cues.map((cue, i) => `${i + 1}\n${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text}`).join('\n\n');
