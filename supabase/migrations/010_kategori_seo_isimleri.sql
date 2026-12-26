-- Şark Dokusu: SEO için istenen 7 kategori adı
-- Mevcut kategori kimliklerini ve ürün bağlantılarını korur; kayıt silmez.
-- Tekrar çalıştırılabilir.

begin;

-- Var olan kayıtları mümkün olduğunca yerinde güncelle.
update public.categories c
set name_tr='Suzani İpek Yatak Örtüleri', name_en='Suzani Silk Bedspreads', name_de='Suzani-Seidenbettüberwürfe', name_fr='Couvre-lits en soie Suzani', name_ar='أغطية أسرّة سوزاني من الحرير', sort_order=1, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%yatak%' or x.name_tr ilike '%bedspread%' order by x.id::text limit 1);

update public.categories c
set name_tr='El İşlemesi Kaftan Modelleri', name_en='Hand-Embroidered Kaftan Models', name_de='Handbestickte Kaftanmodelle', name_fr='Modèles de caftans brodés à la main', name_ar='موديلات قفاطين مطرزة يدوياً', sort_order=2, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%kaftan%' order by case when x.id::text='19' then 0 else 1 end, x.id::text limit 1);

update public.categories c
set name_tr='Suzani İpek Yastık Kılıfları', name_en='Suzani Silk Pillow Covers', name_de='Suzani-Seidenkissenbezüge', name_fr='Housses de coussin en soie Suzani', name_ar='أغطية وسائد سوزاني من الحرير', sort_order=3, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%yastık%' or x.name_tr ilike '%kırlent%' or x.name_tr ilike '%pillow%' order by case when x.id::text='20' then 0 else 1 end, x.id::text limit 1);

update public.categories c
set name_tr='İpek Masa Örtüleri', name_en='Silk Tablecloths', name_de='Seidentischdecken', name_fr='Nappes en soie', name_ar='مفارش طاولات حريرية', sort_order=4, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%masa örtü%' or x.name_tr ilike '%tablecloth%' order by case when x.id::text='21' then 0 else 1 end, x.id::text limit 1);

update public.categories c
set name_tr='Suzani Duvar ve Ev Dekorasyonu', name_en='Suzani Wall & Home Decor', name_de='Suzani-Wand- und Wohnaccessoires', name_fr='Décoration murale et intérieure Suzani', name_ar='ديكور سوزاني للجدران والمنزل', sort_order=5, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%duvar%' or x.name_tr ilike '%dekor%' order by case when x.id::text='22' then 0 else 1 end, x.id::text limit 1);

update public.categories c
set name_tr='El İşlemesi Ceket Modelleri', name_en='Hand-Embroidered Jacket Models', name_de='Handbestickte Jackenmodelle', name_fr='Modèles de vestes brodées à la main', name_ar='موديلات سترات مطرزة يدوياً', sort_order=6, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%ceket%' or x.name_tr ilike '%jacket%' order by case when x.id::text='23' then 0 else 1 end, x.id::text limit 1);

update public.categories c
set name_tr='İpek Runner (Masa Şalı) Modelleri', name_en='Silk Table Runner Models', name_de='Seidene Tischläufer', name_fr='Modèles de chemins de table en soie', name_ar='موديلات ممرات الطاولات الحريرية', sort_order=7, active=true
where c.id = (select x.id from public.categories x where x.name_tr ilike '%runner%' or x.name_tr ilike '%masa şalı%' or x.name_tr ilike '%table runner%' order by x.id::text limit 1);

