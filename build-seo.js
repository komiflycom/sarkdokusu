#!/usr/bin/env node
/* ==========================================================================
   ŞARK DOKUSU — SEO derleyici (bağımlılık yok, Node 18+)

   Kullanım:   node build-seo.js
   Çıktı:      dist/  klasörü  → sitenizin kökü olarak yayınlayın

   Üretilenler
   - Her dil için ayrı ana sayfa:  /  (tr)  /en/  /de/  /fr/  /ar/
     (çevrilmiş HTML, dile özel title/description, canonical, hreflang,
      Open Graph, Twitter, JSON-LD)
   - Her ürün için her dilde ayrı sayfa:  /p/<slug>/  /en/p/<slug>/ ...
     (Product + BreadcrumbList JSON-LD, hreflang)
   - sitemap.xml (hreflang alternatifleriyle) ve robots.txt

   Ürünler/ayarlar Supabase'den çekilir (yalnızca herkese açık anon anahtar).
   Ürün ekleyip/değiştirdikten sonra tekrar çalıştırıp yayınlayın.

   Ortam değişkenleri (opsiyonel):
     SITE_URL=https://www.sarkdokusu.com   SEO_DATA_FILE=veri.json (çevrimdışı test)
     INCLUDE_UNTRANSLATED=0  → yalnızca çevirisi girilmiş dillerde sayfa üret
                               (varsayılan: HER ürün/kategori 5 dilde de üretilir; çevirisi yoksa Türkçe metin kullanılır)
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'dist');
const SITE = (process.env.SITE_URL || 'https://www.sarkdokusu.com').replace(/\/+$/, '');
const LANGS = ['tr', 'en', 'ar', 'de', 'fr'];
const LOCALE = { tr: 'tr_TR', en: 'en_US', ar: 'ar_AR', de: 'de_DE', fr: 'fr_FR' };
const LANG_NAME = { tr: 'Türkçe', en: 'English', ar: 'العربية', de: 'Deutsch', fr: 'Français' };
const SCHEMA_LANG = { tr: 'Turkish', en: 'English', ar: 'Arabic', de: 'German', fr: 'French' };

/* Google Search Console doğrulaması (DNS gerekmez):
   - HTML etiketi: kodu (yalnızca content="..." içindeki kısmı) gsc-token.txt dosyasına yazın
   - HTML dosyası: Google'ın verdiği google*.html dosyasını bu klasöre koyun, dist/ köküne kopyalanır */
let GSC_TOKEN = process.env.GSC_TOKEN || '';
try { if (!GSC_TOKEN) GSC_TOKEN = fs.readFileSync(path.join(__dirname, 'gsc-token.txt'), 'utf8').trim(); } catch (e) { /* dosya yok */ }
GSC_TOKEN = GSC_TOKEN.replace(/^google-site-verification=/, '').replace(/[^A-Za-z0-9_\-]/g, '');

const META_DESC = {
  tr: 'Şark Dokusu: özenle seçilmiş doğal ürünler, el emeği dokunuşlar ve sade bir koleksiyon. Üyelik gerekmez, WhatsApp üzerinden kolay sipariş.',
  en: 'Şark Dokusu: a curated collection of natural, handmade products made with traditional methods. No account needed — order easily via WhatsApp.',
  ar: 'شرق دوقوسو: مجموعة منتقاة من المنتجات الطبيعية المصنوعة يدويًا بأساليب تقليدية. لا حاجة لحساب، اطلب بسهولة عبر واتساب.',
  de: 'Şark Dokusu: eine ausgewählte Kollektion natürlicher, handgemachter Produkte nach traditionellen Methoden. Kein Konto nötig – einfach per WhatsApp bestellen.',
  fr: 'Şark Dokusu : une collection choisie de produits naturels faits main selon des méthodes traditionnelles. Sans compte, commandez facilement par WhatsApp.'
};
const BRAND_SUB = {
  tr: 'Doğal &amp; El Emeği', en: 'Natural &amp; Handmade', ar: 'طبيعي ويدوي',
  de: 'Natürlich &amp; Handgemacht', fr: 'Naturel &amp; Fait main'
};
const TRUST_ICONS = [
  '<path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 9-9h7v3a9 9 0 0 1-9 9h-1"></path><path d="M4 21c1-4 3-6 6-8"></path>',
  '<path d="M20 6 9 17l-5-5"></path>',
  '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"></path>'
];

/* ---------- yardımcılar ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (obj) => '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, '\\u003c') + '</script>';
const trunc = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const homePath = (l) => (l === 'tr' ? '/' : '/' + l + '/');
const aboutPath = (l) => ({ tr: '/hakkimizda/', en: '/en/about/', ar: '/ar/about/', de: '/de/ueber-uns/', fr: '/fr/a-propos/' })[l];
const url = (p) => SITE + p;

function slugify(s) {
  const map = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', I: 'i', Ö: 'o', Ş: 's', Ü: 'u' };
  return String(s || '').replace(/[çğıöşüÇĞİIÖŞÜ]/g, (c) => map[c])
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
const cleanId = (id) => String(id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'x';

function loadDict() {
  const src = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const el = () => ({ setAttribute() {}, classList: { toggle() {} }, appendChild() {}, addEventListener() {} });
  const sandbox = {
    window: {}, localStorage: { getItem() { return null; }, setItem() {} },
    document: { readyState: 'loading', title: '', documentElement: el(), body: el(),
      addEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; }, getElementById() { return null; } }
  };
  sandbox.window.document = sandbox.document;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const dict = sandbox.window.__sarkI18n && sandbox.window.__sarkI18n.DICT;
  if (!dict) throw new Error('i18n.js içinden sözlük okunamadı.');
  return dict;
}

function readConfig() {
  const src = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
  const g = (k) => (src.match(new RegExp(k + "\\s*:\\s*'([^']*)'")) || [])[1] || '';
  return { supabaseUrl: g('supabaseUrl'), supabaseKey: g('supabaseKey'), storeName: g('storeName'), whatsappNumber: g('whatsappNumber') };
}

async function loadData(cfg) {
  if (process.env.SEO_DATA_FILE) return JSON.parse(fs.readFileSync(process.env.SEO_DATA_FILE, 'utf8'));
  const headers = { apikey: cfg.supabaseKey, Authorization: 'Bearer ' + cfg.supabaseKey };
  const get = async (q) => {
    const r = await fetch(cfg.supabaseUrl + '/rest/v1/' + q, { headers });
    if (!r.ok) throw new Error(q + ' → HTTP ' + r.status);
    return r.json();
  };
  const out = { products: [], categories: [], settings: {} };
  try { out.products = await get('products?select=*&active=eq.true&order=created_at.desc'); } catch (e) { console.warn('! Ürünler alınamadı:', e.message); }
  try { out.categories = await get('categories?select=*'); } catch (e) { console.warn('! Kategoriler alınamadı:', e.message); }
  try { out.settings = (await get('site_settings?select=*&id=eq.1'))[0] || {}; } catch (e) { console.warn('! Site ayarları alınamadı:', e.message); }
  return out;
}

/* ---------- şablon çevirisi (data-i18n) ---------- */
function translateAttrs(html, dict) {
  return html.replace(/<([a-zA-Z0-9]+)\b([^>]*?)>/g, (m, tag, attrs) => {
    const km = attrs.match(/\sdata-i18n="([^"]+)"/);
    const prop = (attrs.match(/data-i18n-prop="([^"]+)"/) || [])[1];
    if (!km || !prop || prop === 'innerHTML' || prop === 'textContent') return m;
    const val = dict[km[1]];
    if (val == null) return m;
    const re = new RegExp('(\\s' + prop + '=")[^"]*(")');
    return re.test(attrs) ? '<' + tag + attrs.replace(re, (_, a, b) => a + esc(val) + b) + '>' : m;
  });
}
function translateText(html, dict) {
  const re = /<([a-zA-Z0-9]+)\b([^>]*\sdata-i18n="([^"]+)"[^>]*)>/g;
  let out = '', last = 0, m;
  while ((m = re.exec(html))) {
    const [full, tag, attrs, key] = m;
    const prop = (attrs.match(/data-i18n-prop="([^"]+)"/) || [])[1];
    if ((prop && prop !== 'innerHTML' && prop !== 'textContent') || ['input', 'img', 'meta', 'link'].includes(tag)) continue;
    const val = dict[key];
    if (val == null) continue;
    const start = m.index + full.length;
    const tok = new RegExp('<' + tag + '\\b|</' + tag + '>', 'g'); tok.lastIndex = start;
    let depth = 1, end = -1, t;
    while ((t = tok.exec(html))) { if (t[0][1] === '/') { if (--depth === 0) { end = t.index; break; } } else depth++; }
    if (end < 0) continue;
    out += html.slice(last, start) + (prop === 'innerHTML' ? val : esc(val));
    last = end; re.lastIndex = end;
  }
  return out + html.slice(last);
}
const translate = (html, dict) => translateText(translateAttrs(html, dict), dict);

