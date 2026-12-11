"""One-off / re-runnable: normalise <head> security + asset tags across every HTML page."""
import re, pathlib, hashlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
ver = hashlib.sha256((ROOT/'assets/site.js').read_bytes()).hexdigest()[:10]
CSP_SITE = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: https:; font-src 'self'; connect-src 'self'; "
            "frame-src https://www.youtube-nocookie.com https://www.youtube.com; media-src 'self' https:; "
            "object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests")
CSP_ADMIN = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
             "img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self' https://api.github.com; "
             "frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'")
for f in sorted(ROOT.rglob('*.html')):
    if '.git' in f.parts: continue
    s = f.read_text(); o = s
    admin = 'admin' in f.relative_to(ROOT).parts
    s = re.sub(r'<link[^>]*fonts\.googleapis\.com/css2[^>]*>', '<link rel="stylesheet" href="/assets/vendor/fonts.css">', s)
    s = re.sub(r'<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*preconnect[^>]*>\s*', '', s)
    s = re.sub(r'<link[^>]*cdnjs\.cloudflare\.com/ajax/libs/font-awesome/[^>]*>', '<link rel="stylesheet" href="/assets/vendor/fontawesome/css/all.min.css">', s)
    s = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\s*', '', s)
    s = re.sub(r'<meta name="referrer"[^>]*>\s*', '', s)
    sec = f'<meta http-equiv="Content-Security-Policy" content="{CSP_ADMIN if admin else CSP_SITE}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n'
    s = re.sub(r'(<meta charset="UTF-8">\s*)', lambda m: m.group(1).rstrip() + '\n' + sec, s, count=1, flags=re.I)
    # drop inline boot scripts; site.js boots itself
    s = re.sub(r'<script>\s*render\w+\([^)]*\);\s*</script>', '', s)
    s = re.sub(r'/assets/site\.js(\?v=[\w-]+)?', f'/assets/site.js?v={ver}', s)
    # postRoot gets an explicit kind
    m = re.search(r'renderDetailPage\("(\w+)"\)', o)
    if m and 'data-kind' not in s:
        s = s.replace('<div id="postRoot">', f'<div id="postRoot" data-kind="{m.group(1)}">')
    # rel=noopener on new-tab links
    def fix(a):
        t = a.group(0)
        if 'target="_blank"' not in t: return t
        if 'rel=' in t: return re.sub(r'rel="([^"]*)"', lambda r: 'rel="%s"' % ' '.join(sorted(set(r.group(1).split()) | {'noopener', 'noreferrer'})), t)
        return t[:-1] + ' rel="noopener noreferrer">'
    s = re.sub(r'<a\b[^>]*>', fix, s)
    if s != o:
        f.write_text(s); print('updated', f.relative_to(ROOT))
