import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, '..');

function readText(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

/** Same transform as tools/build.py: three's ESM build becomes a classic THREE global. */
export function threeClassic(root = projectRoot): string {
  const src = readText(path.join(root, 'vendor', 'three.module.min.js'));
  const i = src.lastIndexOf('export{');
  const j = src.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error('three.js export block not found');
  const body = src.slice(0, i);
  const names = src.slice(i + 7, j);
  const pairs: string[] = [];
  for (const item of names.split(',')) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.includes(' as ')) {
      const [local, pub] = trimmed.split(' as ');
      if (local === undefined || pub === undefined) throw new Error('bad three.js export: ' + trimmed);
      pairs.push(`${pub.trim()}:${local.trim()}`);
    } else {
      pairs.push(`${trimmed}:${trimmed}`);
    }
  }
  const out = `var THREE=(function(){${body}\nreturn {${pairs.join(',')}};})();`;
  if (out.includes('</script')) throw new Error('three.js bundle contains </script');
  return out;
}

/** src/*.js in filename order, one strict-mode function, shared lexical scope. */
export function gameSource(root = projectRoot): string {
  const dir = path.join(root, 'src');
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.js'))
    .sort();
  const parts = files.map((name) => readText(path.join(dir, name)));
  const code = `(function(){\n'use strict';\n${parts.join('\n')}\n})();`;
  if (code.includes('</script')) throw new Error('game source contains </script');
  return code;
}

export function assembleHtml(root = projectRoot): string {
  const shell = readText(path.join(root, 'src', 'shell.html'));
  if (!shell.includes('/*__THREE__*/') || !shell.includes('/*__GAME__*/')) {
    throw new Error('src/shell.html is missing /*__THREE__*/ or /*__GAME__*/');
  }
  // Function replacers: String.replace would treat $& / $$ in three.js as patterns.
  return shell.replace('/*__THREE__*/', () => threeClassic(root)).replace('/*__GAME__*/', () => gameSource(root));
}
