#!/usr/bin/env node
/**
 * Move one — or every — plugin pin in plugins.lock.json to the repository's
 * current main. Run by .github/workflows/update-lock.yml, which opens the
 * result as a pull request: the published site only changes through review.
 *
 *   node scripts/update-lock.mjs --all
 *   node scripts/update-lock.mjs dataforte-audio/unfazed [sha]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const LOCK = join(ROOT, 'plugins.lock.json');
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

const args = process.argv.slice(2);
const all = args.includes('--all');
const [repoArg, shaArg] = args.filter((a) => !a.startsWith('--'));

if (!all && !repoArg) {
  console.error('usage: update-lock.mjs --all | <owner/repo> [sha]');
  process.exit(2);
}

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'dataforte-audio-site',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {})
    }
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${res.statusText}`);
  return res.json();
}

const lock = JSON.parse(readFileSync(LOCK, 'utf8'));
const targets = all ? lock.plugins : lock.plugins.filter((p) => p.repo === repoArg);

if (targets.length === 0) {
  console.error(`no entry in plugins.lock.json for ${repoArg}`);
  process.exit(2);
}

const changes = [];
for (const entry of targets) {
  const sha = shaArg && !all ? shaArg : (await api(`/repos/${entry.repo}/commits/main`)).sha;
  let tag = entry.tag;
  try {
    tag = (await api(`/repos/${entry.repo}/releases/latest`)).tag_name;
  } catch {
    // no release yet: keep the previous tag (usually null)
  }
  if (sha !== entry.sha || tag !== entry.tag) {
    changes.push(`${entry.repo}: ${entry.sha.slice(0, 8)} → ${sha.slice(0, 8)}${tag ? ` (${tag})` : ''}`);
    entry.sha = sha;
    entry.tag = tag;
  }
}

if (changes.length === 0) {
  console.log('plugins.lock.json is already up to date');
  process.exit(0);
}

lock.plugins.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`);
console.log(changes.join('\n'));