-- Eksik kategori varsa ekle; mevcut kayıtların ID'leri değişmez.
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'Suzani İpek Yatak Örtüleri','Suzani Silk Bedspreads','Suzani-Seidenbettüberwürfe','Couvre-lits en soie Suzani','أغطية أسرّة سوزاني من الحرير',1,true where not exists (select 1 from public.categories where name_tr='Suzani İpek Yatak Örtüleri');
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'El İşlemesi Kaftan Modelleri','Hand-Embroidered Kaftan Models','Handbestickte Kaftanmodelle','Modèles de caftans brodés à la main','موديلات قفاطين مطرزة يدوياً',2,true where not exists (select 1 from public.categories where name_tr='El İşlemesi Kaftan Modelleri');
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'Suzani İpek Yastık Kılıfları','Suzani Silk Pillow Covers','Suzani-Seidenkissenbezüge','Housses de coussin en soie Suzani','أغطية وسائد سوزاني من الحرير',3,true where not exists (select 1 from public.categories where name_tr='Suzani İpek Yastık Kılıfları');
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'İpek Masa Örtüleri','Silk Tablecloths','Seidentischdecken','Nappes en soie','مفارش طاولات حريرية',4,true where not exists (select 1 from public.categories where name_tr='İpek Masa Örtüleri');
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'Suzani Duvar ve Ev Dekorasyonu','Suzani Wall & Home Decor','Suzani-Wand- und Wohnaccessoires','Décoration murale et intérieure Suzani','ديكور سوزاني للجدران والمنزل',5,true where not exists (select 1 from public.categories where name_tr='Suzani Duvar ve Ev Dekorasyonu');
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'El İşlemesi Ceket Modelleri','Hand-Embroidered Jacket Models','Handbestickte Jackenmodelle','Modèles de vestes brodées à la main','موديلات سترات مطرزة يدوياً',6,true where not exists (select 1 from public.categories where name_tr='El İşlemesi Ceket Modelleri');
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active) select 'İpek Runner (Masa Şalı) Modelleri','Silk Table Runner Models','Seidene Tischläufer','Modèles de chemins de table en soie','موديلات ممرات الطاولات الحريرية',7,true where not exists (select 1 from public.categories where name_tr='İpek Runner (Masa Şalı) Modelleri');

-- Eski/tekrarlı kategori kayıtlarındaki ürünleri korunan kategoriye taşı.
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='Suzani İpek Yatak Örtüleri' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and (old.name_tr ilike '%yatak%' or old.name_tr ilike '%bedspread%'));
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='El İşlemesi Kaftan Modelleri' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and old.name_tr ilike '%kaftan%');
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='Suzani İpek Yastık Kılıfları' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and (old.name_tr ilike '%yastık%' or old.name_tr ilike '%kırlent%' or old.name_tr ilike '%pillow%'));
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='İpek Masa Örtüleri' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and (old.name_tr ilike '%masa örtü%' or old.name_tr ilike '%tablecloth%'));
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='Suzani Duvar ve Ev Dekorasyonu' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and (old.name_tr ilike '%duvar%' or old.name_tr ilike '%dekor%'));
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='El İşlemesi Ceket Modelleri' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and (old.name_tr ilike '%ceket%' or old.name_tr ilike '%jacket%'));
update public.products p set category_id=keep.id from public.categories keep where keep.name_tr='İpek Runner (Masa Şalı) Modelleri' and p.category_id in (select old.id from public.categories old where old.id<>keep.id and (old.name_tr ilike '%runner%' or old.name_tr ilike '%masa şalı%' or old.name_tr ilike '%table runner%'));

-- Diğer kategorileri silmeden pasifleştir; vitrinde yalnızca istenen 7 kategori görünür.
update public.categories set active=false;
update public.categories set active=true, sort_order=case name_tr
  when 'Suzani İpek Yatak Örtüleri' then 1
  when 'El İşlemesi Kaftan Modelleri' then 2
  when 'Suzani İpek Yastık Kılıfları' then 3
  when 'İpek Masa Örtüleri' then 4
  when 'Suzani Duvar ve Ev Dekorasyonu' then 5
  when 'El İşlemesi Ceket Modelleri' then 6
  when 'İpek Runner (Masa Şalı) Modelleri' then 7 end
where name_tr in ('Suzani İpek Yatak Örtüleri','El İşlemesi Kaftan Modelleri','Suzani İpek Yastık Kılıfları','İpek Masa Örtüleri','Suzani Duvar ve Ev Dekorasyonu','El İşlemesi Ceket Modelleri','İpek Runner (Masa Şalı) Modelleri');

commit;
notify pgrst, 'reload schema';
select id, sort_order, name_tr, active from public.categories where active=true order by sort_order, id;
