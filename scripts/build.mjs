// Build step for the static site (no dependencies; Node 18+).
//
//   node scripts/build.mjs
//
// What it does, idempotently, on every *.html page in the repo:
//   - normalises <head>: CSP, referrer policy, self-hosted fonts/icons,
//     cache-busted site.js, no inline scripts
//   - replaces <nav> and <footer> with the shared six-entry versions
//   - pre-renders JSON content into <!--pr:ID--> … <!--/pr:ID--> regions and
//     into every /news|projects|initiatives/<slug>/ page (title, meta, body)
//   - creates a page from the _template for any published item that lacks one
//   - writes sitemap.xml and robots.txt
//
// The HTML builders come from assets/site.js, so the browser and the build
// render exactly the same markup.
//
// .github/workflows/build.yml runs this after content changes on main (for
// example an edit made in /admin/) and commits the result.

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const ROOT = new URL('..', import.meta.url).pathname;
const read = p => readFileSync(join(ROOT, p), 'utf8');
const json = p => JSON.parse(read(p));

// ---------- Load the shared builders from site.js ----------
const siteJs = read('assets/site.js');
const ctx = vm.createContext({ console, URLSearchParams, encodeURIComponent });
vm.runInContext(siteJs, ctx, { filename: 'assets/site.js' });
const R = ctx; // R.newsGridHTML, R.detailHTML, ...

const site = json('content/site.json');
const content = {
  news: json('content/news.json'),
  projects: json('content/projects.json'),
  initiatives: json('content/initiatives.json'),
  publications: json('content/publications.json'),
  homepage: json('content/homepage.json'),
};
const ORIGIN = site.origin;
const VERSION = createHash('sha256').update(siteJs).update(read('assets/style.css')).digest('hex').slice(0, 10);
const esc = R.esc;

// ---------- Security headers (as meta; Pages cannot send headers) ----------
const CSP_SITE = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' mailto:",
  'upgrade-insecure-requests',
].join('; ');
const CSP_ADMIN = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "connect-src 'self' https://api.github.com",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

// ---------- Shared navigation and footer ----------
const NAV = [
  ['/', 'Home'],
  ['/about.html', 'About'],
  ['/build.html', 'Research & Build'],
  ['/write.html', 'Arts & Publishing'],
  ['/news.html', 'Insights & Media'],
];
function activeFor(rel) {
  if (rel === 'index.html') return '/';
  if (rel.startsWith('news/')) return '/news.html';
  if (rel.startsWith('projects/') || rel.startsWith('initiatives/')) return '/build.html';
  if (rel === 'think.html') return '/news.html';
  return '/' + rel;
}
function navHTML(rel) {
  const active = activeFor(rel);
  const items = NAV.map(([href, label]) => `<li><a href="${href}"${href === active ? ' class="active" aria-current="page"' : ''}>${esc(label)}</a></li>`).join('');
  const ctaActive = active === '/work-with-me.html';
  return `<nav aria-label="Main"><a href="/" class="nav-logo">Yao Xie</a><ul class="nav-links" id="navLinks">${items}<li><a href="/work-with-me.html" class="nav-cta${ctaActive ? ' active' : ''}"${ctaActive ? ' aria-current="page"' : ''}>Work With Me</a></li></ul><button class="nav-toggle" id="navToggle" aria-label="Toggle menu" aria-expanded="false" aria-controls="navLinks"><i class="fa-solid fa-bars"></i></button></nav>`;
}
const ext = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
const FOOTER = `<footer class="site-footer"><div class="footer-grid">
<div class="footer-brand"><a href="/" class="nav-logo">Yao Xie</a><p>Research, AI products and creative work: turning evidence into products, strategy and stories that create real-world value.</p></div>
<div><p class="footer-h">Explore</p>${NAV.slice(1).map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}<a href="/work-with-me.html">Work With Me / Ventures</a></div>
<div><p class="footer-h">Elsewhere</p>${ext(site.links.scholar, 'Google Scholar')}${ext(site.links.linkedin, 'LinkedIn')}${ext(site.links.youtube, 'YouTube')}${ext(site.links.substack, 'Substack')}</div>
<div><p class="footer-h">Newsletter</p><p>Essays and updates on AI, health, well-being and creative work.</p><a class="btn btn-primary btn-sm" href="${esc(site.links.subscribe)}" target="_blank" rel="noopener noreferrer">Subscribe free →</a></div>
</div><div class="footer-base"><span>© ${new Date().getFullYear()} Yao Xie</span><a href="/work-with-me.html#enquire">Start a project →</a></div></footer>`;

