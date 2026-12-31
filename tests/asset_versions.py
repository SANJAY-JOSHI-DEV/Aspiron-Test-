#!/usr/bin/env python3
"""A ?v= number must never be used again for a different file: a phone keeps a versioned file until the number changes (sw.js).
27 Dec 2026: chart.js?v=1 was used on 25 Dec and again on 27 Dec, and Orders did not open on the owner's phone.
Run before a pull request that changes a ?v= number (needs the full git history):  python3 tests/asset_versions.py"""
import base64, hashlib, re, subprocess, sys
git = lambda *a: subprocess.run(['git', *a], capture_output=True, text=True).stdout
REF = re.compile(r'(?:src|href)="([\w/.-]+\.(?:js|css))\?v=(\d+)"')
OLD = {('app22.js', '3'), ('cx/m-doubts.js', '1')}   # from before this check
bad = 0
for page in ['cp-dt764twzf54s5m.html', 'store.html', 'index.html']:
    cur = set(REF.findall(open(page, encoding='utf-8').read())) - OLD
    now = {k: git('hash-object', k[0]).strip() for k in cur}
    for c in git('log', '--first-parent', 'origin/main', '--since=60 days ago', '--format=%h', '--', page).split():
        for k in cur & set(REF.findall(git('show', c + ':' + page))):
            old = git('rev-parse', '--verify', '-q', c + ':' + k[0]).strip()
            if old and old != now[k]:
                print('USED BEFORE: %s?v=%s had other content in %s: give it a new number' % (*k, c)); bad += 1; cur.discard(k)
# index.html: every inline <script> must have its hash in script-src-elem (audit 2026-12-30), or the browser does not run it
page = open('index.html', encoding='utf-8').read()
have = set(re.findall(r"'sha256-([^']+)'", page))
want = {base64.b64encode(hashlib.sha256(x.encode()).digest()).decode() for x in re.findall(r'<script(?![^>]*\bsrc=)(?![^>]*ld\+json)[^>]*>(.*?)</script>', page, re.S)}
for h in sorted(want ^ have):
    print("CSP in index.html: %s 'sha256-%s'" % ('add' if h in want else 'remove', h)); bad += 1
# admin console: no eval, no inline script, no whole CDN host (audit 2026-12-31)
csp = re.search(r'Content-Security-Policy" content="([^"]+)"', open('cp-dt764twzf54s5m.html', encoding='utf-8').read())[1]
script = re.search(r'script-src ([^;]*)', csp)[1].split()
if "'unsafe-eval'" in script or "'unsafe-inline'" in script or re.search(r'https://cdn\.jsdelivr\.net(?=[ ;]|$)|\*\.supabase', csp):
    print('CSP in the admin page is looser than it was'); bad += 1
print('FAILED' if bad else 'ok'); sys.exit(1 if bad else 0)
