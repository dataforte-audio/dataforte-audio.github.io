import MarkdownIt from 'markdown-it';

/**
 * Fragment body Markdown. `html: false` is deliberate: the contract says a
 * fragment carries no markup, so any HTML in body.md is shown as text rather
 * than injected into the page.
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true
});

export function renderMarkdown(source: string): string {
  return md.render(source);
}
