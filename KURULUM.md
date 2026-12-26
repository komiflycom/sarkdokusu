# Kurulum (bu güncelleme)

## 1) Siteyi yayınla
Dosyaları GitHub deposuna yükleyin. `pro.css` ve `site-footer.js` yeni dosyalardır, mutlaka yüklenmeli.
`dist/` klasörü derlemede otomatik yenilenir.

## 2) "Resimden ad, açıklama ve SEO oluştur" düğmesi (bir kez)
1. https://platform.claude.com adresinden bir API anahtarı alın (kullanım başına ücretlidir; harcama sınırı koyun).
2. Supabase panelinde **Edge Functions → Secrets**: `ANTHROPIC_API_KEY` adıyla anahtarı ekleyin.
3. **Edge Functions → Deploy a new function → Via Editor**: adı tam olarak `urun-analiz` olsun,
   `supabase/functions/urun-analiz/index.ts` içeriğini yapıştırıp yayınlayın.
4. Yönetici paneli → ürün fotoğrafı ekleyin → ✨ düğmesine basın.

Anahtarı `config.js` veya başka bir site dosyasına yazmayın.

## 3) Adres, harita, sosyal medya
Yönetici paneli → Site Ayarları → **İletişim**: adres, telefon, Instagram, Facebook, YouTube.
Harita işareti tam yerinde olsun isterseniz Hakkımızda → konum alanına Google Haritalar'ın uzun bağlantısını
(içinde koordinat olan) yapıştırın. Google ve Apple (iPhone) düğmeleri aynı konumu kullanır.

## 4) SEO ve sosyal medya güncellemesi (bu sürüm)
1. Supabase → SQL Editor bölümünde `supabase/migrations/008_seo_social_settings.sql` dosyasının tamamını çalıştırın. Bu migration mevcut verileri silmez; Google ayarları ve ürünlerin çok dilli sosyal medya alanlarını ekler.
2. `supabase/functions/urun-analiz/index.ts` dosyasını `urun-analiz` Edge Function'ına yeniden deploy edin. `ANTHROPIC_API_KEY` Supabase Secrets içinde kalmalıdır; `ANTHROPIC_MODEL` tanımlamadıysanız varsayılan model kullanılır.
3. Yönetim paneli → Site Ayarları → **Arama Motorları & SEO** bölümünden Google Search Console tokenını kaydedin. Tam `google-site-verification=...` biçimi veya yalnız token kabul edilir.
4. Google doğrulama etiketi ve Analytics / Tag Manager kodları, `build-seo.js` çalışıp yeni `dist/` sayfaları üretildikten ve bu dosyalar yayınlandıktan sonra canlı sayfalarda görünür. GitHub Actions → SEO sayfalarını güncelle iş akışını elle de çalıştırabilirsiniz.
5. Ürün düzenleme formunda **Sosyal Medya İçerikleri** bölümünden her dilin paylaşım başlığını ve beş hashtag'ini düzenleyin. Kaydetmeden önce SQL migration'ın çalışmış olması gerekir.

Not: `001_seo_fields.sql` mevcut SEO sütunları için gereklidir ve daha önce çalıştırılmadıysa bir kez çalıştırılmalıdır. `008_seo_social_settings.sql`, onun yerine geçmez.
