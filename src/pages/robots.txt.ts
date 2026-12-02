import type { APIRoute } from 'astro';

/**
 * Generated rather than static in public/: the sitemap URL has to follow
 * `site`, which is the Pages URL until the plugins.dataforte.net CNAME exists.
 */
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://dataforte-audio.github.io');
  const body = `User-agent: *
Allow: /

Sitemap: ${new URL('sitemap-index.xml', base).href}
`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
