#!/usr/bin/env node
/**
 * Preview one plugin fragment against the real site layout, without waiting
 * for a lockfile bump:
 *
 *   npm run dev:fragment -- ../unfazed/site
 *
 * Copies the fragment into vendor/<id>/, fills in what the build expects, and
 * starts the dev server. Run `npm run fetch` first if you want the other
 * plugins listed alongside it.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { validateFragment } from '@dataforte/site-spec';

const ROOT = resolve(import.meta.dirname, '..');
const VENDOR = join(ROOT, 'vendor');

const target = process.argv[2];
if (!target) {
  console.error('usage: npm run dev:fragment -- <path to a plugin repo, or to its site/ directory>');
  process.exit(2);
}

let siteDir = resolve(target);
if (basename(siteDir) !== 'site') siteDir = join(siteDir, 'site');
if (!existsSync(join(siteDir, 'plugin.json'))) {
  console.error(`${siteDir}/plugin.json does not exist`);
  process.exit(2);
}

const result = validateFragment(siteDir);
for (const w of result.warnings) console.warn(`warning: ${w}`);
if (!result.ok) {
  for (const e of result.errors) console.error(`error: ${e}`);
  console.error('fragment is invalid; the site would fall back to the README');
  process.exit(1);
}

const id = result.data.id;
const dest = join(VENDOR, id);
mkdirSync(VENDOR, { recursive: true });
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
cpSync(siteDir, join(dest, 'site'), { recursive: true });

// A fragment preview always knows its repository: the parent directory name.
const repoGuess = `dataforte-audio/${basename(resolve(siteDir, '..'))}`;
writeFileSync(
  join(dest, 'meta.json'),
  `${JSON.stringify({ id, repo: repoGuess, sha: 'preview', tag: null, generated: false, errors: [], notes: ['fragment preview'] }, null, 2)}\n`
);
if (!existsSync(join(dest, 'release.json'))) writeFileSync(join(dest, 'release.json'), 'null\n');
if (!existsSync(join(dest, 'README.md'))) writeFileSync(join(dest, 'README.md'), '');

const indexPath = join(VENDOR, 'index.json');
const index = existsSync(indexPath)
  ? JSON.parse(readFileSync(indexPath, 'utf8'))
  : { generated: new Date().toISOString(), plugins: [] };
if (!index.plugins.some((p) => p.id === id)) {
  index.plugins.push({ id, repo: repoGuess, sha: 'preview', generated: false, notes: ['fragment preview'] });
  writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
}

console.log(`previewing ${id} from ${siteDir}`);
execFileSync('npx', ['astro', 'dev'], { cwd: ROOT, stdio: 'inherit' });