// ---------- Helpers ----------
function walk(dir) {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    if (n.startsWith('.') || n === 'node_modules' || n === 'scripts') return [];
    return statSync(p).isDirectory() ? walk(p) : (n.endsWith('.html') ? [p] : []);
  });
}
function setRegion(html, id, inner) {
  const re = new RegExp(`(<!--pr:${id}-->)[\\s\\S]*?(<!--/pr:${id}-->)`);
  return re.test(html) ? html.replace(re, `$1${inner}$2`) : html;
}
function setHeadTag(html, re, tag) {
  if (re.test(html)) return html.replace(re, tag);
  return html.replace(/<\/head>/i, `${tag}\n</head>`);
}
function setMeta(html, { title, description, url, type, image }) {
  if (title) html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
  if (description) html = setHeadTag(html, /<meta name="description"[^>]*>/i, `<meta name="description" content="${esc(description)}">`);
  if (title) html = setHeadTag(html, /<meta property="og:title"[^>]*>/i, `<meta property="og:title" content="${esc(title)}">`);
  if (description) html = setHeadTag(html, /<meta property="og:description"[^>]*>/i, `<meta property="og:description" content="${esc(description)}">`);
  if (url) {
    html = setHeadTag(html, /<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${esc(url)}">`);
    html = setHeadTag(html, /<meta property="og:url"[^>]*>/i, `<meta property="og:url" content="${esc(url)}">`);
  }
  html = setHeadTag(html, /<meta property="og:type"[^>]*>/i, `<meta property="og:type" content="${type || 'website'}">`);
  html = setHeadTag(html, /<meta property="og:image"[^>]*>/i, `<meta property="og:image" content="${esc(image || ORIGIN + '/yao-xie.png')}">`);
  html = setHeadTag(html, /<meta name="twitter:card"[^>]*>/i, `<meta name="twitter:card" content="summary">`);
  return html;
}
function setJsonLd(html, data) {
  const tag = `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  return setHeadTag(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/i, tag);
}
function normaliseHead(html, admin) {
  html = html.replace(/<link[^>]*fonts\.googleapis\.com\/css2[^>]*>/g, '<link rel="stylesheet" href="/assets/vendor/fonts.css">');
  html = html.replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*preconnect[^>]*>\s*/g, '');
  html = html.replace(/<link[^>]*cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/[^>]*>/g, '<link rel="stylesheet" href="/assets/vendor/fontawesome/css/all.min.css">');
  html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/g, '');
  html = html.replace(/<meta name="referrer"[^>]*>\s*/g, '');
  const sec = `<meta http-equiv="Content-Security-Policy" content="${admin ? CSP_ADMIN : CSP_SITE}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n`;
  html = html.replace(/(<meta charset="UTF-8">)\s*/i, `$1\n${sec}`);
  html = html.replace(/<script>\s*render\w+\([^)]*\);\s*<\/script>/g, '');
  html = html.replace(/\/assets\/site\.js(\?v=[\w-]+)?/g, `/assets/site.js?v=${VERSION}`);
  html = html.replace(/\/assets\/style\.css(\?v=[\w-]+)?/g, `/assets/style.css?v=${VERSION}`);
  html = html.replace(/<a\b[^>]*>/g, t => {
    if (!/target="_blank"/.test(t)) return t;
    if (/rel="/.test(t)) return t.replace(/rel="([^"]*)"/, (_, r) => `rel="${[...new Set([...r.split(/\s+/).filter(Boolean), 'noopener', 'noreferrer'])].join(' ')}"`);
    return t.replace(/>$/, ' rel="noopener noreferrer">');
  });
  return html;
}

// ---------- Ensure every published item has a page ----------
const KINDS = { news: 'status', projects: 'publishStatus', initiatives: 'publishStatus' };
for (const [kind, key] of Object.entries(KINDS)) {
  const tpl = read(`${kind}/_template/index.html`);
  for (const item of content[kind]) {
    if ((item[key] || item.status) !== 'published' || !R.safeSlug(item.slug)) continue;
    const file = join(ROOT, kind, item.slug, 'index.html');
    if (!existsSync(file)) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, tpl); console.log('created', relative(ROOT, file)); }
  }
}

