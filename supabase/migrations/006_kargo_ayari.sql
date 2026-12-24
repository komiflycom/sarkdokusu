-- Kargo ücretleri ve TL kuru yönetici panelinden düzenlenebilsin. Supabase > SQL Editor'de bir kez çalıştırın.
alter table public.site_settings add column if not exists shipping_config jsonb;