/* ---------- ortak parçalar ---------- */
function absolutize(html) {
  return html
    .replace(/(href|src)="(style\.css|storefront\.css|heritage\.css|lite-supabase\.js|config\.js|i18n\.js|store\.js|logo\.png)(\?[^"]*)?"/g, (m, a, f, q) => a + '="/' + f + (q || '') + '"')
    .replace(/href="admin\.html"/g, 'href="/admin.html"')
    .replace(/<link rel="icon" href="logo.png"/, '<link rel="icon" href="/logo.png"');
}

function hreflangLinks(altUrls) {
  return LANGS.filter((l) => altUrls[l]).map((l) => '<link rel="alternate" hreflang="' + l + '" href="' + esc(altUrls[l]) + '">').join('\n  ') +
    '\n  <link rel="alternate" hreflang="x-default" href="' + esc(altUrls.tr) + '">';
}

function headBlock(o) {
  const lines = [
    '<title>' + esc(o.title) + '</title>',
    '<meta name="description" content="' + esc(o.description) + '">',
    o.keywords ? '<meta name="keywords" content="' + esc(o.keywords) + '">' : '',
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">',
    '<meta name="theme-color" content="#f5efe6">',
    GSC_TOKEN ? '<meta name="google-site-verification" content="' + GSC_TOKEN + '">' : '',
    '<link rel="canonical" href="' + esc(o.canonical) + '">',
    hreflangLinks(o.alt),
    '<meta property="og:type" content="' + (o.ogType || 'website') + '">',
    '<meta property="og:site_name" content="' + esc(o.brand) + '">',
    '<meta property="og:title" content="' + esc(o.title) + '">',
    '<meta property="og:description" content="' + esc(o.description) + '">',
    '<meta property="og:url" content="' + esc(o.canonical) + '">',
    '<meta property="og:locale" content="' + LOCALE[o.lang] + '">',
    LANGS.filter((l) => l !== o.lang).map((l) => '<meta property="og:locale:alternate" content="' + LOCALE[l] + '">').join('\n  '),
    '<meta property="og:image" content="' + esc(o.image) + '">',
    '<meta property="og:image:alt" content="' + esc(o.imageAlt) + '">',
    '<meta name="twitter:card" content="' + (o.twCard || 'summary') + '">',
    '<meta name="twitter:title" content="' + esc(o.title) + '">',
    '<meta name="twitter:description" content="' + esc(o.description) + '">',
    '<meta name="twitter:image" content="' + esc(o.image) + '">',
    '<link rel="apple-touch-icon" href="/logo.png">'
  ];
  return lines.filter(Boolean).join('\n  ') + '\n  ' + (o.ld || []).map(jsonLd).join('\n  ');
}

function langNav(lang, altPaths) {
  return '<nav class="seo-langs" aria-label="Languages">' + LANGS.filter((l) => altPaths[l]).map((l) =>
    '<a href="' + esc(altPaths[l]) + '" hreflang="' + l + '" lang="' + l + '"' + (l === lang ? ' aria-current="true"' : '') + '>' + LANG_NAME[l] + '</a>').join('') + '</nav>';
}

function formatPrice(v, lang) {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !isFinite(n)) return '';
  try { return new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(n); }
  catch (e) { return n.toFixed(2); }
}
const currencyOf = () => 'USD';

function imageUrl(cfg, p, field) {
  const v = p[field || 'image_url'];
  if (!v || typeof v !== 'string' || /^data:/i.test(v)) return '';
  if (/^https?:\/\//i.test(v)) return v;
  return cfg.supabaseUrl + '/storage/v1/object/public/product-images/' + v.replace(/^\/+/, '');
}
function productImageList(cfg, p) {
  let list = p.images;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = null; } }
  const raw = Array.isArray(list) && list.length ? list : [p.image_url, p.image_url_2];
  const out = [];
  raw.forEach((v) => {
    if (typeof v !== 'string' || !v.trim()) return;
    const u = imageUrl(cfg, { _x: v.trim() }, '_x');
    if (u && out.indexOf(u) === -1) out.push(u);
  });
  return out.slice(0, 8);
}
const hasOwn = (p, l, f) => typeof p[f + '_' + l] === 'string' && p[f + '_' + l].trim() !== '';
const INCLUDE_UNTRANSLATED = process.env.INCLUDE_UNTRANSLATED !== '0';
/* Varsayılan: tüm diller (site:alanadi aramasında her dilde görünsün). INCLUDE_UNTRANSLATED=0 ise yalnızca adı girilmiş diller */
const availLangs = (p) => LANGS.filter((l) => l === 'tr' || INCLUDE_UNTRANSLATED || hasOwn(p, l, 'name'));
/* Önce yöneticinin slug'ı, sonra o dilin adı; Arapça gibi Latin harfe dönmeyenlerde EN, sonra TR */
const pSlug = (p, l) => slugify(p['slug_' + l]) || slugify(p['name_' + l]) || slugify(p.slug_en) || slugify(p.name_en) || slugify(p.slug_tr) || slugify(p.name_tr || p.name) || 'urun';
const pName = (p, l, dict) => p['name_' + l] || p.name || p.name_tr || dict[l]['product.unnamed'];
const pDesc = (p, l) => p['desc_' + l] || p.description || p.desc_tr || '';

/* ---------- kategori yardımcıları ---------- */
const cName = (c, l) => (typeof c['name_' + l] === 'string' && c['name_' + l].trim()) || c.name_tr || c.name || '';
const cSlug = (c, l) => slugify(c['slug_' + l]) || slugify(c['name_' + l]) || slugify(c.name_en) || slugify(c.name_tr || c.name) || 'kategori';
const sameId = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

