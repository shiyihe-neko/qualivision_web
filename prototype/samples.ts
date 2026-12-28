import {sampleRoot} from './site';
import { Study, Code, Evidence, Assignment, Session } from './model';

const codebook: Code[] = [
  { id: 'strategy', label: "Strategy", definition: "How participants organize and adapt their actions.", kind: 'interval', color: '#7c6ee8', archived: false, version: 1 },
  { id: 'explore', label: "Exploration", definition: "Trying options, comparing information, or finding a path.", kind: 'interval', parentId: 'strategy', color: '#8a7ee8', archived: false, version: 1 },
  { id: 'reflect', label: "Reflection & checking", definition: "Pausing to check a result, explain a decision, or revise an earlier judgment.", kind: 'interval', parentId: 'strategy', color: '#4b9b93', archived: false, version: 1 },
  { id: 'help', label: "Request help", definition: "An explicit question or request for assistance directed to the researcher. Record each request once.", kind: 'point', color: '#dfaa56', archived: false, version: 1 },
  { id: 'retry', label: "Retry", definition: "An explicit undo or fresh attempt at an operation.", kind: 'point', color: '#d88182', archived: false, version: 1 },
];
export function createSample(template: Study['template']): Study {
  const tasks = template === 'tasks';
  const participants = [
    { id: 'P01', name: "Participant 01", group: "Experienced" },
    { id: 'P02', name: "Participant 02", group: "Novice" },
    { id: 'P03', name: "Participant 03", group: "Novice" },
  ];
  const sessions: Session[] = participants.flatMap(p => [1, 2].map(n => ({
    id: `${p.id}-S${n}`, participantId: p.id, label: n === 1 ? "First use" : "Repeat use", duration: 96,
    recordings: [
      { id: `${p.id}-S${n}-screen`, label: "Screen recording", src: sampleRoot+'screen.mp4', offset: 0 },
      { id: `${p.id}-S${n}-room`, label: "Context camera", src: sampleRoot+'room.mp4', offset: 2 },
    ],
  })));
  const observations = tasks ? [
    { id: 'O01', sessionId: 'P01-S1', participantId: 'P01', task: "Route planning", condition: "A · Basic interface", trial: 1, start: 0, end: 48, reviewed: true },
    { id: 'O02', sessionId: 'P01-S1', participantId: 'P01', task: "Route planning", condition: "B · Assisted interface", trial: 2, start: 48, end: 96, reviewed: true },
    { id: 'O03', sessionId: 'P01-S2', participantId: 'P01', task: "Information search", condition: "B · Assisted interface", trial: 1, start: 0, end: 48, reviewed: true },
    { id: 'O04', sessionId: 'P02-S1', participantId: 'P02', task: "Route planning", condition: "A · Basic interface", trial: 1, start: 0, end: 48, reviewed: true },
    { id: 'O05', sessionId: 'P02-S1', participantId: 'P02', task: "Route planning", condition: "B · Assisted interface", trial: 2, start: 48, end: 96, reviewed: true },
    { id: 'O06', sessionId: 'P02-S2', participantId: 'P02', task: "Information search", condition: "A · Basic interface", trial: 1, start: 0, end: 48, reviewed: true },
    { id: 'O07', sessionId: 'P03-S1', participantId: 'P03', task: "Route planning", condition: "A · Basic interface", trial: 1, start: 0, end: 48, reviewed: true },
    { id: 'O08', sessionId: 'P03-S2', participantId: 'P03', task: "Information search", condition: "B · Assisted interface", trial: 1, start: 0, end: 48, reviewed: true },
  ] : sessions.map((s, i) => ({ id: `I${i + 1}`, sessionId: s.id, participantId: s.participantId, task: "Free use & reflection", condition: s.label, trial: 1, start: 0, end: 96, reviewed: true }));
  const evidence: Evidence[] = [], assignments: Assignment[] = [];
  observations.forEach((o, i) => {
    const add = (codeId: string, start: number, end: number | undefined, memo: string) => {
      const id = `E${evidence.length + 1}`;
      evidence.push({ id, observationId: o.id, start: o.start + start, ...(end === undefined ? {} : { end: o.start + end }), memo });
      assignments.push({ id: `A${assignments.length + 1}`, evidenceId: id, codeId, codeVersion: 1 });
    };
    add('explore', 4, 15 + i % 4, "Browsing and comparing options. Keep the context before interpreting the strategy.");
    add('reflect', 27, 35 + i % 3, "Reviewing the result. Whether this is reflection needs to be checked against speech and actions.");
    add('help', 20, undefined, "Asking whether the current choice meets the task requirements.");
    if (o.condition.startsWith('A') || !tasks && i % 2 === 0) add('help', 39, undefined, "Asking the researcher for confirmation a second time.");
    add('retry', 25, undefined, "Returning to the previous step and trying again.");
  });
  return {
    schemaVersion: 1, id: tasks ? 'sample-tasks' : 'sample-sessions',
    title: tasks ? "Interface strategies & task performance" : "From first exploration to fluent use",
    subtitle: tasks ? "Tasks & conditions · 3 participants · Unequal observation counts" : "Participants & sessions · Two rounds of use and reflection",
    template, participants, sessions, observations, codes: structuredClone(codebook), evidence, assignments,
    revisions: [{ id: 'revision-initial', codeId: 'strategy', at: '2026-11-04T16:00:00.000Z', reason: "Established the initial codebook, distinguishing strategies from point events.", before: null, after: structuredClone(codebook[0]) }],
    datasets: [
      { id: 'background', name: "Participant background", grain: 'participant', key: 'participant_id', importedAt: '2026-11-04T16:00:00.000Z', rows: participants.map((p, i) => ({ participant_id: p.id, experience_years: [4, 0, 1][i], confidence: [5, 3, 4][i] })) },
      ...(tasks ? [{ id: 'performance', name: "Task performance", grain: 'observation' as const, key: 'observation_id', importedAt: '2026-11-04T16:00:00.000Z', rows: observations.map((o, i) => ({ observation_id: o.id, score: [7, 9, 8, 5, 8, 6, 6, 8][i], errors: [3, 1, 1, 4, 2, 3, 3, 1][i] })) }] : []),
    ],
    transcripts: sessions.flatMap(s => [
      { id: `${s.id}-t1`, sessionId: s.id, start: 4, end: 15, text: "I will look at the available options before deciding where to start.", source: 'sample' as const },
      { id: `${s.id}-t2`, sessionId: s.id, start: 20, end: 24, text: "Does this option meet the requirements?", source: 'sample' as const },
      { id: `${s.id}-t3`, sessionId: s.id, start: 27, end: 36, text: "I may have missed a condition. Let me go back and check.", source: 'sample' as const },
      { id: `${s.id}-t4`, sessionId: s.id, start: 51, end: 63, text: "This time I know where to look first. I can compare these two results.", source: 'sample' as const },
      { id: `${s.id}-t5`, sessionId: s.id, start: 75, end: 85, text: "Let me check once more. This result should work.", source: 'sample' as const },
    ]), views: [],
  };
}
