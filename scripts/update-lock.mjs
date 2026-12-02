#!/usr/bin/env node
/**
 * Maintain plugins.lock.json — the pins the site builds from.
 *
 *   node scripts/update-lock.mjs --all
 *   node scripts/update-lock.mjs dataforte-audio/unfazed [sha]
 *   node scripts/update-lock.mjs --add dataforte-audio/ferric [id]
 *
 * `update-lock.yml` runs `--all` on a schedule and opens the result as a pull
 * request, so the published site only changes through review.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { api } from './lib/github.mjs';

const ROOT = join(import.meta.dirname, '..');
const LOCK = join(ROOT, 'plugins.lock.json');

const argv = process.argv.slice(2);
let addRepo = null;
const positional = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--add') addRepo = argv[++i] ?? null;
  else if (!argv[i].startsWith('--')) positional.push(argv[i]);
}
const all = argv.includes('--all');

if (!all && !addRepo && positional.length === 0) {
  console.error('usage: update-lock.mjs --all | <owner/repo> [sha] | --add <owner/repo> [id]');
  process.exit(2);
}

const lock = JSON.parse(readFileSync(LOCK, 'utf8'));

const latestTag = async (repo) => {
  try {
    return (await api(`/repos/${repo}/releases/latest`)).tag_name;
  } catch {
    return null; // no release yet
  }
};

const headSha = async (repo) => (await api(`/repos/${repo}/commits/main`, { required: true })).sha;

const write = () => {
  lock.plugins.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`);
};

/* ---- add a plugin that has never been pinned ---- */
if (addRepo) {
  const existing = lock.plugins.find((p) => p.repo === addRepo);
  if (existing) {
    console.error(`${addRepo} is already pinned as ${existing.id}`);
    process.exit(2);
  }

  const id = positional[0] ?? addRepo.split('/')[1].replace(/-/g, '');
  if (lock.plugins.some((p) => p.id === id)) {
    console.error(`id ${id} is already used by another plugin; pass one explicitly:`);
    console.error(`  node scripts/update-lock.mjs --add ${addRepo} <lv2-bundle-id>`);
    process.exit(2);
  }

  const sha = await headSha(addRepo);
  lock.plugins.push({ id, repo: addRepo, sha, tag: await latestTag(addRepo) });
  write();
  console.log(`added ${id} (${addRepo}) at ${sha.slice(0, 8)}`);
  process.exit(0);
}

/* ---- move existing pins ---- */
const targets = all ? lock.plugins : lock.plugins.filter((p) => p.repo === positional[0]);
if (targets.length === 0) {
  console.error(`no entry in plugins.lock.json for ${positional[0]}`);
  process.exit(2);
}

const changes = [];
for (const entry of targets) {
  const sha = positional[1] && !all ? positional[1] : await headSha(entry.repo);
  const tag = await latestTag(entry.repo);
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

write();
console.log(changes.join('\n'));
