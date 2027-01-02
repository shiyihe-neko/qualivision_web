import {useRef,type Dispatch,type SetStateAction} from 'react';
import {confirmAction} from './dialogs';
import {applyMeasureImport,type MeasureImportPlan} from './measureImport';
import type {Study} from './model';

// Confirmation can outlive a render. Preserve unrelated work and reject a
// changed target, instead of committing the project captured by the old dialog.
export function useMeasureImport(study:Study,setStudy:Dispatch<SetStateAction<Study>>,notify:(message:string)=>void){
  const latest=useRef(study);latest.current=study;
  return async(plan:MeasureImportPlan)=>{
    if(plan.target!=='new'){
      const previous=latest.current.datasets.find(d=>d.id===plan.target);
      if(!await confirmAction('Update '+(previous?.name??'this dataset')+' from this CSV? This replaces its rows with '+plan.dataset.rows.length+' imported rows. Previous data stays in Version history.'))return;
    }
    try{
      const next=applyMeasureImport(latest.current,plan);
      setStudy(current=>applyMeasureImport(current,plan));
      return next.datasets.find(d=>d.id===(plan.target==='new'?plan.dataset.id:plan.target));
    }catch(e){notify(e instanceof Error?e.message:'Could not import this table.');return}
  };
}
