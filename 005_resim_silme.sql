-- Yöneticinin ürün resimlerini depodan silebilmesi için
drop policy if exists "sark_resim_oku_admin" on storage.objects;
create policy "sark_resim_oku_admin" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "sark_resim_sil_admin" on storage.objects;
create policy "sark_resim_sil_admin" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
