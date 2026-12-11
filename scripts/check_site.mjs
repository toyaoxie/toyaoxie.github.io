// Site integrity checks run in CI on every push / PR (no dependencies).
// Fails the build when something would silently blank part of the site.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
const errors = [];
const err = m => errors.push(m);

// 1. JavaScript must parse.
for (const f of ['assets/site.js', 'admin/js/admin.js']) {
  try { execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'pipe' }); }
  catch (e) { err(`${f}: syntax error\n${e.stderr}`); }
}

// 2. Content JSON must parse and every published item needs a page.
const kinds = { news: 'status', projects: 'publishStatus', initiatives: 'publishStatus', publications: 'status' };
for (const [kind, statusKey] of Object.entries(kinds)) {
  let data;
  try { data = JSON.parse(readFileSync(join(root, 'content', `${kind}.json`), 'utf8')); }
  catch (e) { err(`content/${kind}.json: ${e.message}`); continue; }
  if (!Array.isArray(data)) { err(`content/${kind}.json must be an array`); continue; }
  const seen = new Set();
  for (const item of data) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(item.slug || '')) err(`${kind}: bad slug ${JSON.stringify(item.slug)}`);
    if (seen.has(item.slug)) err(`${kind}: duplicate slug ${item.slug}`);
    seen.add(item.slug);
    if (!item.title) err(`${kind}/${item.slug}: missing title`);
    const published = (item[statusKey] || item.status) === 'published';
    if (published && kind !== 'publications' && !existsSync(join(root, kind, item.slug, 'index.html')))
      err(`${kind}/${item.slug}: published but ${kind}/${item.slug}/index.html is missing`);
    if (kind === 'news' && published && !/^\d{4}-\d{2}(-\d{2})?$/.test(item.date || '')) err(`news/${item.slug}: bad date ${item.date}`);
  }
}
try { JSON.parse(readFileSync(join(root, 'content/homepage.json'), 'utf8')); } catch (e) { err(`content/homepage.json: ${e.message}`); }

// 2b. Substack cache: links must point at Substack over https.
try {
  const sub = JSON.parse(readFileSync(join(root, 'content/substack.json'), 'utf8'));
  if (!Array.isArray(sub)) err('content/substack.json must be an array');
  else for (const p of sub) if (!/^https:\/\/[a-z0-9-]+\.substack\.com\//.test(p.url || '')) err(`content/substack.json: unexpected url ${p.url}`);
} catch (e) { if (e.code !== 'ENOENT') err(`content/substack.json: ${e.message}`); }

// 3. HTML pages: CSP present, no inline scripts, no third-party scripts/styles, safe new-tab links.
function walk(dir) {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    if (n.startsWith('.') || n === 'node_modules') return [];
    return statSync(p).isDirectory() ? walk(p) : (n.endsWith('.html') ? [p] : []);
  });
}
for (const file of walk(root)) {
  const rel = relative(root, file);
  const html = readFileSync(file, 'utf8');
  if (!/<meta http-equiv="Content-Security-Policy"/.test(html)) err(`${rel}: missing CSP meta`);
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html.replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g, ''))) err(`${rel}: inline <script> (blocked by CSP)`);
  for (const m of html.matchAll(/<(script|link)\b[^>]*(src|href)="(https?:)?\/\/[^"]+"[^>]*>/gi)) {
    if (/rel="(canonical|alternate|me|preconnect)"/.test(m[0])) continue;
    if (!/integrity="sha(256|384|512)-/.test(m[0])) err(`${rel}: third-party ${m[1]} without SRI: ${m[0].slice(0, 120)}`);
  }
  for (const m of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/gi))
    if (!/rel="[^"]*noopener/.test(m[0])) err(`${rel}: target=_blank without rel=noopener`);
  if (/on(click|load|error|mouseover|submit)=/i.test(html)) err(`${rel}: inline event handler (blocked by CSP)`);
}

// 4. No secrets committed.
const secretRe = /(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{32,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => /\.(js|mjs|json|html|md|yml|yaml|txt|css)$/.test(f));
for (const f of tracked) { if (secretRe.test(readFileSync(join(root, f), 'utf8'))) err(`${f}: looks like it contains a secret`); }

if (errors.length) { console.error(`✗ ${errors.length} problem(s):\n- ` + errors.join('\n- ')); process.exit(1); }
console.log('✓ site checks passed');
