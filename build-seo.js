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
let SITE = (process.env.SITE_URL || 'https://www.sarkdokusu.com').replace(/\/+$/, '');
let BING_TOKEN = '';
let CUSTOM_ROBOTS = '';
const LANGS = ['tr', 'en', 'ar', 'de', 'fr'];
const LOCALE = { tr: 'tr_TR', en: 'en_US', ar: 'ar_AR', de: 'de_DE', fr: 'fr_FR' };
const LANG_NAME = { tr: 'Türkçe', en: 'English', ar: 'العربية', de: 'Deutsch', fr: 'Français' };
const SCHEMA_LANG = { tr: 'Turkish', en: 'English', ar: 'Arabic', de: 'German', fr: 'French' };

/* Google Search Console doğrulaması (DNS gerekmez):
   - HTML etiketi: kodu (yalnızca content="..." içindeki kısmı) gsc-token.txt dosyasına yazın
   - HTML dosyası: Google'ın verdiği google*.html dosyasını bu klasöre koyun, dist/ köküne kopyalanır */
let GSC_TOKEN = process.env.GSC_TOKEN || '';
let GOOGLE_ANALYTICS_ID = '';
let GOOGLE_TAG_MANAGER_ID = '';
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
const returnPath = (l) => ({ tr: '/iade-politikasi/', en: '/en/return-policy/', ar: '/ar/return-policy/', de: '/de/rueckgabe/', fr: '/fr/politique-de-retour/' })[l];
const RETURN_DAYS = parseInt(process.env.RETURN_DAYS || '14', 10);          // iade/cayma süresi (gün)
const REFUND_DAYS = parseInt(process.env.REFUND_DAYS || '14', 10);          // ödeme iadesi süresi (gün)
const FEED_CURRENCY = process.env.FEED_CURRENCY || 'USD';                   // feed para birimi (örn. TRY)
const FEED_PRICE_RATE = parseFloat(process.env.FEED_PRICE_RATE || '1') || 1; // siteyi USD tutup feed'i TRY yapmak için kur (örn. 35.5): feed fiyatı = site fiyatı × kur
const FEED_INCLUDE_HIDDEN_PRICE = process.env.FEED_INCLUDE_HIDDEN_PRICE !== '0';  // fiyatı gizli ürünler de feed'e girer (kapatmak için: 0)
/* Kargo: virgülle ayrılmış ülke listesi (ISO kodu). Merchant Center'da hedeflediğiniz HER ülke burada olmalı; kargo yapmadığınız ülkeyi Merchant Center'dan kaldırın. */
const FEED_SHIP_COUNTRIES = (process.env.FEED_SHIP_COUNTRIES || process.env.FEED_SHIP_COUNTRY || 'TR').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
const FEED_SHIP_HOME = (process.env.FEED_SHIP_HOME || 'TR').toUpperCase();             // yurt içi ülke kodu
const FEED_SHIP_SERVICE = process.env.FEED_SHIP_SERVICE || 'Standart';                 // kargo hizmeti adı
const FEED_SHIP_PRICE = parseFloat(process.env.FEED_SHIP_PRICE || '0') || 0;           // yurt içi kargo ücreti (feed para biriminde; 0 = ücretsiz)
const FEED_SHIP_PRICE_INTL = parseFloat(process.env.FEED_SHIP_PRICE_INTL || process.env.FEED_SHIP_PRICE || '0') || 0; // yurt dışı kargo ücreti
const FEED_HANDLING_MIN = parseInt(process.env.FEED_HANDLING_MIN || '1', 10), FEED_HANDLING_MAX = parseInt(process.env.FEED_HANDLING_MAX || '3', 10);   // hazırlık süresi (iş günü)
const FEED_TRANSIT_MIN = parseInt(process.env.FEED_TRANSIT_MIN || '2', 10), FEED_TRANSIT_MAX = parseInt(process.env.FEED_TRANSIT_MAX || '5', 10);       // yurt içi teslimat süresi (iş günü)
const FEED_TRANSIT_MIN_INTL = parseInt(process.env.FEED_TRANSIT_MIN_INTL || '5', 10), FEED_TRANSIT_MAX_INTL = parseInt(process.env.FEED_TRANSIT_MAX_INTL || '12', 10); // yurt dışı teslimat süresi
const FEED_SIZE = process.env.FEED_SIZE || 'One Size';                                  // üründe beden alanı yoksa kullanılacak değer
const FEED_GENDER = process.env.FEED_GENDER || 'female';                                // male | female | unisex
const FEED_AGE_GROUP = process.env.FEED_AGE_GROUP || 'adult';                           // newborn | infant | toddler | kids | adult
const FEED_GOOGLE_CATEGORY = process.env.FEED_GOOGLE_CATEGORY || 'Apparel & Accessories > Clothing > Outerwear > Coats & Jackets';
/* Renk: önce ürünün color/renk alanı, yoksa ürün adından çıkarılır; bulunamazsa 'Çok renkli' */
const FEED_COLORS = [
  [/petrol/i, { tr: 'Petrol Mavisi', en: 'Petrol Blue', de: 'Petrolblau', fr: 'Bleu pétrole', ar: 'أزرق بترولي' }],
  [/z[uü]mr[uü]t|emerald|smaragd|[eé]meraude/i, { tr: 'Zümrüt Yeşili', en: 'Emerald Green', de: 'Smaragdgrün', fr: 'Vert émeraude', ar: 'أخضر زمردي' }],
  [/hardal|mustard|senf|moutarde/i, { tr: 'Hardal Sarısı', en: 'Mustard Yellow', de: 'Senfgelb', fr: 'Jaune moutarde', ar: 'أصفر خردلي' }],
  [/lacivert|navy|marine/i, { tr: 'Lacivert', en: 'Navy Blue', de: 'Marineblau', fr: 'Bleu marine', ar: 'كحلي' }],
  [/bordo|burgundy|bordeaux/i, { tr: 'Bordo', en: 'Burgundy', de: 'Bordeaux', fr: 'Bordeaux', ar: 'عنابي' }],
  [/k[ıi]rm[ıi]z[ıi]|\bred\b|\brot\b|rouge/i, { tr: 'Kırmızı', en: 'Red', de: 'Rot', fr: 'Rouge', ar: 'أحمر' }],
  [/siyah|black|schwarz|noir/i, { tr: 'Siyah', en: 'Black', de: 'Schwarz', fr: 'Noir', ar: 'أسود' }],
  [/beyaz|white|wei(ß|ss)|blanc/i, { tr: 'Beyaz', en: 'White', de: 'Weiß', fr: 'Blanc', ar: 'أبيض' }],
  [/ye[sş]il|green|gr[uü]n|vert/i, { tr: 'Yeşil', en: 'Green', de: 'Grün', fr: 'Vert', ar: 'أخضر' }],
  [/pembe|pink|rosa|rose\b/i, { tr: 'Pembe', en: 'Pink', de: 'Rosa', fr: 'Rose', ar: 'وردي' }],
  [/turuncu|orange/i, { tr: 'Turuncu', en: 'Orange', de: 'Orange', fr: 'Orange', ar: 'برتقالي' }],
  [/mor\b|purple|violet|lila/i, { tr: 'Mor', en: 'Purple', de: 'Lila', fr: 'Violet', ar: 'بنفسجي' }],
  [/kahve|brown|braun|marron/i, { tr: 'Kahverengi', en: 'Brown', de: 'Braun', fr: 'Marron', ar: 'بني' }],
  [/bej|beige/i, { tr: 'Bej', en: 'Beige', de: 'Beige', fr: 'Beige', ar: 'بيج' }],
  [/gri\b|gray|grey|grau/i, { tr: 'Gri', en: 'Grey', de: 'Grau', fr: 'Gris', ar: 'رمادي' }],
  [/sar[ıi]\b|yellow|gelb|jaune/i, { tr: 'Sarı', en: 'Yellow', de: 'Gelb', fr: 'Jaune', ar: 'أصفر' }],
  [/mavi|blue|blau|bleu/i, { tr: 'Mavi', en: 'Blue', de: 'Blau', fr: 'Bleu', ar: 'أزرق' }]
];
const FEED_COLOR_FALLBACK = { tr: 'Çok Renkli', en: 'Multicolor', de: 'Mehrfarbig', fr: 'Multicolore', ar: 'متعدد الألوان' };
const feedColor = (p, lang) => {
  const own = String(p['color_' + lang] || p.color || p.renk || '').trim();
  if (own) return own;
  const txt = [p.name_tr, p.name, p.name_en].filter(Boolean).join(' ');
  for (const [re, m] of FEED_COLORS) if (re.test(txt)) return m[lang] || m.en;
  return FEED_COLOR_FALLBACK[lang] || FEED_COLOR_FALLBACK.en;
};
/* Malzeme: önce ürünün material/malzeme alanı, yoksa yalnızca ürün adında açıkça yazıyorsa; tahmin yapılmaz */
const feedMaterial = (p, lang) => {
  const own = String(p['material_' + lang] || p.material || p.malzeme || '').trim();
  if (own) return own;
  if (/kadife|velvet/i.test([p.name_tr, p.name, p.name_en].filter(Boolean).join(' '))) return { tr: 'Kadife', en: 'Velvet', de: 'Samt', fr: 'Velours', ar: 'مخمل' }[lang];
  return '';
};
const feedSize = (p) => {
  const raw = p.size || p.sizes || p.beden;
  const v = Array.isArray(raw) ? raw.join('/') : String(raw || '').trim();
  return v || FEED_SIZE;
};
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
  if (!cfg.supabaseUrl || !cfg.supabaseKey) throw new Error('Supabase URL/anon anahtarı config.js içinde bulunamadı.');
  const headers = {
    apikey: cfg.supabaseKey,
    Authorization: 'Bearer ' + cfg.supabaseKey,
    'Range-Unit': 'items'
  };
  const PAGE_SIZE = 1000;
  const getAll = async (q) => {
    const rows = [];
    for (let start = 0; ; start += PAGE_SIZE) {
      const pageHeaders = { ...headers, Range: start + '-' + (start + PAGE_SIZE - 1) };
      const r = await fetch(cfg.supabaseUrl + '/rest/v1/' + q, { headers: pageHeaders });
      if (!r.ok) throw new Error(q + ' → HTTP ' + r.status);
      const page = await r.json();
      if (!Array.isArray(page)) throw new Error(q + ' → Supabase yanıtı liste değil.');
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return rows;
  };
  const getOne = async (q) => {
    const r = await fetch(cfg.supabaseUrl + '/rest/v1/' + q, { headers });
    if (!r.ok) throw new Error(q + ' → HTTP ' + r.status);
    return r.json();
  };

  // Ürün/kategori sorgusu başarısızsa boş sitemap üretip yayına alma.
  const products = await getAll('products?select=*&active=eq.true&order=created_at.desc');
  const categories = await getAll('categories?select=*');
  if (!products.length) throw new Error('Aktif ürün bulunamadı. Güvenlik için sitemap üretimi durduruldu; Supabase products tablosunu ve active alanını kontrol edin.');
  let settings = {};
  try { settings = (await getOne('site_settings?select=*&id=eq.1'))[0] || {}; }
  catch (e) { console.warn('! Site ayarları alınamadı (varsayılanlar kullanılacak):', e.message); }
  return { products, categories, settings };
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
    .replace(/(href|src)="(style\.css|storefront\.css|heritage\.css|lite-supabase\.js|config\.js|i18n\.js|store\.js|ortak\.js|logo\.png|logo-tam\.png)(\?[^"]*)?"/g, (m, a, f, q) => a + '="/' + f + (q || '') + '"')
    .replace(/href="admin\.html"/g, 'href="/admin.html"')
    .replace(/<link rel="icon" href="logo.png"/, '<link rel="icon" href="/logo.png"');
}

