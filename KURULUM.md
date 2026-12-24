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
