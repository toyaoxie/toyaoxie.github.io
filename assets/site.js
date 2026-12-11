// ============================================================
// site.js — shared front-end logic.
//
// Content lives in /content/*.json. The same HTML builders in this file are
// used twice:
//   1. at build time, by scripts/build.mjs (Node), to pre-render content into
//      the HTML so search engines, AI search and no-JS visitors see it;
//   2. in the browser, to refresh those regions from the live JSON (so an
//      edit made in /admin/ shows up immediately, before the next build).
// Keep the *HTML builders* pure (string in, string out, no DOM access).
//
// Security notes
// - Every value from JSON is HTML-escaped (esc / safeUrl / safeSlug). Only
//   homepage.heroHeadline may carry <em>, <strong>, <br>.
// - Pages contain no inline <script>; this file boots itself from the DOM,
//   so the Content-Security-Policy can be script-src 'self'.
// - CI runs `node --check` on this file. One syntax error here blanks every
//   JSON-driven region at once (that is what broke News in December 2026).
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

function safeSlug(slug) {
  return /^[a-z0-9][a-z0-9-]*$/i.test(String(slug || '')) ? String(slug) : '';
}

function extLink(url, label, cls) {
  const href = safeUrl(url);
  if (!href) return esc(label);
  const external = /^https?:/i.test(url) && !String(url).startsWith(SITE_ORIGIN);
  return `<a href="${href}"${cls ? ` class="${cls}"` : ''}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}</a>`;
}

function isPublished(i) {
  return (i.status === 'published' || i.publishStatus === 'published') && !!safeSlug(i.slug);
}

function sortByDateDesc(items) {
  return [...items].sort((a, b) => String(b.date || `${b.year}-01-01`).localeCompare(String(a.date || `${a.year}-01-01`)));
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const [y, m] = String(dateStr).split('-');
  const months = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return m ? `${months[parseInt(m,10)] || ''} ${y}` : y;
}

function engageHref(type, slug) {
  const q = [type ? `type=${encodeURIComponent(type)}` : '', slug ? `project=${encodeURIComponent(slug)}` : ''].filter(Boolean).join('&');
  return `/work-with-me.html${q ? '?' + q : ''}#enquire`;
}

// ---------- Visual cards ----------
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

// ---------- Pure HTML builders (shared with scripts/build.mjs) ----------
function newsTileHTML(item) {
  return `<a class="content-tile" href="/news/${safeSlug(item.slug)}/">${newsVisualHTML(item.category)}<div class="news-meta">${esc(formatDate(item.date))}${item.category ? ` <span class="cat"> · ${esc(item.category)}</span>` : ''}</div><h3>${esc(item.title)}</h3><p>${esc(item.summary)}</p></a>`;
}

function newsGridHTML(news, limit) {
  const items = sortByDateDesc(news.filter(isPublished));
  return (limit ? items.slice(0, limit) : items).map(newsTileHTML).join('');
}

function miniNewsHTML(news, limit) {
  return sortByDateDesc(news.filter(isPublished)).slice(0, limit || 3)
    .map(i => `<a class="mini-news-item" href="/news/${i.slug}/"><div class="news-meta">${esc(formatDate(i.date))}</div><h4>${esc(i.title)}</h4></a>`).join('');
}

function portfolioCardHTML(item) {
  return `<article class="portfolio-card"><a class="portfolio-card-main" href="/projects/${safeSlug(item.slug)}/"><div class="portfolio-card-top"><span class="portfolio-card-type">${esc(item.outputType || 'Project')}</span><span class="portfolio-card-status">${esc(item.status || '')}</span></div><h3>${esc(item.title)}</h3><p>${esc(item.summary || '')}</p><span class="portfolio-card-link">Explore case study →</span></a>${item.engage ? `<a class="portfolio-engage" href="${engageHref('', item.slug)}"><i class="fa-solid fa-handshake" aria-hidden="true"></i> Collaboration: ${esc(item.engage)}</a>` : ''}</article>`;
}

const BUILD_GROUPS = {
  buildEmpirical: ['contextwell-clinical-trial-nct07009964','international-healthcare-students-wellbeing','contextual-wellbeing-mixed-methods','ai-governance-scoping-review'],
  buildFoundations: ['wellbeing-builder','contextwell-system','gates-governance','ai-contextual-framework'],
  buildProducts: ['contextcomm','unstuck-communication-coach','pure-light-dharma-sanctuary','independent-publishing-amazon-kdp'],
};
function buildGroupHTML(projects, group) {
  const pub = projects.filter(isPublished);
  return (BUILD_GROUPS[group] || []).map(slug => pub.find(p => p.slug === slug)).filter(Boolean).map(portfolioCardHTML).join('');
}

