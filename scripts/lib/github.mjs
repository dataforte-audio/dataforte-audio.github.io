#!/usr/bin/env node
/**
 * Minimal GitHub API client shared by the fetch and lock scripts.
 *
 * Unauthenticated requests are capped at 60/hour, which a full run of
 * thirteen repositories exhausts almost immediately, so fall back to the
 * `gh` CLI's token when the environment has none. Failures are reported to
 * the caller instead of throwing by default: a rate-limited API must degrade
 * to a page with no download table, never break the build.
 */
import { execFileSync } from 'node:child_process';

function resolveToken() {
  const fromEnv = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (fromEnv) return fromEnv;
  try {
    return execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim() || null;
  } catch {
    return null;
  }
}

export const TOKEN = resolveToken();

let warned = false;

/**
 * @param {string} path e.g. "/repos/owner/name/releases?per_page=10"
 * @param {{ required?: boolean }} [options] throw instead of returning null
 * @returns {Promise<any|null>} null when the resource is absent (404) or the
 *   request failed and was tolerated
 */
export async function api(path, { required = false } = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'dataforte-audio-site',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {})
    }
  });

  if (res.status === 404) return null;

  if (!res.ok) {
    const message = `GitHub API ${path}: ${res.status} ${res.statusText}`;
    if (required) throw new Error(message);
    if (!warned) {
      warned = true;
      console.warn(`  ! ${message}${TOKEN ? '' : ' (no token: set GITHUB_TOKEN or run `gh auth login`)'}`);
      console.warn('  ! continuing without release metadata');
    }
    return null;
  }

  return res.json();
}
