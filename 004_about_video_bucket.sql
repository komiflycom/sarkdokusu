-- Şark Dokusu — 004_about_video_bucket.sql (YALNIZCA video yüklerken hata alırsanız çalıştırın)
-- "site-assets" deposunda video dosyalarına (MP4/WebM) izin verir ve 50 MB sınır koyar.
-- Mevcut dosyalara dokunmaz. Supabase > SQL Editor.
update storage.buckets
   set allowed_mime_types = null,           -- kısıtlama yok (daha önce yalnızca görsel izinliyse video da yüklenebilir)
       file_size_limit = 52428800           -- 50 MB
 where id = 'site-assets';
