import type { Release, ReleaseAsset } from './types';

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const PLATFORM_ORDER = ['linux-x86_64', 'linux-arm64', 'macos-arm64', 'macos-intel', 'win64', 'windows-x86_64', 'src'];

export const platformRank = (asset: ReleaseAsset): number => {
  const i = asset.platform ? PLATFORM_ORDER.indexOf(asset.platform.key) : -1;
  return i === -1 ? 99 : i;
};

export interface DownloadGroup {
  key: string;
  label: string;
  assets: ReleaseAsset[];
}

/** Group a release's assets by platform, in the order the site lists them. */
export function groupDownloads(release: Release | null): DownloadGroup[] {
  if (!release) return [];
  const groups = new Map<string, DownloadGroup & { rank: number }>();

  for (const asset of release.assets) {
    const key = asset.platform?.key ?? 'other';
    const label = asset.platform?.label ?? 'Other';
    if (!groups.has(key)) groups.set(key, { key, label, assets: [], rank: platformRank(asset) });
    groups.get(key)!.assets.push(asset);
  }

  return [...groups.values()]
    .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label))
    .map(({ rank, ...group }) => ({
      ...group,
      assets: group.assets.sort((a, b) => a.name.localeCompare(b.name))
    }));
}

/** Source archives are required by the GPL and listed with the binaries. */
export const isSource = (asset: ReleaseAsset): boolean => asset.platform?.key === 'src';

/**
 * What is inside an asset. Derived from the platform and the extension the
 * release workflow produces, so a new format only needs a case here — never a
 * hand-edited download table.
 */
export function downloadLabel(asset: ReleaseAsset): string {
  const key = asset.platform?.key ?? '';
  if (isSource(asset)) return 'Source archive';
  if (key.startsWith('linux')) return 'LV2 · VST3 · CLAP';
  if (key.startsWith('win')) return 'VST3';
  if (key.startsWith('macos')) return asset.format === 'pkg' ? 'AU installer' : 'macOS bundle';
  return asset.format.toUpperCase();
}
