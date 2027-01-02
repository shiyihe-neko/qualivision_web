import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
import {copyFile,mkdir} from 'node:fs/promises';
import {buildIdentity} from './build-identity.mjs';
const name=process.argv[2]??'f07-large-20270102';
if(!/^f07-[a-z0-9-]+$/.test(name))throw Error('Use an independent F07 test namespace.');
const out=resolve('dist/__qa__',name),source=resolve('../outputs/non-ai-closeout-20270102/source');
const flags=Object.fromEntries(['CLOSEOUT','INSPECTION','P0_LIVE','F02_CONCURRENT','P0','P0_OVERLAP','BACKUP_IO','PROPOSALS','GENERAL','NUMERIC','IMPACT','REPORT','AI_PROVENANCE','REPORT_CHECKS','DEFINITION_SENTENCES'].map(k=>['__QV_TEST_'+k+'__','false']));
await build({configFile:false,envFile:false,publicDir:false,base:'/__qa__/'+name+'/',plugins:[react()],
 define:{...flags,__QV_TEST_EMPTY__:'true',__QV_TEST_MEDIA_URL__:'undefined',__STUDIO_PAGES__:'false',__QV_TEST_NAMESPACE__:JSON.stringify(name),__QV_BUILD_ID__:JSON.stringify(buildIdentity(process.cwd()))},
 build:{outDir:out,emptyOutDir:true,rollupOptions:{input:[resolve('tests/browser/largeBackup.html'),resolve('tests/browser/workflowPreview.html')]}}});
await mkdir(resolve(out,'tests/browser'),{recursive:true});
await copyFile(resolve(source,'expected.json'),resolve(out,'tests/browser/expected.json'));
await copyFile(resolve(source,'project.json'),resolve(out,'tests/browser/expected-project.json'));
await copyFile(resolve('public/favicon.svg'),resolve(out,'tests/browser/favicon.svg'));
console.log('http://127.0.0.1:5187/__qa__/'+name+'/tests/browser/largeBackup.html');
