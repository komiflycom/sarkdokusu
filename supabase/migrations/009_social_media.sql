-- Yalnızca bir kolon ekler; mevcut ürünlere ve çevirilere dokunmaz. Tekrar çalıştırmak güvenlidir.
alter table public.products
  add column if not exists social_media jsonb;
notify pgrst, 'reload schema';
