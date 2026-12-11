// ============================================================
// site.js — shared front-end logic. All content is fetched from
// /content/*.json at runtime; this file only knows how to render it.
// The admin panel (/admin/) writes those JSON files via the GitHub API —
// this file has no knowledge of the admin and never writes anything.
//
// Security notes
// - Every value that comes from JSON is HTML-escaped before it is placed in
//   the page (esc / attr / safeUrl). Only homepage.heroHeadline may carry
//   a tiny allow-list of inline tags (<em>, <strong>, <br>).
// - Pages contain no inline <script>: this file boots itself by looking
//   for known container ids, so the Content-Security-Policy can be
//   script-src 'self'.
// - CI (.github/workflows/site-checks.yml) runs `node --check` on this
//   file. A single syntax error here blanks News, Build and every detail
//   page at once — that is what broke News in December 2026.
// ============================================================

const SITE_ORIGIN = 'https://toyaoxie.github.io';

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Escape, then re-allow a very small set of formatting tags (no attributes).
function inlineRich(value) {
  return esc(value).replace(/&lt;(\/?)(em|strong|br)\s*\/?&gt;/g, '<$1$2>');
}

// Plain text with blank-line paragraphs -> escaped <p> blocks.
function paragraphs(value) {
  return String(value == null ? '' : value)
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

// Only allow same-site relative links, http(s) and mailto.
function safeUrl(url) {
  if (!url) return '';
  const s = String(url).trim();
  if (/^(https?:|mailto:)/i.test(s) || (s.startsWith('/') && !s.startsWith('//'))) return esc(s);
  return '';
}

// Slugs become path segments; keep them to a safe character set.
function safeSlug(slug) {
  return /^[a-z0-9][a-z0-9-]*$/i.test(String(slug || '')) ? String(slug) : '';
}

function extLink(url, label, cls) {
  const href = safeUrl(url);
  if (!href) return esc(label);
  const external = /^https?:/i.test(url) && !String(url).startsWith(SITE_ORIGIN);
  return `<a href="${href}"${cls ? ` class="${cls}"` : ''}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}</a>`;
}

function showLoadError(container, what) {
  if (!container) return;
  container.innerHTML = `<p class="load-error" role="status">Sorry — ${esc(what)} could not be loaded right now. Please refresh the page, or try again in a minute.</p>`;
}

document.addEventListener('DOMContentLoaded', () => {
  const navToggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');
  if (navToggle && navLinks) {
    navToggle.addEventListener('click', () => {
      const open = navLinks.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => navLinks.classList.remove('open')));
  }
});

async function fetchJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
  return res.json();
}

function publishedOnly(items) {
  return items.filter(i => (i.status || i.publishStatus) === 'published');
}

function sortByDateDesc(items) {
  return [...items].sort((a, b) => (b.date || `${b.year}-01-01`).localeCompare(a.date || `${a.year}-01-01`));
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const [y, m] = String(dateStr).split('-');
  const months = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return m ? `${months[parseInt(m,10)] || ''} ${y}` : y;
}

