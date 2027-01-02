import {build,loadEnv} from 'vite';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {cp,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {buildIdentity} from './build-identity.mjs';
import {studioServices} from './studio-services.mjs';

// Production-like isolated QA, without HMR resetting an in-progress test. This
// builds only a test entry and writes only its own /__qa__/ directory in dist.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const name=process.argv[2]??'overnight-20261231';
const media=process.argv[3]?.startsWith('--')?undefined:process.argv[3];
const impact=process.argv.includes('--impact'),report=process.argv.includes('--report');
const publishedServices=process.argv.includes('--published-services')?studioServices({...loadEnv('production',root,'VITE_GOOGLE_'),...Object.fromEntries(Object.entries(process.env).filter(([k])=>k.startsWith('VITE_GOOGLE_')))}):{};
const concurrent=process.argv.includes('--f02-concurrent');
if(concurrent&&name!=='f02-cloud-20270101')throw Error('Concurrency injection is restricted to the isolated F02 namespace.');
if(!/^[a-z0-9-]+$/.test(name))throw Error('Use a simple test namespace.');
const outDir=resolve(tmpdir(),'qualivision-qa-'+name);
await build({root,mode:process.argv.includes('--development-services')?'development':'production',base:'/__qa__/'+name+'/',define:{...publishedServices,__QV_TEST_CLOSEOUT__:String(process.argv.includes('--non-ai-closeout')),__QV_BUILD_ID__:JSON.stringify(buildIdentity(root)),__STUDIO_PAGES__:'false',__QV_TEST_INSPECTION__:String(process.argv.includes('--inspection')),__QV_TEST_F02_CONCURRENT__:String(concurrent),__QV_TEST_P0_LIVE__:String(process.argv.includes('--p0-live')),__QV_TEST_P0__:String(process.argv.includes('--p0')),__QV_TEST_P0_OVERLAP__:String(process.argv.includes('--p0-overlap')),__QV_TEST_DEFINITION_SENTENCES__:String(process.argv.includes('--definition-sentences')),__QV_TEST_REPORT_CHECKS__:String(process.argv.includes('--report-checks')),__QV_TEST_AI_PROVENANCE__:String(process.argv.includes('--ai-provenance')),__QV_TEST_BACKUP_IO__:String(process.argv.includes('--backup-io')),__QV_TEST_EMPTY__:String(process.argv.includes('--empty')),__QV_TEST_PROPOSALS__:String(process.argv.includes('--proposals')),__QV_TEST_GENERAL__:String(process.argv.includes('--generalization')),__QV_TEST_NUMERIC__:String(process.argv.includes('--numeric')),__QV_TEST_IMPACT__:String(impact),__QV_TEST_REPORT__:String(report),__QV_TEST_NAMESPACE__:JSON.stringify(name),__QV_TEST_MEDIA_URL__:media?JSON.stringify('/__qa__/'+name+'/synthetic-recording.mp4'):'undefined'},
  build:{outDir,emptyOutDir:true,rollupOptions:{input:resolve(root,'tests/browser/workflowPreview.html')}}});
const destination=resolve(root,'dist/__qa__',name);
await mkdir(destination,{recursive:true});await cp(outDir,destination,{recursive:true});
// StudioBrand uses a document-relative icon. The QA entry lives one directory
// deeper than the production page, so give this test entry the same asset.
await cp(resolve(root,'public/favicon.svg'),resolve(destination,'tests/browser/favicon.svg'));
if(media)await cp(resolve(media),resolve(destination,'synthetic-recording.mp4'));
console.log('Isolated QA: http://127.0.0.1:5187/__qa__/'+name+'/tests/browser/workflowPreview.html');
console.log('Storage namespace: qualivision-test:'+name+':');
