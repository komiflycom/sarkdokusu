/* ŞARK DOKUSU — i18n: tr/en/ar/de/fr · Arapça => rtl · tercih localStorage */
(function () {
  'use strict';
  var STORAGE_KEY = 'sark-dokusu-lang', DEFAULT_LANG = 'tr';
  var LANGS = [
    { code: 'tr', label: 'Türkçe', short: 'TR', dir: 'ltr' },
    { code: 'en', label: 'English', short: 'EN', dir: 'ltr' },
    { code: 'ar', label: 'العربية', short: 'AR', dir: 'rtl' },
    { code: 'de', label: 'Deutsch', short: 'DE', dir: 'ltr' },
    { code: 'fr', label: 'Français', short: 'FR', dir: 'ltr' }
  ];
  var subscribers = [], current = DEFAULT_LANG;
  var DICT = {
    tr: {
      'page.title': 'Suzani Nakışlı Kadife Ceket ve Kaftan | Şark Dokusu',
      'nav.aria': 'Ana menü', 'nav.collection': 'Koleksiyon', 'nav.home': 'Ana Sayfa', 'nav.contact': 'İletişim', 'nav.about': 'Hakkımızda', 'nav.order': 'Sipariş Ver', 'nav.support': 'Canlı Destek', 'nav.support_aria': 'Canlı Destek — WhatsApp', 'wa.support_greeting': 'Merhaba, {store} hakkında bilgi almak istiyorum.',
      'hero.eyebrow': 'Antika · El Dokuma · Şark Mirası',
      'hero.title': 'Asırlık motifler, <em>el dokuma halılar</em> ve tarihi parçalar',
      'hero.lead': 'Şark Dokusu; usta ellerden çıkan halılar, el işi giysiler ve geçmişten gelen özel parçaları tek koleksiyonda buluşturur. Beğendiğiniz ürünü seçin, WhatsApp\'tan saniyeler içinde sipariş verin.',
      'hero.cta_explore': 'Koleksiyonu keşfet', 'hero.cta_story': 'Hikâyemiz',
      'hero.featured': 'Öne çıkan ürünler', 'hero.see_all': 'Tümünü gör →',
      'catalog.title': 'Koleksiyon', 'catalog.subtitle': 'Özenle seçilmiş ürünlerimizi keşfedin.',
      'search.placeholder': 'Ürün adı veya kategori ara…', 'search.clear_aria': 'Aramayı temizle',
      'search.label': 'Ürün ara', 'skip.content': 'İçeriğe geç', 'trust.heading': 'Hakkımızda',
      'trust.natural_title': 'Doğal malzeme',
      'trust.natural_desc': 'Ürünlerimiz doğal içerik ve geleneksel yöntemlerle, küçük partiler hâlinde hazırlanır.',
      'trust.easy_title': 'Kolay sipariş',
      'trust.easy_desc': 'Üyelik gerekmez. Beğendiğiniz ürünü WhatsApp\'tan tek dokunuşla bize iletin.',
      'trust.packaging_title': 'Özenli paketleme',
      'trust.packaging_desc': 'Her sipariş, yola çıkmadan önce tek tek kontrol edilerek özenle paketlenir.',
      'footer.about': 'Doğal malzemelerle, sabırla ve özenle hazırlanan ürünler. Siparişlerinizi WhatsApp üzerinden iletebilirsiniz.',
      'footer.explore': 'Keşfet', 'footer.contact': 'İletişim', 'footer.orders': 'Sipariş: WhatsApp',
      'footer.admin': 'Yönetici girişi', 'footer.rights': 'Tüm hakları saklıdır.',
      'footer.tagline': 'Doğal dokunuşlar, elden ele.', 'brand.aria': 'Şark Dokusu ana sayfa',
      'cat.menu': 'Kategoriler', 'cat.view_all': 'Tümünü gör', 'cat.more': 'Daha fazla gör', 'cat.less': 'Daha az gör', 'cat.aria': 'Kategori menüsü', 'cat.close': 'Kapat',
      'chip.all': 'Tümü', 'chips.aria': 'Kategori filtresi', 'badge.soldout': 'Tükendi',
      'showcase.title': 'Kategoriye göz atın',
      'sort.label': 'Sırala',
      'sort.default': 'Önerilen',
      'sort.newest': 'En yeni',
      'sort.price_asc': 'Fiyat: Artan',
      'sort.price_desc': 'Fiyat: Azalan',
      'badge.new': 'Yeni',
      'fav.add': 'Favorilere ekle',
      'fav.remove': 'Favorilerden çıkar',
      'perk.1_t': 'El emeği',
      'perk.1_d': 'Her parça ustasının elinden',
      'perk.2_t': 'Tarihi dokular',
      'perk.2_d': 'Geleneksel motifler, özel parçalar',
      'perk.3_t': 'WhatsApp ile sipariş',
      'perk.3_d': 'Üyelik yok, saniyeler içinde',
      'perk.4_t': 'Özenli paketleme',
      'perk.4_d': 'Tek tek kontrol edilip gönderilir',
      'stock.out': 'Stokta yok', 'stock.low': 'Son {n} adet', 'stock.in': 'Stokta',
      'product.order_btn': "WhatsApp'tan sipariş ver",
      'product.order_aria': "WhatsApp'tan sipariş ver: {name}",
      'product.stock_query': 'Stok sor / WhatsApp',
      'product.unnamed': 'İsimsiz ürün', 'product.photo_alt': 'Ürün fotoğrafı',
      'toast.whatsapp_missing': 'WhatsApp numarası henüz config.js içinde tanımlanmadı. Numara girilince bu düğme çalışacak.',
      'state.error_title': 'Ürünler yüklenemedi', 'state.error_action': 'Tekrar dene',
      'state.empty_title': 'Koleksiyon hazırlanıyor',
      'state.empty_text': 'Şu anda vitrinde sergilenen bir ürün bulunmuyor. Yeni ürünler eklendiğinde burada görünecek.',
      'state.noresults_title': 'Sonuç bulunamadı',
      'state.noresults_text': 'Aramanıza uyan bir ürün yok. Farklı bir kelime deneyin veya tüm kategorilere dönün.',
      'state.noresults_action': 'Filtreleri temizle',
      'count.products': '{n} ürün', 'loading': 'Yükleniyor…',
      'error.fetch': 'Veritabanına erişilemedi. Tablo ve izinlerin (RLS politikaları) Supabase tarafında hazır olduğundan emin olun. ({detail})',
      'wa.greeting': 'Merhaba, {store} üzerinden sipariş vermek istiyorum.',
      'wa.product': 'Ürün: {name}', 'wa.price': 'Fiyat: {price}', 'wa.id': 'Ürün ID: {id}',
      "price.ask": "Fiyat için WhatsApp'tan yazın", "product.price_btn": "Fiyat sor / WhatsApp", "wa.price_ask": "Bu ürünün fiyat bilgisini almak istiyorum."
    },
    en: {
      'page.title': 'Suzani Embroidered Velvet Jackets & Kaftans | Şark Dokusu',
      'nav.aria': 'Main navigation', 'nav.collection': 'Collection', 'nav.home': 'Home', 'nav.contact': 'Contact', 'nav.about': 'About', 'nav.order': 'Order Now', 'nav.support': 'Live Support', 'nav.support_aria': 'Live Support — WhatsApp', 'wa.support_greeting': 'Hello, I would like some information about {store}.',
      'hero.eyebrow': 'Handcrafted · Heritage · Natural',
      'hero.title': 'Handmade <em>rugs, clothing</em> &amp; heritage pieces',
      'hero.lead': 'Şark Dokusu brings together rugs from master hands, handcrafted clothing and special pieces from the past in one collection. Pick what you love and order on WhatsApp in seconds.',
      'hero.cta_explore': 'Explore the collection', 'hero.cta_story': 'Our story',
      'hero.featured': 'Featured products', 'hero.see_all': 'See all →',
      'catalog.title': 'Collection', 'catalog.subtitle': 'Discover our carefully selected products.',
      'search.placeholder': 'Search by name or category…', 'search.clear_aria': 'Clear search',
      'search.label': 'Search products', 'skip.content': 'Skip to content', 'trust.heading': 'About',
      'trust.natural_title': 'Natural materials',
      'trust.natural_desc': 'Our products are prepared in small batches using natural ingredients and traditional methods.',
      'trust.easy_title': 'Easy ordering',
      'trust.easy_desc': 'No account needed. Just tap to send your favourite product to us on WhatsApp.',
      'trust.packaging_title': 'Careful packaging',
      'trust.packaging_desc': 'Each order is individually checked and thoughtfully packed before it leaves.',
      'footer.about': 'Products made with natural materials, patience and care. Send your orders via WhatsApp.',
      'footer.explore': 'Explore', 'footer.contact': 'Contact', 'footer.orders': 'Orders: WhatsApp',
      'footer.admin': 'Admin login', 'footer.rights': 'All rights reserved.',
      'footer.tagline': 'Natural touches, hand to hand.', 'brand.aria': 'Şark Dokusu home',
      'cat.menu': 'Categories', 'cat.view_all': 'View all', 'cat.more': 'See more', 'cat.less': 'See less', 'cat.aria': 'Category menu', 'cat.close': 'Close',
      'chip.all': 'All', 'chips.aria': 'Category filter', 'badge.soldout': 'Sold out',
      'showcase.title': 'Shop by category',
      'sort.label': 'Sort',
      'sort.default': 'Featured',
      'sort.newest': 'Newest',
      'sort.price_asc': 'Price: Low to high',
      'sort.price_desc': 'Price: High to low',
      'badge.new': 'New',
      'fav.add': 'Add to favorites',
      'fav.remove': 'Remove from favorites',
      'perk.1_t': 'Handmade',
      'perk.1_d': 'Every piece from a master\'s hands',
      'perk.2_t': 'Heritage weaves',
      'perk.2_d': 'Traditional motifs, special pieces',
      'perk.3_t': 'Order on WhatsApp',
      'perk.3_d': 'No sign-up, in seconds',
      'perk.4_t': 'Careful packaging',
      'perk.4_d': 'Checked one by one before shipping',
      'stock.out': 'Out of stock', 'stock.low': 'Only {n} left', 'stock.in': 'In stock',
      'product.order_btn': 'Order via WhatsApp',
      'product.order_aria': 'Order via WhatsApp: {name}',
      'product.stock_query': 'Ask about stock / WhatsApp',
      'product.unnamed': 'Unnamed product', 'product.photo_alt': 'Product photo',
      'toast.whatsapp_missing': 'WhatsApp number not yet set in config.js. This button will work once a number is entered.',
      'state.error_title': 'Could not load products', 'state.error_action': 'Try again',
      'state.empty_title': 'Collection coming soon',
      'state.empty_text': 'No products are on display right now. New items will appear here when added.',
      'state.noresults_title': 'No results found',
      'state.noresults_text': 'No products match your search. Try a different word or return to all categories.',
      'state.noresults_action': 'Clear filters',
      'count.products': '{n} products', 'loading': 'Loading…',
      'error.fetch': 'Could not reach the database. Make sure the table and RLS policies are set up in Supabase. ({detail})',
      'wa.greeting': 'Hello, I would like to place an order from {store}.',
      'wa.product': 'Product: {name}', 'wa.price': 'Price: {price}', 'wa.id': 'Product ID: {id}',
      "price.ask": "Message us on WhatsApp for price", "product.price_btn": "Ask price / WhatsApp", "wa.price_ask": "I would like to know the price of this product."
    },
    ar: {
      'page.title': 'جاكيتات وقفاطين مخملية بتطريز سوزاني | شرق دوقوسو',
      'nav.aria': 'القائمة الرئيسية', 'nav.collection': 'المجموعة', 'nav.home': 'الرئيسية', 'nav.contact': 'تواصل معنا', 'nav.about': 'من نحن', 'nav.order': 'اطلب الآن', 'nav.support': 'دعم مباشر', 'nav.support_aria': 'دعم مباشر — WhatsApp', 'wa.support_greeting': 'مرحبًا، أرغب في الحصول على معلومات عن {store}.',
      'hero.eyebrow': 'صناعة يدوية · تراث · طبيعي',
      'hero.title': 'سجاد وملابس <em>يدوية</em> وقطع تراثية',
      'hero.lead': 'يجمع شرق دوقوسو سجادًا من أيدي الحرفيين وملابس يدوية وقطعًا خاصة من الماضي في مجموعة واحدة. اختر ما يعجبك واطلب عبر واتساب في ثوانٍ.',
      'hero.cta_explore': 'استكشف المجموعة', 'hero.cta_story': 'قصتنا',
      'hero.featured': 'منتجات مميزة', 'hero.see_all': 'عرض الكل ←',
      'catalog.title': 'المجموعة', 'catalog.subtitle': 'اكتشف منتجاتنا المختارة بعناية.',
      'search.placeholder': 'ابحث بالاسم أو الفئة…', 'search.clear_aria': 'مسح البحث',
      'search.label': 'بحث عن منتج', 'skip.content': 'انتقل إلى المحتوى', 'trust.heading': 'من نحن',
      'trust.natural_title': 'مواد طبيعية',
      'trust.natural_desc': 'تُحضَّر منتجاتنا بمواد طبيعية وأساليب تقليدية في دفعات صغيرة.',
      'trust.easy_title': 'طلب سهل',
      'trust.easy_desc': 'لا تحتاج لحساب. أرسل المنتج المفضل لديك مباشرة عبر واتساب.',
      'trust.packaging_title': 'تغليف عناية',
      'trust.packaging_desc': 'يُفحص كل طلب بشكل فردي ويُعبَّأ بعناية قبل الشحن.',
      'footer.about': 'منتجات من مواد طبيعية بصبر وعناية. أرسل طلباتك عبر واتساب.',
      'footer.explore': 'استكشف', 'footer.contact': 'تواصل', 'footer.orders': 'الطلبات: واتساب',
      'footer.admin': 'دخول المسؤول', 'footer.rights': 'جميع الحقوق محفوظة.',
      'footer.tagline': 'لمسات طبيعية، من يد ليد.', 'brand.aria': 'الصفحة الرئيسية شرق دوقوسو',
      'cat.menu': 'الفئات', 'cat.view_all': 'عرض الكل', 'cat.more': 'عرض المزيد', 'cat.less': 'عرض أقل', 'cat.aria': 'قائمة الفئات', 'cat.close': 'إغلاق',
      'chip.all': 'الكل', 'chips.aria': 'تصفية الفئات', 'badge.soldout': 'نفذ المخزون',
      'showcase.title': 'تسوق حسب الفئة',
      'sort.label': 'ترتيب',
      'sort.default': 'مميز',
      'sort.newest': 'الأحدث',
      'sort.price_asc': 'السعر: من الأقل',
      'sort.price_desc': 'السعر: من الأعلى',
      'badge.new': 'جديد',
      'fav.add': 'أضف إلى المفضلة',
      'fav.remove': 'إزالة من المفضلة',
      'perk.1_t': 'صناعة يدوية',
      'perk.1_d': 'كل قطعة من يد حرفي',
      'perk.2_t': 'نسيج تراثي',
      'perk.2_d': 'زخارف تقليدية وقطع خاصة',
      'perk.3_t': 'اطلب عبر واتساب',
      'perk.3_d': 'بدون تسجيل وفي ثوانٍ',
      'perk.4_t': 'تغليف عناية',
      'perk.4_d': 'يُفحص كل طلب قبل الشحن',
      'stock.out': 'غير متوفر', 'stock.low': '{n} قطع متبقية فقط', 'stock.in': 'متوفر',
      'product.order_btn': 'اطلب عبر واتساب',
      'product.order_aria': 'اطلب عبر واتساب: {name}',
      'product.stock_query': 'استفسر عن المخزون / واتساب',
      'product.unnamed': 'منتج بدون اسم', 'product.photo_alt': 'صورة المنتج',
      'toast.whatsapp_missing': 'رقم واتساب غير محدد في config.js. سيعمل هذا الزر بعد إدخال الرقم.',
      'state.error_title': 'تعذّر تحميل المنتجات', 'state.error_action': 'أعد المحاولة',
      'state.empty_title': 'المجموعة قادمة قريبًا',
      'state.empty_text': 'لا توجد منتجات معروضة حاليًا. ستظهر المنتجات الجديدة هنا عند إضافتها.',
      'state.noresults_title': 'لا توجد نتائج',
      'state.noresults_text': 'لا توجد منتجات تطابق بحثك. جرب كلمة أخرى أو عد إلى جميع الفئات.',
      'state.noresults_action': 'مسح الفلاتر',
      'count.products': '{n} منتجات', 'loading': 'جارٍ التحميل…',
      'error.fetch': 'تعذّر الوصول إلى قاعدة البيانات. تأكد من إعداد الجدول وسياسات RLS في Supabase. ({detail})',
      'wa.greeting': 'مرحبًا، أريد تقديم طلب من {store}.',
      'wa.product': 'المنتج: {name}', 'wa.price': 'السعر: {price}', 'wa.id': 'معرف المنتج: {id}',
      "price.ask": "راسلنا عبر واتساب لمعرفة السعر", "product.price_btn": "اسأل عن السعر / واتساب", "wa.price_ask": "أرغب في معرفة سعر هذا المنتج."
    },
    de: {
      'page.title': 'Bestickte Suzani-Samtjacken & Kaftane | Şark Dokusu',
      'nav.aria': 'Hauptnavigation', 'nav.collection': 'Kollektion', 'nav.home': 'Startseite', 'nav.contact': 'Kontakt', 'nav.about': 'Über uns', 'nav.order': 'Jetzt bestellen', 'nav.support': 'Live-Support', 'nav.support_aria': 'Live-Support — WhatsApp', 'wa.support_greeting': 'Hallo, ich hätte gerne Informationen zu {store}.',
      'hero.eyebrow': 'Handarbeit · Tradition · Natur',
      'hero.title': 'Handgefertigte <em>Teppiche, Kleidung</em> &amp; historische Stücke',
      'hero.lead': 'Şark Dokusu vereint Teppiche aus Meisterhand, handgefertigte Kleidung und besondere Stücke aus der Vergangenheit in einer Kollektion. Auswählen und in Sekunden per WhatsApp bestellen.',
      'hero.cta_explore': 'Kollektion entdecken', 'hero.cta_story': 'Unsere Geschichte',
      'hero.featured': 'Ausgewählte Produkte', 'hero.see_all': 'Alle ansehen →',
      'catalog.title': 'Kollektion', 'catalog.subtitle': 'Entdecke unsere sorgfältig ausgewählten Produkte.',
      'search.placeholder': 'Nach Name oder Kategorie suchen…', 'search.clear_aria': 'Suche löschen',
      'search.label': 'Produkte suchen', 'skip.content': 'Zum Inhalt springen', 'trust.heading': 'Über uns',
      'trust.natural_title': 'Natürliche Materialien',
      'trust.natural_desc': 'Unsere Produkte werden in kleinen Chargen mit natürlichen Zutaten und traditionellen Methoden hergestellt.',
      'trust.easy_title': 'Einfach bestellen',
      'trust.easy_desc': 'Kein Konto nötig. Sende dein Lieblingsprodukt direkt über WhatsApp an uns.',
      'trust.packaging_title': 'Sorgfältige Verpackung',
      'trust.packaging_desc': 'Jede Bestellung wird einzeln geprüft und liebevoll verpackt, bevor sie das Haus verlässt.',
      'footer.about': 'Produkte aus natürlichen Materialien, mit Geduld und Sorgfalt hergestellt. Bestellungen per WhatsApp.',
      'footer.explore': 'Entdecken', 'footer.contact': 'Kontakt', 'footer.orders': 'Bestellungen: WhatsApp',
      'footer.admin': 'Admin-Login', 'footer.rights': 'Alle Rechte vorbehalten.',
      'footer.tagline': 'Natürliche Berührungen, von Hand zu Hand.', 'brand.aria': 'Şark Dokusu Startseite',
      'cat.menu': 'Kategorien', 'cat.view_all': 'Alle ansehen', 'cat.more': 'Mehr anzeigen', 'cat.less': 'Weniger anzeigen', 'cat.aria': 'Kategoriemenü', 'cat.close': 'Schließen',
      'chip.all': 'Alle', 'chips.aria': 'Kategoriefilter', 'badge.soldout': 'Ausverkauft',
      'showcase.title': 'Nach Kategorie einkaufen',
      'sort.label': 'Sortieren',
      'sort.default': 'Empfohlen',
      'sort.newest': 'Neueste',
      'sort.price_asc': 'Preis: aufsteigend',
      'sort.price_desc': 'Preis: absteigend',
      'badge.new': 'Neu',
      'fav.add': 'Zu Favoriten',
      'fav.remove': 'Aus Favoriten entfernen',
      'perk.1_t': 'Handarbeit',
      'perk.1_d': 'Jedes Stück aus Meisterhand',
      'perk.2_t': 'Historische Webkunst',
      'perk.2_d': 'Traditionelle Muster, besondere Stücke',
      'perk.3_t': 'Bestellen per WhatsApp',
      'perk.3_d': 'Ohne Konto, in Sekunden',
      'perk.4_t': 'Sorgfältig verpackt',
      'perk.4_d': 'Einzeln geprüft vor dem Versand',
      'stock.out': 'Nicht vorrätig', 'stock.low': 'Nur noch {n} verfügbar', 'stock.in': 'Vorrätig',
      'product.order_btn': 'Per WhatsApp bestellen',
      'product.order_aria': 'Per WhatsApp bestellen: {name}',
      'product.stock_query': 'Verfügbarkeit anfragen / WhatsApp',
      'product.unnamed': 'Unbenanntes Produkt', 'product.photo_alt': 'Produktfoto',
      'toast.whatsapp_missing': 'WhatsApp-Nummer noch nicht in config.js gesetzt. Dieser Button funktioniert, sobald eine Nummer eingegeben wurde.',
      'state.error_title': 'Produkte konnten nicht geladen werden', 'state.error_action': 'Erneut versuchen',
      'state.empty_title': 'Kollektion in Vorbereitung',
      'state.empty_text': 'Derzeit sind keine Produkte im Schaufenster. Neue Artikel erscheinen hier, sobald sie hinzugefügt werden.',
      'state.noresults_title': 'Keine Ergebnisse',
      'state.noresults_text': 'Keine Produkte entsprechen deiner Suche. Versuche ein anderes Wort oder kehre zu allen Kategorien zurück.',
      'state.noresults_action': 'Filter zurücksetzen',
      'count.products': '{n} Produkte', 'loading': 'Wird geladen…',
      'error.fetch': 'Datenbank nicht erreichbar. Stelle sicher, dass Tabelle und RLS-Richtlinien in Supabase eingerichtet sind. ({detail})',
      'wa.greeting': 'Hallo, ich möchte eine Bestellung bei {store} aufgeben.',
      'wa.product': 'Produkt: {name}', 'wa.price': 'Preis: {price}', 'wa.id': 'Produkt-ID: {id}',
      "price.ask": "Preis per WhatsApp anfragen", "product.price_btn": "Preis anfragen / WhatsApp", "wa.price_ask": "Ich möchte den Preis für dieses Produkt erfahren."
    },
    fr: {
      'page.title': 'Vestes et caftans en velours brodés Suzani | Şark Dokusu',
      'nav.aria': 'Navigation principale', 'nav.collection': 'Collection', 'nav.home': 'Accueil', 'nav.contact': 'Contact', 'nav.about': 'À propos', 'nav.order': 'Commander', 'nav.support': 'Assistance en direct', 'nav.support_aria': 'Assistance en direct — WhatsApp', 'wa.support_greeting': 'Bonjour, je souhaite obtenir des informations sur {store}.',
      'hero.eyebrow': 'Fait main · Patrimoine · Naturel',
      'hero.title': 'Tapis, <em>vêtements</em> faits main &amp; pièces historiques',
      'hero.lead': 'Şark Dokusu réunit en une collection des tapis de maîtres artisans, des vêtements faits main et des pièces rares du passé. Choisissez et commandez sur WhatsApp en quelques secondes.',
      'hero.cta_explore': 'Explorer la collection', 'hero.cta_story': 'Notre histoire',
      'hero.featured': 'Produits à la une', 'hero.see_all': 'Tout voir →',
      'catalog.title': 'Collection', 'catalog.subtitle': 'Découvrez nos produits soigneusement sélectionnés.',
      'search.placeholder': 'Rechercher par nom ou catégorie…', 'search.clear_aria': 'Effacer la recherche',
      'search.label': 'Rechercher un produit', 'skip.content': 'Aller au contenu', 'trust.heading': 'À propos',
      'trust.natural_title': 'Matières naturelles',
      'trust.natural_desc': 'Nos produits sont préparés en petites séries avec des ingrédients naturels et des méthodes traditionnelles.',
      'trust.easy_title': 'Commande facile',
      'trust.easy_desc': 'Pas de compte nécessaire. Envoyez simplement votre produit préféré via WhatsApp.',
      'trust.packaging_title': 'Emballage soigné',
      'trust.packaging_desc': 'Chaque commande est vérifiée individuellement et emballée avec soin avant d\'être expédiée.',
      'footer.about': 'Produits fabriqués avec des matières naturelles, de la patience et du soin. Commandez via WhatsApp.',
      'footer.explore': 'Explorer', 'footer.contact': 'Contact', 'footer.orders': 'Commandes : WhatsApp',
      'footer.admin': 'Connexion admin', 'footer.rights': 'Tous droits réservés.',
      'footer.tagline': 'Touches naturelles, de main en main.', 'brand.aria': 'Accueil Şark Dokusu',
      'cat.menu': 'Catégories', 'cat.view_all': 'Tout voir', 'cat.more': 'Voir plus', 'cat.less': 'Voir moins', 'cat.aria': 'Menu des catégories', 'cat.close': 'Fermer',
      'chip.all': 'Tous', 'chips.aria': 'Filtre catégorie', 'badge.soldout': 'Épuisé',
      'showcase.title': 'Parcourir par catégorie',
      'sort.label': 'Trier',
      'sort.default': 'Recommandés',
      'sort.newest': 'Nouveautés',
      'sort.price_asc': 'Prix : croissant',
      'sort.price_desc': 'Prix : décroissant',
      'badge.new': 'Nouveau',
      'fav.add': 'Ajouter aux favoris',
      'fav.remove': 'Retirer des favoris',
      'perk.1_t': 'Fait main',
      'perk.1_d': 'Chaque pièce signée d\'un artisan',
      'perk.2_t': 'Tissages d\'hier',
      'perk.2_d': 'Motifs traditionnels, pièces rares',
      'perk.3_t': 'Commande WhatsApp',
      'perk.3_d': 'Sans compte, en quelques secondes',
      'perk.4_t': 'Emballage soigné',
      'perk.4_d': 'Contrôlé un par un avant l\'envoi',
      'stock.out': 'Rupture de stock', 'stock.low': 'Plus que {n}', 'stock.in': 'En stock',
      'product.order_btn': 'Commander via WhatsApp',
      'product.order_aria': 'Commander via WhatsApp : {name}',
      'product.stock_query': 'Renseigner le stock / WhatsApp',
      'product.unnamed': 'Produit sans nom', 'product.photo_alt': 'Photo du produit',
      'toast.whatsapp_missing': 'Numéro WhatsApp non défini dans config.js. Ce bouton fonctionnera une fois le numéro saisi.',
      'state.error_title': 'Impossible de charger les produits', 'state.error_action': 'Réessayer',
      'state.empty_title': 'Collection en préparation',
      'state.empty_text': 'Aucun produit n\'est affiché pour l\'instant. Les nouveaux articles apparaîtront ici une fois ajoutés.',
      'state.noresults_title': 'Aucun résultat',
      'state.noresults_text': 'Aucun produit ne correspond à votre recherche. Essayez un autre mot ou revenez à toutes les catégories.',
      'state.noresults_action': 'Effacer les filtres',
      'count.products': '{n} produits', 'loading': 'Chargement…',
      'error.fetch': 'Impossible d\'accéder à la base de données. Assurez-vous que la table et les politiques RLS sont configurées dans Supabase. ({detail})',
      'wa.greeting': 'Bonjour, je souhaite passer une commande chez {store}.',
      'wa.product': 'Produit : {name}', 'wa.price': 'Prix : {price}', 'wa.id': 'ID produit : {id}',
      "price.ask": "Prix sur demande via WhatsApp", "product.price_btn": "Demander le prix / WhatsApp", "wa.price_ask": "Je souhaite connaître le prix de ce produit."
    }
  };

  /* ---- Yardımcılar ---- */
  function t(key, vars) {
    var d = DICT[current] || DICT[DEFAULT_LANG];
    var str = (d && d[key]) || (DICT[DEFAULT_LANG][key]) || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
      });
    }
    return str;
  }

  function getLangMeta(code) {
    for (var i = 0; i < LANGS.length; i++) { if (LANGS[i].code === code) return LANGS[i]; }
    return LANGS[0];
  }

  function applyLang(code) {
    var meta = getLangMeta(code);
    current = code;
    try { localStorage.setItem(STORAGE_KEY, code); } catch (e) { /* sessiz */ }
    document.documentElement.setAttribute('lang', code);
    document.documentElement.setAttribute('dir', meta.dir);
    document.body.classList.toggle('is-rtl', meta.dir === 'rtl');
    if (document.title) {
      var pageTitle = t('page.title');
      if (pageTitle) document.title = pageTitle;
    }
    subscribers.forEach(function (fn) { try { fn(code, meta); } catch (e) { /* sessiz */ } });
    // DOM hazırsa statik data-i18n elementlerini de güncelle
    if (document.readyState !== 'loading') {
      applyDomTranslations();
    }
  }

  /* ---- Dil seçici ---- */
  function buildLangPicker() {
    var nav = document.querySelector('.site-nav');
    if (!nav || document.getElementById('lang-picker')) return;

    var wrapper = document.createElement('div');
    wrapper.className = 'lang-picker';
    wrapper.setAttribute('role', 'navigation');
    wrapper.setAttribute('aria-label', 'Language selector');

    var btn = document.createElement('button');
    btn.className = 'lang-btn';
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.id = 'lang-picker';

    var label = document.createElement('span');
    label.className = 'lang-label';
    label.textContent = getLangMeta(current).short;

    var chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('viewBox', '0 0 24 24');
    chevron.setAttribute('fill', 'none');
    chevron.setAttribute('stroke', 'currentColor');
    chevron.setAttribute('stroke-width', '2');
    chevron.setAttribute('stroke-linecap', 'round');
    chevron.setAttribute('width', '12');
    chevron.setAttribute('height', '12');
    chevron.setAttribute('aria-hidden', 'true');
    var chevPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    chevPath.setAttribute('d', 'M6 9l6 6 6-6');
    chevron.appendChild(chevPath);

    btn.appendChild(label);
    btn.appendChild(chevron);

    var dropdown = document.createElement('ul');
    dropdown.className = 'lang-dropdown';
    dropdown.setAttribute('role', 'listbox');
    dropdown.setAttribute('aria-label', 'Language selector');
    dropdown.hidden = true;

    LANGS.forEach(function (lang) {
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('data-lang', lang.code);
      li.setAttribute('aria-selected', String(lang.code === current));
      li.className = 'lang-option' + (lang.code === current ? ' is-active' : '');
      li.textContent = lang.label;
      li.addEventListener('click', function () {
        /* Her dilin kendi URL'si var: seçilen dile ait adrese git */
        setChoice(lang.code);
        var urls = window.SARK_LANG_URLS;
        if (urls && urls[lang.code]) {
          try { localStorage.setItem(STORAGE_KEY, lang.code); } catch (e) { /* sessiz */ }
          if (lang.code !== current) window.location.href = urls[lang.code];
          dropdown.hidden = true;
          return;
        }
        applyLang(lang.code);
        label.textContent = lang.short;
        dropdown.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        dropdown.querySelectorAll('.lang-option').forEach(function (el) {
          var c = el.getAttribute('data-lang');
          el.classList.toggle('is-active', c === lang.code);
          el.setAttribute('aria-selected', String(c === lang.code));
        });
      });
      dropdown.appendChild(li);
    });

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !dropdown.hidden;
      dropdown.hidden = open;
      btn.setAttribute('aria-expanded', String(!open));
    });
    document.addEventListener('click', function () {
      dropdown.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    });

    wrapper.appendChild(btn);
    wrapper.appendChild(dropdown);
    nav.insertBefore(wrapper, nav.firstChild);
  }

  /* ---- İlk giriş: ülkeye (saat dilimi) göre dil + dil seçim penceresi ---- */
  var CHOICE_KEY = 'sark_lang_secim';   /* yalnızca ziyaretçi kendisi seçince yazılır */
  function getChoice() {
    try { var c = localStorage.getItem(CHOICE_KEY); return LANGS.some(function (l) { return l.code === c; }) ? c : null; }
    catch (e) { return null; }
  }
  function setChoice(code) { try { localStorage.setItem(CHOICE_KEY, code); } catch (e) { /* sessiz */ } }
  function detectLang() {
    var tz = '', nav = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* sessiz */ }
    try { nav = String((navigator.languages && navigator.languages[0]) || navigator.language || '').slice(0, 2).toLowerCase(); } catch (e) { /* sessiz */ }
    if (/^(Europe|Asia)\/Istanbul$/.test(tz)) return 'tr';
    if (/^Europe\/(Berlin|Busingen|Vienna|Vaduz)$/.test(tz)) return 'de';
    if (/^Europe\/(Zurich|Brussels|Luxembourg)$/.test(tz)) return (nav === 'de' || nav === 'fr') ? nav : (tz === 'Europe/Zurich' ? 'de' : 'fr');
    if (/^Europe\/(Paris|Monaco)$/.test(tz)) return 'fr';
    if (/^(Asia\/(Riyadh|Dubai|Qatar|Kuwait|Bahrain|Muscat|Baghdad|Amman|Beirut|Damascus|Aden|Gaza|Hebron)|Africa\/(Cairo|Casablanca|Algiers|Tunis|Tripoli|Khartoum))$/.test(tz)) return 'ar';
    if (tz && !/^(UTC|Etc\/)/.test(tz)) return 'en';   /* diğer ülkeler: İngilizce */
    return LANGS.some(function (l) { return l.code === nav; }) ? nav : 'en';
  }
  function isBot() {
    return /bot|crawl|spider|slurp|lighthouse|Google-InspectionTool|GoogleOther|facebookexternalhit/i.test((window.navigator && navigator.userAgent) || '');
  }
  /* Yalnızca kök adreste yönlendirir: ürün sayfaları asla yönlendirilmez (Google Merchant/SEO için). */
  function redirectRoot() {
    var urls = window.SARK_LANG_URLS, loc = window.location;
    if (!urls || !loc || isBot() || !/^\/(index\.html)?$/.test(loc.pathname)) return false;
    var target = getChoice() || detectLang();
    if (target === 'tr' || !urls[target]) return false;
    loc.replace(urls[target] + loc.search + loc.hash);
    return true;
  }
  var ASK_TITLE = { tr: 'Dilinizi seçin', en: 'Choose your language', ar: 'اختر لغتك', de: 'Sprache wählen', fr: 'Choisissez votre langue' };
  /* Seçici başlığı: listedeki her dilde bir satır (seçili dil en üstte) */
  function askTitles() {
    var codes = LANGS.map(function (l) { return l.code; });
    codes.sort(function (a, b) { return (b === current) - (a === current); });
    return codes;
  }
  function askLanguage() {
    if (!window.SARK_LANG_URLS || isBot() || getChoice() || document.getElementById('sark-lang-ask')) return;
    var box = document.createElement('div');
    box.id = 'sark-lang-ask';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', ASK_TITLE[current]);
    box.setAttribute('dir', 'ltr');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:100000;max-width:460px;margin:0 auto;background:#fff;color:#2b2420;border:1px solid #d8cbbb;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:16px;text-align:center';
    var h = document.createElement('div');
    h.style.cssText = 'margin-bottom:10px;line-height:1.5';
    askTitles().forEach(function (code, i) {
      var line = document.createElement(i ? 'span' : 'strong');
      line.textContent = ASK_TITLE[code];
      line.lang = code;
      line.dir = code === 'ar' ? 'rtl' : 'ltr';
      line.style.cssText = i ? 'display:inline-block;margin:0 6px;font-size:13px;opacity:.75' : 'display:block;font-size:17px';
      h.appendChild(line);
    });
    box.appendChild(h);
    LANGS.forEach(function (lang) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = lang.label;
      var on = lang.code === current;
      b.style.cssText = 'margin:4px;padding:9px 14px;border-radius:999px;cursor:pointer;font:inherit;border:1px solid #8a5a3b;background:' + (on ? '#8a5a3b' : '#fff') + ';color:' + (on ? '#fff' : '#2b2420');
      b.addEventListener('click', function () {
        setChoice(lang.code);
        box.remove();
        if (lang.code !== current && window.SARK_LANG_URLS[lang.code]) window.location.href = window.SARK_LANG_URLS[lang.code];
      });
      box.appendChild(b);
    });
    document.body.appendChild(box);
  }

  /* ---- Genel DOM güncelleme (data-i18n) ---- */
  function applyDomTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var prop = el.getAttribute('data-i18n-prop') || 'textContent';
      var val = t(key);
      if (prop === 'innerHTML') {
        el.innerHTML = val;
      } else if (prop === 'placeholder') {
        el.placeholder = val;
      } else if (prop === 'aria-label') {
        el.setAttribute('aria-label', val);
      } else {
        el.textContent = val;
      }
    });
  }

  /* ---- Örnek ürünler (Supabase'e bağlanamadığında fallback) ---- */
  var SAMPLE_PRODUCTS = [
    {
      id: 'sample-001',
      name_tr: 'Anadolu Motifli Dokuma Şal',
      name_en: 'Anatolian Motif Woven Shawl',
      name_ar: 'شال منسوج بنقوش أناضولية',
      name_de: 'Anatolisches Motiv Webschal',
      name_fr: 'Châle tissé à motifs anatoliens',
      desc_tr: 'El dokuma, %100 doğal yün. Anadolu\'nun geleneksel desenleriyle hazırlanmış, sıcak ve şık bir şal.',
      desc_en: 'Hand-woven, 100% natural wool. A warm and stylish shawl crafted with traditional Anatolian patterns.',
      desc_ar: 'منسوج يدويًا من الصوف الطبيعي 100%. شال دافئ وأنيق بالأنماط التقليدية الأناضولية.',
      desc_de: 'Handgewebt, 100% Naturwolle. Ein warmer und stilvoller Schal mit traditionellen anatolischen Mustern.',
      desc_fr: 'Tissé à la main, laine 100% naturelle. Un châle chaud et élégant aux motifs anatoliens traditionnels.',
      price: 49.99, category: 'Şal', image_url: '', active: true, stock: 8,
      created_at: '2024-01-01T00:00:00Z', _isSample: true
    },
    {
      id: 'sample-002',
      name_tr: 'Geleneksel Desenli Fular',
      name_en: 'Traditional Pattern Scarf',
      name_ar: 'وشاح بنقوش تقليدية',
      name_de: 'Traditionelles Muster-Tuch',
      name_fr: 'Foulard à motifs traditionnels',
      desc_tr: 'El boyanmış, %100 ipek. Geleneksel Türk sanatının izlerini taşıyan zarif bir fular.',
      desc_en: 'Hand-dyed, 100% silk. An elegant scarf bearing traces of traditional Turkish artistry.',
      desc_ar: 'مصبوغ يدويًا، حرير 100%. وشاح أنيق يحمل ملامح الفن التركي التقليدي.',
      desc_de: 'Handbemalt, 100% Seide. Ein elegantes Tuch mit Spuren traditioneller türkischer Kunst.',
      desc_fr: 'Teint à la main, soie 100%. Un foulard élégant portant les traces de l\'art turc traditionnel.',
      price: 29.99, category: 'Fular', image_url: '', active: true, stock: 12,
      created_at: '2024-01-02T00:00:00Z', _isSample: true
    }
  ];

  function getSampleName(p) {
    return p['name_' + current] || p['name_tr'] || '';
  }
  function getSampleDesc(p) {
    return p['desc_' + current] || p['desc_tr'] || '';
  }

  /* ---- Genel API ---- */
  var I18N = {
    t: t,
    get current() { return current; },
    get langs() { return LANGS.slice(); },
    setLang: applyLang,
    subscribe: function (fn) { subscribers.push(fn); },
    DICT: DICT,
    buildPicker: buildLangPicker,
    applyDom: applyDomTranslations,
    sampleProducts: SAMPLE_PRODUCTS,
    getSampleName: getSampleName,
    getSampleDesc: getSampleDesc
  };

  /* ---- Başlat ---- */
  (function () {
    var saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) { /* sessiz */ }
    var valid = LANGS.some(function (l) { return l.code === saved; });
    current = valid ? saved : DEFAULT_LANG;
    /* SEO: dil artık URL'den gelir (/en/, /de/ ...). Sayfa dili tercihten önceliklidir. */
    var forced = window.SARK_PAGE_LANG;
    if (forced && LANGS.some(function (l) { return l.code === forced; })) current = forced;
    applyLang(current);
    if (redirectRoot()) return;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        buildLangPicker();
        applyDomTranslations();
        askLanguage();
      });
    } else {
      buildLangPicker();
      applyDomTranslations();
      askLanguage();
    }
  })();

  window.__sarkI18n = I18N;
})();

