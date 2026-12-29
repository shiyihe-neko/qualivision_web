import type {Observation,Study} from './model';
import {progress} from './streamReviews';

// One snapshot for the project, conditions, people and task rows. A task can
// have several recordings, but only one completion state for each codebook.
export function codingProgress(study:Study,requestedBook=''){
  const states=new Map(study.observations.map(o=>[o.id,progress(study,o)]));
  const books=[...states.values()].find(s=>s.streams.length)?.streams??[];
  const book=books.includes(requestedBook)?requestedBook:'';
  function summary(tasks:Observation[]){
    let complete=0,total=0;
    for(const o of tasks){
      const state=states.get(o.id);
      if(!state?.streams.length)continue;
      total++;
      if(book?state.done.includes(book):state.complete)complete++;
    }
    return {complete,total};
  }
  return {states,books,book,summary};
}
export type CodingProgress=ReturnType<typeof codingProgress>;