function affiliationBadgeHTML(item) {
  const a = item.affiliation;
  return a && a.label ? `<span class="affiliation-badge" title="${esc(a.name || a.label)}">${esc(a.label)}</span>` : '';
}
function initiativeHTML(item) {
  return `<a class="portfolio-initiative" href="/initiatives/${safeSlug(item.slug)}/"><div><span class="status">${esc(item.status || '')}</span><h3>${esc(item.title)}</h3>${affiliationBadgeHTML(item)}</div><p>${esc(item.overview || item.summary || '')}</p>${item.what ? `<div class="initiative-detail"><span class="portfolio-card-type">What I built</span><p>${esc(item.what)}</p></div>` : ''}${item.role ? `<p class="initiative-role"><strong>My role:</strong> ${esc(item.role)}</p>` : ''}${item.impactMetric && item.impactMetric.value ? `<p class="initiative-role"><strong>${esc(item.impactMetric.value)}</strong> ${esc(item.impactMetric.label || '')}</p>` : ''}<span class="portfolio-card-link">Read full introduction →</span></a>`;
}
function initiativesHTML(items) { return items.filter(isPublished).map(initiativeHTML).join(''); }

function publicationsHTML(pubs, onlySlugs) {
  let list = pubs.filter(p => p.status === 'published');
  if (onlySlugs) list = onlySlugs.map(s => list.find(p => p.slug === s)).filter(Boolean);
  else list = list.sort((a, b) => b.year - a.year);
  return list.map(p => `<li><div><strong>${p.url ? extLink(p.url, p.title) : esc(p.title)}</strong><span class="meta"><em>${esc(p.venue)}</em></span></div><span class="year">${esc(p.year)}</span></li>`).join('');
}

function labOutputsHTML(projects, slugs) {
  return (slugs || []).map(s => projects.find(p => p.slug === s && isPublished(p))).filter(Boolean)
    .map(p => `<a href="/projects/${p.slug}/" class="lab-output-item"><h4>${esc(p.title)}</h4><span class="output-type">${esc(p.outputType || p.status)}</span></a>`).join('');
}

function relatedHTML(item, kind) {
  const rel = item.related || {};
  let html = `<h3 class="subhead">Related</h3><div class="related-row">`;
  if (safeSlug(rel.project)) html += `<a href="/projects/${rel.project}/" class="btn btn-outline btn-sm">Related project →</a>`;
  if (safeSlug(rel.initiative)) html += `<a href="/initiatives/${rel.initiative}/" class="btn btn-outline btn-sm">Related initiative →</a>`;
  if (rel.publication) html += `<a href="/write.html" class="btn btn-outline btn-sm">Related publication →</a>`;
  if (kind === 'news') html += `<a href="/news.html" class="btn btn-outline btn-sm">All insights & news →</a>`;
  html += `</div>`;
  return html;
}

function detailCTAHTML(item, kind) {
  if (kind === 'projects') {
    return `<aside class="detail-cta"><p class="section-label">Interested in this work?</p><h3>I'd be glad to talk about it.</h3><p>Whether you are hiring, researching something similar or exploring a collaboration, feel free to get in touch.</p><a class="btn btn-primary" href="${engageHref('', item.slug)}">Get in touch →</a></aside>`;
  }
  return `<aside class="detail-cta"><p class="section-label">Stay in touch</p><h3>Open to new roles and collaborations.</h3><p>Get new essays and updates by email, or say hello.</p><div class="btn-row"><a class="btn btn-primary" href="/work-with-me.html">Work with me →</a><a class="btn btn-outline" href="https://toyaoxie.substack.com/subscribe" target="_blank" rel="noopener noreferrer">Subscribe</a></div></aside>`;
}

function detailHTML(kind, item) {
  let html = '';
  if (kind === 'news') {
    html += newsVisualHTML(item.category, 'hero');
    html += `<div class="post-meta">${esc(formatDate(item.date))} <span class="cat"> · ${esc(item.category)}</span></div>`;
    html += `<h1 class="post-title">${esc(item.title)}</h1>`;
    html += `<div class="post-body">${paragraphs(item.body || item.summary)}</div>`;
    if (item.source && item.source.url) {
      const label = item.source.label ? `${item.source.label} →` : `${item.source.name || 'Read more'} →`;
      html += `<p class="source-link">${extLink(item.source.url, label)}</p>`;
    }
  } else if (kind === 'projects') {
    html += newsVisualHTML(item.outputType || item.status, 'hero');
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
    if (item.affiliation && item.affiliation.label) {
      const a = item.affiliation;
      html += `<p class="affiliation-line">${affiliationBadgeHTML(item)} ${a.url ? extLink(a.url, a.name || a.label) : esc(a.name || '')}</p>`;
    }
    if (item.impactMetric && item.impactMetric.value) {
      html += `<div class="impact-metric"><span class="num">${esc(item.impactMetric.value)}</span><span class="label">${esc(item.impactMetric.label || '')}</span></div>`;
    }
    html += `<div class="post-body">${paragraphs(item.overview)}`;
    if (item.what) html += `<h3 class="subhead">What it does</h3>${paragraphs(item.what)}`;
    if (item.role) html += `<h3 class="subhead">My role</h3>${paragraphs(item.role)}`;
    html += `</div>`;
    if (item.website) html += `<p class="source-link">${extLink(item.website, 'Visit →')}</p>`;
  }
  html += detailCTAHTML(item, kind);
  html += relatedHTML(item, kind);
  return html;
}

