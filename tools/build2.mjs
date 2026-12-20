// Builds dist/modules/: the separate files that are uploaded to Cloudflare, plus assets.js for local testing
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const out = 'dist/modules'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const files = {};
const cssStrip = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
for (const f of fs.readdirSync('public')) {
  if (f.endsWith('.png')) continue;
  let body = fs.readFileSync(path.join('public', f), 'utf8');
  if (f.endsWith('.css')) body = cssStrip(body);
  files['public/' + f] = body;
}
for (const f of ['worker.js', 'webpush.js', 'png.js', 'assistant.js']) files['src/' + f] = fs.readFileSync('src/' + f, 'utf8');
files['public/logic.js'] = fs.readFileSync('src/logic.js', 'utf8');
files['src/logic.js'] = files['public/logic.js'];
for (const [k, v] of Object.entries(files)) {
  if (v.includes('*/') || v.includes('\nEND*/')) throw new Error('comment end found in ' + k);
}
// local copies for testing
const assets = {};
for (const [k, v] of Object.entries(files)) if (k.startsWith('public/')) assets['/' + k.slice(7)] = { type: types[path.extname(k)], body: v };
for (const f of ['worker.js', 'webpush.js', 'png.js', 'logic.js', 'assistant.js']) fs.writeFileSync(path.join(out, f), files['src/' + f]);
fs.writeFileSync(path.join(out, 'assets.js'), 'export const ASSETS = ' + JSON.stringify(assets) + ';\n');
const manifest = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, crypto.createHash('sha256').update(v, 'utf8').digest('hex')]));
fs.writeFileSync('dist/files.json', JSON.stringify(files));
fs.writeFileSync('dist/shas.json', JSON.stringify(manifest, null, 1));
console.log(Object.entries(files).map(([k, v]) => k + ' ' + v.length).join('\n'));
