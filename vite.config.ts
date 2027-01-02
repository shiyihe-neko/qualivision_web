
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import {historyHandler} from './server/googleHistory.mjs'
import {buildIdentity} from './scripts/build-identity.mjs'

// Standard configuration for web deployment
export default defineConfig({
  define:{__QV_BUILD_ID__:JSON.stringify(buildIdentity(__dirname))},
  plugins: [react(),{
    name:'local-google-history',
    configureServer(server){
      server.middlewares.use('/api/google-revision',(req,res)=>{
        const host=req.headers.host;
        if(!host||!['localhost','127.0.0.1','[::1]'].some(v=>host===v||host.startsWith(v+':'))){res.writeHead(403);res.end();return}
        void historyHandler({origins:['http://'+host,'https://'+host]})(req,res);
      });
    },
  }],
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'lucide-react', 'alasql', 'vega-embed', 'html2canvas', 'docx', 'jszip', 'mediabunny'] },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname,'index.html'),
        'v0.5.1': resolve(__dirname,'v0.5.1/index.html'),
      },
    },
  },
  base: '/',
})
