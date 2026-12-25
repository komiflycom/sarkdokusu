-- Yalnızca bir kolon ekler; mevcut verilere dokunmaz. Tekrar çalıştırmak güvenlidir.
alter table public.site_settings
  add column if not exists seo_verification jsonb;
notify pgrst, 'reload schema';
