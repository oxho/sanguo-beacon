import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';

function cleanBuild(label) {
  fs.rmSync('dist', { recursive: true, force: true });
  const run = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit' });
  if (run.status !== 0) {
    console.error(label, 'vite build failed');
    process.exit(run.status ?? 1);
  }
  const file = 'dist/index.html';
  if (!fs.existsSync(file)) {
    console.error(label, 'dist/index.html missing');
    process.exit(1);
  }
  const buf = fs.readFileSync(file);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return { label, bytes: buf.length, sha256 };
}

const first = cleanBuild('build1');
const second = cleanBuild('build2');
console.log(JSON.stringify({ first, second }, null, 2));
if (first.sha256 !== second.sha256 || first.bytes !== second.bytes) {
  console.error('builds differ');
  process.exit(1);
}
console.log('reproducible', first.sha256);
