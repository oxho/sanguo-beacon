import fs from 'node:fs';

const file = process.argv[2] || 'dist/index.html';
const html = fs.readFileSync(file, 'utf8');
const doctypeAt = html.toLowerCase().indexOf('<!doctype');
const commentAt = html.indexOf('<!--');
const header = doctypeAt >= 0 ? html.slice(0, doctypeAt) : html.slice(0, 800);

const required = [
  'SPDX-License-Identifier: MIT',
  'Copyright (c) 2026 kevintngo',
  'Copyright (c) 2026 oxho',
  'three.js r170',
];

let ok = true;
if (commentAt < 0 || doctypeAt < 0 || commentAt > doctypeAt) {
  console.error('header comment must sit above <!doctype html>');
  ok = false;
}
for (const line of required) {
  if (!header.includes(line)) {
    console.error('missing from HTML header:', line);
    ok = false;
  }
}
if (/<script\b[^>]*\bsrc\s*=/i.test(html)) {
  console.error('external script src is not allowed in the single HTML');
  ok = false;
}
if (/<link\b[^>]*\bhref\s*=\s*["']https?:/i.test(html)) {
  console.error('external stylesheet link is not allowed in the single HTML');
  ok = false;
}

if (!ok) process.exit(1);
const bytes = fs.statSync(file).size;
console.log(`notice ok ${file} ${bytes} bytes`);
