import type {Library} from '../../prototype/projectHistory';
import {isStudy} from '../../prototype/model';

// Controlled concurrency injection, only for the already-uploaded disposable
// integration fixture. All persistence/Google comparison/apply code stays real.
export function f02Concurrent(library:Library,namespace:string):Library{
 if(namespace!=='f02-cloud-20270101'||library.projects.length!==1||library.active!=='synthetic-f02-live-20270101-01')throw Error('F02 concurrency injection requires the exact isolated test project and storage namespace.');
 const next=structuredClone(library),study=next.projects[0];
 if(study.id!==library.active||!study.title.startsWith('SYNTHETIC ONLY'))throw Error('Synthetic fixture required.');
 const item=study.analysisResults?.find(a=>a.id==='analysis_d07365e4-0241-4b51-9b55-a5f7f5afe424');
 if(!item?.comparisonInputs)throw Error('The saved synthetic comparison is unavailable. Restore the independent test baseline first.');
 item.comparisonInputs.capturedAt='2027-01-02T00:03:31.000Z';
 item.comparisonInputs.recipe.settings.group='condition';
 if(!isStudy(study))throw Error('Invalid synthetic conflict input.');
 return next;
}
