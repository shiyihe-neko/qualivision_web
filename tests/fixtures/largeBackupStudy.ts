import {identityFixture} from './identityStudy';
import {upgradeProject} from '../../prototype/projectHistory';
export const largeBackupId='synthetic-f07-20270102';
export function largeBackupFixture(){
  const s=identityFixture();s.id=largeBackupId;s.title='SYNTHETIC ONLY · Large folder recovery';
  s.sessions[0].duration=12;Object.assign(s.sessions[0].recordings[0],{path:'synthetic-recording.mp4',fileKey:'f07-video',duration:12});
  s.observations[0].end=12;
  s.materials![0].fileKey='f07-script';s.materials![0].path='synthetic.srt';
  s.materials!.push(...Array.from({length:104},(_,i)=>({id:'f07-file-'+i,participantId:'person-001',sessionId:'session-1',
    label:'Integrity test file '+(i+1),path:'integrity-'+String(i+1).padStart(3,'0')+'.bin',fileKey:'f07-integrity-'+i,
    src:'',kind:'file' as const,role:'reference' as const,materialRole:'reference' as const,asOutcome:false,context:'task' as const})));
  s.analysisResults=[];s.views=[];s.datasets=[];
  return upgradeProject(s);
}
