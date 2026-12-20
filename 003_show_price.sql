-- ============================================================================
-- Şark Dokusu — 003_show_price.sql
-- Ürün bazında "fiyatı göster / gizle" seçeneği. SADECE EKLEME yapar, mevcut veri değişmez.
-- Tekrar çalıştırılabilir. Supabase > SQL Editor'de bir kez çalıştırın.
-- Mevcut tüm ürünler fiyatı göstermeye devam eder (varsayılan: true).
-- ============================================================================
alter table public.products add column if not exists show_price boolean not null default true;

-- GERİ ALMA: alter table public.products drop column if exists show_price;