// ---------- Homepage ----------
async function renderHomepage() {
  try {
    const [homepage, news, projects, publications] = await Promise.all([
      fetchJSON('/content/homepage.json'),
      fetchJSON('/content/news.json'),
      fetchJSON('/content/projects.json').catch(() => []),
      fetchJSON('/content/publications.json').catch(() => [])
    ]);

    const headlineEl = document.getElementById('heroHeadline');
    if (headlineEl && homepage.heroHeadline && headlineEl.dataset.static !== 'true') headlineEl.innerHTML = inlineRich(homepage.heroHeadline);
    const descEl = document.getElementById('heroDescription');
    if (descEl && homepage.heroDescription && descEl.dataset.static !== 'true') descEl.textContent = homepage.heroDescription;
    const btnEl = document.getElementById('heroButton');
    if (btnEl && homepage.heroButtonLabel && btnEl.dataset.static !== 'true') {
      btnEl.textContent = homepage.heroButtonLabel + ' →';
      const href = safeUrl(homepage.heroButtonLink);
      if (href) btnEl.setAttribute('href', homepage.heroButtonLink);
    }
    const territoryEl = document.getElementById('territoryLine');
    if (territoryEl) territoryEl.textContent = homepage.territoryLine || '';

    const currentlyEl = document.getElementById('currentlyList');
    if (currentlyEl && homepage.currently) {
      homepage.currently.forEach(item => {
        const li = document.createElement('li');
        li.innerHTML = `${esc(item.title)} <span>— ${esc(item.meta)}</span>`;
        currentlyEl.appendChild(li);
      });
    }

    const labIntroEl = document.getElementById('homeLabIntro');
    const labOutputsEl = document.getElementById('homeLabOutputs');
    const labCTAEl = document.getElementById('homeLabCTA');

    if (labIntroEl && homepage.buildIntro) labIntroEl.textContent = homepage.buildIntro;

    if (homepage.featuredInitiative && labCTAEl) {
      const initiatives = await fetchJSON('/content/initiatives.json').catch(() => []);
      const flagship = initiatives.find(i => i.slug === homepage.featuredInitiative);
      if (flagship && safeSlug(flagship.slug)) labCTAEl.href = `/initiatives/${flagship.slug}/`;
    }

    if (labOutputsEl && homepage.featuredProjects) {
      homepage.featuredProjects.forEach(slug => {
        const p = projects.find(x => x.slug === slug);
        if (!p || !safeSlug(p.slug)) return;
        const a = document.createElement('a');
        a.href = `/projects/${p.slug}/`;
        a.className = 'lab-output-item';
        a.innerHTML = `<h4>${esc(p.title)}</h4><span class="output-type">${esc(p.outputType || p.status)}</span>`;
        labOutputsEl.appendChild(a);
      });
    }

    const featPubEl = document.getElementById('homeFeaturedPublications');
    if (featPubEl && homepage.featuredPublications) {
      homepage.featuredPublications.forEach(slug => {
        const p = publications.find(x => x.slug === slug);
        if (!p) return;
        const li = document.createElement('li');
        li.innerHTML = `<div><strong>${esc(p.title)}</strong><span class="meta"><em>${esc(p.venue)}</em></span></div><span class="year">${esc(p.year)}</span>`;
        featPubEl.appendChild(li);
      });
    }

    const newsTeaser = document.getElementById('homeNewsList');
    if (newsTeaser) {
      const published = sortByDateDesc(publishedOnly(news)).filter(i => safeSlug(i.slug));
      published.slice(0, 3).forEach(item => {
        const a = document.createElement('a');
        a.className = 'mini-news-item';
        a.href = `/news/${item.slug}/`;
        a.innerHTML = `<div class="news-meta">${esc(formatDate(item.date))}</div><h4>${esc(item.title)}</h4>`;
        newsTeaser.appendChild(a);
      });
    }
  } catch (e) {
    console.error('Homepage render failed:', e);
    showLoadError(document.getElementById('homeNewsList'), 'the latest updates');
  }
}

// ---------- Archive grids (News / Projects / Initiatives) ----------
const NEWS_CATEGORY_STYLE = {
  'Speaking':               { cls: 'cat-speaking',     icon: 'fa-microphone-lines' },
  'Publication':            { cls: 'cat-publication',  icon: 'fa-book-open' },
  'Creative Work':          { cls: 'cat-entrepreneur', icon: 'fa-film' },
  'Recognition':            { cls: 'cat-recognition',  icon: 'fa-award' },
  'Academic Service':       { cls: 'cat-academic',     icon: 'fa-graduation-cap' },
  'Research':               { cls: 'cat-research',     icon: 'fa-flask' },
  'ContextWell':            { cls: 'cat-contextwell',  icon: 'fa-microchip' },
  'AI Governance':          { cls: 'cat-governance',   icon: 'fa-scale-balanced' },
  'Entrepreneurship':       { cls: 'cat-entrepreneur', icon: 'fa-rocket' },
  'Research framework':     { cls: 'cat-framework',    icon: 'fa-diagram-project' },
  'Applied AI system':      { cls: 'cat-system',       icon: 'fa-microchip' },
  'Conference':             { cls: 'cat-conference',   icon: 'fa-calendar-days' },
  'Community & Leadership': { cls: 'cat-community',    icon: 'fa-people-group' },
  'Professional Development': { cls: 'cat-academic',   icon: 'fa-certificate' },
};
function newsVisualHTML(category, extraClass) {
  const style = NEWS_CATEGORY_STYLE[category] || { cls: 'cat-default', icon: 'fa-star' };
  return `<div class="news-visual ${style.cls}${extraClass ? ' ' + extraClass : ''}" aria-hidden="true"><i class="fa-solid ${style.icon}"></i><span>${esc(category || 'News')}</span></div>`;
}

