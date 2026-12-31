import { FETCH_TIMEOUT_MS } from '../config/settings.mjs';
import { checkUrlPolicy } from '../security/urlPolicy.mjs';

function htmlToCompactMarkdown(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi, '\n## $2\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, markdown: cleaned };
}

export async function fetchAndExtractPage(rawUrl, policy = {}) {
  const check = checkUrlPolicy(rawUrl, policy);
  if (!check.allowed) {
    throw new Error(`Blocked by URL policy: ${check.reason}`);
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(check.normalizedUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Caryule-Agentic-Browser/0.1' },
    });
    const html = await res.text();
    const { title, markdown } = htmlToCompactMarkdown(html);
    return {
      ok: res.ok,
      status: res.status,
      url: res.url || check.normalizedUrl,
      title,
      markdown: markdown.slice(0, 6000),
      charCount: markdown.length,
      elapsedMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function grepMarkdown(markdown, pattern) {
  const lines = (markdown || '').split(/\r?\n/);
  const lower = (pattern || '').toLowerCase();
  const matches = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line && line.toLowerCase().includes(lower)) {
      matches.push({ line: i + 1, text: line.slice(0, 200) });
    }
  }
  return matches.slice(0, 15);
}
