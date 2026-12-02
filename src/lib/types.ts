/**
 * A mirror of the fragment shape. `@dataforte/site-spec` is the authority;
 * this file only gives the site's own code types to work with.
 */

export type Status = 'stable' | 'beta' | 'experimental' | 'archived';

export interface PluginData {
  $schema?: string;
  schema_version: 1;
  id: string;
  name: string;
  tagline: string;
  status: Status;
  categories: string[];
  tags: string[];
  features: string[];
  based_on?: { circuit?: string; year?: number; maker?: string; note?: string };
  hero: string;
  hero_alt?: string;
  gallery: Array<{ image: string; caption?: string }>;
  demos: Array<{ file: string; title: string; preset?: string }>;
  presets_file?: string;
  attribution: Array<{ name: string; license: string; url?: string }>;
  links: { docs?: string; issues?: string; homepage?: string };
}

export interface Preset {
  name: string;
  values: Record<string, number>;
  source?: string;
  artist?: string;
  song?: string;
  image?: string;
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
  format: string;
  platform: { key: string; label: string } | null;
}

export interface Release {
  tag: string;
  url: string;
  published: string;
  name: string;
  downloads: number;
  assets: ReleaseAsset[];
}

export interface PluginMeta {
  id: string;
  repo: string;
  sha: string;
  tag: string | null;
  generated: boolean;
  errors: string[];
  notes: string[];
}

export interface PluginEntry {
  data: PluginData;
  meta: PluginMeta;
  body: string;
  presets: Preset[];
  release: Release | null;
  /** Local directory name under vendor/, used to resolve images. */
  dir: string;
}
