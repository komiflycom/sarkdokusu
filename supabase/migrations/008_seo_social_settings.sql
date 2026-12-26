-- 008: Search Console settings + multilingual social content. Safe to rerun.
begin;
alter table public.site_settings add column if not exists google_site_verification text;
alter table public.site_settings add column if not exists google_analytics_id text;
alter table public.site_settings add column if not exists google_tag_manager_id text;
alter table public.site_settings add column if not exists bing_site_verification text;
alter table public.site_settings add column if not exists robots_txt text;
alter table public.site_settings add column if not exists canonical_base_url text;
alter table public.products add column if not exists social_content jsonb not null default '{}'::jsonb;
commit;
