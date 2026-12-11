# Security

This is a static site on GitHub Pages. If you find a security problem, please report it privately through
[GitHub's private vulnerability reporting](https://github.com/toyaoxie/toyaoxie.github.io/security/advisories/new)
rather than opening a public issue.

## What protects the site

- **Content-Security-Policy** (meta tag on every page): scripts only from this origin, no inline scripts,
  no plugins, framing limited to YouTube embeds. The admin page only talks to `api.github.com`.
- **No third-party CSS/JS at runtime**: fonts (Fontsource, OFL) and Font Awesome (Free licence) are
  self-hosted under `assets/vendor/`, so no CDN can change what runs here and visitors' IPs are not sent to font CDNs.
- **Escaped rendering**: `assets/site.js` escapes every value read from `content/*.json`.
- **Pre-rendered content**: `scripts/build.mjs` writes content into the HTML, so pages still show their content if JavaScript or the JSON fetch fails.
- **CI** (`.github/workflows/site-checks.yml` → `scripts/check_site.mjs`): JS syntax, JSON validity,
  every published item has a page, CSP present, no inline scripts, SRI on any external asset,
  `rel="noopener"` on new-tab links, and a secret scan.
- **Admin token**: the `/admin/` CMS keeps the GitHub token in `sessionStorage` unless "Remember on this device" is ticked.
  Use a fine-grained token limited to this repository with *Contents: read & write* only, and give it an expiry date.

## Limits of GitHub Pages

Pages cannot send custom HTTP headers, so `frame-ancestors`, HSTS preload and `X-Content-Type-Options`
cannot be set here. If those become necessary, put the site behind Cloudflare (free plan) and add them there.
