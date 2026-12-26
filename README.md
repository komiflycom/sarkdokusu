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
`.github/workflows/seo-build.yml` her 30 dakikada bir, `main` dalındaki kaynak değişikliklerinde
ve Actions ekranından elle başlatıldığında `node build-seo.js` çalıştırır; yeni `dist/` dosyalarını
depoya kaydeder. Bu işlem sitemap'i ve statik SEO sayfalarını günceller. Canlı sitenin değişiklikleri
göstermesi için hosting sağlayıcınızın GitHub deposundaki güncellemeleri otomatik dağıtacak şekilde
bağlı olması ve `dist/` klasörünü yayınlaması gerekir. Vercel kullanıyorsanız Framework Preset `Other`,
**Build Command** `node build-seo.js` ve **Output Directory** `dist` olmalıdır.
Ürün ekleme sonrası otomatik güncelleme en geç yaklaşık 30 dakika içinde tetiklenir. Anında yenilemek
için GitHub → Actions → **SEO sayfalarını güncelle** → **Run workflow**.

### Otomatik çeviri + SEO (5 dilde)
- **Ürün eklerken/düzenlerken:** "Kaydederken boş dilleri otomatik çevir" işaretliyse (varsayılan), kaydet'e basınca
  Türkçe ad/açıklamadan boş kalan EN/AR/DE/FR alanları çevrilir, ardından her dil için SEO alanları üretilip kaydedilir.
  Dolu olan çevirilere dokunulmaz.
- **Mevcut ürünler:** Ürünler listesinde **✨ Tüm ürünleri çevir + SEO hazırla** düğmesi, boş dilleri çevirir ve her ürün için
  SEO başlığı, açıklaması, anahtar kelimeler, URL adı ve görsel alt metnini 5 dilde kaydeder. Elle girilenler korunur,
  URL adı yalnızca boşsa üretilir. (Önce `supabase/migrations/001_seo_fields.sql` bir kez çalıştırılmış olmalıdır.)
- Çeviri servisine ulaşılamazsa kayıt engellenmez; o dil Türkçe metinle yayınlanır, düğmeye tekrar basınca eksikler denenir.

### Fiyatı göster / gizle
Ürün formunda **"Fiyatı sitede göster"** kutusunu kapatırsanız o ürün için fiyat yerine "Fiyat için WhatsApp'tan yazın"
görünür; düğme "Fiyat sor / WhatsApp" olur ve WhatsApp mesajı fiyat sormak için hazırlanır. Fiyat girmek zorunda değilsiniz.
Fiyatı gizli ürünlerin sayfalarında fiyat/Offer şeması yazılmaz ve fiyat sıralamasında en sona gider.
Önce `supabase/migrations/003_show_price.sql` dosyasını Supabase SQL Editor'de bir kez çalıştırın
(mevcut ürünler fiyatını göstermeye devam eder). Çalıştırılmadıysa kutu admin panelinde görünmez.

### Hakkımızda: video dosyası yükleme ve görünüm ayarları
Yönetici paneli → Site Ayarları → Hakkımızda → "Video dosyası yükle". MP4 (H.264) veya WebM, en fazla 50 MB. Dosya yüklüyse
YouTube/Vimeo bağlantısı yerine o oynatılır; ikisi de boşsa video gösterilmez. Ayarlanabilenler: genişlik (%30–100),
hizalama (sola/ortada/sağa), oran (videonun kendi oranı, 16:9, 4:3, 1:1, dikey 9:16), Hakkımızda sayfasındaki yeri
(metnin üstünde / metin ile kartlar arasında / en altta) ve otomatik oynatma (sessiz, döngülü). Hepsi `site_settings.about_items`
içindeki hikâye kaydında saklanır; yeni tablo/sütun gerekmez. Video `site-assets` deposuna `about/` klasörüne yüklenir;
yükleme hata verirse `supabase/migrations/004_about_video_bucket.sql` dosyasını bir kez çalıştırın. Değiştirilen/kaldırılan
eski video dosyaları Kaydet sonrası depodan silinir. Video, 5 dildeki bağımsız Hakkımızda sayfalarında görünür.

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
