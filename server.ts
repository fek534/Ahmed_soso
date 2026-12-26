import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface YouTubeSearchResult {
  id: string;
  title: string;
  channel: string;
  durationText: string;
  durationSec: number;
  thumbnail: string;
}

const searchCache = new Map<string, { ts: number; results: YouTubeSearchResult[] }>();
const CACHE_TTL_MS = 90_000;
const MAX_CACHE_ENTRIES = 80;

function parseDurationToSec(text: string): number {
  const clean = String(text || '').trim();
  if (!clean || !/^\d+(?::\d{1,2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function extractVideosFromYtInitialData(html: string, limit = 8): YouTubeSearchResult[] {
  const marker = 'var ytInitialData = ';
  const idx = html.indexOf(marker);
  if (idx === -1) return [];
  const end = html.indexOf(';</script>', idx);
  if (end === -1) return [];

  let data: unknown;
  try {
    data = JSON.parse(html.slice(idx + marker.length, end));
  } catch {
    return [];
  }

  const root = data as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: Array<{
                  videoRenderer?: {
                    videoId?: string;
                    title?: { runs?: Array<{ text?: string }>; simpleText?: string };
                    ownerText?: { runs?: Array<{ text?: string }> };
                    lengthText?: { simpleText?: string };
                    thumbnail?: { thumbnails?: Array<{ url?: string }> };
                  };
                }>;
              };
            }>;
          };
        };
      };
    };
  };

  const sections =
    root?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const contents = sec?.itemSectionRenderer?.contents || [];
    for (const item of contents) {
      const v = item?.videoRenderer;
      const rawId = String(v?.videoId || '');
      if (!/^[A-Za-z0-9_-]{11}$/.test(rawId) || seen.has(rawId)) continue;
      seen.add(rawId);

      const title = (
        v?.title?.runs?.map((r) => String(r?.text || '')).join('') ||
        String(v?.title?.simpleText || '')
      )
        .trim()
        .slice(0, 120);
      if (!title) continue;

      const channel = (v?.ownerText?.runs?.map((r) => String(r?.text || '')).join('') || '')
        .trim()
        .slice(0, 80);
      const durationText = String(v?.lengthText?.simpleText || '').trim().slice(0, 24);
      const durationSec = parseDurationToSec(durationText);
      const rawThumb = String(v?.thumbnail?.thumbnails?.[0]?.url || '');
      const thumbnail = rawThumb.startsWith('https://')
        ? rawThumb
        : `https://i.ytimg.com/vi/${rawId}/mqdefault.jpg`;

      results.push({
        id: rawId,
        title,
        channel,
        durationText,
        durationSec,
        thumbnail,
      });

      if (results.length >= limit) return results;
    }
  }

  return results;
}

function getCache(key: string): YouTubeSearchResult[] | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    searchCache.delete(key);
    return null;
  }
  return hit.results;
}

function setCache(key: string, results: YouTubeSearchResult[]): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = searchCache.keys().next().value;
    if (firstKey !== undefined) searchCache.delete(firstKey);
  }
  searchCache.set(key, { ts: Date.now(), results });
}

const FALLBACK_INVIDIOUS_BASES = [
  'https://invidious.fdn.fr',
  'https://inv.nadeko.net',
  'https://iv.datura.network',
];

const FALLBACK_PIPED_BASES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
];

function formatDurationSec(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function searchViaFallbackApis(query: string): Promise<YouTubeSearchResult[]> {
  for (const base of FALLBACK_INVIDIOUS_BASES) {
    try {
      const resp = await fetch(
        `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
        { signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' } }
      );
      if (!resp.ok) continue;
      const items = await resp.json();
      if (!Array.isArray(items)) continue;
      const results: YouTubeSearchResult[] = [];
      for (const item of items) {
        const id = typeof item?.videoId === 'string' ? item.videoId : '';
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
        const durationSec = Number(item?.lengthSeconds || 0);
        results.push({
          id,
          title: String(item?.title || 'أغنية يوتيوب').slice(0, 140),
          channel: String(item?.author || 'YouTube').slice(0, 80),
          durationText: formatDurationSec(durationSec),
          durationSec,
          thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        });
        if (results.length >= 8) break;
      }
      if (results.length > 0) return results;
    } catch {
      // try next instance
    }
  }

  for (const base of FALLBACK_PIPED_BASES) {
    try {
      const resp = await fetch(
        `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
        { signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' } }
      );
      if (!resp.ok) continue;
      const data = await resp.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const results: YouTubeSearchResult[] = [];
      for (const item of items) {
        const rawUrl = String(item?.url || '');
        const m = rawUrl.match(/[?&]v=([A-Za-z0-9_-]{11})/) || rawUrl.match(/\/([A-Za-z0-9_-]{11})$/);
        const id = m ? m[1] : '';
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
        const durationSec = Math.max(0, Number(item?.duration || 0));
        results.push({
          id,
          title: String(item?.title || 'أغنية يوتيوب').slice(0, 140),
          channel: String(item?.uploaderName || 'YouTube').slice(0, 80),
          durationText: formatDurationSec(durationSec),
          durationSec,
          thumbnail: String(item?.thumbnail || `https://i.ytimg.com/vi/${id}/mqdefault.jpg`),
        });
        if (results.length >= 8) break;
      }
      if (results.length > 0) return results;
    } catch {
      // try next instance
    }
  }
  return [];
}

async function searchYouTube(query: string): Promise<YouTubeSearchResult[]> {
  const cacheKey = query.toLowerCase();
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let results: YouTubeSearchResult[] = [];
  let primaryError: Error | null = null;

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=ar`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'ar,en;q=0.9',
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!resp.ok) {
      throw new Error(`YouTube HTTP ${resp.status}`);
    }
    const html = await resp.text();
    results = extractVideosFromYtInitialData(html, 8);
  } catch (err) {
    primaryError = err instanceof Error ? err : new Error('YouTube fetch failed');
  }

  if (results.length === 0) {
    const fallbackResults = await searchViaFallbackApis(query);
    if (fallbackResults.length > 0) {
      results = fallbackResults;
    } else if (primaryError) {
      throw primaryError;
    }
  }

  if (results.length > 0) setCache(cacheKey, results);
  return results;
}

async function startServer(): Promise<void> {
  const app = express();

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/youtube-search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const query = rawQ.slice(0, 120);
    if (!query) {
      res.status(400).json({ ok: false, error: 'Missing query', results: [] });
      return;
    }

    try {
      const results = await searchYouTube(query);
      res.json({ ok: true, results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Search failed';
      console.warn('[youtube-search] error:', message);
      res.status(502).json({ ok: false, error: 'تعذّر البحث في يوتيوب الآن.', results: [] });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
