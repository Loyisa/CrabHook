import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { transform } from 'esbuild';

const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
const mainSrc = fs.readFileSync('./src/main.js', 'utf8');
const bridgeSrc = fs.readFileSync('./src/bridge.js', 'utf8');
const styleSrc = fs.readFileSync('./src/style.css', 'utf8');

const distDir = path.resolve('./dist');
fs.mkdirSync(distDir, { recursive: true });

// 1. Readable single-file bundle: dist/CrabHook.js
const readable = mainSrc
  .replace('__BRIDGE_CODE__', () => JSON.stringify(bridgeSrc))
  .replace('${__STYLE_CSS__}', () => styleSrc.trim());
fs.writeFileSync(path.join(distDir, 'CrabHook.js'), readable, 'utf8');

// 2. Minify CSS, in-module bridge, and collapse HTML template whitespace
const [{ code: minCss }, { code: minBridge }] = await Promise.all([
  transform(styleSrc, { loader: 'css', minify: true }),
  transform(bridgeSrc, { loader: 'js', minify: true, target: 'es2020' }),
]);

const mainForMin = mainSrc.replace(
  /(shadow\.innerHTML\s*=\s*`)([\s\S]*?)(`;)/,
  (_, head, html, tail) => head + html.replace(/>\s+</g, '><').replace(/\s*\r?\n\s*/g, '') + tail
);

const { code: minBundleRaw } = await transform(mainForMin, {
  loader: 'js',
  minify: true,
  target: 'es2020',
  define: {
    __STYLE_CSS__: JSON.stringify(minCss.trim()),
    __BRIDGE_CODE__: JSON.stringify(minBridge.trim()),
  },
});

const minBundle = minBundleRaw.trim();
fs.writeFileSync(path.join(distDir, 'CrabHook.min.js'), minBundle + '\n', 'utf8');

// 3. Userscript (Tampermonkey / Violentmonkey / ScriptCat / Safari Userscripts / Via)
const userscriptHeader = `// ==UserScript==
// @name         CrabHook
// @namespace    https://github.com/Loyisa/CrabHook
// @version      ${pkg.version}
// @description  ImGui trainer for Fishing Crab Master
// @homepageURL  https://github.com/Loyisa/CrabHook
// @downloadURL  https://github.com/Loyisa/CrabHook/releases/latest/download/CrabHook.user.js
// @updateURL    https://github.com/Loyisa/CrabHook/releases/latest/download/CrabHook.user.js
// @match        https://cubk.cn/rust/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
`;
fs.writeFileSync(path.join(distDir, 'CrabHook.user.js'), userscriptHeader + '\n' + minBundle + '\n', 'utf8');

// 4. Bookmarklet (gzip + Base64 self-extracting via native DecompressionStream, void() prevents navigation)
const gzB64 = zlib.gzipSync(Buffer.from(minBundle, 'utf8'), { level: 9 }).toString('base64');
const bookmarkletJs = `void(new Response(new Blob([Uint8Array.from(atob('${gzB64}'),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(s=>Function(s)()))`;
const bookmarkletUrl = 'javascript:' + encodeURI(bookmarkletJs);
if (decodeURIComponent(bookmarkletUrl.slice('javascript:'.length)) !== bookmarkletJs) {
  throw new Error('Bookmarklet URL roundtrip decode mismatch');
}
fs.writeFileSync(path.join(distDir, 'CrabHook.bookmarklet.txt'), bookmarkletUrl + '\n', 'utf8');

// Summary
const files = ['CrabHook.js', 'CrabHook.min.js', 'CrabHook.user.js', 'CrabHook.bookmarklet.txt'];
console.log('Build complete:');
for (const name of files) {
  const bytes = fs.statSync(path.join(distDir, name)).size;
  console.log(`  dist/${name.padEnd(26)} ${(bytes / 1024).toFixed(2)} KB (${bytes} B)`);
}
