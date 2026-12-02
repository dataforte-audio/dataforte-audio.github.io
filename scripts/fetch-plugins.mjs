#!/usr/bin/env node
/**
 * Materialise every plugin's page fragment into vendor/.
 *
 * For each entry in plugins.lock.json:
 *   1. sparse-clone the pinned commit (only `site/` and README/LICENSE);
 *   2. validate `site/plugin.json` against the shared spec;
 *   3. if it is missing or invalid, synthesise a fallback page from the
 *      README and the repository description — never fail the build;
 *   4. read the release metadata the page derives its download table from.
 *
 * Nothing here builds plugin code: fragments ship pre-rendered images.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validateFragment } from '@dataforte/site-spec';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const VENDOR = join(ROOT, 'vendor');
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const CONCURRENCY = 4;

const PLATFORMS = [
  ['linux-x86_64', 'Linux x86_64'],
  ['linux-arm64', 'Linux arm64'],
  ['macos-arm64', 'macOS Apple silicon'],
  ['macos-intel', 'macOS Intel'],
  ['win64', 'Windows x86_64'],
  ['src', 'Source']
];

const git = (args, cwd) =>
  execFileSync('git', ['-c', 'advice.detachedHead=false', ...args], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8'
  });

/** Fetch JSON from the GitHub API, tolerating a missing release (404). */
async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'dataforte-audio-site',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {})
    }
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GitHub API ${path}: ${res.status} ${res.statusText}`);
  }
  const remaining = res.headers.get('x-ratelimit-remaining');
  if (remaining === '0') {
    console.warn(`  ! GitHub API rate limit exhausted (unauthenticated: 60/hour)`);
  }
  return res.json();
}

function parsePlatform(name) {
  for (const [key, label] of PLATFORMS) {
    if (new RegExp(`[-.]${key}\\.`).test(name)) return { key, label };
  }
  return null;
}

function summariseRelease(release) {
  if (!release) return null;
  return {
    tag: release.tag_name,
    url: release.html_url,
    published: release.published_at,
    name: release.name,
    downloads: release.assets.reduce((n, a) => n + (a.download_count ?? 0), 0),
    assets: release.assets.map((asset) => ({
      name: asset.name,
      url: asset.browser_download_url,
      size: asset.size,
      format: asset.name.match(/\.(tar\.xz|tar\.gz|zip|pkg|dmg|deb|7z)$/i)?.[1] ?? 'file',
      platform: parsePlatform(asset.name)
    }))
  };
}

/** Strip the markup a README uses for badges and centred images, and the
 *  leading H1 (the page prints the plugin name itself). */
function readmeToMarkdown(text) {
  return text
    .replace(/<p[^>]*>[\s\S]*?<\/p>/gi, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<a[^>]*>|<\/a>/gi, '')
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/^\s*#\s+.+\n/, '')
    .replace(/^\s*---\s*$/m, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// GitHub topics that describe the build or the plugin format rather than the
// effect, plus the ones that apply to every plugin in the organisation.
const BORING_TOPICS = new Set([
  'audio-effect', 'audio-plugin', 'audio-unit', 'au', 'au-plugin', 'clap',
  'clap-plugin', 'dpf', 'dsp', 'faust', 'jack', 'lv2', 'lv2-plugin', 'vst3',
  'vst3-plugin', 'vst', 'guitar', 'guitar-pedal', 'guitar-effects',
  'music-production', 'audio', 'plugin', 'cpp', 'c-plus-plus', 'distrho',
  'emulation', 'linux', 'macos', 'windows', 'ggml', 'cmake', 'makefile'
]);

const usefulTopics = (topics) =>
  (topics ?? [])
    .filter((t) => !BORING_TOPICS.has(t))
    .map((t) => t.replace(/-/g, ' '))
    .filter((t) => t.length <= 24)
    .slice(0, 12);


function titleFromReadme(markdown, repoName) {
  const h1 = markdown.match(/^#\s+(.+)$/m);
  if (h1) return h1[1].trim();
  return repoName
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function firstParagraph(markdown) {
  const body = markdown.replace(/^#\s+.+$/m, '');
  const para = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('```') && !p.startsWith('|'));
  if (!para) return null;
  const flat = para.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ');
  return flat.length > 160 ? `${flat.slice(0, 157).trimEnd()}…` : flat;
}

/** A deterministic placeholder so fallback pages still look like pages. */
async function placeholderHero(name, id) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1b1f24"/>
      <stop offset="1" stop-color="#33291c"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <rect x="24" y="24" width="1152" height="582" fill="none" stroke="#d8a24a" stroke-opacity="0.35" stroke-width="2"/>
  <text x="600" y="330" text-anchor="middle" font-family="Helvetica,Arial,sans-serif"
        font-size="132" font-weight="700" fill="#e8e2d6" fill-opacity="0.92">${initials}</text>
  <text x="600" y="410" text-anchor="middle" font-family="Helvetica,Arial,sans-serif"
        font-size="30" fill="#d8a24a" fill-opacity="0.85" letter-spacing="6">${id.toUpperCase()}</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function cloneAt(repo, sha, dir) {
  const url = `https://github.com/${repo}.git`;
  mkdirSync(dir, { recursive: true });
  git(['clone', '--depth', '1', '--sparse', '--quiet', url, dir]);
  // cone mode keeps root files (README, LICENSE) and the sparse dir
  git(['sparse-checkout', 'set', 'site'], dir);
  const head = git(['rev-parse', 'HEAD'], dir).trim();
  if (sha && head !== sha) {
    git(['fetch', '--depth', '1', '--quiet', 'origin', sha], dir);
    git(['checkout', '--quiet', 'FETCH_HEAD'], dir);
    return git(['rev-parse', 'HEAD'], dir).trim();
  }
  return head;
}

