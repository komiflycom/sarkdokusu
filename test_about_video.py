"""Hakkımızda video ayarlarının derlenen sayfaya yansıması (build-seo.js, örnek veriyle)."""
import os, re, subprocess, sys, json, shutil
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
fails = []
def check(n, c, extra=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c or not extra else ' — ' + str(extra)))
    if not c: fails.append(n)
env = dict(os.environ, SEO_DATA_FILE='test/seed.json')
subprocess.run(['node', 'build-seo.js'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, check=True)
def page(path): return open(os.path.join(ROOT, 'dist', path, 'index.html'), encoding='utf8').read()
h = page('hakkimizda')
v = re.findall(r'<video[^>]*>', h)
check('Hakkımızda: yüklenen video dosyası <video> olarak yazıldı', len(v) == 1 and '/storage/v1/object/public/site-assets/about/abc123.mp4' in v[0], v)
check('Hakkımızda: otomatik oynatma sessiz+döngülü', ' muted autoplay loop' in v[0])
fr = re.findall(r'<div class="company-video-frame" style="([^"]*)"', h)
check('Hakkımızda: genişlik %60 (540px), sağa hizalı, 9:16', len(fr) == 1 and 'min(100%,540px)' in fr[0] and 'justify-self:end' in fr[0] and 'aspect-ratio:9 / 16' in fr[0], fr)
check('Hakkımızda: yer "top" => video hikâye metninin üstünde', h.find('company-video-frame') < h.find('about-page-story"'))
check('Hakkımızda: konum (harita) bağlantısı duruyor', 'company-map-link' in h)
for l, p in [('en', 'en/about'), ('de', 'de/ueber-uns'), ('fr', 'fr/a-propos'), ('ar', 'ar/about')]:
    check('Hakkımızda %s: video var' % l, '<video' in page(p))
shutil.rmtree(os.path.join(ROOT, 'dist'), ignore_errors=True)
if os.path.exists(os.path.join(ROOT, 'seo-report.json')): pass
sys.exit(1 if fails else 0)
