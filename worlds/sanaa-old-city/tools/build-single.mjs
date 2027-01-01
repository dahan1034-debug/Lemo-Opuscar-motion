// Build one self-contained HTML file: styles inlined, three.js and the whole
// city bundled into a single script. The result runs from file:// with no
// server, no modules and no network.
//
//   node tools/build-single.mjs      (needs npx esbuild, downloaded on demand)
//
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

const bundle = path.join(dist, 'app.js');
execFileSync('npx', ['--yes', 'esbuild',
  path.join(root, 'js/main.js'),
  '--bundle', '--format=iife', '--minify', '--target=es2020',
  '--outfile=' + bundle, '--log-level=warning',
], { cwd: root, stdio: 'inherit' });

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const js = fs.readFileSync(bundle, 'utf8');

// NOTE: function replacers, not strings: the minified bundle is full of `$&`
// and `$1`, which String.replace would expand and corrupt.
const out = html
  .replace(/\s*<link rel="stylesheet" href="styles.css" \/>/, () => '\n<style>\n' + css + '\n</style>')
  .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, () => '')
  .replace('<script type="module" src="js/main.js"></script>',
    () => '<script>\n' + js.replace(/<\/script/g, '<\\/script') + '\n</script>')
  .replace('<title>صنعاء القديمة — عالم ثلاثي الأبعاد</title>',
    () => '<title>صنعاء القديمة — عالم ثلاثي الأبعاد (ملف واحد)</title>')
  .replace('<p class="tiny">',
    () => '<p class="tiny">ملف واحد يعمل بلا إنترنت: نزّله وافتحه في المتصفح. · ');

const outFile = path.join(dist, 'sanaa-old-city.html');
fs.writeFileSync(outFile, out);

const kb = (n) => (n / 1024).toFixed(0) + ' KB';
console.log(`bundle ${kb(js.length)} → ${outFile} (${kb(out.length)})`);
console.log('افتح الملف بالنقر المزدوج، أو انشره كما هو على أي استضافة ثابتة.');