function tileFor(item, basePath) {
  const a = document.createElement('a');
  a.className = 'content-tile';
  a.href = `${basePath}${safeSlug(item.slug)}/`;
  const isNews = basePath === '/news/';
  const metaLine = item.status && !isNews
    ? `<span class="status">${esc(item.status)}</span>`
    : `<div class="news-meta">${esc(formatDate(item.date))}${item.category ? ` <span class="cat"> · ${esc(item.category)}</span>` : ''}</div>`;
  const visual = isNews ? newsVisualHTML(item.category) : newsVisualHTML(item.outputType || item.status);
  a.innerHTML = `
    ${visual}
    ${metaLine}
    <h3>${esc(item.title)}</h3>
    <p>${esc(item.summary)}</p>`;
  return a;
}

async function renderNewsArchive() {
  const container = document.getElementById('newsGrid');
  if (!container) return;
  try {
    const news = sortByDateDesc(publishedOnly(await fetchJSON('/content/news.json'))).filter(i => safeSlug(i.slug));
    container.textContent = '';
    news.forEach(item => container.appendChild(tileFor(item, '/news/')));
  } catch (e) {
    console.error(e);
    showLoadError(container, 'news');
  }
}

async function renderProjectArchive() {
  const container = document.getElementById('projectsGrid');
  if (!container) return;
  try {
    const items = (await fetchJSON('/content/projects.json')).filter(i => i.publishStatus === 'published' && safeSlug(i.slug));
    items.forEach(item => container.appendChild(tileFor(item, '/projects/')));
  } catch (e) { console.error(e); showLoadError(container, 'projects'); }
}

async function renderInitiativeArchive() {
  const featuredContainer = document.getElementById('initiativesFeatured');
  const gridContainer = document.getElementById('initiativesGrid');
  if (!featuredContainer && !gridContainer) return;
  try {
    const items = (await fetchJSON('/content/initiatives.json')).filter(i => i.publishStatus === 'published' && safeSlug(i.slug));
    const featured = items.filter(i => i.featured);
    const rest = items.filter(i => !i.featured);

    if (featuredContainer) {
      featured.forEach(item => {
        const a = document.createElement('a');
        a.href = `/initiatives/${item.slug}/`;
        a.className = 'project-card flagship';
        a.innerHTML = `<span class="status">${esc(item.status)}</span><h4>${esc(item.title)}</h4><p>${esc(item.summary)}</p>`;
        featuredContainer.appendChild(a);
      });
    }
    if (gridContainer) rest.forEach(item => gridContainer.appendChild(tileFor(item, '/initiatives/')));
  } catch (e) { console.error(e); }
}

