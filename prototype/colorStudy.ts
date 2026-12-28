import {sampleRoot} from './site';
import { Code, Study } from './model';
import fixtures from './paletteFixtures.json';

export const COLOR_ID = 'sample-color';
const tools = ['Color Buddy','QualPal','Viz Palette','ColorExplorer'];
const books = [
  ['Behavior', '#2963AB', 'Explore', 'Evaluate', 'Fine-tune'],
  ['Tool interaction', '#0B8174', 'Check contrast', 'Preview', 'Generate'],
  ['Reasoning', '#9653AD', 'Accessibility', 'Aesthetics', 'Preference'],
  ['Response', '#B35922', 'Keep', 'Undo', 'Modify', 'Ignore'],
];
export function colorStudy(): Study {
  const codes: Code[] = books.flatMap(([book,color,...labels]) => labels.map(label => ({
    id:label, label, color, book, archived:false, version:1, definition:'',
    kind:book === 'Response' ? 'point' : 'interval',
  })));
  const s: Study = { schemaVersion:1, codebookModel:1, id:COLOR_ID, title:'Color Study', subtitle:'Synthetic palette study', template:'tasks',
    codes, participants:[], sessions:[], observations:[], evidence:[], assignments:[], revisions:[], datasets:[], transcripts:[], views:[], materials:[] };
  fixtures.forEach(({ key, task, person, duration, colors, revert }) => {
    const participantId = key.split('-')[0], condition = tools[Math.floor(person/2)], recordingId = key+'-screen';
    if (!s.participants.some(p => p.id === participantId)) s.participants.push({ id:participantId,name:participantId, group:condition, tags:[condition] });
    s.sessions.push({ id:key, participantId, label:task, duration, recordings:[
      { id:recordingId, label:'Screen', src:sampleRoot+'color/'+key+'.mp4', kind:'video', offset:0, duration }
    ] });
    s.observations.push({id:key, participantId, sessionId:key, task, condition, trial:1, start:0,end:duration,reviewed:true,
      outcome:{ colors, evidenceIds:[key+'-9',key+'-15'], note:revert ? 'Returned to the earlier shade after previewing the change.' : 'Kept the revised shade after checking the preview.' } });
    s.materials!.push({ id:key+'-brief', label:task+' brief', sessionId:key,participantId,kind:'text',role:'transcript',context:'independent',textMode:'static',src:'',path:task+'.txt',
      text:task === 'Contrast' ? 'Choose six colors that contrast with a white background.' : task === 'Theme' ? 'Design a six-color palette inspired by twilight.' : 'Design a six-color palette for a chart of your choice.' });
    const words = ['I’ll start with these six colors.', 'How does this look against white?', 'Let me try another shade here.',
      revert ? 'I liked the original better. I’ll undo that.' : 'I can see the bars more clearly. I’ll keep it.', 'Ready to submit.'];
    const times = [0,5,9,15,duration-2,duration];
    words.forEach((text,i) => s.transcripts.push({ id:key+'-t'+i,sessionId:key,recordingId,start:times[i],end:times[i+1],text,source:'sample' }));
    const add = (start:number, end:number | undefined, labels:string[], memo:string) => {
      const id = key+'-'+start;
      s.evidence.push({id,observationId:key,start,end,memo,recordingIds:[recordingId],mediaTimes:[{recordingId,start,end}]});
      labels.forEach(codeId => s.assignments.push({id:id+codeId,evidenceId:id,codeId,codeVersion:1}));
    };
    add(0,5,['Explore'],'Initial palette');
    add(5,9,['Evaluate','Check contrast','Accessibility'],'Checks the background.');
    add(9,15,['Fine-tune','Preview',revert ? 'Aesthetics' : 'Accessibility'],'Tests a different fourth color.');
    add(15,undefined,[revert ? 'Undo' : 'Keep'],revert ? 'Restores the original color.' : 'Accepts the change.');
  });
  return s;
}
