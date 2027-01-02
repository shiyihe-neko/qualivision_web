import {build,loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {buildIdentity} from './build-identity.mjs';
import {studioServices} from './studio-services.mjs';

// Publish only the standalone studio and generated example recordings.
// The original app, archived builds, user libraries and development files stay local.
const outDir='dist-pages';
const serviceEnv={...loadEnv('production',process.cwd(),'VITE_GOOGLE_'),...Object.fromEntries(Object.entries(process.env).filter(([k])=>k.startsWith('VITE_GOOGLE_')))};
await build({
  configFile:false,envFile:false,publicDir:false,base:'./',
  define:{__STUDIO_PAGES__:'true',__QV_BUILD_ID__:JSON.stringify(buildIdentity(process.cwd())),
    ...studioServices(serviceEnv)},
  plugins:[{name:'studio-entry',enforce:'pre',load(id){
    if(id===resolve('index.tsx'))return `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import PrototypeApp from './prototype/PrototypeApp';
      createRoot(document.getElementById('root')).render(<React.StrictMode><PrototypeApp/></React.StrictMode>);
    `;
  }},react()],
  build:{outDir,emptyOutDir:true,sourcemap:false}
});
await mkdir(outDir+'/samples/color',{recursive:true});
const fixtures=JSON.parse(await readFile('prototype/paletteFixtures.json','utf8'));
for(const path of ['favicon.svg','samples/room.mp4','samples/screen.mp4',...fixtures.map(f=>'samples/color/'+f.key+'.mp4')]){
  await copyFile('public/'+path,outDir+'/'+path);
}
const html=await readFile(outDir+'/index.html','utf8');
await writeFile(outDir+'/index.html',html.replace('href="/favicon.svg','href="./favicon.svg'));