// ---------- Build page ----------
async function renderBuildPage() {
  const empiricalEl = document.getElementById('buildEmpirical');
  const foundationsEl = document.getElementById('buildFoundations');
  const productsEl = document.getElementById('buildProducts');
  const initiativesEl = document.getElementById('buildInitiatives');
  if (!empiricalEl && !foundationsEl && !productsEl && !initiativesEl) return;

  function portfolioCard(item) {
    const a = document.createElement('a');
    a.className = 'portfolio-card';
    a.href = `/projects/${safeSlug(item.slug)}/`;
    a.innerHTML = `
      <div class="portfolio-card-top">
        <span class="portfolio-card-type">${esc(item.outputType || 'Project')}</span>
        <span class="portfolio-card-status">${esc(item.status || '')}</span>
      </div>
      <h3>${esc(item.title)}</h3>
      <p>${esc(item.summary || '')}</p>
      <span class="portfolio-card-link">Explore case study →</span>`;
    return a;
  }

  try {
    const [projects, initiatives] = await Promise.all([
      fetchJSON('/content/projects.json'),
      fetchJSON('/content/initiatives.json')
    ]);
    const publishedProjects = projects.filter(p => p.publishStatus === 'published' && safeSlug(p.slug));
    const pick = slugs => slugs.map(slug => publishedProjects.find(p => p.slug === slug)).filter(Boolean);
    const empirical = pick(['contextwell-clinical-trial-nct07009964','international-healthcare-students-wellbeing','contextual-wellbeing-mixed-methods','ai-governance-scoping-review']);
    const foundations = pick(['wellbeing-builder','contextwell-system','gates-governance','ai-contextual-framework']);
    const products = pick(['contextcomm','unstuck-communication-coach','pure-light-dharma-sanctuary','independent-publishing-amazon-kdp']);

    if (empiricalEl) empirical.forEach(item => empiricalEl.appendChild(portfolioCard(item)));
    if (foundationsEl) foundations.forEach(item => foundationsEl.appendChild(portfolioCard(item)));
    if (productsEl) products.forEach(item => productsEl.appendChild(portfolioCard(item)));

    if (initiativesEl) {
      initiatives.filter(i => i.publishStatus === 'published' && safeSlug(i.slug)).forEach(item => {
        const a = document.createElement('a');
        a.className = 'portfolio-initiative';
        a.href = `/initiatives/${item.slug}/`;
        a.innerHTML = `
          <div><span class="status">${esc(item.status || '')}</span><h3>${esc(item.title)}</h3></div>
          <p>${esc(item.overview || item.summary || '')}</p>
          ${item.what ? `<div class="initiative-detail"><span class="portfolio-card-type">What I built</span><p>${esc(item.what)}</p></div>` : ''}
          ${item.role ? `<p class="initiative-role"><strong>My role:</strong> ${esc(item.role)}</p>` : ''}
          ${item.impactMetric && item.impactMetric.value ? `<p class="initiative-role"><strong>${esc(item.impactMetric.value)}</strong> ${esc(item.impactMetric.label || '')}</p>` : ''}
          <span class="portfolio-card-link">Read full introduction →</span>`;
        initiativesEl.appendChild(a);
      });
    }
  } catch (e) {
    console.error('Build page render failed:', e);
    showLoadError(empiricalEl || foundationsEl || productsEl, 'the portfolio');
  }
}

// ---------- Publications (Write page) ----------
async function renderPublications() {
  const container = document.getElementById('pubList');
  if (!container) return;
  try {
    const pubs = (await fetchJSON('/content/publications.json'))
      .filter(p => p.status === 'published')
      .sort((a, b) => b.year - a.year);
    pubs.forEach(p => {
      const li = document.createElement('li');
      const title = p.url ? extLink(p.url, p.title) : esc(p.title);
      li.innerHTML = `
        <div><strong>${title}</strong><span class="meta"><em>${esc(p.venue)}</em></span></div>
        <span class="year">${esc(p.year)}</span>`;
      container.appendChild(li);
    });
  } catch (e) { console.error(e); showLoadError(container, 'publications'); }
}