function safeHttpUrl(value) {
  try { const u = new URL(String(value || '').trim()); return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : ''; }
  catch (e) { return ''; }
}
function videoEmbedUrl(value) {
  const raw = safeHttpUrl(value); if (!raw) return '';
  try {
    const u = new URL(raw), host = u.hostname.toLowerCase(); let id = '';
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) id = u.pathname.split('/').filter(Boolean)[0] || '';
    else if (host.includes('youtube.com')) id = u.searchParams.get('v') || ((u.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/) || [])[1] || '');
    else if (host.includes('vimeo.com')) { id = (u.pathname.match(/\/(?:video\/)?(\d+)/) || [])[1] || ''; if (id) return 'https://player.vimeo.com/video/' + id; }
    if (id && /^[A-Za-z0-9_-]{6,}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
  } catch (e) {}
  return '';
}
function aboutStoryHtml(items, lang) {
  const story = (items || []).find((it) => it && it.type === 'story');
  if (!story) return '';
  const title = story['title_' + lang] || story.title_tr || '';
  const desc = story['desc_' + lang] || story.desc_tr || '';
  if (!title && !desc) return '';
  const kicker = lang === 'tr' ? 'ŞARK DOKUSU’NUN HİKÂYESİ' : lang === 'ar' ? 'حكاية ŞARK DOKUSU' : lang === 'de' ? 'DIE GESCHICHTE VON ŞARK DOKUSU' : lang === 'fr' ? 'L’HISTOIRE DE ŞARK DOKUSU' : 'THE STORY OF ŞARK DOKUSU';
  return '<section id="about-story-content" class="about-story-content"><div class="wrap about-story-inner"><p class="about-story-kicker">' + esc(kicker) + '</p>' + (title ? '<h2>' + esc(title) + '</h2>' : '') + (desc ? '<p>' + esc(desc) + '</p>' : '') + '</div></section>';
}
function companyMediaHtml(items, lang) {
  const story = (items || []).find((it) => it && it.type === 'story'); if (!story) return '';
  const video = videoEmbedUrl(story.video_url), map = safeHttpUrl(story.location_url); if (!video && !map) return '';
  const title = lang === 'en' ? 'Visit our store' : lang === 'ar' ? 'زيارة متجرنا' : lang === 'de' ? 'Besuchen Sie unser Geschäft' : lang === 'fr' ? 'Visitez notre boutique' : 'Mağazamızı Tanıyın';
  const mapText = lang === 'en' ? 'View our location on the map' : lang === 'ar' ? 'عرض موقعنا على الخريطة' : lang === 'de' ? 'Standort auf der Karte anzeigen' : lang === 'fr' ? 'Voir notre emplacement sur la carte' : 'Firma Konumunu Haritada Gör';
  return '<section id="company-media-section" class="company-media-section"><div class="wrap company-media-inner">' +
    (video ? '<h2>' + esc(title) + '</h2><div class="company-video-frame"><iframe src="' + esc(video) + '" title="Firma ve mağaza tanıtım videosu" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>' : '') +
    (map ? '<a class="btn company-map-link" href="' + esc(map) + '" target="_blank" rel="noopener noreferrer">' + esc(mapText) + '</a>' : '') + '</div></section>';
}

