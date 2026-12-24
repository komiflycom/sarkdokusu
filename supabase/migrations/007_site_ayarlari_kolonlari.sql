-- Supabase Dashboard > SQL Editor'de bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- Yalnızca eksik kolonları ekler; mevcut verilere dokunmaz.
alter table public.site_settings
  add column if not exists store_name      text,
  add column if not exists store_name_i18n jsonb,
  add column if not exists logo_url        text,
  add column if not exists logo_width      integer,
  add column if not exists logo_height     integer,
  add column if not exists whatsapp        text,
  add column if not exists phone           text,
  add column if not exists email           text,
  add column if not exists address         text,
  add column if not exists instagram       text,
  add column if not exists facebook        text,
  add column if not exists youtube         text,
  add column if not exists banner_active   boolean default false,
  add column if not exists banner_link     text,
  add column if not exists banner_text     jsonb,
  add column if not exists banner_height   integer,
  add column if not exists banner_url      text,
  add column if not exists about_items     jsonb,
  add column if not exists shipping_config jsonb,
  add column if not exists updated_at      timestamptz default now();

-- Supabase API şema önbelleğini yenile
notify pgrst, 'reload schema';