async function prepare(entry) {
  const dir = join(VENDOR, entry.id);
  const siteDir = join(dir, 'site');
  const notes = [];

  let sha = entry.sha;
  try {
    sha = await cloneAt(entry.repo, entry.sha, dir);
  } catch (err) {
    throw new Error(`clone ${entry.repo} failed: ${(err.stderr || err.message || '').trim()}`);
  }
  if (entry.sha && sha !== entry.sha) {
    notes.push(`lockfile pins ${entry.sha.slice(0, 8)} but checked out ${sha.slice(0, 8)}`);
  }

  const info = await api(`/repos/${entry.repo}`);
  const release = summariseRelease((await api(`/repos/${entry.repo}/releases?per_page=10`))?.find((r) => !r.draft) ?? null);

  writeFileSync(join(dir, 'release.json'), `${JSON.stringify(release, null, 2)}\n`);

  let meta = { id: entry.id, repo: entry.repo, sha, tag: release?.tag ?? entry.tag, generated: false, errors: [] };

  if (existsSync(siteDir)) {
    const result = validateFragment(siteDir);
    if (result.ok) {
      for (const w of result.warnings) notes.push(`site: ${w}`);
      if (!existsSync(join(siteDir, 'body.md'))) {
        writeFileSync(join(siteDir, 'body.md'), fallbackBody(dir));
      }
    } else {
      meta.generated = true;
      meta.errors = result.errors;
      await synthesise(entry, dir, siteDir, info, meta.errors);
      notes.push(`site/ invalid — used the README fallback`);
    }
  } else {
    meta.generated = true;
    await synthesise(entry, dir, siteDir, info, []);
    notes.push('no site/ fragment — used the README fallback');
  }

  meta.notes = notes;
  writeFileSync(join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}

function fallbackBody(dir) {
  const readme = join(dir, 'README.md');
  if (!existsSync(readme)) return '';
  return readmeToMarkdown(readFileSync(readme, 'utf8'));
}

async function synthesise(entry, dir, siteDir, info, errors) {
  mkdirSync(join(siteDir, 'images'), { recursive: true });
  const readmePath = join(dir, 'README.md');
  const raw = existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : '';
  const body = readmeToMarkdown(raw);
  const name = titleFromReadme(body, entry.repo.split('/')[1]);
  const tagline = info?.description?.replace(/\s+/g, ' ').slice(0, 160) ?? `${name}, from ${entry.repo}`;

  writeFileSync(join(siteDir, 'body.md'), body || `_No description yet._\n`);
  writeFileSync(
    join(siteDir, 'plugin.json'),
    `${JSON.stringify(
      {
        schema_version: 1,
        id: entry.id,
        name,
        tagline,
        status: 'stable',
        categories: [],
        tags: usefulTopics(info?.topics),
        features: [],
        hero: 'images/hero.png',
        hero_alt: name,
        gallery: [],
        demos: [],
        attribution: [],
        links: {}
      },
      null,
      2
    )}\n`
  );
  writeFileSync(join(siteDir, 'images', 'hero.png'), await placeholderHero(name, entry.id));
  if (errors.length) {
    writeFileSync(join(siteDir, 'FALLBACK-REASON.txt'), `${errors.join('\n')}\n`);
  }
}

async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { ok: true, value: await fn(items[i]) };
      } catch (err) {
        results[i] = { ok: false, error: err, item: items[i] };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

const lock = JSON.parse(readFileSync(join(ROOT, 'plugins.lock.json'), 'utf8'));
rmSync(VENDOR, { recursive: true, force: true });
mkdirSync(VENDOR, { recursive: true });

console.log(`fetching ${lock.plugins.length} plugin repos…`);
const results = await pool(lock.plugins, CONCURRENCY, prepare);

const summary = [];
let failed = 0;
for (const [i, r] of results.entries()) {
  const entry = lock.plugins[i];
  if (!r.ok) {
    failed++;
    console.error(`✗ ${entry.id}: ${r.error.message}`);
    continue;
  }
  const m = r.value;
  summary.push({ id: m.id, repo: m.repo, sha: m.sha, generated: m.generated, notes: m.notes });
  const mark = m.generated ? '~' : '✓';
  console.log(`${mark} ${entry.id}${m.generated ? ' (fallback)' : ''}`);
  for (const note of m.notes) console.log(`    ${note}`);
}

writeFileSync(join(VENDOR, 'index.json'), `${JSON.stringify({ generated: new Date().toISOString(), plugins: summary }, null, 2)}\n`);

const fallbacks = summary.filter((p) => p.generated);
if (fallbacks.length) {
  console.log(`\n${fallbacks.length} plugin(s) using the README fallback: ${fallbacks.map((p) => p.id).join(', ')}`);
  console.log('Write site/plugin.json in those repos to replace the generated page.');
}
if (failed) {
  console.error(`\n${failed} plugin(s) could not be fetched.`);
  process.exit(1);
}