function socials(settings) {
  const out = [];
  const add = (v, base) => { if (!v) return; v = String(v).trim(); if (/^https?:\/\//i.test(v)) out.push(v); else if (base) out.push(base + v.replace(/^@/, '')); };
  add(settings.instagram, 'https://www.instagram.com/');
  add(settings.facebook, null); add(settings.youtube, null);
  return out;
}

/* ---------- ana akış ---------- */
(async function main() {
  const cfg = readConfig();
  const DICT = loadDict();
  const data = await loadData(cfg);
  const settings = data.settings || {};
  const productsAll = (data.products || []).filter((p) => p && p.id != null);
  let catList = (data.categories || []).filter((c) => c && c.id != null && c.active !== false);
  if (!catList.length) { /* categories tablosu boşsa ürünlerin düz metin kategorilerinden türet (vitrin ile aynı davranış) */
    const seen = {};
    productsAll.forEach((p) => {
      const n = String(p.category || '').trim(); if (!n || seen[n]) return; seen[n] = 1;
      const o = { id: slugify(n) || ('k' + Object.keys(seen).length), parent_id: null, _derivedName: n };
      LANGS.forEach((l) => { o['name_' + l] = n; });
      catList.push(o);
    });
  }
  const cats = {}; catList.forEach((c) => { cats[c.id] = c; });
  const today = new Date().toISOString().slice(0, 10);
  const phone = '+' + String(settings.whatsapp || cfg.whatsappNumber || '').replace(/\D/g, '');

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  ['style.css', 'storefront.css', 'heritage.css', 'lite-supabase.js', 'config.js', 'i18n.js', 'store.js', 'admin.html', 'admin.js', 'logo.png'].forEach((f) => fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f)));

  ['CNAME', '.nojekyll'].forEach((f) => { if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f)); });
  fs.readdirSync(ROOT).filter((f) => /^google[0-9a-f]+\.html$/i.test(f)).forEach((f) => fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f)));
  const template = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const headerHtml = (template.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
  const footerHtml = (template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/) || [''])[0];
  const logo = url('/logo.png');

  /* Ürün adres tablosu: id → { lang → yol } */
  const products = (data.products || []).filter((p) => p && p.id != null);
  const ppath = {};
  products.forEach((p) => {
    ppath[p.id] = {};
    availLangs(p).forEach((l) => {
      const slug = pSlug(p, l) + '-' + cleanId(p.id);
      ppath[p.id][l] = (l === 'tr' ? '' : '/' + l) + '/p/' + slug + '/';
    });
  });
  const homeAlt = {}; LANGS.forEach((l) => { homeAlt[l] = homePath(l); });

  /* Kategori ağacı: alt kategorilerdeki ürünler üst kategori sayfasında da listelenir */
  const catChildren = (id) => catList.filter((c) => sameId(c.parent_id, id));
  const catDescIds = (id, guard) => { guard = guard || 0; let out = [String(id)]; if (guard > 8) return out; catChildren(id).forEach((c) => { out = out.concat(catDescIds(c.id, guard + 1)); }); return out; };
  const productInCat = (p, c) => {
    const ids = catDescIds(c.id);
    if (p.category_id !== null && p.category_id !== undefined && ids.indexOf(String(p.category_id)) >= 0) return true;
    const n = String(p.category || '').trim();
    return !!n && catDescIds(c.id).some((id) => { const cc = cats[id] || catList.find((x) => String(x.id) === id); return cc && (cc.name_tr === n || cc._derivedName === n); });
  };
  const catPathOf = (c) => { const arr = []; let cur = c, g = 0; while (cur && g++ < 8) { arr.unshift(cur); cur = cur.parent_id ? (cats[cur.parent_id] || null) : null; } return arr; };
  /* Ürünü olmayan kategori için sayfa üretilmez (boş/ince sayfa Google'da zarar verir); ürün eklenince bir sonraki derlemede otomatik oluşur */
  const catProducts = {};
  catList.forEach((c) => { catProducts[c.id] = products.filter((p) => productInCat(p, c)); });
  const activeCats = catList.filter((c) => catProducts[c.id].length > 0);
  const cpath = {};
  activeCats.forEach((c) => {
    cpath[c.id] = {};
    LANGS.forEach((l) => { if (catProducts[c.id].some((p) => ppath[p.id][l])) cpath[c.id][l] = (l === 'tr' ? '' : '/' + l) + '/k/' + cSlug(c, l) + '-' + cleanId(c.id) + '/'; });
  });
  const abs = (obj) => { const o = {}; LANGS.forEach((l) => { if (obj[l]) o[l] = url(obj[l]); }); return o; };
  const write = (rel, content) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };

  const sitemap = [];
  const smEntry = (altPaths, lastmod, prio, freq) => LANGS.filter((l) => altPaths[l]).map((l) =>
    '  <url>\n    <loc>' + esc(url(altPaths[l])) + '</loc>\n    <lastmod>' + lastmod + '</lastmod>\n    <changefreq>' + freq + '</changefreq>\n    <priority>' + prio + '</priority>\n' +
    LANGS.filter((k) => altPaths[k]).map((k) => '    <xhtml:link rel="alternate" hreflang="' + k + '" href="' + esc(url(altPaths[k])) + '"/>').join('\n') +
    '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + esc(url(altPaths.tr)) + '"/>\n  </url>').join('\n');

  /* ===== Ana sayfalar ===== */
  LANGS.forEach((lang) => {
    const dict = DICT[lang];
    const nm = settings.store_name_i18n && typeof settings.store_name_i18n === 'object' ? settings.store_name_i18n : null;
    const brand = (nm && (nm[lang] || nm.tr)) || settings.store_name || cfg.storeName || 'Şark Dokusu';
    let html = absolutize(template);
    html = html.replace(/<html lang="[^"]*"[^>]*>/, '<html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">');
    html = html.replace(/\s*<title>[\s\S]*?<\/title>/, '')
      .replace(/\s*<meta name="description"[^>]*>/, '').replace(/\s*<meta name="theme-color"[^>]*>/, '')
      .replace(/\s*<meta property="og:[^>]*>/g, '').replace(/\s*<link rel="canonical"[^>]*>/, '');
    html = translate(html, dict);
    /* Hakkımızda bağlantıları artık diline uygun bağımsız sayfaya gider. */
    html = html.replace(/href="#hakkimizda"/g, 'href="' + aboutPath(lang) + '"')
      .replace(/href="hakkimizda\/"/g, 'href="' + aboutPath(lang) + '"');
    html = html.replace(/(<span class="brand-sub">)[^<]*(<\/span>)/g, '$1' + BRAND_SUB[lang] + '$2');
    if (lang === 'ar') html = html.replace('<body>', '<body class="is-rtl">');

    /* Güven şeridi: panelden girilen maddeleri statik HTML'e göm */
    let items = settings.about_items;
    try { if (typeof items === 'string') items = JSON.parse(items); } catch (e) { items = null; }
    if (Array.isArray(items) && items.length) {
      const cards = items.filter((it) => !it || it.type !== 'story' && it.type !== 'hero_background').map((it, i) => {
        const t = it['title_' + lang] || it.title_tr || '', d = it['desc_' + lang] || it.desc_tr || '';
        if (!t && !d) return '';
        return '<div class="trust-item"><span class="ti-mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
          TRUST_ICONS[i % 3] + '</svg></span><div><h3>' + esc(t) + '</h3><p>' + esc(d) + '</p></div></div>';
      }).join('');
      html = html.replace(/(<div class="trust-grid">)[\s\S]*?(<\/div>\s*<\/div>\s*<\/section>)/, '$1' + cards + '$2');
    }

    /* Taranabilir ürün bağlantıları + dil bağlantıları */
    const links = products.filter((p) => ppath[p.id][lang]).map((p) => '<li><a href="' + esc(ppath[p.id][lang]) + '">' + esc(pName(p, lang, DICT)) + '</a></li>').join('');
    const catLinks = activeCats.filter((c) => cpath[c.id][lang]).map((c) => '<li><a href="' + esc(cpath[c.id][lang]) + '">' + esc(cName(c, lang)) + '</a></li>').join('');
    const seoSection = '<section class="seo-products" aria-labelledby="seo-products-h"><div class="wrap">' +
      (catLinks ? '<h2 id="seo-categories-h">' + esc(dict['cat.menu']) + '</h2><ul class="seo-links seo-cat-links">' + catLinks + '</ul>' : '') +
      (links ? '<h2 id="seo-products-h" style="margin-top:28px">' + esc(dict['catalog.title']) + '</h2><ul class="seo-links">' + links + '</ul>' : '') +
      langNav(lang, homeAlt) + '</div></section>';
    html = html.replace('</main>', seoSection + '\n  </main>');

    const title = dict['page.title'].replace(/Şark Dokusu/g, brand);
    const ld = [
      { '@context': 'https://schema.org', '@type': 'Organization', '@id': SITE + '/#organization', name: brand, url: SITE + '/', logo: logo,
        sameAs: socials(settings),
        contactPoint: [{ '@type': 'ContactPoint', telephone: phone, contactType: 'customer service', availableLanguage: LANGS.map((l) => SCHEMA_LANG[l]) }] },
      { '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE + '/#website', url: SITE + '/', name: brand, inLanguage: lang, publisher: { '@id': SITE + '/#organization' } },
      { '@context': 'https://schema.org', '@type': 'WebPage', url: url(homePath(lang)), name: title, description: META_DESC[lang], inLanguage: lang, isPartOf: { '@id': SITE + '/#website' } }
    ];
    if (products.some((p) => ppath[p.id][lang])) ld.push({ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: products.filter((p) => ppath[p.id][lang]).slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: url(ppath[p.id][lang]), name: pName(p, lang, DICT) })) });

    const head = headBlock({ lang, title, description: META_DESC[lang], canonical: url(homePath(lang)), alt: abs(homeAlt), brand, image: logo, imageAlt: brand, ld });
    html = html.replace('</head>', '  ' + head + '\n</head>');
    html = html.replace('<script src="/config.js', '<script>window.SARK_PAGE_LANG=' + JSON.stringify(lang) + ';window.SARK_LANG_URLS=' + JSON.stringify(homeAlt) + ';</script>\n  <script src="/config.js');
    write(lang === 'tr' ? 'index.html' : lang + '/index.html', html);
  });
  sitemap.push(smEntry(homeAlt, today, '1.0', 'weekly'));

  /* ===== Bağımsız Hakkımızda sayfaları (5 dil) ===== */
  const aboutAlt = {}; LANGS.forEach((l) => { aboutAlt[l] = aboutPath(l); });
  const aboutItems = (() => {
    let v = settings.about_items;
    try { if (typeof v === 'string') v = JSON.parse(v); } catch (e) { v = []; }
    return Array.isArray(v) ? v : [];
  })();
  const storyItem = aboutItems.find((it) => it && it.type === 'story') || {};
  const aboutTitles = {
    tr: 'Hakkımızda', en: 'About Us', ar: 'من نحن', de: 'Über uns', fr: 'À propos'
  };
  const aboutDescriptions = {
    tr: 'Şark Dokusu’nu, hikâyemizi ve firmamızı yakından tanıyın.',
    en: 'Discover Şark Dokusu, our story and our company.',
    ar: 'تعرّف على Şark Dokusu وقصتنا وشركتنا.',
    de: 'Lernen Sie Şark Dokusu, unsere Geschichte und unser Unternehmen kennen.',
    fr: 'Découvrez Şark Dokusu, notre histoire et notre entreprise.'
  };
  const aboutHomeLabels = { tr: 'Ana sayfa', en: 'Home', ar: 'الرئيسية', de: 'Startseite', fr: 'Accueil' };
  const aboutCollectionLabels = { tr: 'Koleksiyon', en: 'Collection', ar: 'المجموعة', de: 'Kollektion', fr: 'Collection' };
  const aboutStoryTitles = { tr: 'Hikâyemiz', en: 'Our Story', ar: 'قصتنا', de: 'Unsere Geschichte', fr: 'Notre histoire' };
  const aboutTrust = aboutItems.filter((it) => it && it.type !== 'story' && it.type !== 'hero_background').map((it) => ({
    title: (it['title_' + 'tr'] || it.title_tr || ''),
    item: it
  }));
  LANGS.forEach((lang) => {
    const brandMap = settings.store_name_i18n && typeof settings.store_name_i18n === 'object' ? settings.store_name_i18n : null;
    const brand = (brandMap && (brandMap[lang] || brandMap.tr)) || settings.store_name || cfg.storeName || 'Şark Dokusu';
    const storyTitle = storyItem['title_' + lang] || storyItem.title_tr || '';
    const storyDesc = storyItem['desc_' + lang] || storyItem.desc_tr || '';
    const cards = aboutTrust.map(({ item }, i) => {
      const title = item['title_' + lang] || item.title_tr || '';
      const desc = item['desc_' + lang] || item.desc_tr || '';
      if (!title && !desc) return '';
      return '<article class="about-card"><h2>' + esc(title) + '</h2>' + (desc ? '<p>' + esc(desc) + '</p>' : '') + '</article>';
    }).join('');
    const media = companyMediaHtml(aboutItems, lang);
    const pageUrl = url(aboutPath(lang));
    const pageTitle = aboutTitles[lang] + ' | ' + brand;
    const ld = [
      { '@context': 'https://schema.org', '@type': 'AboutPage', '@id': pageUrl + '#about', url: pageUrl, name: pageTitle, description: aboutDescriptions[lang], inLanguage: lang, isPartOf: { '@id': SITE + '/#website' }, about: { '@id': SITE + '/#organization' } }
    ];
    const head = headBlock({ lang, title: pageTitle, description: aboutDescriptions[lang], canonical: pageUrl, alt: abs(aboutAlt), brand, image: logo, imageAlt: brand, ld });
    const rtl = lang === 'ar';
    const home = homePath(lang);
    const html = '<!doctype html>\n<html lang="' + lang + '" dir="' + (rtl ? 'rtl' : 'ltr') + '"' + (rtl ? ' class="is-rtl"' : '') + '>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + head + '\n<link rel="icon" href="/logo.png" type="image/png">\n<link rel="stylesheet" href="/style.css?v=fix5">\n<link rel="stylesheet" href="/storefront.css?v=heritage2">\n<link rel="stylesheet" href="/heritage.css?v=7">\n<style>body{background:#f8f5ef}.about-page{min-height:65vh;padding:56px 0 72px}.about-page-head{text-align:center;max-width:850px;margin:0 auto 38px}.about-page-head .eyebrow{letter-spacing:.16em;text-transform:uppercase;color:#9b7b4c}.about-page-head h1{font-family:"Cormorant Garamond",Georgia,serif;font-size:clamp(42px,6vw,66px);margin:10px 0;color:#20382d}.about-page-story{max-width:900px;margin:0 auto 34px;padding:34px 38px;background:#fff;border:1px solid #e8dfd1;border-radius:18px;box-shadow:0 14px 40px rgba(48,38,23,.06)}.about-page-story h2{font-family:"Cormorant Garamond",Georgia,serif;font-size:34px;margin:0 0 14px}.about-page-story p,.about-card p{line-height:1.85;color:#5b625b;white-space:pre-line}.about-page-cards{max-width:1000px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}.about-card{background:#fff;border:1px solid #e8dfd1;border-radius:16px;padding:24px}.about-card h2{font-family:"Cormorant Garamond",Georgia,serif;margin:0 0 8px;color:#20382d}.about-page .company-media-inner{max-width:900px;margin:32px auto 0}.about-page .company-video-frame{overflow:hidden;border-radius:18px}.about-page-nav{display:flex;align-items:center;justify-content:center;gap:24px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid #e8dfd1;background:#fff}.about-brand{display:inline-flex;align-items:center;gap:10px;margin-inline-end:auto;font-weight:700;color:#20382d!important}.about-brand img{width:44px;height:44px;object-fit:contain}.about-page-nav a,.about-page-langs a{color:#294437;text-decoration:none}.about-page-langs{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;padding:18px}.about-page-langs a[aria-current=true]{font-weight:700;text-decoration:underline}.about-back{display:inline-block;margin-top:28px}.about-page-footer{text-align:center;padding:24px;color:#73776f;border-top:1px solid #e8dfd1}@media(max-width:600px){.about-page{padding:34px 0 50px}.about-page-story{padding:24px 20px}}</style>\n</head>\n<body>\n<nav class="about-page-nav"><a class="about-brand" href="' + esc(home) + '"><img src="/logo.png" alt="" width="44" height="44"><span>' + esc(brand) + '</span></a><a href="' + esc(home) + '">' + esc(aboutHomeLabels[lang]) + '</a><a href="' + esc(home) + '#koleksiyon">' + esc(aboutCollectionLabels[lang]) + '</a></nav>\n<main class="about-page"><div class="wrap"><header class="about-page-head"><p class="eyebrow">' + esc(brand) + '</p><h1>' + esc(aboutTitles[lang]) + '</h1><p>' + esc(aboutDescriptions[lang]) + '</p></header>' +
      ((storyTitle || storyDesc) ? '<section class="about-page-story"><h2>' + esc(storyTitle || aboutStoryTitles[lang]) + '</h2>' + (storyDesc ? '<p>' + esc(storyDesc) + '</p>' : '') + '</section>' : '') +
      (cards ? '<section class="about-page-cards" aria-label="' + esc(aboutTitles[lang]) + '">' + cards + '</section>' : '') +
      media + '<p style="text-align:center"><a class="btn about-back" href="' + esc(home) + '">' + esc(aboutHomeLabels[lang]) + '</a></p></div></main>\n<nav class="about-page-langs" aria-label="Languages">' + LANGS.map((l) => '<a href="' + esc(aboutPath(l)) + '" hreflang="' + l + '" lang="' + l + '"' + (l === lang ? ' aria-current="true"' : '') + '>' + LANG_NAME[l] + '</a>').join('') + '</nav>\n<footer class="about-page-footer">© ' + new Date().getFullYear() + ' ' + esc(brand) + '</footer>\n</body>\n</html>';
    write(aboutPath(lang).replace(/^\//, '') + 'index.html', html);
  });
  sitemap.push(smEntry(aboutAlt, today, '0.7', 'monthly'));

  /* Mağaza (store.js) kart tıklamasında doğru ürün adresine gitsin diye: ürün id -> dil -> yol */
  write('product-urls.json', JSON.stringify(ppath));

  /* ===== Ürün sayfaları ===== */
  const pageRecords = [];
  products.forEach((p) => {
    const altPaths = ppath[p.id];
    const lastmod = String(p.updated_at || p.created_at || today).slice(0, 10);
    LANGS.forEach((lang) => {
      if (!altPaths[lang]) return;
      const dict = DICT[lang];
      const nm = settings.store_name_i18n && typeof settings.store_name_i18n === 'object' ? settings.store_name_i18n : null;
      const brand = (nm && (nm[lang] || nm.tr)) || settings.store_name || cfg.storeName || 'Şark Dokusu';
      const name = pName(p, lang, DICT), desc = pDesc(p, lang);
      const gallery = productImageList(cfg, p);
      const img = gallery[0] || '';
      const catObj = cats[p.category_id] || null;
      const cat = catObj ? cName(catObj, lang) : (p.category || '');
      const catHref = catObj && cpath[catObj.id] && cpath[catObj.id][lang] ? cpath[catObj.id][lang] : '';
      const stock = Number(p.stock), hasStock = p.stock !== null && p.stock !== undefined && p.stock !== '' && isFinite(stock);
      const out = hasStock && stock <= 0;
      const hidePrice = p.show_price === false;          // fiyatı gizli ürün: fiyat/Offer yazılmaz, WhatsApp'tan sorulur
      const price = hidePrice ? '' : formatPrice(p.price, lang);
      const pageUrl = url(altPaths[lang]);
      const title = hasOwn(p, lang, 'seo_title') ? p['seo_title_' + lang].trim() : trunc(name, 55) + ' | ' + brand;
      const alt = hasOwn(p, lang, 'image_alt') ? p['image_alt_' + lang].trim() : name;
      const description = hasOwn(p, lang, 'seo_description') ? p['seo_description_' + lang].trim() : trunc(desc || (name + ' — ' + META_DESC[lang]), 158);
      const msg = [(hidePrice ? dict['wa.support_greeting'] : dict['wa.greeting']).replace('{store}', brand), '', dict['wa.product'].replace('{name}', name), hidePrice ? dict['wa.price_ask'] : (price ? dict['wa.price'].replace('{price}', price) : ''), pageUrl].filter((x, i) => x || i === 1).join('\n');
      const wa = 'https://wa.me/' + String(settings.whatsapp || cfg.whatsappNumber).replace(/\D/g, '') + '?text=' + encodeURIComponent(msg);

      const ld = [
        { '@context': 'https://schema.org', '@type': 'Product', '@id': pageUrl + '#product', name, description: desc || description, sku: String(p.id),
          image: gallery.length ? gallery : undefined, brand: { '@type': 'Brand', name: brand }, category: cat || undefined, inLanguage: lang,
          offers: !hidePrice && Number.isFinite(Number(p.price)) && p.price !== '' && p.price !== null ? {
            '@type': 'Offer', url: pageUrl, price: Number(p.price).toFixed(2), priceCurrency: currencyOf(lang),
            availability: out ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition',
            seller: { '@type': 'Organization', name: brand } } : undefined },
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: brand, item: url(homePath(lang)) },
          { '@type': 'ListItem', position: 2, name: dict['catalog.title'], item: url(homePath(lang)) + '#koleksiyon' }]
          .concat(catHref ? [{ '@type': 'ListItem', position: 3, name: cat, item: url(catHref) }] : [])
          .concat([{ '@type': 'ListItem', position: catHref ? 4 : 3, name: name, item: pageUrl }]) }
      ];
      const head = headBlock({ lang, title, description, canonical: pageUrl, alt: abs(altPaths), brand, image: img || logo, imageAlt: alt, keywords: hasOwn(p, lang, 'seo_keywords') ? p['seo_keywords_' + lang].trim() : '', ogType: 'product', twCard: img ? 'summary_large_image' : 'summary', ld });

      const home = homePath(lang);
      let header = translate(absolutize(headerHtml.replace(/<div class="header-search"[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/, '')), dict).replace(/(<span class="brand-sub">)[^<]*(<\/span>)/, '$1' + BRAND_SUB[lang] + '$2')
        .replace(/href="\.\/"/, 'href="' + home + '"').replace(/href="#koleksiyon"/g, 'href="' + home + '#koleksiyon"').replace(/href="#hakkimizda"/g, 'href="' + aboutPath(lang) + '"').replace(/href="hakkimizda\/"/g, 'href="' + aboutPath(lang) + '"');
      let footer = translate(absolutize(footerHtml), dict).replace(/(<span class="brand-sub">)[^<]*(<\/span>)/, '$1' + BRAND_SUB[lang] + '$2')
        .replace(/href="\.\/"/, 'href="' + home + '"').replace(/href="#koleksiyon"/g, 'href="' + home + '#koleksiyon"').replace(/href="#hakkimizda"/g, 'href="' + aboutPath(lang) + '"').replace(/href="hakkimizda\/"/g, 'href="' + aboutPath(lang) + '"')
        .replace(/<span id="year">[^<]*<\/span>/, new Date().getFullYear());
      const stockTxt = hasStock ? (out ? dict['stock.out'] : dict['stock.in']) : '';

      const page = '<!doctype html>\n<html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  ' + head +
        '\n  <link rel="icon" href="/logo.png" type="image/png">\n  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">\n  <link rel="stylesheet" href="/style.css?v=fix5">\n  <link rel="stylesheet" href="/storefront.css?v=ty1">\n</head>\n<body' + (lang === 'ar' ? ' class="is-rtl"' : '') + '>\n  ' + header +
        '\n  <main class="product-page"><div class="wrap">\n    <nav class="breadcrumb" aria-label="breadcrumb"><a href="' + home + '">' + esc(brand) + '</a> › <a href="' + home + '#koleksiyon">' + esc(dict['catalog.title']) + '</a> › ' + (catHref ? '<a href="' + esc(catHref) + '">' + esc(cat) + '</a> › ' : '') + '<span>' + esc(name) + '</span></nav>\n    <article class="pp-grid">\n      ' +
        (img ? '<img class="pp-img" src="' + esc(img) + '" alt="' + esc(alt) + '" width="800" height="800" decoding="async">' : '<div class="pp-img" role="img" aria-label="' + esc(alt) + '" style="aspect-ratio:1/1"></div>') +
        '\n      <div class="pp-info">\n        ' + (cat ? '<p class="pp-cat">' + (catHref ? '<a href="' + esc(catHref) + '">' + esc(cat) + '</a>' : esc(cat)) + '</p>' : '') + '<h1>' + esc(name) + '</h1>\n        ' + (hidePrice ? '<p class="pp-price price-ask">' + esc(dict['price.ask']) + '</p>' : price ? '<p class="pp-price">' + esc(price) + '</p>' : '') +
        (stockTxt ? '<p class="pp-stock">' + esc(stockTxt) + '</p>' : '') + (desc ? '<p class="pp-desc">' + esc(desc) + '</p>' : '') +
        '\n        <a class="btn" href="' + esc(wa) + '" rel="noopener" target="_blank">' + esc(dict[hidePrice ? 'product.price_btn' : 'product.order_btn']) + '</a>\n      </div>\n    </article>\n    ' + langNav(lang, altPaths) + '\n  </div></main>\n  ' + footer + '\n</body>\n</html>\n';
      write(altPaths[lang].replace(/^\//, '') + 'index.html', page);
      pageRecords.push({ id: p.id, lang, file: altPaths[lang].replace(/^\//, '') + 'index.html', url: pageUrl, title, description, hasImg: !!img });
    });
    sitemap.push(smEntry(altPaths, lastmod, '0.8', 'weekly'));
  });

  /* ===== Kategori sayfaları ===== */
  const catRecords = [];
  activeCats.forEach((c) => {
    const altPaths = cpath[c.id];
    const plist = catProducts[c.id];
    const lastmod = plist.map((p) => String(p.updated_at || p.created_at || today).slice(0, 10)).sort().pop() || today;
    LANGS.forEach((lang) => {
      if (!altPaths[lang]) return;
      const dict = DICT[lang];
      const nm = settings.store_name_i18n && typeof settings.store_name_i18n === 'object' ? settings.store_name_i18n : null;
      const brand = (nm && (nm[lang] || nm.tr)) || settings.store_name || cfg.storeName || 'Şark Dokusu';
      const name = cName(c, lang);
      const pageUrl = url(altPaths[lang]);
      const home = homePath(lang);
      const trail = catPathOf(c);
      const list = plist.filter((p) => ppath[p.id][lang]);
      const kids = catChildren(c.id).filter((k) => cpath[k.id] && cpath[k.id][lang]);
      const firstImg = list.map((p) => productImageList(cfg, p)[0]).filter(Boolean)[0] || '';
      const title = trunc(name, 55) + ' | ' + brand;
      const description = trunc(name + ' — ' + META_DESC[lang], 158);

      const crumbs = [{ n: brand, h: home }, { n: dict['catalog.title'], h: home + '#koleksiyon' }]
        .concat(trail.map((t) => ({ n: cName(t, lang), h: (cpath[t.id] && cpath[t.id][lang]) || '' })));
      const crumbHtml = crumbs.map((x, i) => (i === crumbs.length - 1 || !x.h) ? '<span>' + esc(x.n) + '</span>' : '<a href="' + esc(x.h) + '">' + esc(x.n) + '</a>').join(' › ');
      const ld = [
        { '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': pageUrl + '#collection', url: pageUrl, name, description, inLanguage: lang, isPartOf: { '@id': SITE + '/#website' },
          mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.slice(0, 100).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: url(ppath[p.id][lang]), name: pName(p, lang, DICT) })) } },
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.n, item: i === crumbs.length - 1 ? pageUrl : url(x.h) })) }
      ];
      const head = headBlock({ lang, title, description, canonical: pageUrl, alt: abs(altPaths), brand, image: firstImg || logo, imageAlt: name, ld, twCard: firstImg ? 'summary_large_image' : 'summary' });

      const fixLinks = (h) => h.replace(/(<span class="brand-sub">)[^<]*(<\/span>)/, '$1' + BRAND_SUB[lang] + '$2')
        .replace(/href="\.\/"/, 'href="' + home + '"').replace(/href="#koleksiyon"/g, 'href="' + home + '#koleksiyon"').replace(/href="#hakkimizda"/g, 'href="' + aboutPath(lang) + '"').replace(/href="hakkimizda\/"/g, 'href="' + aboutPath(lang) + '"');
      const header = fixLinks(translate(absolutize(headerHtml.replace(/<div class="header-search"[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/, '')), dict));
      const footer = fixLinks(translate(absolutize(footerHtml), dict)).replace(/<span id="year">[^<]*<\/span>/, new Date().getFullYear());

      const cards = list.map((p) => {
        const im = productImageList(cfg, p)[0] || '', pn = pName(p, lang, DICT), pr = p.show_price === false ? '' : formatPrice(p.price, lang);
        return '<li class="cat-card"><a href="' + esc(ppath[p.id][lang]) + '">' + (im ? '<img src="' + esc(im) + '" alt="' + esc(hasOwn(p, lang, 'image_alt') ? p['image_alt_' + lang].trim() : pn) + '" width="400" height="400" loading="lazy" decoding="async">' : '<span class="cat-card-ph" aria-hidden="true"></span>') +
          '<span class="cat-card-name">' + esc(pn) + '</span>' + (pr ? '<span class="cat-card-price">' + esc(pr) + '</span>' : '') + '</a></li>';
      }).join('');
      const kidsHtml = kids.length ? '<ul class="seo-links cat-kids">' + kids.map((k) => '<li><a href="' + esc(cpath[k.id][lang]) + '">' + esc(cName(k, lang)) + '</a></li>').join('') + '</ul>' : '';

      const page = '<!doctype html>\n<html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  ' + head +
        '\n  <link rel="icon" href="/logo.png" type="image/png">\n  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">\n  <link rel="stylesheet" href="/style.css?v=fix5">\n  <link rel="stylesheet" href="/storefront.css?v=ty1">\n</head>\n<body' + (lang === 'ar' ? ' class="is-rtl"' : '') + '>\n  ' + header +
        '\n  <main class="category-page"><div class="wrap">\n    <nav class="breadcrumb" aria-label="breadcrumb">' + crumbHtml + '</nav>\n    <h1>' + esc(name) + '</h1>\n    <p class="cat-sub">' + esc(dict['catalog.subtitle']) + ' <a href="' + esc(home + '#kategori=' + encodeURIComponent(c.id)) + '">' + esc(dict['cat.view_all']) + '</a></p>\n    ' + kidsHtml +
        '\n    <ul class="cat-grid">' + cards + '</ul>\n    ' + langNav(lang, altPaths) + '\n  </div></main>\n  ' + footer + '\n</body>\n</html>\n';
      write(altPaths[lang].replace(/^\//, '') + 'index.html', page);
      catRecords.push({ id: c.id, lang, file: altPaths[lang].replace(/^\//, '') + 'index.html', url: pageUrl, count: list.length });
    });
    sitemap.push(smEntry(altPaths, lastmod, '0.7', 'weekly'));
  });

  write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + sitemap.join('\n') + '\n</urlset>\n');
  write('robots.txt', 'User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /admin.js\n\nSitemap: ' + SITE + '/sitemap.xml\n');


  /* ===== Doğrulama raporu (üretilen dosyalar diskten geri okunur) ===== */
  const errors = [], warnings = [];
  const seenUrls = new Set();
  const smXml = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8');
  const smLocs = new Set((smXml.match(/<loc>[^<]*<\/loc>/g) || []).map((x) => x.slice(5, -6).replace(/&amp;/g, '&')));
  pageRecords.forEach((r) => {
    const tag = r.lang + ':' + r.id;
    if (seenUrls.has(r.url)) errors.push('Yinelenen URL: ' + r.url); seenUrls.add(r.url);
    const f = path.join(OUT, r.file);
    if (!fs.existsSync(f)) { errors.push('Dosya yok: ' + r.file); return; }
    const html = fs.readFileSync(f, 'utf8');
    if (html.indexOf('<link rel="canonical" href="' + esc(r.url) + '">') < 0) errors.push('Canonical hatalı/eksik (' + tag + ')');
    if (!/<h1>[^<]+<\/h1>/.test(html)) errors.push('H1 yok (' + tag + ')');
    if (!/"@type":"Product"/.test(html)) errors.push('Product şeması yok (' + tag + ')');
    if (!/"@type":"BreadcrumbList"/.test(html)) errors.push('BreadcrumbList yok (' + tag + ')');
    if (!smLocs.has(r.url)) errors.push('Sitemap\'te yok: ' + r.url);
    const hl = (html.match(/<link rel="alternate" hreflang="([a-z-]+)" href="([^"]+)">/g) || []).map((x) => x.match(/hreflang="([a-z-]+)" href="([^"]+)"/).slice(1));
    const expected = LANGS.filter((l) => ppath[r.id][l]);
    const got = hl.filter((h) => h[0] !== 'x-default').map((h) => h[0]);
    if (expected.join() !== got.join()) errors.push('hreflang kümesi uyuşmuyor (' + tag + '): beklenen ' + expected.join('/') + ' bulunan ' + got.join('/'));
    const self = hl.find((h) => h[0] === r.lang);
    if (!self || self[1] !== r.url) errors.push('hreflang kendi dilini göstermiyor (' + tag + ')');
    if (!hl.some((h) => h[0] === 'x-default')) errors.push('x-default yok (' + tag + ')');
    if (r.title.length > 70) warnings.push('Başlık uzun (' + r.title.length + ') ' + tag);
    if (r.description.length > 170) warnings.push('Açıklama uzun (' + r.description.length + ') ' + tag);
    if (!r.hasImg) warnings.push('Görsel yok ' + tag);
  });
  catRecords.forEach((r) => {
    const tag = 'kategori ' + r.lang + ':' + r.id;
    if (seenUrls.has(r.url)) errors.push('Yinelenen URL: ' + r.url); seenUrls.add(r.url);
    const f = path.join(OUT, r.file);
    if (!fs.existsSync(f)) { errors.push('Dosya yok: ' + r.file); return; }
    const html = fs.readFileSync(f, 'utf8');
    if (html.indexOf('<link rel="canonical" href="' + esc(r.url) + '">') < 0) errors.push('Canonical hatalı/eksik (' + tag + ')');
    if (!/<h1>[^<]+<\/h1>/.test(html)) errors.push('H1 yok (' + tag + ')');
    if (!smLocs.has(r.url)) errors.push('Sitemap\'te yok: ' + r.url);
    const hl = (html.match(/<link rel="alternate" hreflang="([a-z-]+)" href="([^"]+)">/g) || []).map((x) => x.match(/hreflang="([a-z-]+)" href="([^"]+)"/).slice(1));
    const self = hl.find((h) => h[0] === r.lang);
    if (!self || self[1] !== r.url) errors.push('hreflang kendi dilini göstermiyor (' + tag + ')');
    if (!hl.some((h) => h[0] === 'x-default')) errors.push('x-default yok (' + tag + ')');
  });
  LANGS.forEach((lang) => {
    const rel = aboutPath(lang).replace(/^\//, '') + 'index.html';
    const pageUrl = url(aboutPath(lang));
    const tag = 'Hakkımızda ' + lang;
    const file = path.join(OUT, rel);
    if (!fs.existsSync(file)) { errors.push('Dosya yok: ' + rel); return; }
    const html = fs.readFileSync(file, 'utf8');
    if (html.indexOf('<link rel="canonical" href="' + esc(pageUrl) + '">') < 0) errors.push('Canonical hatalı/eksik (' + tag + ')');
    if (!/<h1>[^<]+<\/h1>/.test(html)) errors.push('H1 yok (' + tag + ')');
    if (!/"@type":"AboutPage"/.test(html)) errors.push('AboutPage şeması yok (' + tag + ')');
    if (!smLocs.has(pageUrl)) errors.push("Sitemap'te yok: " + pageUrl);
    const hl = (html.match(/<link rel="alternate" hreflang="([a-z-]+)" href="([^"]+)">/g) || []).map((x) => x.match(/hreflang="([a-z-]+)" href="([^"]+)"/).slice(1));
    const self = hl.find((h) => h[0] === lang);
    if (!self || self[1] !== pageUrl) errors.push('hreflang kendi dilini göstermiyor (' + tag + ')');
    if (!hl.some((h) => h[0] === 'x-default')) errors.push('x-default yok (' + tag + ')');
  });
  const emptyCats = catList.filter((c) => !catProducts[c.id].length).map((c) => cName(c, 'tr'));
  const missing = { seo_title: [], seo_description: [], translation: {} };
  LANGS.forEach((l) => { missing.translation[l] = []; });
  products.forEach((p) => {
    availLangs(p).forEach((l) => {
      if (!hasOwn(p, l, 'seo_title')) missing.seo_title.push(p.id + ':' + l);
      if (!hasOwn(p, l, 'seo_description')) missing.seo_description.push(p.id + ':' + l);
    });
    LANGS.forEach((l) => { if (l !== 'tr' && (!hasOwn(p, l, 'name') || !hasOwn(p, l, 'desc'))) missing.translation[l].push(p.id); });
  });
  const report = {
    generated_at: new Date().toISOString(), site: SITE,
    products: products.length, product_pages: pageRecords.length,
    pages_per_language: LANGS.reduce((o, l) => { o[l] = pageRecords.filter((r) => r.lang === l).length; return o; }, {}),
    categories_total: catList.length, category_pages: catRecords.length,
    category_pages_per_language: LANGS.reduce((o, l) => { o[l] = catRecords.filter((r) => r.lang === l).length; return o; }, {}),
    empty_categories_skipped: emptyCats,
    sitemap_urls: smLocs.size,
    missing_stored_seo_title: missing.seo_title.length, missing_stored_seo_description: missing.seo_description.length,
    missing_translation_products: Object.fromEntries(Object.entries(missing.translation).map(([l, a]) => [l, a.length])),
    errors, warnings
  };
  try { fs.writeFileSync(path.join(ROOT, 'seo-report.json'), JSON.stringify(report, null, 2)); } catch (e) { /* salt okunur ortam */ }

  console.log('✓ dist/ hazır: ' + LANGS.length + ' ana sayfa + ' + LANGS.length + ' Hakkımızda sayfası + ' + pageRecords.length + ' ürün sayfası + ' + catRecords.length + ' kategori sayfası, sitemap.xml, robots.txt');
  if (emptyCats.length) console.log('  (Ürünü olmayan kategoriler atlandı: ' + emptyCats.join(', ') + ' — ürün eklenince otomatik oluşur)');
  if (!products.length) console.log('  (Uyarı: ürün bulunamadı — yalnızca ana sayfalar üretildi.)');
  console.log('  Sitemap URL: ' + smLocs.size + ' · eksik SEO başlığı (otomatik üretilecek): ' + report.missing_stored_seo_title + ' · çevirisi eksik ürün: ' + JSON.stringify(report.missing_translation_products));
  warnings.slice(0, 20).forEach((w) => console.log('  ! ' + w));
  if (errors.length) { errors.forEach((e) => console.error('  ✗ ' + e)); console.error('HATA: ' + errors.length + ' doğrulama hatası — yayın durduruldu.'); process.exit(1); }
  console.log('  ✓ doğrulama: canonical, hreflang, sitemap ve şema kontrolleri geçti');
})().catch((e) => { console.error('HATA:', e); process.exit(1); });
