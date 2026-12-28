// Keep descriptive task names recognizable. Only opaque IDs need a position-based label.
function readable(task:string){
  return task.trim().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
}
export function suggestedTask(task:string,index:number|(()=>number)){
  const name=readable(task);
  if(!name||/^[a-f0-9]{16,}$/i.test(task)||/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(task))
    return 'Task '+((typeof index==='function'?index():index)+1);
  if(/^(?:[a-z]|\d+|[a-z]\d+)$/i.test(name))return 'Task '+name.toUpperCase();
  if(/^[a-z]{2,3}$/i.test(name)&&!/[aeiou]/i.test(name))return name.toUpperCase();
  return name.charAt(0).toUpperCase()+name.slice(1);
}

// Reuse the framing of a task name, including a typed stem such as "Task free" for "freestyle".
export function taskPattern(input:string,source:string,target:string){
  const original=readable(source),next=readable(target);
  if(!original||!next)return '';
  const tokens=[...input.matchAll(/[\p{L}\p{N}]+/gu)];
  const start=input.toLowerCase().indexOf(original.toLowerCase());
  const full=start>=0&&tokens.some(t=>t.index===start)&&tokens.some(t=>t.index!+t[0].length===start+original.length);
  const stem=full?undefined:tokens.find(t=>t[0].length>=3&&t[0].toLowerCase()!=='task'&&original.toLowerCase().startsWith(t[0].toLowerCase()));
  if(!full&&!stem)return '';
  const at=full?start:stem!.index!,word=full?input.slice(at,at+original.length):stem![0];
  const replacement=word===word.toLowerCase()?next.toLowerCase():word===word.toUpperCase()?next.toUpperCase():
    next.charAt(0).toUpperCase()+next.slice(1);
  return input.slice(0,at)+replacement+input.slice(at+word.length);
}
