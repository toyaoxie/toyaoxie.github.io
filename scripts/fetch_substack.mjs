// Pull the latest Substack posts into content/substack.json (no dependencies).
//
//   node scripts/fetch_substack.mjs            # fetch the live feed
//   node scripts/fetch_substack.mjs feed.xml   # parse a saved feed (testing)
//
// Runs daily in .github/workflows/build.yml. The site then shows these posts
// as plain cards linking to Substack: no Substack script or embed is loaded,
// so the Content-Security-Policy stays strict. If the fetch fails, the
// existing file is kept as it is.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const site = JSON.parse(readFileSync(join(ROOT, 'content/site.json'), 'utf8'));
const base = new URL(site.links.substack);
const OUT = join(ROOT, 'content/substack.json');
const MAX = 6;

const decode = s => String(s || '')
  .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1].trim() : ''; };

export function parseFeed(xml) {
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map(m => m[0]);
  return items.map(it => {
    const url = decode(tag(it, 'link'));
    let host = '';
    try { host = new URL(url).host; } catch { /* ignore */ }
    const d = new Date(decode(tag(it, 'pubDate')));
    const summary = decode(tag(it, 'description'));
    return {
      title: decode(tag(it, 'title')).slice(0, 200),
      url,
      date: isNaN(d) ? '' : d.toISOString().slice(0, 10),
      summary: summary.length > 220 ? summary.slice(0, 217).replace(/\s+\S*$/, '') + '…' : summary,
      ok: host === base.host && url.startsWith('https://'),
    };
  }).filter(p => p.ok && p.title).map(({ ok, ...p }) => p).slice(0, MAX);
}

const local = process.argv[2];
let xml;
try {
  if (local) xml = readFileSync(local, 'utf8');
  else {
    const res = await fetch(new URL('/feed', base), { headers: { 'User-Agent': 'site-build (github actions)' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    xml = await res.text();
  }
} catch (e) {
  console.warn(`Substack feed not fetched (${e.message}); keeping content/substack.json as it is.`);
  process.exit(0);
}
const posts = parseFeed(xml);
if (!posts.length) { console.warn('Feed had no usable posts; keeping the existing file.'); process.exit(0); }
const next = JSON.stringify(posts, null, 2) + '\n';
let prev = '';
try { prev = readFileSync(OUT, 'utf8'); } catch { /* first run */ }
if (prev !== next) { writeFileSync(OUT, next); console.log(`content/substack.json: ${posts.length} posts`); }
else console.log('content/substack.json unchanged');
