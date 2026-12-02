import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PluginEntry, PluginMeta, Preset, Release } from './types';
import { categoryOrder } from '@dataforte/site-spec';

// Route modules are bundled into dist/.prerender, so resolve vendor/ from the
// project root the build runs in rather than from import.meta.url.
const VENDOR = join(process.cwd(), 'vendor');

const readJson = <T>(path: string): T | null =>
  existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;

const readText = (path: string): string => (existsSync(path) ? readFileSync(path, 'utf8') : '');

let cache: PluginEntry[] | null = null;

/**
 * Every plugin pinned in plugins.lock.json, read from the fragments that
 * scripts/fetch-plugins.mjs materialised into vendor/. Sorted by category,
 * then name, so the site's order is stable and editorial rather than
 * accidental.
 */
export function getPlugins(): PluginEntry[] {
  if (cache) return cache;

  const index = readJson<{ plugins: Array<{ id: string }> }>(join(VENDOR, 'index.json'));
  if (!index) {
    throw new Error('vendor/index.json is missing — run `npm run fetch` first');
  }

  cache = index.plugins.flatMap(({ id }) => {
    const dir = join(VENDOR, id);
    const data = readJson<PluginEntry['data']>(join(dir, 'site', 'plugin.json'));
    const meta = readJson<PluginMeta>(join(dir, 'meta.json'));
    if (!data || !meta) return [];

    const presets = data.presets_file
      ? (readJson<Preset[]>(join(dir, 'site', data.presets_file)) ?? [])
      : [];

    return [
      {
        data,
        meta,
        body: readText(join(dir, 'site', 'body.md')),
        presets,
        release: readJson<Release>(join(dir, 'release.json')),
        dir: id
      }
    ];
  });

  cache.sort((a, b) => {
    const ca = Math.min(...a.data.categories.map((c) => categoryOrder[c] ?? 99), 99);
    const cb = Math.min(...b.data.categories.map((c) => categoryOrder[c] ?? 99), 99);
    return ca - cb || a.data.name.localeCompare(b.data.name);
  });

  return cache;
}

export function getPlugin(id: string): PluginEntry | undefined {
  return getPlugins().find((p) => p.data.id === id);
}

/** Every category that at least one plugin declares, in taxonomy order. */
export function usedCategories(plugins: PluginEntry[]) {
  const seen = new Set<string>();
  for (const p of plugins) for (const c of p.data.categories) seen.add(c);
  return [...seen].sort((a, b) => (categoryOrder[a] ?? 99) - (categoryOrder[b] ?? 99));
}

export const repoUrl = (repo: string) => `https://github.com/${repo}`;
