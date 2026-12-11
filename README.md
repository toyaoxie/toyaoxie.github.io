# toyaoxie.github.io

Personal business & creative site of Yao Xie, served by GitHub Pages from `main`.

Six entries: Home · About · Research & Build (`build.html`) · Arts & Publishing (`write.html`) ·
Insights & Media (`news.html`) · Work With Me / Ventures (`work-with-me.html`).

- Content: `content/*.json` (edited directly or through `/admin/`). Contact details and links: `content/site.json`.
- Build: `node scripts/build.mjs` updates navigation, footer, security meta tags, pre-rendered content,
  `sitemap.xml` and `robots.txt`. It runs automatically on `main` after content changes.
- Checks: `node scripts/check_site.mjs` (also runs in CI on every pull request).
- Security notes: see `SECURITY.md`.