// ---------- Person structured data ----------
const PERSON = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: 'Yao Xie',
  url: ORIGIN + '/',
  image: ORIGIN + '/yao-xie.png',
  jobTitle: 'Researcher, AI product builder and founder',
  description: 'Interdisciplinary researcher and founder working across AI, digital health, well-being, responsible AI governance and creative publishing.',
  affiliation: { '@type': 'CollegeOrUniversity', name: 'University College Dublin' },
  knowsLanguage: ['zh', 'en', 'th'],
  knowsAbout: ['Digital health', 'Artificial intelligence', 'Responsible AI governance', 'Well-being science', 'Public health', 'Healthcare communication', 'Poetry'],
  sameAs: [site.links.scholar, site.links.linkedin, site.links.youtube, site.links.substack],
};

// ---------- Render every page ----------
const pages = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file);
  const admin = rel.startsWith('admin/');
  let html = readFileSync(file, 'utf8');
  const before = html;
  html = normaliseHead(html, admin);
  if (!admin) {
    html = html.replace(/<nav\b[\s\S]*?<\/nav>/, navHTML(rel));
    html = html.replace(/<footer\b[\s\S]*?<\/footer>/, FOOTER);
  }

  // Archive / home regions
  html = setRegion(html, 'newsGrid', R.newsGridHTML(content.news));
  html = setRegion(html, 'homeNewsList', R.newsGridHTML(content.news, 3));
  for (const g of ['buildEmpirical', 'buildFoundations', 'buildProducts']) html = setRegion(html, g, R.buildGroupHTML(content.projects, g));
  html = setRegion(html, 'buildInitiatives', R.initiativesHTML(content.initiatives));
  html = setRegion(html, 'pubList', R.publicationsHTML(content.publications));
  html = setRegion(html, 'homeFeaturedPublications', R.publicationsHTML(content.publications, content.homepage.featuredPublications));
  html = setRegion(html, 'heroHeadline', R.inlineRich(content.homepage.heroHeadline));
  html = setRegion(html, 'heroDescription', esc(content.homepage.heroDescription));
  html = setRegion(html, 'homeLabOutputs', R.labOutputsHTML(content.projects, content.homepage.featuredProjects));

  // Detail pages
  const m = rel.match(/^(news|projects|initiatives)\/([^/]+)\/index\.html$/);
  if (m && m[2] !== '_template') {
    const [, kind, slug] = m;
    const item = content[kind].find(i => i.slug === slug);
    if (item) {
      html = html.replace(/<div id="postRoot"[^>]*>[\s\S]*?<\/div>\s*(?=<\/section>)/, `<div id="postRoot" data-kind="${kind}"><!--pr:postRoot--><!--/pr:postRoot--></div>\n`);
      html = setRegion(html, 'postRoot', R.detailHTML(kind, item));
      const url = `${ORIGIN}/${kind}/${slug}/`;
      html = setMeta(html, { title: item.seoTitle || `${item.title} — Yao Xie`, description: item.metaDescription || item.summary, url, type: kind === 'news' ? 'article' : 'website' });
      if (kind === 'news') {
        html = setJsonLd(html, { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: item.title, datePublished: item.date, description: item.summary, author: { '@type': 'Person', name: 'Yao Xie', url: ORIGIN + '/' }, mainEntityOfPage: url });
      }
      const published = (item[KINDS[kind]] || item.status) === 'published';
      if (published) pages.push({ url, lastmod: kind === 'news' ? item.date : null });
      else html = setHeadTag(html, /<meta name="robots"[^>]*>/i, '<meta name="robots" content="noindex">');
    }
  } else if (!admin && !rel.includes('_template') && rel !== '404.html' && rel !== 'think.html') {
    const path = rel === 'index.html' ? '/' : '/' + rel;
    html = setMeta(html, { url: ORIGIN + path });
    if (rel === 'index.html') html = setJsonLd(html, PERSON);
    pages.push({ url: ORIGIN + path, lastmod: null });
  }

  if (html !== before) { writeFileSync(file, html); console.log('built', rel); }
}

// ---------- sitemap.xml + robots.txt ----------

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
  .sort((a, b) => a.url.localeCompare(b.url))
  .map(p => `  <url><loc>${esc(p.url)}</loc>${p.lastmod && /^\d{4}-\d{2}-\d{2}$/.test(p.lastmod) ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`)
  .join('\n')}\n</urlset>\n`;
const writeIfChanged = (p, s) => { const f = join(ROOT, p); if (!existsSync(f) || readFileSync(f, 'utf8') !== s) { writeFileSync(f, s); console.log('built', p); } };
writeIfChanged('sitemap.xml', sitemap);
writeIfChanged('robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);

