# Şark Dokusu

## SEO derlemesi (yayından önce)

```
node build-seo.js
```

`dist/` klasörü oluşur (Node 18+ yeterli, paket kurulumu gerekmez). Bu klasörün
**içeriğini** sitenin köküne yayınlayın. Üretilenler:

- 5 dilde ana sayfa: `/`, `/en/`, `/ar/`, `/de/`, `/fr/`
- 5 dilde bağımsız Hakkımızda sayfası: `/hakkimizda/`, `/en/about/`, `/ar/about/`, `/de/ueber-uns/`, `/fr/a-propos/`
- Her ürün için her dilde ayrı sayfa: `/p/...`, `/en/p/...` (Product şeması dahil)
- Her kategori (alt kategoriler dahil) için her dilde ayrı sayfa: `/k/...`, `/en/k/...`
  (CollectionPage + BreadcrumbList şeması; alt kategorideki ürünler üst kategoride de listelenir)
- `sitemap.xml` (tüm ürün + kategori + ana sayfalar, hreflang'li) ve `robots.txt`

Çevirisi girilmemiş alanlar için Türkçe metin kullanılır; yine de her ürün/kategori 5 dilde de
üretilir. Yalnızca çevirisi girilmiş dillerde sayfa isterseniz: `INCLUDE_UNTRANSLATED=0 node build-seo.js`.
Ürünü olmayan kategori için sayfa üretilmez; ilk ürün eklenince otomatik oluşur.

### Otomatik yayın
`.github/workflows/seo-build.yml` her 30 dakikada bir (ve `main` dalına kaynak kodu gönderildiğinde)
`node build-seo.js` çalıştırır ve yeni `dist/` dosyalarını depoya kaydeder. GitHub ile bağlı Vercel
projesinde Framework Preset `Other`, **Build Command** `node build-seo.js` ve **Output Directory**
`dist` olmalıdır. `dist/` değişince Vercel yeni dağıtımı başlatır ve sayfaları tekrar üretir.
İsterseniz Vercel'de bir Deploy Hook oluşturup GitHub deposunda
`Settings → Secrets and variables → Actions` bölümüne `VERCEL_DEPLOY_HOOK_URL` adıyla ekleyin.
Ürün ekleme sonrası otomatik tarama en geç yaklaşık 30 dakika içinde güncellenir. Anında yenilemek
için GitHub → Actions → **SEO sayfalarını güncelle** → **Run workflow**.

### Google'da `site:sarkdokusu.com` kontrolü
Google'ın yeni sayfaları dizine alması günler sürebilir; hızlandırmak için Search Console'da
**Sitemaps** bölümüne `https://www.sarkdokusu.com/sitemap.xml` ekleyin (bir kez yeterli).

Alan adı farklıysa: `SITE_URL=https://alanadiniz.com node build-seo.js`


## Ana sayfa Hero görseli
Yönetici panelinde **Site Ayarları → Hero Bölümü** sekmesini açın. 1920 × 800 px yatay JPG, PNG veya WebP görsel seçin; önizlemenin ardından **Arka planı kaydet** düğmesine basın. Görsel `site-assets` Supabase Storage alanına yüklenir ve `site_settings.about_items` içinde `type: hero_background` kaydı olarak saklanır. Supabase Storage bucket ve RLS/yükleme izinleri mevcut kurulumda yönetici yüklemelerine izin vermelidir.

## Hakkımızda: firma videosu ve konumu

Yönetici paneli → Hakkımızda → Ana Hakkımızda Hikâyesi alanında firma açıklamasını, YouTube/Vimeo video bağlantısını
ve Google Maps/Apple Haritalar konum bağlantısını girebilirsiniz. Bunlar mevcut `site_settings.about_items`
JSON alanında saklanır; yeni SQL migration veya tablo/kolon gerekmez. Bağımsız Hakkımızda sayfaları her SEO derlemesinde
5 dilde oluşturulur; ana sayfa menüsü ve alt bilgi ilgili dildeki Hakkımızda sayfasına gider.
