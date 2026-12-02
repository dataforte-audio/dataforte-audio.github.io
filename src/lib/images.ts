import type { ImageMetadata } from 'astro';

/**
 * Fragments ship their images inside their own `site/` directory. Vite
 * resolves them at build time so Astro's image service (sharp) can produce
 * the responsive derivatives; nothing is fetched from a plugin's web host.
 */
const modules = import.meta.glob<ImageMetadata>('/vendor/*/site/images/**/*.{png,webp,jpg,jpeg,avif}', {
  eager: true,
  import: 'default'
});

const audio = import.meta.glob<string>('/vendor/*/site/audio/*.{ogg,opus,mp3,flac,wav}', {
  eager: true,
  query: '?url',
  import: 'default'
});

const cache = new Map<string, ImageMetadata | null>();

export function fragmentImage(dir: string, relativePath: string): ImageMetadata | null {
  const key = `/vendor/${dir}/site/${relativePath}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const image = modules[key] ?? null;
  cache.set(key, image);
  if (!image) {
    console.warn(`[site] image not found for ${dir}: ${relativePath}`);
  }
  return image;
}

/** Resolve a demo file inside a fragment to a built asset URL. */
export function fragmentAudio(dir: string, relativePath: string): string | null {
  return audio[`/vendor/${dir}/site/${relativePath}`] ?? null;
}
