// Her şeyi tek HTML dosyasına gömer: modeller/*.glb -> ../KAAN*.html      Çalıştır: npm run standalone
import fs from 'node:fs';
import { build } from 'vite';
const root = new URL('../', import.meta.url);
const out = await build({ logLevel: 'warn', build: { write: false, copyPublicDir: false, target: 'esnext', chunkSizeWarningLimit: 5000 } });
const js = out.output.find((f) => f.type === 'chunk').code.replaceAll('</script', '<\\/script');
for (const [name, model] of [['KAAN', 'KAAN'], ['KAAN_kaan1', 'KAAN-1'], ['KAAN_kaan1_ilk', 'KAAN-1_eski_govde'], ['KAAN_prototip', 'KAAN_prototip_2024'], ['KAAN_onceki', 'KAAN_ilk_boya']]) {
  const glb = fs.readFileSync(new URL(`../modeller/${model}.glb`, root)).toString('base64');
  const html = fs.readFileSync(new URL('index.html', root), 'utf8').replace(/<script type="module"[^>]*><\/script>/,
    () => `<script>window.KAAN_GLB="data:model/gltf-binary;base64,${glb}"</script>\n<script type="module">${js}</script>`);
  fs.writeFileSync(new URL(`../${name}.html`, root), html);
  console.log(name + '.html', (html.length / 1e6).toFixed(1), 'MB');
}
