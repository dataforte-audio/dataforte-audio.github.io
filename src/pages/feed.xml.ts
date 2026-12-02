import type { APIRoute } from 'astro';
import { getPlugins, repoUrl } from '../lib/plugins';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Release feed. Dates come from GitHub Releases, so an item appears when a
 * plugin is actually published — not when its page is edited.
 */
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://plugins.dataforte.net');
  const plugins = getPlugins().filter((p) => p.release);

  const items = plugins
    .sort((a, b) => Date.parse(b.release!.published) - Date.parse(a.release!.published))
    .map((p) => {
      const url = new URL(`/plugins/${p.data.id}/`, base).href;
      return `    <item>
      <title>${escape(`${p.data.name} ${p.release!.tag}`)}</title>
      <link>${url}</link>
      <guid isPermaLink="false">${escape(`${p.meta.repo}@${p.release!.tag}`)}</guid>
      <pubDate>${new Date(p.release!.published).toUTCString()}</pubDate>
      <description>${escape(p.data.tagline)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Dataforte Audio releases</title>
    <link>${base.href}</link>
    <description>New releases of Dataforte Audio plugins.</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;

  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
};