// ---------- Generic detail-page renderer ----------
// Used by every /news/<slug>/, /projects/<slug>/, /initiatives/<slug>/ page.
// Admin "Preview" passes an unsaved draft through sessionStorage (same tab only).
async function renderDetailPage(kind) {
  const root = document.getElementById('postRoot');
  if (!root) return;

  const params = new URLSearchParams(location.search);
  let item;

  if (params.get('preview') === '1') {
    try {
      const raw = sessionStorage.getItem('previewItem');
      if (raw) item = JSON.parse(raw);
    } catch (e) { item = null; }
  }

  if (!item) {
    const slug = location.pathname.split('/').filter(Boolean).slice(-1)[0];
    try {
      const data = await fetchJSON(`/content/${kind}.json`);
      item = data.find(i => i.slug === slug && (i.status || i.publishStatus) !== 'archived');
    } catch (e) {
      console.error(e);
      showLoadError(root, 'this page');
      return;
    }
  }

  if (!item) {
    root.innerHTML = `<p style="color: var(--ink-mid);">This ${esc(kind.slice(0,-1))} isn't available.</p>`;
    return;
  }

  document.title = item.seoTitle || `${item.title} — Yao Xie`;

  function setMeta(selector, attr, value) {
    if (!value) return;
    let el = document.querySelector(selector);
    if (!el) {
      el = document.createElement('meta');
      if (selector.includes('property=')) el.setAttribute('property', attr);
      else el.setAttribute('name', attr);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  }
  const metaDescription = item.metaDescription || item.summary;
  const keywordsValue = Array.isArray(item.keywords) ? item.keywords.join(', ') : item.keywords;
  setMeta('meta[name="description"]', 'description', metaDescription);
  setMeta('meta[name="keywords"]', 'keywords', keywordsValue);
  setMeta('meta[property="og:title"]', 'og:title', item.seoTitle || item.title);
  setMeta('meta[property="og:description"]', 'og:description', metaDescription);
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', `${SITE_ORIGIN}${location.pathname}`);

  let html = kind === 'news'
    ? newsVisualHTML(item.category, 'hero')
    : kind === 'initiatives'
      ? ''
      : newsVisualHTML(item.outputType || item.status, 'hero');

  if (kind === 'news') {
    html += `<div class="post-meta">${esc(formatDate(item.date))} <span class="cat"> · ${esc(item.category)}</span></div>`;
    html += `<h1 class="post-title">${esc(item.title)}</h1>`;
    html += `<div class="post-body">${paragraphs(item.body || item.summary)}</div>`;
    if (item.source && item.source.url) {
      const label = item.source.label ? `${item.source.label} →` : `${item.source.name || 'Read more'} →`;
      html += `<p class="source-link">${extLink(item.source.url, label)}</p>`;
    }
  } else if (kind === 'projects') {
    html += `<span class="status">${esc(item.status)}</span>`;
    html += `<h1 class="post-title spaced">${esc(item.title)}</h1>`;
    html += `<div class="post-body">`;
    if (item.problem) html += `<h3 class="subhead first">The problem</h3>${paragraphs(item.problem)}`;
    if (item.idea) html += `<h3 class="subhead">The idea</h3>${paragraphs(item.idea)}`;
    if (item.building) html += `<h3 class="subhead">What I'm building</h3>${paragraphs(item.building)}`;
    if (item.stage) html += `<h3 class="subhead">Current stage</h3>${paragraphs(item.stage)}`;
    html += `</div>`;
    if (item.url) html += `<p class="source-link">${extLink(item.url, 'Visit →')}</p>`;
    if (item.registryUrl) html += `<p class="source-link">${extLink(item.registryUrl, `${item.registryId || 'Registry record'} →`)}</p>`;
  } else if (kind === 'initiatives') {
    html += `<span class="status">${esc(item.status)}</span>`;
    html += `<h1 class="post-title spaced">${esc(item.title)}</h1>`;
    if (item.impactMetric && item.impactMetric.value) {
      html += `<div class="impact-metric"><span class="num">${esc(item.impactMetric.value)}</span><span class="label">${esc(item.impactMetric.label || '')}</span></div>`;
    }
    html += `<div class="post-body">${paragraphs(item.overview)}`;
    if (item.what) html += `<h3 class="subhead">What it does</h3>${paragraphs(item.what)}`;
    if (item.role) html += `<h3 class="subhead">My role</h3>${paragraphs(item.role)}`;
    html += `</div>`;
    if (item.website) html += `<p class="source-link">${extLink(item.website, 'Visit →')}</p>`;
  }

  html += `<h3 class="subhead">Related</h3><div class="related-row">`;
  const rel = item.related || {};
  if (safeSlug(rel.project)) html += `<a href="/projects/${rel.project}/" class="btn btn-outline btn-sm">Related project →</a>`;
  if (safeSlug(rel.initiative)) html += `<a href="/initiatives/${rel.initiative}/" class="btn btn-outline btn-sm">Related initiative →</a>`;
  if (rel.publication) html += `<a href="/write.html" class="btn btn-outline btn-sm">Related publication →</a>`;
  html += `<a href="/work-with-me.html" class="btn btn-primary btn-sm">Work with me →</a>`;
  html += `</div>`;

  root.innerHTML = html;
}

// ---------- Boot ----------
// No inline scripts on any page: decide what to render from the DOM.
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('heroHeadline') || document.getElementById('homeNewsList')) renderHomepage();
  if (document.getElementById('newsGrid')) renderNewsArchive();
  if (document.getElementById('projectsGrid')) renderProjectArchive();
  if (document.getElementById('initiativesFeatured') || document.getElementById('initiativesGrid')) renderInitiativeArchive();
  renderBuildPage();
  if (document.getElementById('pubList')) renderPublications();
  const root = document.getElementById('postRoot');
  if (root) {
    const kind = root.dataset.kind || (location.pathname.split('/').filter(Boolean)[0] || '');
    if (['news', 'projects', 'initiatives'].includes(kind)) renderDetailPage(kind);
  }
});
