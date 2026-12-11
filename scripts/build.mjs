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
  "connect-src 'self' https://api.web3forms.com",
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://api.web3forms.com",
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
<div class="footer-brand"><a href="/" class="nav-logo">Yao Xie</a><p>Researcher and builder working across AI, digital health, well-being and creative work.</p></div>
<div><p class="footer-h">Explore</p>${NAV.slice(1).map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}<a href="/work-with-me.html">Work With Me</a></div>
<div><p class="footer-h">Elsewhere</p>${ext(site.links.scholar, 'Google Scholar')}${ext(site.links.linkedin, 'LinkedIn')}${ext(site.links.youtube, 'YouTube')}${ext(site.links.substack, 'Substack')}</div>
<div><p class="footer-h">Newsletter</p><p>Essays and updates on AI, health, well-being and creative work.</p><a class="btn btn-primary btn-sm" href="${esc(site.links.subscribe)}" target="_blank" rel="noopener noreferrer">Subscribe free →</a></div>
</div><div class="footer-base"><span>© ${new Date().getFullYear()} Yao Xie</span><a href="/work-with-me.html#enquire">Get in touch →</a></div></footer>`;

// ---------- Per-page SEO (titles ~60 chars, descriptions ~155) ----------
const PAGE_META = {
  'index.html': { title: 'Yao Xie — Research, Ventures, Technology & Arts', description: 'Yao Xie builds research-led ventures, AI-powered products and creative work across science, technology, business and the arts, from research and design to real-world adoption.' },
  'about.html': { title: 'About Yao Xie — Digital Health & Responsible AI Researcher', description: 'Background, publications, recognition and skills of Yao Xie: digital health and well-being research at UCD, AI governance, product building and creative work.' },
  'build.html': { title: 'Research & Projects — Yao Xie | Digital Health, AI, Well-being', description: 'Studies, frameworks and AI products by Yao Xie: a registered clinical trial, peer-reviewed research, ContextComm, Unstuck and ContextWell Lab initiatives.' },
  'write.html': { title: 'Poetry, Books & Film — Yao Xie | Arts & Publishing', description: 'Poetry collection, poetry film and soundtrack, and independent publishing by Yao Xie. Readings, screenings, translation and creative collaborations.' },
  'news.html': { title: 'Insights, Talks & News — Yao Xie', description: 'Essays, talks, video and news from Yao Xie on AI in healthcare, digital health, responsible AI governance, well-being and creative work.' },
  'work-with-me.html': { title: 'Work With Yao Xie — Roles & Collaborations in AI and Health', description: 'Yao Xie is open to roles in AI and digital health, research and responsible AI, and to research collaborations, advisory work, speaking and creative projects.' },
};
const OG_IMAGE = ORIGIN + '/assets/og/default.jpg';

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
  title = title || (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1];
  if (!description) { const m = html.match(/<meta name="description" content="([^"]*)"/i); description = m && m[1]; }
  const raw = v => String(v || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  const t = raw(title), d = raw(description), img = image || OG_IMAGE;
  const tags = [
    ['property', 'og:title', t], ['property', 'og:description', d], ['property', 'og:type', type || 'website'],
    ['property', 'og:url', url], ['property', 'og:image', img], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', 'Yao Xie — research, AI and digital health, creative work'], ['property', 'og:site_name', 'Yao Xie'], ['property', 'og:locale', 'en_IE'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', t], ['name', 'twitter:description', d], ['name', 'twitter:image', img],
  ];
  for (const [attr, key, value] of tags) {
    const re = new RegExp(`<meta ${attr}="${key.replace(/[:.]/g, '\\$&')}"[^>]*>\\s*`, 'gi');
    html = html.replace(re, '');
    if (value) html = html.replace(/<\/head>/i, `<meta ${attr}="${key}" content="${esc(value)}">\n</head>`);
  }
  if (url) html = setHeadTag(html, /<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${esc(url)}">`);
  return html;
}
function setVerification(html) {
  html = html.replace(/<meta name="(google-site-verification|msvalidate\.01)"[^>]*>\s*/g, '');
  const v = site.verification || {};
  const add = [];
  if (v.google) add.push(`<meta name="google-site-verification" content="${esc(v.google)}">`);
  if (v.bing) add.push(`<meta name="msvalidate.01" content="${esc(v.bing)}">`);
  return add.length ? html.replace(/<\/head>/i, `${add.join('\n')}\n</head>`) : html;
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
  jobTitle: 'Researcher, AI product builder and founder',
  description: 'Interdisciplinary creator building research-led ventures, AI-powered products and creative work across science, technology, business and the arts.',
  affiliation: { '@type': 'CollegeOrUniversity', name: 'University College Dublin' },
  knowsLanguage: ['zh', 'en', 'th'],
  knowsAbout: ['Digital health', 'Artificial intelligence', 'Responsible AI governance', 'Well-being science', 'Public health', 'Healthcare communication', 'Poetry'],
  sameAs: [site.links.scholar, site.links.linkedin, site.links.youtube, site.links.substack],
};

// ---------- Latest Substack essays (from scripts/fetch_substack.mjs) ----------
let substack = [];
try { substack = json('content/substack.json'); } catch { substack = []; }
const SUBSTACK_HOST = new URL(site.links.substack).host;
function essaysHTML(limit) {
  const list = substack.filter(p => { try { return new URL(p.url).host === SUBSTACK_HOST && p.url.startsWith('https://'); } catch { return false; } }).slice(0, limit || 6);
  if (!list.length) {
    return `<a class="essay-card" href="${esc(site.links.substack)}" target="_blank" rel="noopener noreferrer"><span class="essay-meta">Substack</span><h3>Read my essays on Substack</h3><p>Longer pieces on AI, health, well-being and the research-to-practice journey.</p><span class="essay-link">Open Substack ↗</span></a>`;
  }
  return list.map(p => `<a class="essay-card" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer"><span class="essay-meta">${esc(R.formatDate(p.date))} · Substack</span><h3>${esc(p.title)}</h3>${p.summary ? `<p>${esc(p.summary)}</p>` : ''}<span class="essay-link">Read on Substack ↗</span></a>`).join('');
}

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
  html = setRegion(html, 'essays', essaysHTML(6));
  html = setRegion(html, 'homeEssays', essaysHTML(3));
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
    html = setMeta(html, { url: ORIGIN + path, ...(PAGE_META[rel] || {}) });
    if (rel === 'index.html') { html = setJsonLd(html, PERSON); html = setVerification(html); }
    if (rel === 'work-with-me.html') {
      // Public form key (Web3Forms keys are meant to sit in the page; the inbox address never does).
      const key = String((site.contactForm || {}).accessKey || '').replace(/[^A-Za-z0-9-]/g, '');
      html = html.replace(/(<input type="hidden" name="access_key" value=")[^"]*(")/, `$1${key}$2`);
    }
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