// ============================================================
// Browser-only below this line.
// ============================================================
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.querySelector) {

  const fetchJSON = async path => {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
    return res.json();
  };

  // Refresh a pre-rendered region. If the fetch fails, the pre-rendered HTML
  // simply stays, so a network error no longer means an empty page.
  const fill = (id, html) => {
    const el = document.getElementById(id);
    if (el && html) el.innerHTML = html;
  };

  const refresh = async () => {
    const need = id => !!document.getElementById(id);
    try {
      if (need('newsGrid') || need('homeNewsList')) {
        const news = await fetchJSON('/content/news.json');
        fill('newsGrid', newsGridHTML(news));
        fill('homeNewsList', newsGridHTML(news, 3));
      }
      if (need('buildEmpirical') || need('homeLabOutputs')) {
        const projects = await fetchJSON('/content/projects.json');
        Object.keys(BUILD_GROUPS).forEach(g => fill(g, buildGroupHTML(projects, g)));
        if (need('homeLabOutputs')) {
          const home = await fetchJSON('/content/homepage.json');
          fill('homeLabOutputs', labOutputsHTML(projects, home.featuredProjects));
        }
      }
      if (need('buildInitiatives')) fill('buildInitiatives', initiativesHTML(await fetchJSON('/content/initiatives.json')));
      if (need('pubList')) fill('pubList', publicationsHTML(await fetchJSON('/content/publications.json')));
      if (need('homeFeaturedPublications')) {
        const [pubs, home] = await Promise.all([fetchJSON('/content/publications.json'), fetchJSON('/content/homepage.json')]);
        fill('homeFeaturedPublications', publicationsHTML(pubs, home.featuredPublications));
      }
    } catch (e) {
      console.warn('Live refresh skipped; showing the pre-rendered version.', e);
    }
  };

  const renderDetailPage = async kind => {
    const root = document.getElementById('postRoot');
    if (!root) return;
    let item = null;
    if (new URLSearchParams(location.search).get('preview') === '1') {
      try { item = JSON.parse(sessionStorage.getItem('previewItem') || 'null'); } catch (e) { item = null; }
    }
    if (!item) {
      const slug = location.pathname.split('/').filter(Boolean).slice(-1)[0];
      try {
        const data = await fetchJSON(`/content/${kind}.json`);
        item = data.find(i => i.slug === slug && (i.status || i.publishStatus) !== 'archived');
      } catch (e) {
        console.warn('Live refresh skipped; showing the pre-rendered version.', e);
        return;
      }
    }
    if (!item) {
      if (!root.textContent.trim()) root.innerHTML = `<p class="load-error">This page isn't available.</p>`;
      return;
    }
    document.title = item.seoTitle || `${item.title} — Yao Xie`;
    root.innerHTML = detailHTML(kind, item);
  };

  // ---------- Enquiry form (Work With Me) ----------
  // No third-party form service: the form opens the visitor's email app
  // with a structured message. Nothing is stored or sent by this site.
  const setupEnquiry = () => {
    const form = document.getElementById('enquiryForm');
    if (!form) return;
    const params = new URLSearchParams(location.search);
    const type = params.get('type');
    const project = safeSlug(params.get('project'));
    if (type && form.elements.type) {
      const opt = [...form.elements.type.options].find(o => o.value === type);
      if (opt) form.elements.type.value = type;
    }
    if (project && form.elements.message && !form.elements.message.value) {
      form.elements.message.value = `I'm interested in: ${project.replace(/-/g, ' ')}\n\n`;
    }
    const note = document.getElementById('enquiryNote');
    const btn = form.querySelector('button[type="submit"]');
    const say = (msg, ok) => { if (!note) return; note.textContent = msg; note.hidden = false; note.classList.toggle('is-error', !ok); };
    const key = form.elements.access_key ? form.elements.access_key.value.trim() : '';
    if (!key) {
      if (btn) btn.disabled = true;
      say('The form is not switched on yet. Please message me on LinkedIn for now.', false);
      return;
    }
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (!form.reportValidity()) return;
      if (form.elements.botcheck && form.elements.botcheck.checked) return;
      const f = form.elements;
      const val = n => (f[n] && f[n].value ? f[n].value.trim() : '');
      const data = {
        access_key: key,
        subject: `${val('type')}: ${val('org') || val('name')} (via website)`,
        from_name: 'toyaoxie.github.io',
        name: val('name'),
        email: val('email'),
        replyto: val('email'),
        organisation: val('org'),
        about: val('type'),
        message: val('message'),
        botcheck: false,
      };
      if (project) data.project = project;
      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      try {
        const res = await fetch(form.action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(data),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || out.success === false) throw new Error(out.message || res.status);
        form.reset();
        say('Thank you. Your message has been sent, and I will reply by email.', true);
      } catch (e) {
        say('Sorry, the message could not be sent. Please try again in a moment, or message me on LinkedIn.', false);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Send message →'; }
      }
    });
  };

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
    refresh();
    const root = document.getElementById('postRoot');
    if (root && ['news', 'projects', 'initiatives'].includes(root.dataset.kind)) renderDetailPage(root.dataset.kind);
    setupEnquiry();
  });
}
