-- ============================================================================
-- Şark Dokusu — 001_seo_fields.sql
-- SADECE EKLEME yapar: hiçbir sütun/veri/politika silinmez veya değiştirilmez.
-- Tekrar çalıştırılabilir (idempotent). Supabase > SQL Editor'de bir kez çalıştırın.
-- RLS politikalarına dokunmaz; yeni sütunlar mevcut politikalar kapsamında kalır
-- (okuma: yalnızca aktif ürünler anon'a açık, yazma: yalnızca is_admin()).
-- ============================================================================
begin;

-- 1) updated_at (sitemap lastmod ve feed güncelliği için) ----------------------
--    Mevcut satırlar created_at ile doldurulur; "şimdi" yazılmaz (lastmod yanıltmasın).
alter table public.products add column if not exists updated_at timestamptz;
update public.products set updated_at = created_at where updated_at is null;
alter table public.products alter column updated_at set default now();
alter table public.products alter column updated_at set not null;

create or replace function public.sark_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists sark_products_set_updated_at on public.products;
create trigger sark_products_set_updated_at
  before update on public.products
  for each row execute function public.sark_set_updated_at();

-- 2) Dil başına SEO alanları (tr/en/ar/de/fr birbirinden bağımsız) --------------
alter table public.products
  add column if not exists slug_tr text,            add column if not exists slug_en text,
  add column if not exists slug_ar text,            add column if not exists slug_de text,
  add column if not exists slug_fr text,
  add column if not exists seo_title_tr text,       add column if not exists seo_title_en text,
  add column if not exists seo_title_ar text,       add column if not exists seo_title_de text,
  add column if not exists seo_title_fr text,
  add column if not exists seo_description_tr text, add column if not exists seo_description_en text,
  add column if not exists seo_description_ar text, add column if not exists seo_description_de text,
  add column if not exists seo_description_fr text,
  add column if not exists seo_keywords_tr text,    add column if not exists seo_keywords_en text,
  add column if not exists seo_keywords_ar text,    add column if not exists seo_keywords_de text,
  add column if not exists seo_keywords_fr text,
  add column if not exists image_alt_tr text,       add column if not exists image_alt_en text,
  add column if not exists image_alt_ar text,       add column if not exists image_alt_de text,
  add column if not exists image_alt_fr text;

-- Hangi SEO alanını yöneticinin ELLE girdiğini tutar, ör: {"seo_title_en": true}.
-- Otomatik oluşturma bu anahtarlı alanların üzerine yazmaz.
alter table public.products add column if not exists seo_manual jsonb not null default '{}'::jsonb;

-- 3) Google Merchant Center alanları (hepsi isteğe bağlı; uydurma değer YAZILMAZ) --
alter table public.products
  add column if not exists brand text,
  add column if not exists gtin text,
  add column if not exists mpn text,
  add column if not exists condition text not null default 'new',
  add column if not exists google_product_category text,
  add column if not exists sale_price numeric;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_condition_chk') then
    alter table public.products
      add constraint products_condition_chk check (condition in ('new','refurbished','used'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'products_sale_price_chk') then
    alter table public.products
      add constraint products_sale_price_chk check (sale_price is null or sale_price >= 0);
  end if;
end $$;

commit;

-- ----------------------------------------------------------------------------
-- GERİ ALMA (gerekirse; yeni sütunlardaki veri kaybolur, eski veriye dokunmaz):
--   drop trigger if exists sark_products_set_updated_at on public.products;
--   drop function if exists public.sark_set_updated_at();
--   alter table public.products
--     drop column if exists updated_at, drop column if exists seo_manual,
--     drop column if exists brand, drop column if exists gtin, drop column if exists mpn,
--     drop column if exists condition, drop column if exists google_product_category,
--     drop column if exists sale_price,
--     drop column if exists slug_tr, drop column if exists slug_en, drop column if exists slug_ar,
--     drop column if exists slug_de, drop column if exists slug_fr
--     -- ... seo_title_*, seo_description_*, seo_keywords_*, image_alt_* aynı şekilde
-- ----------------------------------------------------------------------------
