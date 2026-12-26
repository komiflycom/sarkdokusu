-- Şark Dokusu: 10 kategori, 5 dil. Supabase SQL Editor'de çalıştırın.
-- Ürün taşımaz, kategori silmez veya kapatmaz. Tekrar çalıştırılabilir.
begin;

-- 1
update public.categories set name_tr='El İşlemeli Suzani İpek Yatak Örtüleri', name_en='Hand Embroidered Suzani Silk Bedspreads', name_de='Handbestickte Suzani-Seidenbettüberwürfe', name_fr='Couvre-lits en soie Suzani brodés à la main', name_ar='أغطية أسرّة سوزاني من الحرير مطرزة يدوياً', sort_order=1, active=true
 where id = (select id from public.categories where ((name_tr ilike '%yatak%') or name_tr = 'El İşlemeli Suzani İpek Yatak Örtüleri')
             order by (name_tr = 'El İşlemeli Suzani İpek Yatak Örtüleri') desc, (id::text = '0') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El İşlemeli Suzani İpek Yatak Örtüleri','Hand Embroidered Suzani Silk Bedspreads','Handbestickte Suzani-Seidenbettüberwürfe','Couvre-lits en soie Suzani brodés à la main','أغطية أسرّة سوزاني من الحرير مطرزة يدوياً',1,true
 where not exists (select 1 from public.categories where name_tr = 'El İşlemeli Suzani İpek Yatak Örtüleri');

-- 2
update public.categories set name_tr='El İşlemeli İpek Kadife Kumaşlar (Metreyle)', name_en='Handcrafted Silk Velvet Fabrics by the Metre', name_de='Handgefertigte Seidensamtstoffe (Meterware)', name_fr='Velours de soie artisanal au mètre', name_ar='أقمشة مخمل الحرير المطرزة يدوياً بالمتر', sort_order=2, active=true
 where id = (select id from public.categories where ((name_tr ilike '%kumaş%') or name_tr = 'El İşlemeli İpek Kadife Kumaşlar (Metreyle)')
             order by (name_tr = 'El İşlemeli İpek Kadife Kumaşlar (Metreyle)') desc, (id::text = '0') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El İşlemeli İpek Kadife Kumaşlar (Metreyle)','Handcrafted Silk Velvet Fabrics by the Metre','Handgefertigte Seidensamtstoffe (Meterware)','Velours de soie artisanal au mètre','أقمشة مخمل الحرير المطرزة يدوياً بالمتر',2,true
 where not exists (select 1 from public.categories where name_tr = 'El İşlemeli İpek Kadife Kumaşlar (Metreyle)');

-- 3
update public.categories set name_tr='El İşlemeli İpek Kaftanlar', name_en='Handcrafted Embroidered Silk Kaftans', name_de='Handbestickte Seidenkaftane', name_fr='Caftans en soie brodés à la main', name_ar='قفاطين حريرية مطرزة يدوياً', sort_order=3, active=true
 where id = (select id from public.categories where ((name_tr ilike '%kaftan%') or name_tr = 'El İşlemeli İpek Kaftanlar')
             order by (name_tr = 'El İşlemeli İpek Kaftanlar') desc, (id::text = '19') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El İşlemeli İpek Kaftanlar','Handcrafted Embroidered Silk Kaftans','Handbestickte Seidenkaftane','Caftans en soie brodés à la main','قفاطين حريرية مطرزة يدوياً',3,true
 where not exists (select 1 from public.categories where name_tr = 'El İşlemeli İpek Kaftanlar');

-- 4
update public.categories set name_tr='Saf İpek Yastık ve Kırlent Kılıfları', name_en='Pure Silk Pillow and Cushion Covers', name_de='Kissen- und Dekokissenbezüge aus reiner Seide', name_fr='Housses de coussins et d’oreillers en soie pure', name_ar='أغطية وسائد من الحرير الخالص', sort_order=4, active=true
 where id = (select id from public.categories where ((name_tr ilike '%yastık%' or name_tr ilike '%kırlent%') or name_tr = 'Saf İpek Yastık ve Kırlent Kılıfları')
             order by (name_tr = 'Saf İpek Yastık ve Kırlent Kılıfları') desc, (id::text = '20') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'Saf İpek Yastık ve Kırlent Kılıfları','Pure Silk Pillow and Cushion Covers','Kissen- und Dekokissenbezüge aus reiner Seide','Housses de coussins et d’oreillers en soie pure','أغطية وسائد من الحرير الخالص',4,true
 where not exists (select 1 from public.categories where name_tr = 'Saf İpek Yastık ve Kırlent Kılıfları');

-- 5
update public.categories set name_tr='El İşlemeli Suzani İpek Masa Örtüleri', name_en='Hand Embroidered Suzani Silk Tablecloths', name_de='Handbestickte Suzani-Seidentischdecken', name_fr='Nappes en soie Suzani brodées à la main', name_ar='مفارش طاولات سوزاني من الحرير مطرزة يدوياً', sort_order=5, active=true
 where id = (select id from public.categories where ((name_tr ilike '%masa ört%') or name_tr = 'El İşlemeli Suzani İpek Masa Örtüleri')
             order by (name_tr = 'El İşlemeli Suzani İpek Masa Örtüleri') desc, (id::text = '21') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El İşlemeli Suzani İpek Masa Örtüleri','Hand Embroidered Suzani Silk Tablecloths','Handbestickte Suzani-Seidentischdecken','Nappes en soie Suzani brodées à la main','مفارش طاولات سوزاني من الحرير مطرزة يدوياً',5,true
 where not exists (select 1 from public.categories where name_tr = 'El İşlemeli Suzani İpek Masa Örtüleri');

-- 6
update public.categories set name_tr='El Yapımı Suzani Duvar ve Ev Dekorasyonu', name_en='Handmade Suzani Wall Art & Home Decor', name_de='Handgefertigte Suzani-Wandkunst & Wohnaccessoires', name_fr='Décoration murale et intérieure Suzani artisanale', name_ar='ديكورات سوزاني يدوية للجدران والمنزل', sort_order=6, active=true
 where id = (select id from public.categories where ((name_tr ilike '%duvar%' or name_tr ilike '%dekor%') or name_tr = 'El Yapımı Suzani Duvar ve Ev Dekorasyonu')
             order by (name_tr = 'El Yapımı Suzani Duvar ve Ev Dekorasyonu') desc, (id::text = '22') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El Yapımı Suzani Duvar ve Ev Dekorasyonu','Handmade Suzani Wall Art & Home Decor','Handgefertigte Suzani-Wandkunst & Wohnaccessoires','Décoration murale et intérieure Suzani artisanale','ديكورات سوزاني يدوية للجدران والمنزل',6,true
 where not exists (select 1 from public.categories where name_tr = 'El Yapımı Suzani Duvar ve Ev Dekorasyonu');

-- 7
update public.categories set name_tr='El İşlemeli İpek ve Kadife Ceketler', name_en='Hand Embroidered Silk & Velvet Jackets', name_de='Handbestickte Seiden- und Samtjacken', name_fr='Vestes en soie et velours brodées à la main', name_ar='سترات من الحرير والمخمل مطرزة يدوياً', sort_order=7, active=true
 where id = (select id from public.categories where ((name_tr ilike '%ceket%') or name_tr = 'El İşlemeli İpek ve Kadife Ceketler')
             order by (name_tr = 'El İşlemeli İpek ve Kadife Ceketler') desc, (id::text = '23') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El İşlemeli İpek ve Kadife Ceketler','Hand Embroidered Silk & Velvet Jackets','Handbestickte Seiden- und Samtjacken','Vestes en soie et velours brodées à la main','سترات من الحرير والمخمل مطرزة يدوياً',7,true
 where not exists (select 1 from public.categories where name_tr = 'El İşlemeli İpek ve Kadife Ceketler');

-- 8
update public.categories set name_tr='Saf İpek Masa Runner Modelleri', name_en='Pure Silk Table Runners', name_de='Tischläufer aus reiner Seide', name_fr='Chemins de table en soie pure', name_ar='ممرات طاولات من الحرير الخالص', sort_order=8, active=true
 where id = (select id from public.categories where ((name_tr ilike '%runner%' and name_tr not ilike '%suzani%') or name_tr = 'Saf İpek Masa Runner Modelleri')
             order by (name_tr = 'Saf İpek Masa Runner Modelleri') desc, (id::text = '0') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'Saf İpek Masa Runner Modelleri','Pure Silk Table Runners','Tischläufer aus reiner Seide','Chemins de table en soie pure','ممرات طاولات من الحرير الخالص',8,true
 where not exists (select 1 from public.categories where name_tr = 'Saf İpek Masa Runner Modelleri');

-- 9
update public.categories set name_tr='El İşlemeli Suzani Masa Runner Modelleri', name_en='Hand Embroidered Suzani Table Runners', name_de='Handbestickte Suzani-Tischläufer', name_fr='Chemins de table Suzani brodés à la main', name_ar='ممرات طاولات سوزاني مطرزة يدوياً', sort_order=9, active=true
 where id = (select id from public.categories where ((name_tr ilike '%runner%' and name_tr ilike '%suzani%') or name_tr = 'El İşlemeli Suzani Masa Runner Modelleri')
             order by (name_tr = 'El İşlemeli Suzani Masa Runner Modelleri') desc, (id::text = '0') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'El İşlemeli Suzani Masa Runner Modelleri','Hand Embroidered Suzani Table Runners','Handbestickte Suzani-Tischläufer','Chemins de table Suzani brodés à la main','ممرات طاولات سوزاني مطرزة يدوياً',9,true
 where not exists (select 1 from public.categories where name_tr = 'El İşlemeli Suzani Masa Runner Modelleri');

-- 10
update public.categories set name_tr='Diğer El Yapımı Ürünler', name_en='Other Handmade Products', name_de='Weitere handgefertigte Produkte', name_fr='Autres produits artisanaux', name_ar='منتجات يدوية أخرى', sort_order=10, active=true
 where id = (select id from public.categories where ((name_tr ilike 'diğer%') or name_tr = 'Diğer El Yapımı Ürünler')
             order by (name_tr = 'Diğer El Yapımı Ürünler') desc, (id::text = '0') desc, active desc, id limit 1);
insert into public.categories (name_tr,name_en,name_de,name_fr,name_ar,sort_order,active)
 select 'Diğer El Yapımı Ürünler','Other Handmade Products','Weitere handgefertigte Produkte','Autres produits artisanaux','منتجات يدوية أخرى',10,true
 where not exists (select 1 from public.categories where name_tr = 'Diğer El Yapımı Ürünler');

commit;

select id, sort_order, name_tr, active from public.categories order by sort_order, id;
