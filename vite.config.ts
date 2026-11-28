import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { providers } from './src/assistant/providers.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

// PDF extraction stays on-device. Bundle CJK maps, fonts and image decoders;
// neither the document nor a font request is sent to a CDN during selection.
const pdfRoot=dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const pdfAssets=new Map(['cmaps','standard_fonts','wasm'].flatMap(folder=>
  readdirSync(join(pdfRoot,folder),{withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>[
    `pdf-assets/${folder}/${entry.name}`,readFileSync(join(pdfRoot,folder,entry.name)),
  ] as const),
));
pdfAssets.set('pdf-assets/LICENSE-COREJS.txt',readFileSync(join(dirname(createRequire(import.meta.url).resolve('core-js/package.json')),'LICENSE')));
pdfAssets.set('pdf-assets/LICENSE-PDFJS.txt',readFileSync(join(pdfRoot,'LICENSE')));
pdfAssets.set('pdf-assets/LICENSE-FFLATE.txt',readFileSync(join(dirname(createRequire(import.meta.url).resolve('fflate/package.json')),'LICENSE')));

export default defineConfig({
  plugins: [react(),{
    name:'local-pdf-assets',
    generateBundle(){for(const [fileName,source] of pdfAssets)this.emitFile({type:'asset',fileName,source});},
    configureServer(server){server.middlewares.use((req,res,next)=>{
      const name=(req.url??'').split('?')[0].slice(1),bytes=pdfAssets.get(name);if(!bytes){next();return;}
      res.setHeader('Content-Type',name.endsWith('.wasm')?'application/wasm':name.endsWith('.js')?'text/javascript':'application/octet-stream');res.end(bytes);
    });},
  }],
  build: { target: 'chrome90' },
  worker: { format:'es' },
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/.tools/**', '**/android/**', '**/releases/**', '**/artifacts/**'] },
    proxy: Object.fromEntries(Object.entries(providers).map(([id,service])=>[`/${id}`,{
      target:new URL(service.endpoint).origin, changeOrigin:true,
      rewrite:(path:string)=>path.slice(id.length+1),
    }])),
  },
});
