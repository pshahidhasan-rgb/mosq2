/**
 * Key-less Web Search Helper for NoorPath AI Scanner & Islamic Research Assistant.
 * Combines Wikipedia Search API -> DuckDuckGo Instant Answer -> DuckDuckGo HTML Lite
 * with short timeouts and a 30-minute LRU cache. Never throws.
 */

'use strict';

const CACHE_MAX = 200;
const CACHE_TTL_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 4500;
const UA = 'NoorPath/1.3 (Islamic Study & Halal Research)';

function stripTags(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = TIMEOUT_MS) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, { ...options, signal: controller ? controller.signal : undefined });
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

class WebSearchService {
  constructor() {
    this.cache = new Map(); // key -> { ts, results }
  }

  _getCached(key) {
    const hit = this.cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.ts > CACHE_TTL_MS) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, hit);
    return hit.results;
  }

  _setCached(key, results) {
    this.cache.set(key, { ts: Date.now(), results });
    while (this.cache.size > CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
  }

  async searchWeb(query, limit = 4) {
    const cleanQ = String(query || '').trim().slice(0, 180);
    if (cleanQ.length < 2) return [];
    const safeLimit = Math.min(6, Math.max(1, Number(limit) || 4));
    const cacheKey = `${safeLimit}:${cleanQ.toLowerCase()}`;
    const cached = this._getCached(cacheKey);
    if (cached) return cached;

    const results = [];
    const seen = new Set();
    const pushItem = (title, snippet, url = '') => {
      const t = stripTags(title).slice(0, 140);
      const s = stripTags(snippet).slice(0, 320);
      if (!t || !s) return;
      const dedup = t.toLowerCase();
      if (seen.has(dedup)) return;
      seen.add(dedup);
      results.push({ title: t, snippet: s, url: String(url || '').trim() });
    };

    try {
      const [wikiRes, ddgRes] = await Promise.all([
        fetchWithTimeout(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&format=json&srlimit=${safeLimit}`,
          { headers: { 'User-Agent': UA } }
        ),
        fetchWithTimeout(
          `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQ)}&format=json&no_html=1&skip_disambig=1`,
          { headers: { 'User-Agent': UA } }
        )
      ]);

      if (ddgRes && ddgRes.ok) {
        const j = await ddgRes.json().catch(() => null);
        if (j && j.AbstractText) {
          pushItem(j.Heading || cleanQ, j.AbstractText, j.AbstractURL || '');
        }
        if (j && Array.isArray(j.RelatedTopics)) {
          for (const rt of j.RelatedTopics) {
            if (results.length >= safeLimit) break;
            if (rt && rt.Text) {
              pushItem(rt.Text.split(' - ')[0], rt.Text, rt.FirstURL || '');
            }
          }
        }
      }

      if (wikiRes && wikiRes.ok && results.length < safeLimit) {
        const j = await wikiRes.json().catch(() => null);
        const list = j?.query?.search;
        if (Array.isArray(list)) {
          for (const item of list) {
            if (results.length >= safeLimit) break;
            const url = item.title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replace(/ /g, '_'))}` : '';
            pushItem(item.title, item.snippet, url);
          }
        }
      }

      // HTML Lite fallback if structured APIs returned nothing
      if (results.length === 0) {
        const htmlRes = await fetchWithTimeout(
          `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQ)}`,
          { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NoorPath/1.3)' } }
        );
        if (htmlRes && htmlRes.ok) {
          const html = await htmlRes.text().catch(() => '');
          const linkMatches = Array.from(html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi));
          const snipMatches = Array.from(html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi));
          for (let i = 0; i < Math.min(linkMatches.length, safeLimit); i++) {
            const url = linkMatches[i][1] || '';
            const title = linkMatches[i][2] || '';
            const snippet = (snipMatches[i] && snipMatches[i][1]) || title;
            pushItem(title, snippet, url);
          }
        }
      }
    } catch (_) {
      // Never throw from web search helper
    }

    if (results.length > 0) {
      this._setCached(cacheKey, results);
    }
    return results;
  }
}

module.exports = { WebSearchService };
