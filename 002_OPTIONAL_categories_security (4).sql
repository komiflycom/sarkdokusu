-- ============================================================================
-- Şark Dokusu — 002_OPTIONAL_categories_security.sql
-- !!! ONAYINIZ OLMADAN ÇALIŞTIRMAYIN !!!
--
-- Neden: public.categories üzerinde şu an
--   * categories_debug_anon_insert  → herhangi biri (anon, yani giriş yapmamış ziyaretçi)
--     sitenin herkese açık anahtarıyla kategori EKLEYEBİLİR.
--   * *_authenticated_insert/update/delete (using true) → giriş yapmış HER hesap
--     kategori ekleyip değiştirip silebilir (Supabase Auth'ta kayıt açıksa risk büyür).
--
-- Bu dosya bunları products tablosundaki gibi is_admin() kuralına bağlar.
-- Okuma politikaları (herkes kategorileri görebilir) AYNEN kalır; vitrin etkilenmez.
--
-- ÖNCE doğrulayın (aksi hâlde kategori yönetimi kilitlenebilir):
--   select exists (select 1 from public.admins where user_id = '<admin kullanıcı uuid>');
--   → true dönmeli. false ise önce o kullanıcıyı public.admins tablosuna ekleyin.
-- ============================================================================
begin;

drop policy if exists "categories_debug_anon_insert"       on public.categories;
drop policy if exists "categories_authenticated_delete"    on public.categories;
drop policy if exists "categories_authenticated_insert"    on public.categories;
drop policy if exists "categories_authenticated_update"    on public.categories;
drop policy if exists "categories_delete_authenticated"    on public.categories;
drop policy if exists "categories_insert_authenticated"    on public.categories;
drop policy if exists "categories_update_authenticated"    on public.categories;

create policy "sarkdokusu_categories_admin_insert" on public.categories
  for insert to authenticated with check (public.is_admin());
create policy "sarkdokusu_categories_admin_update" on public.categories
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "sarkdokusu_categories_admin_delete" on public.categories
  for delete to authenticated using (public.is_admin());

-- Kalan okuma politikaları: "Herkes aktif kategorileri okuyabilir" (anon+authenticated)
-- ve categories_select_authenticated — değiştirilmedi.

commit;

-- GERİ ALMA: eski politikaları yeniden oluşturmak için önceki pg_policies çıktınızı saklayın.