function hreflangLinks(altUrls) {
  return LANGS.filter((l) => altUrls[l]).map((l) => '<link rel="alternate" hreflang="' + l + '" href="' + esc(altUrls[l]) + '">').join('\n  ') +
    '\n  <link rel="alternate" hreflang="x-default" href="' + esc(altUrls.en || altUrls.tr) + '">';
}

function headBlock(o) {
  const lines = [
    '<title>' + esc(o.title) + '</title>',
    '<meta name="description" content="' + esc(o.description) + '">',
    o.keywords ? '<meta name="keywords" content="' + esc(o.keywords) + '">' : '',
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">',
    '<meta name="theme-color" content="#f5efe6">',
    GSC_TOKEN ? '<meta name="google-site-verification" content="' + esc(GSC_TOKEN) + '">' : '',
    BING_TOKEN ? '<meta name="msvalidate.01" content="' + esc(BING_TOKEN) + '">' : '',
    GOOGLE_ANALYTICS_ID ? '<script async src="https://www.googletagmanager.com/gtag/js?id='+esc(GOOGLE_ANALYTICS_ID)+'"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag(\'js\',new Date());gtag(\'config\',\''+esc(GOOGLE_ANALYTICS_ID)+'\');</script>' : '',
    GOOGLE_TAG_MANAGER_ID ? '<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({\'gtm.start\':new Date().getTime(),event:\'gtm.js\'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!=\'dataLayer\'?\'&l=\'+l:\'\';j.async=true;j.src=\'https://www.googletagmanager.com/gtm.js?id=\'+i+dl;f.parentNode.insertBefore(j,f);})(window,document,\'script\',\'dataLayer\',\''+esc(GOOGLE_TAG_MANAGER_ID)+'\');</script>' : '',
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

let TRY_RATE = 0;   // panelden girilen USD→TL kuru (0 = TR de USD)
const currencyOf = (lang) => (lang === 'tr' && TRY_RATE > 0 ? 'TRY' : 'USD');
const inCurrency = (v, lang) => Number(v) * (currencyOf(lang) === 'TRY' ? TRY_RATE : 1);
function formatPrice(v, lang) {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !isFinite(n)) return '';
  try { return new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-US', { style: 'currency', currency: currencyOf(lang), minimumFractionDigits: 2 }).format(inCurrency(n, lang)); }
  catch (e) { return n.toFixed(2); }
}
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
function companyVideoHtml(cfg, story) {
  const w = Math.max(30, Math.min(100, Number.isFinite(parseInt(story.video_width, 10)) ? parseInt(story.video_width, 10) : 100));
  const align = ['left', 'center', 'right'].includes(story.video_align) ? story.video_align : 'center';
  const ratio = ['auto', '16:9', '4:3', '1:1', '9:16'].includes(story.video_ratio) ? story.video_ratio : 'auto';
  const fp = String(story.video_file || '').trim();
  const file = fp && !fp.includes('..') ? (/^https?:\/\//i.test(fp) ? fp : cfg.supabaseUrl + '/storage/v1/object/public/site-assets/' + fp.replace(/^\/+/, '')) : '';
  const embed = file ? '' : videoEmbedUrl(story.video_url);
  if (!file && !embed) return '';
  const ar = ratio === 'auto' ? (file ? '' : '16 / 9') : ratio.replace(':', ' / ');
  const style = 'width:min(100%,' + Math.round(900 * w / 100) + 'px);justify-self:' + { left: 'start', center: 'center', right: 'end' }[align] + ';aspect-ratio:' + (ar || 'auto');
  const inner = file
    ? '<video src="' + esc(file) + '#t=0.1" controls playsinline preload="metadata"' + (story.video_autoplay === true ? ' muted autoplay loop' : '') + ' aria-label="Firma ve mağaza tanıtım videosu" style="display:block;width:100%;height:' + (ar ? '100%' : 'auto') + ';object-fit:contain"></video>'
    : '<iframe src="' + esc(embed) + '" title="Firma ve mağaza tanıtım videosu" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>';
  return '<div class="company-video-frame" style="' + style + '">' + inner + '</div>';
}
function companyMediaHtml(items, lang, cfg) {
  const story = (items || []).find((it) => it && it.type === 'story'); if (!story) return '';
  const videoHtml = [story].concat(Array.isArray(story.videos) ? story.videos : []).map((v) => companyVideoHtml(cfg || {}, v || {})).filter(Boolean).join(''), map = safeHttpUrl(story.location_url); if (!videoHtml && !map) return '';
  const title = lang === 'en' ? 'Visit our store' : lang === 'ar' ? 'زيارة متجرنا' : lang === 'de' ? 'Besuchen Sie unser Geschäft' : lang === 'fr' ? 'Visitez notre boutique' : 'Mağazamızı Tanıyın';
  const mapText = lang === 'en' ? 'View our location on the map' : lang === 'ar' ? 'عرض موقعنا على الخريطة' : lang === 'de' ? 'Standort auf der Karte anzeigen' : lang === 'fr' ? 'Voir notre emplacement sur la carte' : 'Firma Konumunu Haritada Gör';
  return '<section id="company-media-section" class="company-media-section"><div class="wrap company-media-inner">' +
    (videoHtml ? '<h2>' + esc(title) + '</h2>' + videoHtml : '') +
    (map ? '<a class="btn company-map-link" href="' + esc(map) + '" target="_blank" rel="noopener noreferrer">' + esc(mapText) + '</a>' : '') + '</div></section>';
}

const CONTACT_LABELS = {
  tr: { title: 'İletişim', address: 'Adres', phone: 'Telefon', email: 'E-posta' },
  en: { title: 'Contact', address: 'Address', phone: 'Phone', email: 'E-mail' },
  ar: { title: 'تواصل معنا', address: 'العنوان', phone: 'الهاتف', email: 'البريد الإلكتروني' },
  de: { title: 'Kontakt', address: 'Adresse', phone: 'Telefon', email: 'E-Mail' },
  fr: { title: 'Contact', address: 'Adresse', phone: 'Téléphone', email: 'E-mail' }
};
function contactHtml(settings, story, lang) {
  const L = CONTACT_LABELS[lang];
  const addr = String(settings.address || '').trim(), ph = String(settings.phone || '').trim();
  const wa = String(settings.whatsapp || '').replace(/\D/g, ''), em = String(settings.email || '').trim(), ig = String(settings.instagram || '').trim();
  const loc = safeHttpUrl((story || {}).location_url);
  const src = loc && /google\.[a-z.]+\/maps\/embed/.test(loc) ? loc : (addr ? 'https://maps.google.com/maps?q=' + encodeURIComponent(addr) + '&output=embed' : '');
  if (!addr && !ph && !wa && !em && !ig && !src) return '';
  const row = (label, inner) => '<p class="about-contact-row"><strong>' + esc(label) + ': </strong>' + inner + '</p>';
  const igUrl = ig ? (/^https?:\/\//i.test(ig) ? safeHttpUrl(ig) : 'https://www.instagram.com/' + ig.replace(/^@/, '')) : '';
  const igText = ig.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '@').replace(/\/$/, '');
  return '<section class="about-contact"><div class="about-contact-box"><div class="about-contact-info"><h2>' + esc(L.title) + '</h2>' +
    (addr ? row(L.address, esc(addr)) : '') +
    (ph ? row(L.phone, '<a href="tel:' + esc(ph.replace(/[^+\d]/g, '')) + '">' + esc(ph) + '</a>') : '') +
    (wa ? row('WhatsApp', '<a href="https://wa.me/' + wa + '" target="_blank" rel="noopener">+' + wa + '</a>') : '') +
    (em ? row(L.email, '<a href="mailto:' + esc(em) + '">' + esc(em) + '</a>') : '') +
    (igUrl ? row('Instagram', '<a href="' + esc(igUrl) + '" target="_blank" rel="noopener">' + esc(igText) + '</a>') : '') +
    '</div>' + (src ? '<div class="about-contact-map"><iframe src="' + esc(src) + '" title="' + esc(L.title) + '" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>' : '') + '</div></section>';
}

function socials(settings) {
  const out = [];
  const add = (v, base) => { if (!v) return; v = String(v).trim(); if (/^https?:\/\//i.test(v)) out.push(v); else if (base) out.push(base + v.replace(/^@/, '')); };
  add(settings.instagram, 'https://www.instagram.com/');
  add(settings.facebook, 'https://www.facebook.com/'); add(settings.youtube, 'https://www.youtube.com/@');
  return out;
}

/* ---------- ana akış ---------- */
(async function main() {
  const cfg = readConfig();
  const DICT = loadDict();
  const data = await loadData(cfg);
  const settings = data.settings || {};
  const configuredGsc=String(settings.google_site_verification||'').trim().replace(/^google-site-verification=/i,'').replace(/[^A-Za-z0-9_\-]/g,'');
  if(configuredGsc) GSC_TOKEN=configuredGsc;
  GOOGLE_ANALYTICS_ID=String(settings.google_analytics_id||'').trim();
  GOOGLE_TAG_MANAGER_ID=String(settings.google_tag_manager_id||'').trim().replace(/[^A-Za-z0-9-]/g,'');
  GOOGLE_ANALYTICS_ID=GOOGLE_ANALYTICS_ID.replace(/[^A-Za-z0-9-]/g,'');
  BING_TOKEN=String(settings.bing_site_verification||'').trim().replace(/^<meta[^>]+content=[\"']([^\"']+)[\"'][^>]*>$/i,'$1').replace(/[^A-Za-z0-9_-]/g,'');
  CUSTOM_ROBOTS=String(settings.robots_txt||'').trim();
  const canonicalBase=String(settings.canonical_base_url||'').trim();
  if(canonicalBase){try{const u=new URL(canonicalBase);if(u.protocol==='https:'||u.protocol==='http:') SITE=u.origin.replace(/\/+$/,'');}catch(e){console.warn('canonical_base_url geçersiz; SITE_URL kullanılacak.');}}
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
  ['style.css', 'storefront.css', 'heritage.css', 'lite-supabase.js', 'config.js', 'i18n.js', 'store.js', 'admin.html', 'admin.js', 'logo.png', 'logo-tam.png', 'ortak.js', 'kargo.json', 'sepet.js', 'pro.css', 'site-footer.js', 'urun.html', 'katalog.html', 'xml.html', 'veri.html'].forEach((f) => fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f)));

  ['CNAME', '.nojekyll'].forEach((f) => { if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f)); });
  fs.readdirSync(ROOT).filter((f) => /^google[0-9a-f]+\.html$/i.test(f)).forEach((f) => fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f)));
  const template = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const headerHtml = (template.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
  const footerHtml = (template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/) || [''])[0];
  const logo = url('/logo.png');

  /* Ürün adres tablosu: id → { lang → yol } */
  const shipCfg = (data.settings || {}).shipping_config || {};
  TRY_RATE = Number(shipCfg.try_rate) || 0;
  if (shipCfg.try_auto) {
    /* TCMB günlük USD döviz satış kuru. Alınamazsa elle girilen kur; o da yoksa derleme durur (USD yayınlanmasın). */
    try {
      let xml;
      if (process.env.TCMB_FILE) xml = fs.readFileSync(process.env.TCMB_FILE, 'utf8');
      else {
        const r = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        xml = await r.text();
      }
      const usd = (xml.match(/<Currency[^>]*CurrencyCode="USD"[^>]*>[\s\S]*?<\/Currency>/) || [''])[0];
      const rate = Number((usd.match(/<ForexSelling>([\d.]+)<\/ForexSelling>/) || [])[1]);
      if (!(rate > 0)) throw new Error('USD satış kuru bulunamadı');
      TRY_RATE = rate;
      console.log('  TCMB kuru: 1 USD = ' + rate + ' TL');
    } catch (e) {
      if (!(TRY_RATE > 0)) throw new Error('TCMB kuru alınamadı ve yedek kur girilmemiş: ' + e.message);
      console.warn('  ! TCMB kuru alınamadı (' + e.message + '), yedek kur kullanılıyor: ' + TRY_RATE);
    }
  }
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
  const RETURN_LABEL = { tr: 'İade Politikası', en: 'Return Policy', ar: 'سياسة الإرجاع', de: 'Rückgabe', fr: 'Politique de retour' };
  const write = (rel, content) => {
    if (/\.html$/.test(rel) && content.indexOf('footer-links') >= 0 && content.indexOf(returnPath('tr')) < 0 && content.indexOf('return-policy') < 0) {
      const lg = (content.match(/<html lang="([a-z]+)"/) || [])[1] || 'tr';
      content = content.replace(/(<li><a href="\/?admin\.html")/, '<li><a href="' + returnPath(lg) + '">' + RETURN_LABEL[lg] + '</a></li>$1');
    }
    if (/\.html$/.test(rel) && content.indexOf('</body>') >= 0) { /* ortak tasarım + alt bilgi tüm sayfalarda */
      if (content.indexOf('/pro.css') < 0) content = content.replace('</head>', '<link rel="stylesheet" href="/pro.css?v=1">\n</head>');
      if (content.indexOf('/config.js') < 0) content = content.replace('</body>', '<script src="/config.js"></script>\n</body>');
      if (content.indexOf('/site-footer.js') < 0) content = content.replace('</body>', '<script src="/site-footer.js?v=1"></script>\n</body>');
    }
    const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content);
  };

  const sitemap = [];
  const smEntry = (altPaths, lastmod, prio, freq) => LANGS.filter((l) => altPaths[l]).map((l) =>
    '  <url>\n    <loc>' + esc(url(altPaths[l])) + '</loc>\n    <lastmod>' + lastmod + '</lastmod>\n    <changefreq>' + freq + '</changefreq>\n    <priority>' + prio + '</priority>\n' +
    LANGS.filter((k) => altPaths[k]).map((k) => '    <xhtml:link rel="alternate" hreflang="' + k + '" href="' + esc(url(altPaths[k])) + '"/>').join('\n') +
    '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + esc(url(altPaths.en || altPaths.tr)) + '"/>\n  </url>').join('\n');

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
    const seoSection = '<section class="seo-products"><div class="wrap">' +
      (catLinks ? '<h2 id="seo-categories-h">' + esc(dict['cat.menu']) + '</h2><ul class="seo-links seo-cat-links">' + catLinks + '</ul>' : '') +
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
  const ABOUT_LIVE_JS = "(function(){\n  var C=__CFG__;\n  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}\n  function safe(u){try{var a=new URL(String(u||'').trim());return /^https?:$/.test(a.protocol)?a.href:'';}catch(e){return '';}}\n  function embed(v){var r=safe(v);if(!r)return '';try{var u=new URL(r),h=u.hostname.toLowerCase(),id='';\n    if(/(^|\\.)youtu\\.be$/.test(h))id=u.pathname.split('/').filter(Boolean)[0]||'';\n    else if(h.indexOf('youtube.com')>=0)id=u.searchParams.get('v')||((u.pathname.match(/\\/(?:embed|shorts)\\/([^/?]+)/)||[])[1]||'');\n    else if(h.indexOf('vimeo.com')>=0){id=(u.pathname.match(/\\/(?:video\\/)?(\\d+)/)||[])[1]||'';if(id)return 'https://player.vimeo.com/video/'+id;}\n    if(id&&/^[A-Za-z0-9_-]{6,}$/.test(id))return 'https://www.youtube-nocookie.com/embed/'+id;}catch(e){}return '';}\n  function build(items){\n    var story=(items||[]).find(function(i){return i&&i.type==='story';});if(!story)return;\n    var L=C.lang,title=story['title_'+L]||story.title_tr||'',desc=story['desc_'+L]||story.desc_tr||'';\n    var map=safe(story.location_url);\n    var head=document.querySelector('.about-page-head');if(!head)return;\n    ['.about-page-story','#company-media-section'].forEach(function(s){var o=document.querySelector(s);if(o)o.remove();});\n    function frame(v){\n      var fp=String(v.video_file||'').trim(),file=fp&&fp.indexOf('..')<0?(/^https?:\\/\\//i.test(fp)?fp:C.url+'/storage/v1/object/public/site-assets/'+fp.replace(/^\\/+/,'')):'';\n      var emb=file?'':embed(v.video_url);if(!file&&!emb)return null;\n      var w=Math.max(30,Math.min(100,parseInt(v.video_width,10)||100)),al={left:'start',center:'center',right:'end'}[v.video_align]||'center';\n      var ratio=['auto','16:9','4:3','1:1','9:16'].indexOf(v.video_ratio)>=0?v.video_ratio:'auto';\n      var ar=ratio==='auto'?(file?'':'16 / 9'):ratio.replace(':',' / ');\n      var fr=el('div','company-video-frame');\n      fr.style.cssText='width:min(100%,'+Math.round(900*w/100)+'px);justify-self:'+al+';aspect-ratio:'+(ar||'auto');\n      if(file){var x=document.createElement('video');x.src=file+\"#t=0.1\";x.controls=true;x.setAttribute('playsinline','');x.preload='metadata';\n        if(v.video_autoplay===true){x.muted=true;x.autoplay=true;x.loop=true;}\n        x.style.cssText='display:block;width:100%;height:'+(ar?'100%':'auto')+';object-fit:contain';fr.appendChild(x);}\n      else{var f=document.createElement('iframe');f.src=emb;f.title=C.mediaTitle;f.loading='lazy';f.allowFullscreen=true;\n        f.setAttribute('allow','autoplay; encrypted-media; picture-in-picture; fullscreen');f.referrerPolicy='strict-origin-when-cross-origin';fr.appendChild(f);}\n      return fr;\n    }\n    var frames=[story].concat(Array.isArray(story.videos)?story.videos:[]).map(function(v){return frame(v||{});}).filter(Boolean);\n    var media=null;\n    if(frames.length||map){\n      media=el('section','company-media-section');media.id='company-media-section';\n      var inner=el('div','wrap company-media-inner');media.appendChild(inner);\n      if(frames.length){inner.appendChild(el('h2','',C.mediaTitle));frames.forEach(function(f){inner.appendChild(f);});}\n      if(map){var a=el('a','btn company-map-link',C.mapText);a.href=map;a.target='_blank';a.rel='noopener noreferrer';inner.appendChild(a);}\n    }\n    var st=null;\n    if(title||desc){st=el('section','about-page-story');st.appendChild(el('h2','',title||C.storyTitle));if(desc)st.appendChild(el('p','',desc));}\n    var pl=['top','middle','bottom'].indexOf(story.video_placement)>=0?story.video_placement:'bottom';\n    var cards=document.querySelector('.about-page-cards'),back=document.querySelector('.about-back'),tail=back?back.parentNode:null;\n    var after=head;\n    if(media&&pl==='top'){after.after(media);after=media;}\n    if(st){after.after(st);after=st;}\n    if(media&&pl==='middle'){after.after(media);after=media;}\n    if(media&&pl==='bottom'){if(cards)cards.after(media);else if(tail)tail.before(media);else after.after(media);}\n  }\n  function contact(S,items){\n    var story=(items||[]).find(function(i){return i&&i.type==='story';})||{};\n    var old=document.querySelector('.about-contact');if(old)old.remove();\n    var addr=String(S.address||'').trim(),ph=String(S.phone||'').trim(),wa=String(S.whatsapp||'').replace(/\\D/g,''),em=String(S.email||'').trim(),ig=String(S.instagram||'').trim();\n    var loc=safe(story.location_url),src='';\n    if(loc&&/google\\.[a-z.]+\\/maps\\/embed/.test(loc))src=loc;else if(addr)src='https://maps.google.com/maps?q='+encodeURIComponent(addr)+'&output=embed';\n    if(!addr&&!ph&&!wa&&!em&&!ig&&!src)return;\n    var sec=el('section','about-contact'),box=el('div','about-contact-box');sec.appendChild(box);\n    var info=el('div','about-contact-info');info.appendChild(el('h2','',C.cl.title));\n    function row(label,node){var r=el('p','about-contact-row');r.appendChild(el('strong','',label+': '));r.appendChild(node);info.appendChild(r);}\n    if(addr)row(C.cl.address,document.createTextNode(addr));\n    if(ph){var a=el('a','',ph);a.href='tel:'+ph.replace(/[^+\\d]/g,'');row(C.cl.phone,a);}\n    if(wa){var w=el('a','','+'+wa);w.href='https://wa.me/'+wa;w.target='_blank';w.rel='noopener';row('WhatsApp',w);}\n    if(em){var m=el('a','',em);m.href='mailto:'+em;row(C.cl.email,m);}\n    if(ig){var u=/^https?:\\/\\//i.test(ig)?safe(ig):'https://www.instagram.com/'+ig.replace(/^@/,'');if(u){var i=el('a','',ig.replace(/^https?:\\/\\/(www\\.)?instagram\\.com\\//i,'@').replace(/\\/$/,''));i.href=u;i.target='_blank';i.rel='noopener';row('Instagram',i);}}\n    box.appendChild(info);\n    if(src){var mp=el('div','about-contact-map');var f=document.createElement('iframe');f.src=src;f.title=C.cl.title;f.loading='lazy';f.referrerPolicy='no-referrer-when-downgrade';f.allowFullscreen=true;mp.appendChild(f);box.appendChild(mp);}\n    var back=document.querySelector('.about-back'),tail=back?back.parentNode:null;\n    if(tail)tail.before(sec);else{var wr=document.querySelector('.about-page .wrap');if(wr)wr.appendChild(sec);}\n  }\n  fetch(C.url+'/rest/v1/site_settings?select=about_items,address,phone,whatsapp,email,instagram,facebook&id=eq.1',{headers:{apikey:C.key,Authorization:'Bearer '+C.key},cache:'no-store'})\n    .then(function(r){return r.ok?r.json():null;}).then(function(d){\n      if(!d||!d[0])return;var it=d[0].about_items;try{if(typeof it==='string')it=JSON.parse(it);}catch(e){return;}\n      if(Array.isArray(it))build(it);contact(d[0],Array.isArray(it)?it:[]);}).catch(function(){});\n})();\n";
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
    const media = companyMediaHtml(aboutItems, lang, cfg);
    const mediaPl = ['top', 'middle', 'bottom'].includes(storyItem.video_placement) ? storyItem.video_placement : 'bottom';
    const pageUrl = url(aboutPath(lang));
    const pageTitle = aboutTitles[lang] + ' | ' + brand;
    const ld = [
      { '@context': 'https://schema.org', '@type': 'AboutPage', '@id': pageUrl + '#about', url: pageUrl, name: pageTitle, description: aboutDescriptions[lang], inLanguage: lang, isPartOf: { '@id': SITE + '/#website' }, about: { '@id': SITE + '/#organization' } }
    ];
    const head = headBlock({ lang, title: pageTitle, description: aboutDescriptions[lang], canonical: pageUrl, alt: abs(aboutAlt), brand, image: logo, imageAlt: brand, ld });
    const rtl = lang === 'ar';
    const home = homePath(lang);
    const html = '<!doctype html>\n<html lang="' + lang + '" dir="' + (rtl ? 'rtl' : 'ltr') + '"' + (rtl ? ' class="is-rtl"' : '') + '>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + head + '\n<link rel="icon" href="/logo.png" type="image/png">\n<link rel="stylesheet" href="/style.css?v=fix5">\n<link rel="stylesheet" href="/storefront.css?v=logo2">\n<link rel="stylesheet" href="/heritage.css?v=7">\n<style>body{background:#f8f5ef}.about-page{min-height:65vh;padding:56px 0 72px}.about-page-head{text-align:center;max-width:850px;margin:0 auto 38px}.about-page-head .eyebrow{letter-spacing:.16em;text-transform:uppercase;color:#9b7b4c}.about-page-head h1{font-family:"Cormorant Garamond",Georgia,serif;font-size:clamp(42px,6vw,66px);margin:10px 0;color:#20382d}.about-page-story{max-width:900px;margin:0 auto 34px;padding:34px 38px;background:#fff;border:1px solid #e8dfd1;border-radius:18px;box-shadow:0 14px 40px rgba(48,38,23,.06)}.about-page-story h2{font-family:"Cormorant Garamond",Georgia,serif;font-size:34px;margin:0 0 14px}.about-page-story p,.about-card p{line-height:1.85;color:#5b625b;white-space:pre-line}.about-page-cards{max-width:1000px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}.about-card{background:#fff;border:1px solid #e8dfd1;border-radius:16px;padding:24px}.about-card h2{font-family:"Cormorant Garamond",Georgia,serif;margin:0 0 8px;color:#20382d}.about-page .company-media-inner{max-width:900px;margin:32px auto 0}.about-page .company-video-frame{overflow:hidden;border-radius:18px}.about-page-nav{display:flex;align-items:center;justify-content:center;gap:24px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid #e8dfd1;background:#fff}.about-brand{display:inline-flex;align-items:center;gap:10px;margin-inline-end:auto;font-weight:700;color:#20382d!important}.about-brand img{width:44px;height:44px;object-fit:contain}.about-page-nav a,.about-page-langs a{color:#294437;text-decoration:none}.about-page-langs{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;padding:18px}.about-page-langs a[aria-current=true]{font-weight:700;text-decoration:underline}.about-back{display:inline-block;margin-top:28px}.about-page-footer{text-align:center;padding:24px;color:#73776f;border-top:1px solid #e8dfd1}.about-contact{max-width:1000px;margin:34px auto 0}.about-contact-box{display:grid;grid-template-columns:1fr 1.2fr;gap:0;background:#fff;border:1px solid #e8dfd1;border-radius:18px;overflow:hidden;box-shadow:0 14px 40px rgba(48,38,23,.06)}.about-contact-info{padding:30px 32px}.about-contact-info h2{font-family:"Cormorant Garamond",Georgia,serif;font-size:32px;margin:0 0 14px;color:#20382d}.about-contact-row{margin:0 0 10px;line-height:1.7;color:#5b625b;overflow-wrap:anywhere}.about-contact-row a{color:#294437}.about-contact-map{min-height:300px}.about-contact-map iframe{display:block;width:100%;height:100%;min-height:300px;border:0}@media(max-width:700px){.about-contact-box{grid-template-columns:1fr}.about-contact-info{padding:22px 20px}}@media(max-width:600px){.about-page{padding:34px 0 50px}.about-page-story{padding:24px 20px}}</style>\n</head>\n<body>\n<nav class="about-page-nav"><a class="about-brand" href="' + esc(home) + '"><img src="/logo.png" alt="" width="44" height="44"><span>' + esc(brand) + '</span></a><a href="' + esc(home) + '">' + esc(aboutHomeLabels[lang]) + '</a><a href="' + esc(home) + '#koleksiyon">' + esc(aboutCollectionLabels[lang]) + '</a></nav>\n<main class="about-page"><div class="wrap"><header class="about-page-head"><p class="eyebrow">' + esc(brand) + '</p><h1>' + esc(aboutTitles[lang]) + '</h1><p>' + esc(aboutDescriptions[lang]) + '</p></header>' +
      (mediaPl === 'top' ? media : '') +
      ((storyTitle || storyDesc) ? '<section class="about-page-story"><h2>' + esc(storyTitle || aboutStoryTitles[lang]) + '</h2>' + (storyDesc ? '<p>' + esc(storyDesc) + '</p>' : '') + '</section>' : '') +
      (mediaPl === 'middle' ? media : '') +
      (cards ? '<section class="about-page-cards" aria-label="' + esc(aboutTitles[lang]) + '">' + cards + '</section>' : '') +
      (mediaPl === 'bottom' ? media : '') + contactHtml(settings, storyItem, lang) + '<p style="text-align:center"><a class="btn about-back" href="' + esc(home) + '">' + esc(aboutHomeLabels[lang]) + '</a></p></div></main>\n<nav class="about-page-langs" aria-label="Languages">' + LANGS.map((l) => '<a href="' + esc(aboutPath(l)) + '" hreflang="' + l + '" lang="' + l + '"' + (l === lang ? ' aria-current="true"' : '') + '>' + LANG_NAME[l] + '</a>').join('') + '</nav>\n<footer class="about-page-footer">© ' + new Date().getFullYear() + ' ' + esc(brand) + '</footer>\n<script>' + ABOUT_LIVE_JS.replace('__CFG__', JSON.stringify({ url: cfg.supabaseUrl, key: cfg.supabaseKey, lang: lang, mediaTitle: lang === 'en' ? 'Visit our store' : lang === 'ar' ? 'زيارة متجرنا' : lang === 'de' ? 'Besuchen Sie unser Geschäft' : lang === 'fr' ? 'Visitez notre boutique' : 'Mağazamızı Tanıyın', mapText: lang === 'en' ? 'View our location on the map' : lang === 'ar' ? 'عرض موقعنا على الخريطة' : lang === 'de' ? 'Standort auf der Karte anzeigen' : lang === 'fr' ? 'Voir notre emplacement sur la carte' : 'Firma Konumunu Haritada Gör', storyTitle: aboutStoryTitles[lang], cl: CONTACT_LABELS[lang] }).replace(/</g, '\\u003c')) + '</script>\n</body>\n</html>';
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
            '@type': 'Offer', url: pageUrl, price: inCurrency(p.price, lang).toFixed(2), priceCurrency: currencyOf(lang),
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
        '\n  <link rel="icon" href="/logo.png" type="image/png">\n  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">\n  <link rel="stylesheet" href="/style.css?v=fix5">\n  <link rel="stylesheet" href="/storefront.css?v=logo2">\n</head>\n<body' + (lang === 'ar' ? ' class="is-rtl"' : '') + '>\n  ' + header +
        '\n  <main class="product-page"><div class="wrap">\n    <a class="pp-back" href="' + home + '">' + { tr: '← Ana sayfaya dön', en: '← Back to home', ar: '→ العودة إلى الرئيسية', de: '← Zur Startseite', fr: '← Retour à l\u2019accueil' }[lang] + '</a>\n    <nav class="breadcrumb" aria-label="breadcrumb"><a href="' + home + '">' + esc(brand) + '</a> › <a href="' + home + '#koleksiyon">' + esc(dict['catalog.title']) + '</a> › ' + (catHref ? '<a href="' + esc(catHref) + '">' + esc(cat) + '</a> › ' : '') + '<span>' + esc(name) + '</span></nav>\n    <article class="pp-grid">\n      ' +
        '<div class="pp-gallery">' + (img ? '<img class="pp-img" src="' + esc(img) + '" alt="' + esc(alt) + '" width="800" height="1000" decoding="async">' : '<div class="pp-img" role="img" aria-label="' + esc(alt) + '"></div>') +
        (gallery.length > 1 ? '<div class="pp-thumbs">' + gallery.map((g, i) => '<button type="button" class="pp-thumb" aria-current="' + (i === 0) + '" aria-label="' + esc(name) + ' ' + (i + 1) + '"><img src="' + esc(g) + '" alt="" loading="lazy"></button>').join('') + '</div>' : '') + '</div>' +
        '\n      <div class="pp-info">\n        ' + (cat ? '<p class="pp-cat">' + (catHref ? '<a href="' + esc(catHref) + '">' + esc(cat) + '</a>' : esc(cat)) + '</p>' : '') + '<h1>' + esc(name) + '</h1>\n        ' + (hidePrice ? '<p class="pp-price price-ask">' + esc(dict['price.ask']) + '</p>' : price ? '<p class="pp-price">' + esc(price) + '</p>' : '') +
        (stockTxt ? '<p class="pp-stock">' + esc(stockTxt) + '</p>' : '') + (!out && !hidePrice && (settings.shipping_config || {}).store_code ? '<p class="pp-stock">' + { tr: 'Mağazamızda görebilir ve satın alabilirsiniz.', en: 'Available to view and buy in our store.', ar: 'متوفر للمعاينة والشراء في متجرنا.', de: 'In unserem Geschäft ansehen und kaufen.', fr: 'Disponible à la vente dans notre boutique.' }[lang] + ' <a href="' + aboutPath(lang) + '">' + { tr: 'Adres', en: 'Address', ar: 'العنوان', de: 'Adresse', fr: 'Adresse' }[lang] + '</a></p>' : '') + (desc ? '<p class="pp-desc">' + esc(desc) + '</p>' : '') +
        (out ? '' : '\n        <button type="button" class="btn" data-sepet="' + esc(String(p.id)) + '">' + { tr: 'Sepete ekle', en: 'Add to cart', ar: 'أضف إلى السلة', de: 'In den Warenkorb', fr: 'Ajouter au panier' }[lang] + '</button>') +
        '\n        <a class="btn" href="' + esc(wa) + '" rel="noopener" target="_blank">' + esc(dict[hidePrice ? 'product.price_btn' : 'product.order_btn']) + '</a>\n      </div>\n    </article>\n    ' + langNav(lang, altPaths) + '\n  </div></main>\n  ' + footer + '\n  <script src="/config.js?v=fix7"></script>\n  <script src="/sepet.js?v=2"></script>\n</body>\n</html>\n';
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
        '\n    <ul class="cat-grid">' + cards + '</ul>\n    ' + langNav(lang, altPaths) + '\n  </div></main>\n  ' + footer + '\n  <script src="/config.js?v=fix7"></script>\n  <script src="/sepet.js?v=1"></script>\n</body>\n</html>\n';
      write(altPaths[lang].replace(/^\//, '') + 'index.html', page);
      catRecords.push({ id: c.id, lang, file: altPaths[lang].replace(/^\//, '') + 'index.html', url: pageUrl, count: list.length });
    });
    sitemap.push(smEntry(altPaths, lastmod, '0.7', 'weekly'));
  });

  /* ===== İade politikası sayfaları (5 dil) — Google Merchant Center "iade politikası URL'si" ===== */
  const returnAlt = {}; LANGS.forEach((l) => { returnAlt[l] = returnPath(l); });
  const RT = {
    tr: { title: 'İade Politikası', eyebrow: 'Müşteri hizmetleri', home: 'Ana sayfa', updated: 'Son güncelleme',
      desc: 'Şark Dokusu iade ve cayma koşulları: iade süresi, iade edilemeyen ürünler, iade adımları ve ödeme iadesi.',
      intro: (b) => b + ' siparişlerinizden memnun kalmanızı isteriz. Memnun kalmazsanız aşağıdaki koşullarda ürünü iade edebilirsiniz.',
      s: [
        ['İade süresi', (d) => 'Ürünü teslim aldığınız tarihten itibaren ' + d + ' gün içinde, herhangi bir gerekçe göstermeden cayma hakkınızı kullanarak iade talebinde bulunabilirsiniz (6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği).'],
        ['İade koşulları', () => 'Ürün kullanılmamış, yıkanmamış ve zarar görmemiş olmalı; orijinal ambalajı, etiketleri ve varsa aksesuarlarıyla birlikte gönderilmelidir. Sipariş bilgilerinizi (ad-soyad, sipariş tarihi) iade paketine eklemenizi rica ederiz.'],
        ['İade edilemeyen ürünler', () => 'Kişiye özel hazırlanan veya ölçüye göre üretilen ürünler, ambalajı açılmış hijyen ve kişisel bakım ürünleri, çabuk bozulabilen veya son kullanma tarihi geçebilen ürünler yasal olarak cayma hakkı kapsamı dışındadır.'],
        ['İade nasıl yapılır?', () => '1) WhatsApp veya e-posta ile sipariş bilgilerinizle birlikte iade talebinizi iletin. 2) İade adresini ve talimatları size gönderelim. 3) Ürünü süre içinde kargoya verin ve takip numarasını bizimle paylaşın.'],
        ['Kargo ücreti', () => 'Ürün hatalı, hasarlı veya yanlış gönderilmişse iade kargo bedeli bize aittir. Diğer iadelerde iade kargo bedeli alıcıya aittir.'],
        ['Ödeme iadesi', (d, r) => 'İade ürün bize ulaşıp kontrol edildikten sonra, en geç ' + r + ' gün içinde ödemenizi, ödemeyi yaptığınız yöntemle iade ederiz.'],
        ['Hasarlı veya hatalı ürün', () => 'Ürün hasarlı geldiyse ya da siparişinizden farklıysa, teslimden sonra en kısa sürede fotoğraflarla birlikte bize bildirin; ürünü değiştirir veya ücret iadesi yaparız.'],
        ['İletişim', () => 'İade ve değişim talepleriniz için bize aşağıdaki kanallardan ulaşabilirsiniz.'] ] },
    en: { title: 'Return Policy', eyebrow: 'Customer care', home: 'Home', updated: 'Last updated',
      desc: 'Şark Dokusu return policy: return window, non-returnable items, how to return and refunds.',
      intro: (b) => 'We want you to be happy with your order from ' + b + '. If you are not, you can return your purchase under the conditions below.',
      s: [
        ['Return window', (d) => 'You may return an item within ' + d + ' days of receiving it, without giving a reason.'],
        ['Conditions', () => 'Items must be unused, unwashed and undamaged, and returned in the original packaging with all tags and accessories. Please include your name and order date in the parcel.'],
        ['Items that cannot be returned', () => 'Made-to-order or personalised items, opened hygiene and personal-care products, and perishable goods cannot be returned.'],
        ['How to return an item', () => '1) Contact us on WhatsApp or by email with your order details. 2) We will send you the return address and instructions. 3) Ship the item within the return window and share the tracking number with us.'],
        ['Return shipping', () => 'If the item is faulty, damaged or incorrect, we cover the return shipping. For all other returns, return shipping is paid by the customer.'],
        ['Refunds', (d, r) => 'Once we receive and inspect the returned item, we refund you within ' + r + ' days using the original payment method.'],
        ['Damaged or incorrect items', () => 'If your item arrives damaged or differs from your order, send us photos as soon as possible and we will replace it or refund you.'],
        ['Contact', () => 'You can reach us for returns and exchanges through the channels below.'] ] },
    ar: { title: 'سياسة الإرجاع', eyebrow: 'خدمة العملاء', home: 'الرئيسية', updated: 'آخر تحديث',
      desc: 'سياسة الإرجاع في Şark Dokusu: مدة الإرجاع، المنتجات غير القابلة للإرجاع، خطوات الإرجاع واسترداد المبلغ.',
      intro: (b) => 'نريدك أن تكون راضيًا عن طلبك من ' + b + '. إن لم تكن كذلك، يمكنك إرجاع المنتج وفق الشروط التالية.',
      s: [
        ['مدة الإرجاع', (d) => 'يمكنك إرجاع المنتج خلال ' + d + ' يومًا من تاريخ استلامه دون إبداء أي سبب.'],
        ['شروط الإرجاع', () => 'يجب أن يكون المنتج غير مستخدم وغير مغسول وغير تالف، وأن يُعاد في عبوته الأصلية مع جميع الملصقات والملحقات. يرجى وضع اسمك وتاريخ الطلب داخل الطرد.'],
        ['منتجات لا يمكن إرجاعها', () => 'لا يمكن إرجاع المنتجات المصنوعة حسب الطلب أو المخصصة، ومنتجات النظافة والعناية الشخصية المفتوحة، والمنتجات سريعة التلف.'],
        ['كيفية الإرجاع', () => '1) تواصل معنا عبر واتساب أو البريد الإلكتروني مع بيانات طلبك. 2) سنرسل لك عنوان الإرجاع والتعليمات. 3) اشحن المنتج خلال المدة وأرسل لنا رقم التتبع.'],
        ['تكلفة الشحن', () => 'إذا كان المنتج معيبًا أو تالفًا أو خاطئًا فنحن نتحمل تكلفة شحن الإرجاع. في الحالات الأخرى يتحمل العميل تكلفة شحن الإرجاع.'],
        ['استرداد المبلغ', (d, r) => 'بعد وصول المنتج المُرجَع وفحصه، نردّ إليك المبلغ خلال ' + r + ' يومًا بنفس طريقة الدفع الأصلية.'],
        ['منتج تالف أو خاطئ', () => 'إذا وصلك المنتج تالفًا أو مختلفًا عن طلبك، أرسل لنا صورًا في أقرب وقت وسنستبدله أو نردّ إليك المبلغ.'],
        ['التواصل', () => 'يمكنك التواصل معنا بخصوص الإرجاع والاستبدال عبر القنوات التالية.'] ] },
    de: { title: 'Rückgabe & Widerruf', eyebrow: 'Kundenservice', home: 'Startseite', updated: 'Zuletzt aktualisiert',
      desc: 'Rückgabebedingungen von Şark Dokusu: Rückgabefrist, ausgeschlossene Artikel, Ablauf und Erstattung.',
      intro: (b) => 'Wir möchten, dass Sie mit Ihrer Bestellung bei ' + b + ' zufrieden sind. Falls nicht, können Sie den Artikel unter den folgenden Bedingungen zurücksenden.',
      s: [
        ['Rückgabefrist', (d) => 'Sie können Artikel innerhalb von ' + d + ' Tagen nach Erhalt ohne Angabe von Gründen zurücksenden.'],
        ['Bedingungen', () => 'Die Ware muss unbenutzt, ungewaschen und unbeschädigt sein und in der Originalverpackung mit allen Etiketten und Zubehörteilen zurückgesendet werden. Bitte legen Sie Ihren Namen und das Bestelldatum bei.'],
        ['Von der Rückgabe ausgeschlossen', () => 'Nach Maß gefertigte oder personalisierte Artikel, geöffnete Hygiene- und Pflegeprodukte sowie schnell verderbliche Waren sind von der Rückgabe ausgeschlossen.'],
        ['So funktioniert die Rückgabe', () => '1) Kontaktieren Sie uns per WhatsApp oder E-Mail mit Ihren Bestelldaten. 2) Wir senden Ihnen die Rücksendeadresse und Hinweise. 3) Senden Sie die Ware innerhalb der Frist zurück und teilen Sie uns die Sendungsnummer mit.'],
        ['Rücksendekosten', () => 'Bei fehlerhafter, beschädigter oder falsch gelieferter Ware tragen wir die Rücksendekosten. In allen anderen Fällen trägt der Kunde die Rücksendekosten.'],
        ['Erstattung', (d, r) => 'Nach Eingang und Prüfung der Rücksendung erstatten wir Ihnen den Betrag innerhalb von ' + r + ' Tagen auf demselben Zahlungsweg.'],
        ['Beschädigte oder falsche Ware', () => 'Wenn Ihre Ware beschädigt ankommt oder von Ihrer Bestellung abweicht, senden Sie uns bitte schnellstmöglich Fotos. Wir ersetzen die Ware oder erstatten den Betrag.'],
        ['Kontakt', () => 'Für Rückgaben und Umtausch erreichen Sie uns über die folgenden Kanäle.'] ] },
    fr: { title: 'Politique de retour', eyebrow: 'Service client', home: 'Accueil', updated: 'Dernière mise à jour',
      desc: 'Politique de retour de Şark Dokusu : délai de retour, articles non retournables, démarche et remboursement.',
      intro: (b) => 'Nous souhaitons que vous soyez satisfait de votre commande chez ' + b + '. Si ce n’est pas le cas, vous pouvez retourner votre achat selon les conditions ci-dessous.',
      s: [
        ['Délai de retour', (d) => 'Vous pouvez retourner un article dans un délai de ' + d + ' jours après réception, sans avoir à vous justifier.'],
        ['Conditions', () => 'L’article doit être neuf, non lavé et intact, et retourné dans son emballage d’origine avec toutes les étiquettes et accessoires. Merci d’ajouter votre nom et la date de commande dans le colis.'],
        ['Articles non retournables', () => 'Les articles sur mesure ou personnalisés, les produits d’hygiène et de soin ouverts ainsi que les produits périssables ne peuvent pas être retournés.'],
        ['Comment retourner un article', () => '1) Contactez-nous par WhatsApp ou par e-mail avec les détails de votre commande. 2) Nous vous enverrons l’adresse de retour et les instructions. 3) Expédiez l’article dans le délai et communiquez-nous le numéro de suivi.'],
        ['Frais de retour', () => 'Si l’article est défectueux, endommagé ou erroné, les frais de retour sont à notre charge. Dans les autres cas, les frais de retour sont à la charge du client.'],
        ['Remboursement', (d, r) => 'Après réception et contrôle de l’article retourné, nous vous remboursons dans un délai de ' + r + ' jours par le moyen de paiement initial.'],
        ['Article endommagé ou erroné', () => 'Si votre article arrive endommagé ou diffère de votre commande, envoyez-nous des photos dès que possible : nous le remplacerons ou vous rembourserons.'],
        ['Contact', () => 'Pour tout retour ou échange, vous pouvez nous joindre par les canaux ci-dessous.'] ] }
  };
  const retEmail = String(settings.email || '').trim();
  const retWa = String(settings.whatsapp || cfg.whatsappNumber || '').replace(/\D/g, '');
  const retPhone = String(settings.phone || '').trim();
  const retAddr = String(settings.address || '').trim();
  const retUpdated = new Date().toISOString().slice(0, 10);
  LANGS.forEach((lang) => {
    const T = RT[lang];
    const brandMap = settings.store_name_i18n && typeof settings.store_name_i18n === 'object' ? settings.store_name_i18n : null;
    const brand = (brandMap && (brandMap[lang] || brandMap.tr)) || settings.store_name || cfg.storeName || 'Şark Dokusu';
    const pageUrl = url(returnPath(lang));
    const pageTitle = T.title + ' | ' + brand;
    const contactLines = [
      retWa ? '<li>WhatsApp: <a href="https://wa.me/' + retWa + '" rel="noopener">+' + esc(retWa) + '</a></li>' : '',
      retEmail ? '<li>E-mail: <a href="mailto:' + esc(retEmail) + '">' + esc(retEmail) + '</a></li>' : '',
      retPhone ? '<li>Tel: ' + esc(retPhone) + '</li>' : '',
      retAddr ? '<li>' + esc(retAddr) + '</li>' : ''
    ].join('');
    const sections = T.s.map((sec, i) => '<section class="return-sec"><h2>' + esc(sec[0]) + '</h2><p>' + esc(sec[1](RETURN_DAYS, REFUND_DAYS)) + '</p>' + (i === T.s.length - 1 ? '<ul class="return-contact">' + contactLines + '</ul>' : '') + '</section>').join('');
    const ld = [{ '@context': 'https://schema.org', '@type': 'WebPage', '@id': pageUrl + '#returns', url: pageUrl, name: pageTitle, description: T.desc, inLanguage: lang, isPartOf: { '@id': SITE + '/#website' } },
      { '@context': 'https://schema.org', '@type': 'MerchantReturnPolicy', '@id': SITE + '/#returnpolicy', url: pageUrl, applicableCountry: ['TR'], returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: RETURN_DAYS, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnShippingFees' }];
    const head = headBlock({ lang, title: pageTitle, description: T.desc, canonical: pageUrl, alt: abs(returnAlt), brand, image: logo, imageAlt: brand, ld });
    const rtl = lang === 'ar', home = homePath(lang);
    const html = '<!doctype html>\n<html lang="' + lang + '" dir="' + (rtl ? 'rtl' : 'ltr') + '"' + (rtl ? ' class="is-rtl"' : '') + '>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + head +
      '\n<link rel="icon" href="/logo.png" type="image/png">\n<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">\n<link rel="stylesheet" href="/style.css?v=fix5">\n<link rel="stylesheet" href="/storefront.css?v=heritage2">\n<link rel="stylesheet" href="/heritage.css?v=7">\n' +
      '<style>body{background:#f8f5ef}.return-page{min-height:65vh;padding:56px 0 72px}.return-head{text-align:center;max-width:850px;margin:0 auto 34px}.return-head .eyebrow{letter-spacing:.16em;text-transform:uppercase;color:#9b7b4c;font-size:13px}.return-head h1{font-family:"Cormorant Garamond",Georgia,serif;font-size:clamp(38px,6vw,60px);margin:10px 0;color:#20382d}.return-head p{color:#5b625b;line-height:1.8}.return-body{max-width:860px;margin:0 auto;display:grid;gap:16px}.return-sec{background:#fff;border:1px solid #e8dfd1;border-radius:16px;padding:24px 28px}.return-sec h2{font-family:"Cormorant Garamond",Georgia,serif;font-size:28px;margin:0 0 8px;color:#20382d}.return-sec p{margin:0;line-height:1.85;color:#5b625b}.return-contact{list-style:none;margin:12px 0 0;padding:0;line-height:2;color:#5b625b}.return-contact a{color:#294437}.return-updated{text-align:center;color:#73776f;font-size:13px;margin-top:22px}.about-page-nav{display:flex;align-items:center;gap:24px;padding:14px 20px;border-bottom:1px solid #e8dfd1;background:#fff}.about-brand{display:inline-flex;align-items:center;gap:10px;font-weight:700;color:#20382d!important;text-decoration:none}.about-brand img{width:44px;height:44px;object-fit:contain}.about-page-langs{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;padding:18px}.about-page-langs a{color:#294437;text-decoration:none}.about-page-langs a[aria-current=true]{font-weight:700;text-decoration:underline}.about-page-footer{text-align:center;padding:24px;color:#73776f;border-top:1px solid #e8dfd1}@media(max-width:600px){.return-page{padding:34px 0 50px}.return-sec{padding:20px}}</style>\n</head>\n<body' + (rtl ? ' class="is-rtl"' : '') + '>\n' +
      '<header class="about-page-nav"><a class="about-brand" href="' + esc(home) + '"><img src="/logo.png" alt="" width="44" height="44"><span>' + esc(brand) + '</span></a></header>\n' +
      '<main class="return-page"><div class="wrap"><div class="return-head"><p class="eyebrow">' + esc(T.eyebrow) + '</p><h1>' + esc(T.title) + '</h1><p>' + esc(T.intro(brand)) + '</p></div><div class="return-body">' + sections + '</div><p class="return-updated">' + esc(T.updated) + ': ' + retUpdated + '</p><p style="text-align:center"><a class="btn" href="' + esc(home) + '">' + esc(T.home) + '</a></p></div></main>\n' +
      '<nav class="about-page-langs" aria-label="Languages">' + LANGS.map((l) => '<a href="' + esc(returnPath(l)) + '" hreflang="' + l + '" lang="' + l + '"' + (l === lang ? ' aria-current="true"' : '') + '>' + LANG_NAME[l] + '</a>').join('') + '</nav>\n<footer class="about-page-footer">© ' + new Date().getFullYear() + ' ' + esc(brand) + '</footer>\n</body>\n</html>\n';
    write(returnPath(lang).replace(/^\//, '') + 'index.html', html);
  });
  sitemap.push(smEntry(returnAlt, today, '0.4', 'yearly'));

  /* ===== Google Merchant Center ürün feed'i (RSS 2.0 + g: alanları), her dil için ayrı dosya ===== */
  const xmlEsc = (v) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const feedSkipped = [];
  /* Kargo: yönetici panelinde kaydedilen ayar; yoksa kargo.json */
  const panelKargo = (settings.shipping_config || {}).kargo;
  const KARGO = Object.assign({}, panelKargo && Object.keys(panelKargo).length ? panelKargo : JSON.parse(fs.readFileSync(path.join(ROOT, 'kargo.json'), 'utf8')));
  /* Tüm ülkeler: panelde/kargo.json'da olmayan ülkeler varsayılan ücretle eklenir. Dili sitede yoksa İngilizce. Kapatmak için FEED_ALL_COUNTRIES=0 */
  if (process.env.FEED_ALL_COUNTRIES !== '0') {
    const UCRET = parseFloat(process.env.FEED_SHIP_DEFAULT || '30');
    const DIL = { tr: 'TR', de: 'DE AT CH LI', fr: 'FR BE LU CI SN CM MG', ar: 'SA AE KW QA BH OM JO LB EG MA DZ TN',
      en: 'US GB CA AU NZ IE AO AR BD BY BR BG CZ DK DO EC SV ID EE ET PH FI GH GT ZA KR GE HR IN NL HK ES IL SE IT JP KH KZ KE CY CO CR LV LT HU MY MT MU MX MZ MM NP NG NI NO UZ PK PA PY PE PL PT PR RO RU SG SK LK CL TZ TH TW UG UA UY VE VN ZM ZW GR' };
    Object.entries(DIL).forEach(([l, codes]) => codes.split(' ').forEach((c) => {
      if (!KARGO[c]) KARGO[c] = { diller: [l], ucret: c === 'TR' ? 0 : UCRET, hazirlik: [1, 3], teslimat: c === 'TR' ? [2, 5] : [5, 15] };
    }));
  }
  const buildFeed = (lang) => {
    const brandMap = settings.store_name_i18n && typeof settings.store_name_i18n === 'object' ? settings.store_name_i18n : null;
    const brand = (brandMap && (brandMap[lang] || brandMap.tr)) || settings.store_name || cfg.storeName || 'Şark Dokusu';
    const items = [];
    products.forEach((p) => {
      if (!ppath[p.id][lang]) return;
      /* Dil karışmasın: bu dilde adı ve açıklaması olmayan ürün bu XML'e girmez */
      if (lang !== 'tr' && !(String(p['name_' + lang] || '').trim() && String(p['desc_' + lang] || '').trim())) { console.log('  XML ' + lang + ': çeviri eksik, atlandı → ' + (p.name_tr || p.name)); return; }
      const price = Number(p.price), gallery = productImageList(cfg, p), name = pName(p, lang, DICT);
      /* Fiyatı sitede gizli ürünler de (kayıtlı bir fiyatı varsa) feed'e girer. Kapatmak için: FEED_INCLUDE_HIDDEN_PRICE=0 */
      const hiddenOk = FEED_INCLUDE_HIDDEN_PRICE || p.show_price !== false;
      if (p.price === '' || p.price === null || p.price === undefined || !isFinite(price) || price <= 1) { if (lang === 'tr') feedSkipped.push(name + ' (fiyat girilmemiş veya 0)'); return; }
      if (!hiddenOk) { if (lang === 'tr') feedSkipped.push(name + ' (fiyat gizli)'); return; }
      if (!gallery.length) { if (lang === 'tr') feedSkipped.push(name + ' (görsel yok)'); return; }
      const stock = Number(p.stock), outOfStock = p.stock !== null && p.stock !== undefined && p.stock !== '' && isFinite(stock) && stock <= 0;
      const plain = String(pDesc(p, lang) || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const gtin = (String(p.gtin || p.barcode || p.barkod || '').replace(/\D/g, '').match(/^(\d{8}|\d{12,14})$/) || [])[1] || '';
      const catObj = cats[p.category_id] || null;
      const ptype = catObj ? catPathOf(catObj).map((c) => cName(c, lang)).join(' > ') : String(p.category || '');
      items.push('    <item>\n' +
        '      <g:id>' + xmlEsc(String(p.id)) + '</g:id>\n' +
        '      <g:title>' + xmlEsc(trunc(name, 150)) + '</g:title>\n' +
        '      <g:description>' + xmlEsc(trunc(plain || (name + ' — ' + brand), 4900)) + '</g:description>\n' +
        '      <g:link>' + xmlEsc(url(ppath[p.id][lang])) + '</g:link>\n' +
        '      <g:image_link>' + xmlEsc(gallery[0]) + '</g:image_link>\n' +
        gallery.slice(1, 10).map((g) => '      <g:additional_image_link>' + xmlEsc(g) + '</g:additional_image_link>\n').join('') +
        '      <g:availability>' + (outOfStock ? 'out_of_stock' : 'in_stock') + '</g:availability>\n' +
        '      <g:price>' + (currencyOf(lang) === 'TRY' ? inCurrency(price, lang).toFixed(2) + ' TRY' : (price * FEED_PRICE_RATE).toFixed(2) + ' ' + FEED_CURRENCY) + '</g:price>\n' +
        Object.entries(KARGO).filter(([, k]) => k.diller.includes(lang) && typeof k.ucret === 'number').slice(0, 100)   /* Google sınırı: ürün başına en fazla 100 */.map(([c, k]) => '      <g:shipping>\n        <g:country>' + c + '</g:country>\n        <g:price>' + (currencyOf(lang) === 'TRY' ? inCurrency(k.ucret, lang).toFixed(2) + ' TRY' : (k.ucret * FEED_PRICE_RATE).toFixed(2) + ' ' + FEED_CURRENCY) + '</g:price>\n        <g:min_handling_time>' + k.hazirlik[0] + '</g:min_handling_time>\n        <g:max_handling_time>' + k.hazirlik[1] + '</g:max_handling_time>\n        <g:min_transit_time>' + k.teslimat[0] + '</g:min_transit_time>\n        <g:max_transit_time>' + k.teslimat[1] + '</g:max_transit_time>\n      </g:shipping>\n').join('') +
        '      <g:condition>new</g:condition>\n' +
        '      <g:brand>' + xmlEsc(brand) + '</g:brand>\n' +
        (gtin ? '      <g:gtin>' + gtin + '</g:gtin>\n' : '      <g:identifier_exists>no</g:identifier_exists>\n') +
        (ptype ? '      <g:product_type>' + xmlEsc(ptype) + '</g:product_type>\n' : '') +
        '      <g:google_product_category>' + xmlEsc(FEED_GOOGLE_CATEGORY) + '</g:google_product_category>\n' +
        '      <g:gender>' + xmlEsc(String(p.gender || (/unisex/i.test([p.name_tr, p.name, p.name_en].join(' ')) ? 'unisex' : FEED_GENDER))) + '</g:gender>\n' +
        '      <g:age_group>' + xmlEsc(String(p.age_group || FEED_AGE_GROUP)) + '</g:age_group>\n' +
        '      <g:color>' + xmlEsc(feedColor(p, lang)) + '</g:color>\n' +
        (feedMaterial(p, lang) ? '      <g:material>' + xmlEsc(feedMaterial(p, lang)) + '</g:material>\n' : '') +
        '      <g:size>' + xmlEsc(String(p.size || p.beden || { tr: 'Standart', en: 'One Size', ar: 'مقاس واحد', de: 'Einheitsgröße', fr: 'Taille unique' }[lang])) + '</g:size>\n' +
        '    </item>');
    });
    const skipNote = (lang === 'tr' && feedSkipped.length) ? '\n  <!-- Feed\'e alınmayan ürünler (Merchant Center fiyat ve görsel ister): ' + feedSkipped.map((x) => String(x).replace(/--+/g, '-').replace(/[<>&]/g, ' ')).join(' | ') + ' -->' : '';
    return { count: items.length, xml: '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n    <title>' + xmlEsc(brand) + '</title>\n    <link>' + xmlEsc(url(homePath(lang))) + '</link>\n    <description>' + xmlEsc(META_DESC[lang]) + '</description>' + skipNote + '\n' + items.join('\n') + '\n  </channel>\n</rss>\n' };
  };
  /* Mağaza içi stok dosyası (ücretsiz yerel listelemeler). Mağaza kodu ve TL kuru girilince üretilir. */
  const storeCode = String((settings.shipping_config || {}).store_code || '').trim();
  if (storeCode && TRY_RATE > 0) {
    const rows = products.filter((p) => (FEED_INCLUDE_HIDDEN_PRICE || p.show_price !== false) && Number(p.price) > 0 && ppath[p.id].tr).map((p) => {
      const n = p.stock === null || p.stock === undefined || p.stock === '' ? null : Number(p.stock);
      const av = n === null || n >= 3 ? 'in_stock' : n > 0 ? 'limited_availability' : 'out_of_stock';
      return '    <item>\n      <g:id>' + xmlEsc(String(p.id)) + '</g:id>\n      <g:store_code>' + xmlEsc(storeCode) + '</g:store_code>\n      <g:availability>' + av + '</g:availability>\n      <g:price>' + inCurrency(p.price, 'tr').toFixed(2) + ' TRY</g:price>\n    </item>';
    });
    write('merchant-local-inventory.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n    <title>Mağaza stoku</title>\n    <link>' + SITE + '/</link>\n    <description>Mağaza içi stok</description>\n' + rows.join('\n') + '\n  </channel>\n</rss>\n');
    console.log('  Mağaza stok dosyası: ' + rows.length + ' ürün');
  }

  const feedCounts = {};
  LANGS.forEach((lang) => { const f = buildFeed(lang); feedCounts[lang] = f.count; write('merchant-feed-' + lang + '.xml', f.xml); if (lang === 'tr') write('merchant-feed.xml', f.xml); });
  console.log('  Merchant feed: ' + SITE + '/merchant-feed.xml · ürün sayısı ' + JSON.stringify(feedCounts) + (feedSkipped.length ? ' · atlanan: ' + feedSkipped.join('; ') : ''));

  write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + sitemap.join('\n') + '\n</urlset>\n');
  write('robots.txt', (CUSTOM_ROBOTS ? CUSTOM_ROBOTS.replace(/\s+$/,'')+'\n\n' : 'User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /admin.js\n\n') + 'Sitemap: ' + SITE + '/sitemap.xml\n');


  /* Tarayıcı da derlemedeki kurun aynısını kullansın (sayfa ve XML fiyatı eşleşmeli) */
  if (TRY_RATE > 0) fs.appendFileSync(path.join(OUT, 'config.js'), '\nwindow.SARK_TRY_RATE=' + TRY_RATE + ';\n');

  const hiddenCount = products.filter((p) => p.show_price === false).length;
  if (hiddenCount) console.warn('  Bilgi: ' + hiddenCount + ' ürünün fiyatı gizli; bu ürünler XML\'e ' + (FEED_INCLUDE_HIDDEN_PRICE ? 'alındı.' : 'alınmadı.'));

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
  LANGS.forEach((lang) => {
    const f = path.join(OUT, returnPath(lang).replace(/^\//, '') + 'index.html');
    if (!fs.existsSync(f)) { errors.push('İade politikası sayfası yok: ' + lang); return; }
    const h = fs.readFileSync(f, 'utf8');
    if (h.indexOf('<link rel="canonical" href="' + esc(url(returnPath(lang))) + '">') < 0) errors.push('Canonical hatalı (iade ' + lang + ')');
    if (!smLocs.has(url(returnPath(lang)))) errors.push("Sitemap'te yok: " + url(returnPath(lang)));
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

  console.log('✓ dist/ hazır: ' + LANGS.length + ' ana sayfa + ' + LANGS.length + ' Hakkımızda sayfası + ' + pageRecords.length + ' ürün sayfası + ' + catRecords.length + ' kategori sayfası, sitemap.xml, robots.txt, ' + LANGS.length + ' iade politikası sayfası, merchant-feed-*.xml');
  if (emptyCats.length) console.log('  (Ürünü olmayan kategoriler atlandı: ' + emptyCats.join(', ') + ' — ürün eklenince otomatik oluşur)');
  if (!products.length) console.log('  (Uyarı: ürün bulunamadı — yalnızca ana sayfalar üretildi.)');
  console.log('  Sitemap URL: ' + smLocs.size + ' · eksik SEO başlığı (otomatik üretilecek): ' + report.missing_stored_seo_title + ' · çevirisi eksik ürün: ' + JSON.stringify(report.missing_translation_products));
  warnings.slice(0, 20).forEach((w) => console.log('  ! ' + w));
  if (errors.length) { errors.forEach((e) => console.error('  ✗ ' + e)); console.error('HATA: ' + errors.length + ' doğrulama hatası — yayın durduruldu.'); process.exit(1); }
  console.log('  ✓ doğrulama: canonical, hreflang, sitemap ve şema kontrolleri geçti');
})().catch((e) => { console.error('HATA:', e); process.exit(1); });
