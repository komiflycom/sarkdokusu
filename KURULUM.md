# Şark Dokusu — Güncelleme ve kurulum

Bu paket mevcut site dosyalarını korur. Yeni özellikler için aşağıdaki adımları uygulayın.

## 1. Site dosyalarını yayınlama
- ZIP içindeki proje dosyalarını GitHub deposundaki mevcut dosyalarla birleştirin.
- Mevcut dosyaları silmeyin; özellikle `config.js`, `dist/`, ürün sayfaları ve görselleri koruyun.
- Vercel'in bağlı olduğu `main` dalına gönderin.
- `config.js` içindeki Supabase URL ve publishable key'i değiştirmeyin. `service_role` anahtarını hiçbir site dosyasına eklemeyin.

## 2. Supabase SQL — yalnızca bir kez
Supabase Dashboard → SQL Editor bölümünde aşağıdaki dosyaları ayrı ayrı açıp çalıştırın:
1. `supabase/migrations/001_seo_fields.sql`
2. `supabase/migrations/008_seo_verification.sql`
3. `supabase/migrations/009_social_media.sql`
4. `supabase/migrations/010_kategori_seo_isimleri.sql`

İlk üç dosya gerekli SEO, doğrulama ve sosyal medya alanlarını ekler. 010 dosyası mevcut kategori kimliklerini koruyarak adları istenen 7 kategoriye çevirir; aynı kategoriye ait eski tekrarları birleştirir ve diğer kategorileri silmeden pasifleştirir. Her SQL dosyasını ayrı ayrı çalıştırın.

## 3. Yapay zekâ fonksiyonunu yayınlama
Supabase Dashboard → Edge Functions → `urun-analiz` fonksiyonunu açın. Mevcut fonksiyon kodunun tamamını, ZIP içindeki `supabase/functions/urun-analiz/index.ts` dosyasının tamamıyla değiştirip Deploy edin.

Bu fonksiyon iki işlemi destekler:
- Ürün fotoğrafından 5 dilde ürün adı, açıklama, SEO ve sosyal medya hashtagleri üretme.
- Toplu işlemde ürün adı/açıklamasından 5 dilde çeviri, SEO ve sosyal medya hashtagleri üretme.

## 4. API anahtarı
Supabase Dashboard → Edge Functions → Secrets bölümünde:
- `ANTHROPIC_API_KEY`: Anthropic hesabınızdan aldığınız API anahtarı.
- İsteğe bağlı `ANTHROPIC_MODEL`: `claude-sonnet-5-6`.

API anahtarını `config.js`, `admin.js` veya başka tarayıcı dosyalarına yazmayın. Bu API kullanımı Anthropic hesabınızda ücret oluşturabilir; harcama sınırı belirleyin.

## 5. Google Search Console doğrulaması
- Google'da **URL ön eki** mülkünü seçip `https://www.sarkdokusu.com/` adresini ekleyin.
- Doğrulama yöntemi olarak **HTML etiketi** seçin.
- Google'ın verdiği `<meta name="google-site-verification" content="...">` etiketini veya yalnızca `content` içindeki kodu Yönetim Paneli → Site Ayarları → SEO Doğrulama alanına girip kaydedin.
- GitHub Actions → `SEO sayfalarını güncelle` iş akışını `Run workflow` ile elle çalıştırın. İşlem bitince Search Console'da **Doğrula** seçeneğine basın.
- Google'da **Alan adı** mülkünü seçtiyseniz verilen `google-site-verification=...` TXT kaydını Natro DNS yönetiminde `sarkdokusu.com` alan adına TXT olarak ekleyin. Bu DNS doğrulaması site yönetim panelinden yapılamaz.

## 6. Kontrol
Yönetim panelinde:
1. Önce tek bir test ürünü açıp fotoğraftan içerik oluşturmayı deneyin.
2. Beş dilde ad/açıklama, SEO alanları ve her dilde 5 hashtag geldiğini kontrol edin.
3. Sonra toplu SEO/çeviri işlemini önce 1-2 ürünle deneyin.
4. Sonuçlar doğruysa kalan ürünlerde devam edin.

Toplu işlemde hata olursa hata metnini ve hangi üründe durduğunu kontrol edin. Önce test etmeden tüm ürünlerde çalıştırmayın.
