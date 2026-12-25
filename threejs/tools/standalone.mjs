// Her şeyi tek HTML dosyasına gömer -> ../KAAN.html      Çalıştır: npm run standalone
import fs from 'node:fs';
import { build } from 'vite';
const root = new URL('../', import.meta.url);
const out = await build({ logLevel: 'warn', build: { write: false, copyPublicDir: false, target: 'esnext', chunkSizeWarningLimit: 5000 } });
const js = out.output.find((f) => f.type === 'chunk').code.replaceAll('</script', '<\\/script');
const glb = fs.readFileSync(new URL('public/kaan.glb', root)).toString('base64');
const html = fs.readFileSync(new URL('index.html', root), 'utf8').replace(/<script type="module"[^>]*><\/script>/,
  () => `<script>window.KAAN_GLB="data:model/gltf-binary;base64,${glb}"</script>\n<script type="module">${js}</script>`);
fs.writeFileSync(new URL('../KAAN.html', root), html);
console.log('KAAN.html', (html.length / 1e6).toFixed(1), 'MB');
