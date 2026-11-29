import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = process.cwd();
export const DIST = path.join(ROOT, 'dist', 'index.html');
export const OUT = path.join(ROOT, 'docs', 'm1');
export const SHOTS = path.join(OUT, 'shots');

export function build() {
  const run = spawnSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status ?? 1);
  if (!fs.existsSync(DIST)) throw new Error('dist/index.html missing');
}

export async function launch() {
  const args = [
    '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--mute-audio',
  ];
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, args });
  } catch (err) {
    console.log('system Chrome unavailable, using Playwright Chromium:', err instanceof Error ? err.message : err);
    return await chromium.launch({ headless: true, args });
  }
}

export async function openGame(browser, { width = 1280, height = 800 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push((err && err.stack) || String(err)));
  await page.goto(pathToFileURL(DIST).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__cw && document.getElementById('btn-start'));
  return { context, page, errors };
}

export function shotPath(name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  return path.join(SHOTS, name);
}
export function fileHash(file) {
  const buf = fs.readFileSync(file);
  return { bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}
export function writeJson(name, data) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2) + '\n');
}
