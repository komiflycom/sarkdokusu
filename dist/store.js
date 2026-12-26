/* BUILD: 2026-10-28-fix4 (dil bazli site adi, logo/banner boyutu) */
/* ==========================================================================
   ŞARK DOKUSU — store.js (v2)
   Vitrin: ayarları, kategorileri ve ürünleri Supabase'den okur; çok dilli
   gösterir; WhatsApp siparişi üretir; görsel yakınlaştırma ve koruma sağlar.
   --------------------------------------------------------------------------
   GÜVENLİK: Tüm metinler textContent ile basılır. Hiçbir ürün alanı
   innerHTML'e verilmez. Görsel koruması (sağ tık engeli) caydırıcılıktır;
   tam koruma sağlamaz (tarayıcı önbelleği, ekran görüntüsü).
   NOT: Ürün görselleri product-images bucket'ından getPublicUrl ile yüklenir.
   Görsellerin vitrinde görünmesi için bucket'ta herkese açık okuma politikası
   olmalıdır (SQL'de ürün görselleri için ayrı bir public read policy eklenebilir).
   ========================================================================== */
(function () {
  'use strict';

  var CONFIG = window.SARK_CONFIG || {};
  var BUCKET = 'product-images';
  var ASSETS_BUCKET = 'site-assets';
  var LOW_STOCK = 3;
  var SEARCH_DEBOUNCE = 180;
  var LANGS = ['tr','en','ar','de','fr'];

  var els = {};
  var state = {
    products: [], categories: [], settings: null,
    search: '', category: '__all__', sort: 'default', loading: true, error: null,
    supabaseReady: false
  };

  // Eski/statik sayfa, güncel ayarlar ve ürünler uygulanmadan görünmesin.
  var bootFinished = false;
  function finishInitialRender(){
    if (bootFinished) return;
    bootFinished = true;
    var screen = document.getElementById('site-boot-screen');
    if (screen) screen.remove();
    document.documentElement.classList.remove('site-booting');
  }

  function t(key, vars){ if (!window.__sarkI18n) return key; return window.__sarkI18n.t(key, vars); }
  function curLang(){ return (window.__sarkI18n && window.__sarkI18n.current) || 'tr'; }
  function byId(id){ return document.getElementById(id); }

  function priceHidden(p){ return !!p && p.show_price===false; }
  function orderLabel(p){ return t(priceHidden(p)?'product.price_btn':'product.order_btn'); }
  function formatPrice(v){
    var n = Number(v);
    if (v===null||v===undefined||v===''||!isFinite(n)) return '—';
    /* Panelde kur girildiyse Türkçe sitede fiyat TL gösterilir (Merchant TR feed'i ile aynı olmalı) */
    var rate = curLang()==='tr' ? Number(window.SARK_TRY_RATE || ((state.settings||{}).shipping_config||{}).try_rate) : 0;
    if (rate>0) return new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n*rate);
    try { return new Intl.NumberFormat(curLang()==='tr'?'tr-TR':'en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n); }
    catch(e){ return '$'+n.toFixed(2); }
  }

  function imgPublicUrl(path){
    if (!path||typeof path!=='string') return '';
    var v=path.trim(); if (!v) return '';
    if (/^https?:\/\//i.test(v)||/^data:image\//i.test(v)) return v;
    if (!state.supabaseReady||!window.__sarkSupabase) return '';
    try { var r=window.__sarkSupabase.storage.from(BUCKET).getPublicUrl(v.replace(/^\/+/,'')); return (r&&r.data&&r.data.publicUrl)||''; }
    catch(e){ return ''; }
  }
  /* Görseli blob olarak indirip geçici bir object URL döndürür. Böylece
     depo yolu sayfa kaynağında/öge denetlede görünmez; yalnızca blob: URL'i
     gösterilir. Caydırıcılık düzeyinde bir korumadır (ekran görüntüsü/önbellek
     yine mümkün). Aynı yol için sonuç önbelleğe alınır.
     NOT: Supabase public bucket'ta download() anon key ile çalışmaz.
     Bu yüzden önce fetch() ile dener, başarısız olursa getPublicUrl'e düşer. */
  var blobCache = {};
  function fetchImageBlob(path){
    if (!path||typeof path!=='string') return Promise.resolve('');
    var v=path.trim(); if (!v) return Promise.resolve('');
    /* Zaten tam URL ise direkt kullan (herhangi bir koruma yok) */
    if (/^https?:\/\//i.test(v)||/^data:image\//i.test(v)) return Promise.resolve(v);
    if (blobCache[v]) return Promise.resolve(blobCache[v]);
    if (!state.supabaseReady||!window.__sarkSupabase) return Promise.resolve('');
    /* Önce public URL'i al, sonra fetch ile blob'a dönüştür */
    var publicUrl;
    try {
      var r=window.__sarkSupabase.storage.from(BUCKET).getPublicUrl(v.replace(/^\/+/,''));
      publicUrl=(r&&r.data&&r.data.publicUrl)||'';
    } catch(e){ publicUrl=''; }
    if (!publicUrl) return Promise.resolve('');
    return fetch(publicUrl)
      .then(function(res){
        if (!res.ok) throw new Error('HTTP '+res.status);
        return res.blob();
      })
      .then(function(blob){
        try { var url=URL.createObjectURL(blob); blobCache[v]=url; return url; }
        catch(e){ return publicUrl; }
      })
      .catch(function(){
        /* fetch başarısız olduysa (CORS, ağ vb.) public URL'i yedek olarak kullan */
        blobCache[v]=publicUrl;
        return publicUrl;
      });
  }
  function assetPublicUrl(path){
    if (!path||typeof path!=='string') return '';
    var v=path.trim(); if (!v) return '';
    if (/^https?:\/\//i.test(v)||/^data:image\//i.test(v)) return v;
    if (!state.supabaseReady||!window.__sarkSupabase) return '';
    try { var r=window.__sarkSupabase.storage.from(ASSETS_BUCKET).getPublicUrl(v.replace(/^\/+/,'')); return (r&&r.data&&r.data.publicUrl)||''; }
    catch(e){ return ''; }
  }
  function whatsappConfigured(){
    var n=String(CONFIG.whatsappNumber||'').replace(/\D/g,'');
    return n.length>=10 && n.indexOf('X')===-1;
  }
  function getProdName(p){
    if (p._isSample && window.__sarkI18n) return window.__sarkI18n.getSampleName(p);
    var l=curLang();
    return p['name_'+l] || p.name || p.name_tr || t('product.unnamed');
  }
  function getProdDesc(p){
    if (p._isSample && window.__sarkI18n) return window.__sarkI18n.getSampleDesc(p);
    var l=curLang();
    return p['desc_'+l] || p.description || p.desc_tr || '';
  }
  function getCatName(c){
    var l=curLang(); return c['name_'+l] || c.name_tr || '';
  }
  function normalize(str){
    var s=String(str==null?'':str), lang=curLang();
    try { s=s.toLocaleLowerCase(lang); } catch(e){ s=s.toLowerCase(); }
    return s.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ı/g,'i').replace(/ş/g,'s').replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ö/g,'o').replace(/ç/g,'c').trim();
  }
  function debounce(fn, wait){
    var t=null;
    return function(){ var args=arguments,ctx=this; if(t) clearTimeout(t); t=setTimeout(function(){ fn.apply(ctx,args); },wait); };
  }
  function toast(msg, kind){
    if (!els.toastStack) return;
    var el=document.createElement('div'); el.className='toast'+(kind?' is-'+kind:'');
    el.setAttribute('role','status'); el.textContent=msg; els.toastStack.appendChild(el);
    setTimeout(function(){ el.style.transition='opacity .3s, transform .3s'; el.style.opacity='0'; el.style.transform='translateY(6px)'; setTimeout(function(){ el.remove(); },320); },4200);
  }

  /* ---- Supabase ---- */
  function initSupabase(){
    var url=String(CONFIG.supabaseUrl||'').trim(), key=String(CONFIG.supabaseKey||'').trim();
    if (!url||!key||url.indexOf('YOUR-PROJECT')>-1){ state.error='Supabase bağlantı bilgileri config.js içinde eksik.'; return false; }
    if (!window.supabase||typeof window.supabase.createClient!=='function'){ state.error='Supabase kitaplığı yüklenemedi.'; return false; }
    try {
      window.__sarkSupabase = window.supabase.createClient(url, key, {
        auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, storageKey:'sark-dokusu-auth' }
      });
      state.supabaseReady = true; return true;
    } catch(e){ state.error='Supabase istemcisi başlatılamadı.'; return false; }
  }
  /* Şema uyumsuzluğuna dayanıklı sorgu: tam kolon setiyle dener, kolon/tablo
     yoksa (PostgREST 42703 / PGRST205) temel kolonlara düşer. Böylece tek bir
     eksik kolon tüm vitrini boş bırakmaz. */
  var PRODUCT_COLS_FULL='id,name,description,price,category,category_id,image_url,stock,active,created_at,name_tr,name_en,name_ar,name_de,name_fr,desc_tr,desc_en,desc_ar,desc_de,desc_fr';
  var PRODUCT_COLS_IMG2=PRODUCT_COLS_FULL+',image_url_2';
  var PRODUCT_COLS_GALLERY=PRODUCT_COLS_IMG2+',images';
  var PRODUCT_COLS_BASE='id,name,description,price,category,image_url,stock,active,created_at';
  function isSchemaError(err){
    if (!err) return false;
    var code=String(err.code||'');
    return code==='42703'||code==='PGRST205'||code==='42P01'||/does not exist|schema cache/i.test(String(err.message||''));
  }
  function fetchProducts(){
    var sb=window.__sarkSupabase;
    function q(cols){ return sb.from('products').select(cols).eq('active',true).order('created_at',{ascending:false}); }
    /* Sırayla dene: galeri (images) -> 2. görselli set -> tam set -> temel set */
    return q(PRODUCT_COLS_GALLERY+',show_price').then(function(rsp){
      if (!rsp.error) return rsp;
      if (!isSchemaError(rsp.error)) throw rsp.error;
      return q(PRODUCT_COLS_GALLERY);          /* 003_show_price.sql çalıştırılmamış: tüm fiyatlar görünür */
    }).then(function(res0){
      if (!res0.error) return Array.isArray(res0.data)?res0.data:[];
      if (!isSchemaError(res0.error)) throw res0.error;
      return q(PRODUCT_COLS_IMG2).then(function(res){
        if (!res.error) return Array.isArray(res.data)?res.data:[];
        if (!isSchemaError(res.error)) throw res.error;
        return q(PRODUCT_COLS_FULL).then(function(r1){
          if (!r1.error) return Array.isArray(r1.data)?r1.data:[];
          if (!isSchemaError(r1.error)) throw r1.error;
          return q(PRODUCT_COLS_BASE).then(function(r2){ if (r2.error) throw r2.error; return Array.isArray(r2.data)?r2.data:[]; });
        });
      });
    });
  }
  function fetchCategories(){
    /* Filtre/sıralama sunucuda değil istemcide yapılır: active kolonu NULL olsa
       ya da sort_order kolonu eksik olsa bile kategoriler kaybolmaz. Hata olursa
       vitrin bozulmaz, kategoriler ürünlerden türetilir. */
    return window.__sarkSupabase.from('categories').select('*')
      .then(function(res){
        if (res.error){ if (window.console&&console.warn) console.warn('[Şark Dokusu] kategoriler okunamadı:', res.error); return []; }
        var rows=Array.isArray(res.data)?res.data:[];
        rows=rows.filter(function(c){ return c && c.active!==false; });
        rows.sort(function(x,y){ return (Number(x.sort_order)||0)-(Number(y.sort_order)||0); });
        return rows;
      });
  }
  /* site_settings tek satırlık bir tablodur ama satır henüz oluşmamış olabilir.
     .single() boş sonuçta 406 (PGRST116 "Cannot coerce the result to a single
     JSON object") döndürdüğü için tüm vitrin boşalıyordu. Burada 0 / 1 / birden
     fazla satır durumlarını tolere ediyoruz: her zaman sadece ilk satırı alırız. */
  function fetchSettings(){
    return window.__sarkSupabase.from('site_settings').select('*').eq('id',1)
      .order('id',{ascending:true}).limit(1)
      .then(function(res){
        if (res.error){
          /* site_settings tablosu yoksa varsayılanlarla devam et */
          if (isSchemaError(res.error)) return {};
          throw res.error;
        }
        var row = Array.isArray(res.data) ? res.data[0] : res.data;
        return row || {};
      })
      .catch(function(err){
        /* Ayarlar vitrinin süsüdür; okunamazsa ürünler yine de gösterilir. */
        if (window.console&&console.error) console.error('[Şark Dokusu] ayarlar yüklenemedi:', err);
        return {};
      });
  }

  /* ---- Ayarları uygula ---- */
  function jget(obj, lang, fb){
    if (!obj) return fb||'';
    if (typeof obj==='string') return obj;
    return obj[lang] || obj.tr || fb || '';
  }
  /* Dile göre site adı: store_name_i18n[dil] -> store_name -> config */
  function brandName(){
    var st = state.settings || {};
    var nm = st.store_name_i18n;
    try { if (typeof nm==='string') nm = JSON.parse(nm); } catch(e){ nm = null; }
    var l = curLang();
    return (nm && (nm[l] || nm.tr)) || st.store_name || CONFIG.storeName || 'Şark Dokusu';
  }
  function applyBrand(){
    var name = brandName();
    document.querySelectorAll('[data-store-name]').forEach(function(n){ n.textContent = name; });
    document.title = document.title.replace(/Şark Dokusu/g, name);
  }
  function applyLogoSize(){
    var st = state.settings || {}, root = document.documentElement;
    var w = parseInt(st.logo_width, 10), h = parseInt(st.logo_height, 10);
    if (isFinite(w) && w>0) root.style.setProperty('--logo-w', w+'px'); else root.style.removeProperty('--logo-w');
    if (isFinite(h) && h>0) root.style.setProperty('--logo-h', h+'px'); else root.style.removeProperty('--logo-h');
  }
  function applySettings(s){
    state.settings = s || {};
    /* Yönetici panelindeki WhatsApp numarası config.js'teki numaranın yerine geçer */
    if (state.settings.whatsapp){ CONFIG.whatsappNumber = String(state.settings.whatsapp).replace(/\D/g,''); renderSupportLink(); }
    applyBrand();
    applyLogoSize();
    var logo = state.settings.logo_url ? assetPublicUrl(state.settings.logo_url) : '';
    if (logo) document.querySelectorAll('.brand-mark img').forEach(function(img){ img.src = logo; });
    renderBanner();
    renderHeroBackground();
    renderTrustItems();
  }
  /* Yönetici banner fotoğrafı: artık bölümün arka planı DEĞİL; yazının yanında ayrı, temiz bir görsel. */
  function heroPhotoUrl(){
    var items=(state.settings||{}).about_items;
    try { if(typeof items==='string') items=JSON.parse(items); } catch(e){ items=[]; }
    if(!Array.isArray(items)) return '';
    var item=items.find(function(it){return it&&it.type==='hero_background'&&it.image_url;});
    return item ? (assetPublicUrl(item.image_url)||'') : '';
  }
  function renderHeroBackground(){
    var hero=document.querySelector('.hero'); if(!hero) return;
    /* eski sürümden kalan satır içi arka plan stillerini temizle */
    hero.classList.remove('has-custom-hero-background');
    ['background-image','background-size','background-position','background-repeat','background-color'].forEach(function(p){ hero.style.removeProperty(p); });
    renderHeroArt();
  }

  function renderBanner(){
    var existing = byId('site-banner');
    if (existing) existing.remove();
    var s = state.settings || {};
    if (!s.banner_active) return;
    var l = curLang(), text = jget(s.banner_text, l, '');
    if (!text) return;
    var banner = document.createElement('div'); banner.id='site-banner'; banner.className='site-banner';
    var inner = document.createElement('div'); inner.className='wrap banner-inner';
    var span = document.createElement('span'); span.className='banner-text'; span.textContent = text;
    inner.appendChild(span);
    if (s.banner_link){
      var a=document.createElement('a'); a.className='banner-link'; a.href=s.banner_link;
      a.target='_blank'; a.rel='noopener noreferrer'; a.textContent='→'; inner.appendChild(a);
    }
    banner.appendChild(inner);
    var bh = parseInt(s.banner_height, 10);
    if (isFinite(bh) && bh>0) banner.style.minHeight = bh+'px';
    if (s.banner_url){ var u=assetPublicUrl(s.banner_url); if (u) banner.style.backgroundImage='url("'+u.replace(/"/g,'%22')+'")'; }
    var hero = document.querySelector('.hero');
    if (hero && hero.parentNode) hero.parentNode.insertBefore(banner, hero.nextSibling);
    else { var main=document.querySelector('main'); if (main) main.insertBefore(banner, main.firstChild); }
  }
  function safeExternalUrl(value){
    try { var u=new URL(String(value||''),location.href); return (u.protocol==='https:'||u.protocol==='http:')?u.href:''; }
    catch(e){ return ''; }
  }
  function videoEmbedUrl(value){
    var raw=safeExternalUrl(value); if(!raw) return '';
    try {
      var u=new URL(raw), host=u.hostname.toLowerCase(), id='';
      if(host==='youtu.be'||host.endsWith('.youtu.be')) id=u.pathname.split('/').filter(Boolean)[0]||'';
      else if(host.indexOf('youtube.com')>-1) id=u.searchParams.get('v')||((u.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)||[])[1]||'');
      else if(host.indexOf('vimeo.com')>-1){ id=(u.pathname.match(/\/(?:video\/)?(\d+)/)||[])[1]||''; if(id) return 'https://player.vimeo.com/video/'+id; }
      if(id&&/^[A-Za-z0-9_-]{6,}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/'+id;
    } catch(e){}
    return '';
  }
  /* Firma videosu ayarları (yönetici panelinden): genişlik %, hizalama, oran, otomatik oynatma. Geçersiz değerler varsayılana döner. */
  function companyVideoOpts(story){
    var w=parseInt(story.video_width,10); if(!isFinite(w)) w=100; w=Math.max(30,Math.min(100,w));
    var al=['left','center','right'].indexOf(story.video_align)>-1?story.video_align:'center';
    var ratio=['auto','16:9','4:3','1:1','9:16'].indexOf(story.video_ratio)>-1?story.video_ratio:'auto';
    return { w:w, align:al, ratio:ratio, autoplay:story.video_autoplay===true };
  }
  function companyVideoFileUrl(story){
    var p=String(story.video_file||'').trim();
    if(!p||p.indexOf('..')>-1) return '';
    return assetPublicUrl(p);
  }
  function buildCompanyVideoFrame(story){
    var o=companyVideoOpts(story), file=companyVideoFileUrl(story), embed=file?'':videoEmbedUrl(story.video_url);
    if(!file&&!embed) return null;
    var box=document.createElement('div'); box.className='company-video-frame';
    box.style.width='min(100%,'+Math.round(900*o.w/100)+'px)';
    box.style.justifySelf={left:'start',center:'center',right:'end'}[o.align];
    var ar=o.ratio==='auto'?(file?'':'16 / 9'):o.ratio.replace(':',' / ');
    box.style.aspectRatio=ar||'auto';
    if(file){
      var v=document.createElement('video'); v.src=file+'#t=0.1'; v.controls=true; v.playsInline=true; v.preload='metadata';
      v.setAttribute('playsinline','');
      if(o.autoplay){ v.muted=true; v.autoplay=true; v.loop=true; v.setAttribute('muted',''); v.setAttribute('autoplay',''); v.setAttribute('loop',''); }
      v.style.cssText='display:block;width:100%;height:'+(ar?'100%':'auto')+';object-fit:contain';
      v.setAttribute('aria-label','Firma ve mağaza tanıtım videosu');
      box.appendChild(v);
    } else {
      var frame=document.createElement('iframe'); frame.src=embed; frame.title='Firma ve mağaza tanıtım videosu'; frame.loading='lazy'; frame.referrerPolicy='strict-origin-when-cross-origin'; frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'; frame.allowFullscreen=true; box.appendChild(frame);
    }
    return box;
  }
  function renderCompanyMedia(items, lang){
    var old=document.getElementById('company-media-section'); if(old) old.remove();
    var story=items.find(function(it){return it&&it.type==='story';}); if(!story) return;
    var frameBox=buildCompanyVideoFrame(story), map=safeExternalUrl(story.location_url);
    if(!frameBox&&!map) return;
    var section=document.createElement('section'); section.id='company-media-section'; section.className='company-media-section';
    var wrap=document.createElement('div'); wrap.className='wrap company-media-inner';
    if(frameBox){
      var vh=document.createElement('h2'); vh.textContent=lang==='en'?'Visit our store':lang==='ar'?'زيارة متجرنا':lang==='de'?'Besuchen Sie unser Geschäft':lang==='fr'?'Visitez notre boutique':'Mağazamızı Tanıyın'; wrap.appendChild(vh);
      wrap.appendChild(frameBox);
    }
    if(map){
      var a=document.createElement('a'); a.className='btn company-map-link'; a.href=map; a.target='_blank'; a.rel='noopener noreferrer';
      a.textContent=lang==='en'?'View our location on the map':lang==='ar'?'عرض موقعنا على الخريطة':lang==='de'?'Standort auf der Karte anzeigen':lang==='fr'?'Voir notre emplacement sur la carte':'Firma Konumunu Haritada Gör'; wrap.appendChild(a);
    }
    section.appendChild(wrap);
    var trust=document.querySelector('.trust');
    if(trust&&trust.parentNode) trust.parentNode.insertBefore(section,trust.nextSibling);
    else { var main=document.querySelector('main'); if(main) main.appendChild(section); }
  }

  function renderTrustItems(){
    var container = document.querySelector('.trust-grid');
    if (!container) return;
    var s = state.settings || {}, items = s.about_items;
    try { if (typeof items==='string') items=JSON.parse(items); } catch(e){ items=null; }
    if (!Array.isArray(items) || items.length===0) return;
    container.textContent='';
    var l = curLang();
    var ICONS = ['leaf','check','shield'];
    items.filter(function(item){ return !item || item.type!=='story'; }).forEach(function(item, i){
      var title = item['title_'+l] || item.title_tr || '';
      var desc  = item['desc_'+l]  || item.desc_tr  || '';
      if (!title && !desc) return;
      var div = document.createElement('div'); div.className='trust-item';
      var mark = document.createElement('span'); mark.className='ti-mark'; mark.setAttribute('aria-hidden','true');
      var ic = iconSvg(ICONS[i % ICONS.length]); ic.setAttribute('width','18'); ic.setAttribute('height','18');
      mark.appendChild(ic);
      var body = document.createElement('div');
      var h = document.createElement('h3'); h.textContent = title;
      var p = document.createElement('p');  p.textContent = desc;
      body.appendChild(h); body.appendChild(p);
      div.appendChild(mark); div.appendChild(body);
      container.appendChild(div);
    });
  }

  /* ---- Ürün kartı ---- */
  function catNameById(id){
    for (var i=0;i<state.categories.length;i++){ if (state.categories[i].id===id) return getCatName(state.categories[i]); }
    return '';
  }
  function iconSvg(name){
    var ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor'); svg.setAttribute('stroke-width','1.6');
    svg.setAttribute('stroke-linecap','round'); svg.setAttribute('stroke-linejoin','round');
    var D={
      leaf:['M11 20A7 7 0 0 1 4 13c0-5 4-9 9-9h7v3a9 9 0 0 1-9 9h-1','M4 21c1-4 3-6 6-8'],
      check:['M20 6 9 17l-5-5'],
      shield:['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z'],
      alert:['M12 9v4','M12 17h.01','M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'],
      search:['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z','m21 21-4.3-4.3']
    };
    (D[name]||D.leaf).forEach(function(d){ var p=document.createElementNS(ns,'path'); p.setAttribute('d',d); svg.appendChild(p); });
    return svg;
  }
  function skeletonMarkup(n){
    var frag=document.createDocumentFragment();
    for (var i=0;i<n;i++){
      var li=document.createElement('li'); li.className='skeleton-card'; li.setAttribute('aria-hidden','true');
      var m=document.createElement('div'); m.className='sk-media sk-block';
      var l1=document.createElement('div'); l1.className='sk-line w-70';
      var l2=document.createElement('div'); l2.className='sk-line w-90';
      var l3=document.createElement('div'); l3.className='sk-line w-45';
      li.appendChild(m); li.appendChild(l1); li.appendChild(l2); li.appendChild(l3);
      frag.appendChild(li);
    }
    return frag;
  }
  function stateBox(opts){
    var li=document.createElement('li'); li.className='state-box'+(opts.kind==='error'?' is-error':'');
    var icon=document.createElement('div'); icon.className='state-icon'; icon.setAttribute('aria-hidden','true');
    icon.appendChild(iconSvg(opts.kind==='error'?'alert':'leaf'));
    var h3=document.createElement('h3'); h3.textContent=opts.title;
    var p=document.createElement('p'); p.textContent=opts.text;
    li.appendChild(icon); li.appendChild(h3); li.appendChild(p);
    if (opts.actionLabel && typeof opts.onAction==='function'){
      var btn=document.createElement('button'); btn.type='button'; btn.className='btn btn-outline';
      btn.textContent=opts.actionLabel; btn.addEventListener('click', opts.onAction); li.appendChild(btn);
    }
    return li;
  }


  /* ---- İki fotoğraflı ürünlerde 2 sn'de bir 1. ↔ 2. fotoğraf geçişi ----
     Ekranda görünen kartlar birlikte döner; görünmeyenlerde ikinci fotoğraf
     hiç indirilmez (hız). Sekme arka plandayken ve "hareketi azalt" modunda durur. */
  var altVisible=[], altObserver=null, altTimer=null, altOn=false;
  function observeAltCard(media, loadFn){
    if (!('IntersectionObserver' in window)) { media.addEventListener('pointerenter',loadFn,{once:true}); return; }
    if (!altObserver){
      altObserver=new IntersectionObserver(function(entries){
        entries.forEach(function(en){
          var m=en.target, i=altVisible.indexOf(m);
          if (en.isIntersecting){ if (i<0) altVisible.push(m); if (m.__loadAlt) m.__loadAlt(); }
          else { if (i>-1) altVisible.splice(i,1); m.classList.remove('is-alt'); }
        });
      },{rootMargin:'120px'});
    }
    media.__loadAlt=loadFn; altObserver.observe(media);
    if (!altTimer){
      altTimer=setInterval(function(){
        if (document.hidden) return;
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        altOn=!altOn;
        altVisible=altVisible.filter(function(m){ return m.isConnected; });
        altVisible.forEach(function(m){ m.classList.toggle('is-alt', altOn); });
      },2000);
    }
  }

  /* Ürün sayfası adresleri (build-seo.js üretir). Yoksa/yeni ürünse pencere (modal) açılır. */
  var PRODUCT_URLS=null;
  try { fetch('/product-urls.json',{cache:'no-cache'}).then(function(r){ return r.ok?r.json():null; }).then(function(j){ PRODUCT_URLS=j; }).catch(function(){}); } catch(e){}
  function goProductPage(product){
    if (!product || product._isSample) return false;
    location.href='/urun.html?id='+encodeURIComponent(product.id)+'&lang='+curLang();
    return true;
  }

  function buildProductCard(product){
    var li=document.createElement('li'); li.className='product-card';
    var name=getProdName(product), desc=getProdDesc(product);
    var media=document.createElement('div'); media.className='card-media';
    var imgPath=product.image_url||'';
    var fallback=document.createElement('div'); fallback.className='media-fallback'; fallback.setAttribute('aria-hidden','true'); fallback.appendChild(iconSvg('leaf'));
    if (imgPath){
      /* Kartlarda blob/fetch kullanma: tarayıcının gerçek lazy-load davranışı çalışsın. */
      var imageUrl=imgPublicUrl(imgPath);
      if (!imageUrl){ media.appendChild(fallback); }
      else {
        var imgEl=document.createElement('img');
        imgEl.loading='lazy'; imgEl.decoding='async'; imgEl.fetchPriority='low';
        imgEl.alt=name||'Ürün fotoğrafı'; imgEl.src=imageUrl; imgEl.draggable=false;
        imgEl.addEventListener('error', function(){ imgEl.remove(); if (!media.querySelector('.media-fallback')) media.appendChild(fallback); });
        media.appendChild(imgEl);
        /* İkinci görseli de lazy-load et; önceden fetch ederek ağı yorma. */
        if (product.image_url_2){
          var imageUrl2=imgPublicUrl(product.image_url_2);
          if (imageUrl2){
            var img2=document.createElement('img'); img2.className='card-img-2'; img2.alt=''; img2.setAttribute('aria-hidden','true');
            img2.loading='lazy'; img2.decoding='async'; img2.fetchPriority='low'; img2.draggable=false;
            img2.dataset.src=imageUrl2;
            var loadSecondImage=function(){ if(img2.dataset.src){ img2.src=img2.dataset.src; delete img2.dataset.src; } };
            media.addEventListener('pointerenter',loadSecondImage,{once:true});
            observeAltCard(media, loadSecondImage);
            media.addEventListener('focusin',loadSecondImage,{once:true});
            img2.addEventListener('error', function(){ img2.remove(); });
            media.appendChild(img2);
            media.classList.add('has-hover-img');
          }
        }
      }
    } else media.appendChild(fallback);
    var stock=Number(product.stock);
    var hasStock= product.stock!==null && product.stock!==undefined && product.stock!=='' && isFinite(stock);
    var isOut = hasStock && stock<=0;
    var catName = product.category_id ? catNameById(product.category_id) : (product.category||'');
    if (catName||isOut){
      var badge=document.createElement('span'); badge.className='card-badge'+(isOut?' is-out':'');
      badge.textContent=isOut?t('badge.soldout'):catName; media.appendChild(badge);
    }
    if (!isOut && isNewProduct(product)){ var nb=document.createElement('span'); nb.className='card-new'; nb.textContent=t('badge.new'); media.appendChild(nb); }
    var pid=String(product.id||'');
    var heart=document.createElement('button'); heart.type='button'; heart.className='card-fav';
    var faved=!!favSet()[pid];
    function paintHeart(){ heart.classList.toggle('is-on',faved); heart.setAttribute('aria-pressed',String(faved)); heart.setAttribute('aria-label',t(faved?'fav.remove':'fav.add')); }
    heart.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"/></svg>';
    paintHeart();
    heart.addEventListener('click',function(e){ e.stopPropagation(); var f=favSet(); if (f[pid]) delete f[pid]; else f[pid]=1; favSave(f); faved=!!f[pid]; paintHeart(); });
    media.appendChild(heart);
    /* Kart tıklaması: detay paneli aç (lightbox değil) */
    media.style.cursor='zoom-in';
    media.addEventListener('click',function(e){
      if (e.target && e.target.closest && e.target.closest('.card-fav')) return;
      if (goProductPage(product)) return;
      openProductDetail(product);
    });
    li.appendChild(media);
    var body=document.createElement('div'); body.className='card-body';
    var kod=document.createElement('small'); kod.textContent=window.sarkKod(product.id); body.appendChild(kod);
    var title=document.createElement('h3'); title.className='card-title'; title.textContent=name||t('product.unnamed'); body.appendChild(title);
    title.style.cursor='pointer'; title.addEventListener('click',function(){ if (!goProductPage(product)) openProductDetail(product); });
    if (desc){ var d=document.createElement('p'); d.className='card-desc'; d.textContent=String(desc); body.appendChild(d); }
    var foot=document.createElement('div'); foot.className='card-foot';
    var priceRow=document.createElement('div'); priceRow.className='price-row';
    var price=document.createElement('span'); price.className='price'; price.textContent=priceHidden(product)?t('price.ask'):formatPrice(product.price); if (priceHidden(product)) price.classList.add('price-ask'); priceRow.appendChild(price);
    if (hasStock){
      var sn=document.createElement('span'); sn.className='stock-note';
      if (stock<=0){ sn.classList.add('is-out'); sn.textContent=t('stock.out'); }
      else if (stock<=LOW_STOCK){ sn.classList.add('is-low'); sn.textContent=t('stock.low',{n:stock}); }
      else sn.textContent=t('stock.in');
      priceRow.appendChild(sn);
    }
    foot.appendChild(priceRow);
    var wa=document.createElement('a'); wa.className='btn btn-wa';
    var link=buildWhatsAppLink(product);
    if (!link){
      wa.setAttribute('role','button'); wa.setAttribute('aria-disabled','true'); wa.href='#';
      wa.textContent=orderLabel(product);
      wa.addEventListener('click',function(e){ e.preventDefault(); toast(t('toast.whatsapp_missing'),'error'); });
    } else if (isOut){
      wa.href=link; wa.target='_blank'; wa.rel='noopener noreferrer'; wa.textContent=t('product.stock_query');
    } else {
      wa.href=link; wa.target='_blank'; wa.rel='noopener noreferrer'; wa.textContent=orderLabel(product);
      wa.setAttribute('aria-label',t('product.order_aria',{name:name}));
    }
    if (!isOut){ var add=document.createElement('button'); add.type='button'; add.className='btn'; add.setAttribute('data-sepet',product.id); add.textContent={tr:'Sepete ekle',en:'Add to cart',ar:'أضف إلى السلة',de:'In den Warenkorb',fr:'Ajouter au panier'}[curLang()]; foot.appendChild(add); }
    foot.appendChild(wa); body.appendChild(foot); li.appendChild(body);
    return li;
  }

  function buildWhatsAppLink(product){
    if (!whatsappConfigured()) return null;
    var number=String(CONFIG.whatsappNumber).replace(/\D/g,'');
    var store=brandName();
    var name=getProdName(product);
    var lines=priceHidden(product)
      ? [t('wa.support_greeting',{store:store}),'',t('wa.product',{name:name}),t('wa.price_ask'),t('wa.id',{id:window.sarkKod(product.id)})]
      : [t('wa.greeting',{store:store}),'',t('wa.product',{name:name}),t('wa.price',{price:formatPrice(product.price)}),t('wa.id',{id:window.sarkKod(product.id)})];
    return 'https://wa.me/'+number+'?text='+encodeURIComponent(lines.join('\n'));
  }

  /* ---- Üst menü: Canlı Destek (WhatsApp) ---- */
  function renderSupportLink(){
    var a=byId('nav-wa'); if (!a) return;
    if (!whatsappConfigured()){ a.hidden=true; return; }
    var number=String(CONFIG.whatsappNumber).replace(/\D/g,'');
    a.href='https://wa.me/'+number+'?text='+encodeURIComponent(t('wa.support_greeting',{store:brandName()}));
    a.setAttribute('aria-label', t('nav.support_aria'));
    a.hidden=false;
  }

  /* ---- Katman yığını ----
     Detay paneli açıkken üstüne lightbox açılabiliyor. Her katman kendi
     ESC dinleyicisini eklerse tek tuş ikisini birden kapatır. Bu yüzden
     tek bir document dinleyicisi yalnızca en üstteki katmanı kapatır. */
  var layerStack=[];
  function pushLayer(closeFn){
    layerStack.push(closeFn);
    document.body.style.overflow='hidden';
    if (layerStack.length===1) document.addEventListener('keydown', escTopLayer);
  }
  function popLayer(closeFn){
    var i=layerStack.indexOf(closeFn);
    if (i>-1) layerStack.splice(i,1);
    if (!layerStack.length){
      document.removeEventListener('keydown', escTopLayer);
      document.body.style.overflow='';
    }
  }
  function escTopLayer(e){
    if (e.key!=='Escape'||!layerStack.length) return;
    e.preventDefault();
    layerStack[layerStack.length-1]();
  }

  /* ---- Lightbox ---- */
  function openLightbox(src, caption){
    if (!src) return;
    var box=document.createElement('div'); box.className='lightbox';
    box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
    box.setAttribute('aria-label', caption||'Ürün fotoğrafı');
    var img=new Image(); img.alt=caption||''; img.className='lightbox-img'; img.draggable=false;
    /* Blob URL kullan — gerçek depo yolunu sayfa kaynağında gizler */
    img.src=src;
    var close=document.createElement('button'); close.type='button'; close.className='lightbox-close';
    close.setAttribute('aria-label','Kapat'); close.textContent='×';
    var cap=document.createElement('div'); cap.className='lightbox-cap';
    if (caption) cap.textContent=caption;
    box.appendChild(close); box.appendChild(img); box.appendChild(cap);
    document.body.appendChild(box);
    requestAnimationFrame(function(){ box.classList.add('is-open'); });
    function closeBox(){
      box.classList.remove('is-open');
      popLayer(closeBox);
      setTimeout(function(){ if (box.parentNode) box.remove(); },220);
    }
    pushLayer(closeBox);
    close.addEventListener('click', closeBox);
    box.addEventListener('click', function(e){ if (e.target===box) closeBox(); });
  }

  /* ---- Ürün detay paneli ---- */
  /* Galeri: images (jsonb dizi) varsa onu, yoksa eski image_url / image_url_2 alanlarını kullan. */
  function productImagePaths(product){
    var list=product&&product.images;
    if (typeof list==='string'){ try{ list=JSON.parse(list); }catch(e){ list=null; } }
    if (Array.isArray(list)){
      list=list.filter(function(x){ return typeof x==='string'&&x.trim(); });
      if (list.length) return list;
    }
    return [product&&product.image_url,product&&product.image_url_2].filter(function(x){ return x&&String(x).trim(); });
  }
  function openProductDetail(product){
    var name=getProdName(product), desc=getProdDesc(product);
    var paths=productImagePaths(product);
    var panel=document.createElement('div'); panel.className='prod-detail-overlay';
    panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label',name||'Ürün detayı');
    var inner=document.createElement('div'); inner.className='prod-detail-inner';
    /* Kapat butonu */
    var closeBtn=document.createElement('button'); closeBtn.type='button';
    closeBtn.className='prod-detail-close'; closeBtn.setAttribute('aria-label','Kapat');
    closeBtn.textContent='×'; inner.appendChild(closeBtn);
    /* Görsel alanı */
    var mediaWrap=document.createElement('div'); mediaWrap.className='prod-detail-media';
    if (paths.length){
      var spinner=document.createElement('div'); spinner.className='pd-spinner'; mediaWrap.appendChild(spinner);
      Promise.all(paths.map(function(p){ return fetchImageBlob(p); })).then(function(urls){
        spinner.remove();
        urls=urls.filter(Boolean);
        if (!urls.length){ var fb=document.createElement('div'); fb.className='media-fallback'; fb.setAttribute('aria-hidden','true'); fb.appendChild(iconSvg('leaf')); mediaWrap.appendChild(fb); return; }
        var cur=0, thumbBtns=[];
        var img=new Image(); img.alt=name||'Ürün fotoğrafı'; img.className='prod-detail-img'; img.draggable=false;
        img.src=urls[0];
        img.addEventListener('contextmenu',function(e){ e.preventDefault(); toast(t('toast.image_protected'),'info'); });
        img.addEventListener('dragstart',function(e){ e.preventDefault(); });
        /* Büyütmek için lightbox aç (o an görünen görsel) */
        img.style.cursor='zoom-in';
        img.addEventListener('click',function(){ openLightbox(urls[cur], name); });
        mediaWrap.appendChild(img);
        if (urls.length>1){
          var strip=document.createElement('div'); strip.className='pd-thumbs';
          urls.forEach(function(u,i){
            var b=document.createElement('button'); b.type='button'; b.className='pd-thumb'+(i===0?' is-on':'');
            b.setAttribute('aria-label',(name||'Ürün')+' – '+(i+1)+'/'+urls.length);
            var ti=new Image(); ti.src=u; ti.alt=''; ti.draggable=false; b.appendChild(ti);
            b.addEventListener('click',function(e){
              e.stopPropagation(); cur=i; img.src=u;
              thumbBtns.forEach(function(x,j){ x.classList.toggle('is-on',j===i); });
            });
            thumbBtns.push(b); strip.appendChild(b);
          });
          mediaWrap.appendChild(strip);
        }
      });
    } else {
      var fb=document.createElement('div'); fb.className='media-fallback pd-fallback'; fb.setAttribute('aria-hidden','true'); fb.appendChild(iconSvg('leaf')); mediaWrap.appendChild(fb);
    }
    /* Bilgi alanı */
    var info=document.createElement('div'); info.className='prod-detail-info';
    var catName=product.category_id?catNameById(product.category_id):(product.category||'');
    if (catName){ var catTag=document.createElement('span'); catTag.className='pd-cat'; catTag.textContent=catName; info.appendChild(catTag); }
    var title=document.createElement('h2'); title.className='pd-title'; title.textContent=name||t('product.unnamed'); info.appendChild(title);
    var priceEl=document.createElement('div'); priceEl.className='pd-price'+(priceHidden(product)?' price-ask':''); priceEl.textContent=priceHidden(product)?t('price.ask'):formatPrice(product.price); info.appendChild(priceEl);
    var stock=Number(product.stock);
    var hasStock=product.stock!==null&&product.stock!==undefined&&product.stock!==''&&isFinite(stock);
    if (hasStock){
      var sn=document.createElement('div'); sn.className='pd-stock';
      if (stock<=0){ sn.classList.add('is-out'); sn.textContent=t('stock.out'); }
      else if (stock<=LOW_STOCK){ sn.classList.add('is-low'); sn.textContent=t('stock.low',{n:stock}); }
      else sn.textContent=t('stock.in');
      info.appendChild(sn);
    }
    if (desc){ var descEl=document.createElement('p'); descEl.className='pd-desc'; descEl.textContent=String(desc); info.appendChild(descEl); }
    /* WhatsApp butonu */
    var isOut=hasStock&&stock<=0;
    var wa=document.createElement('a'); wa.className='btn btn-wa pd-wa';
    var link=buildWhatsAppLink(product);
    if (!link){
      wa.setAttribute('role','button'); wa.setAttribute('aria-disabled','true'); wa.href='#';
      wa.textContent=orderLabel(product);
      wa.addEventListener('click',function(e){ e.preventDefault(); toast(t('toast.whatsapp_missing'),'error'); });
    } else if (isOut){
      wa.href=link; wa.target='_blank'; wa.rel='noopener noreferrer'; wa.textContent=t('product.stock_query');
    } else {
      wa.href=link; wa.target='_blank'; wa.rel='noopener noreferrer'; wa.textContent=orderLabel(product);
      wa.setAttribute('aria-label',t('product.order_aria',{name:name}));
    }
    if (!isOut){ var addD=document.createElement('button'); addD.type='button'; addD.className='btn'; addD.setAttribute('data-sepet',product.id); addD.textContent={tr:'Sepete ekle',en:'Add to cart',ar:'أضف إلى السلة',de:'In den Warenkorb',fr:'Ajouter au panier'}[curLang()]; info.appendChild(addD); }
    info.appendChild(wa);
    inner.appendChild(mediaWrap); inner.appendChild(info);
    panel.appendChild(inner);
    document.body.appendChild(panel);
    requestAnimationFrame(function(){ panel.classList.add('is-open'); });
    function closePanel(){
      panel.classList.remove('is-open');
      popLayer(closePanel);
      setTimeout(function(){ if (panel.parentNode) panel.remove(); },240);
    }
    pushLayer(closePanel);
    closeBtn.addEventListener('click', closePanel);
    panel.addEventListener('click', function(e){ if (e.target===panel) closePanel(); });
  }

  /* ---- Filtreleme ---- */
  function filteredProducts(){
    var q=normalize(state.search);
    var catSet = state.category!=='__all__' ? idSet(state.category) : null;
    var out = state.products.filter(function(p){
      if (catSet && !productInSet(p,catSet)) return false;
      if (!q) return true;
      var hay=normalize([getProdName(p),getProdDesc(p),catNameById(p.category_id),p.category||'',window.sarkKod(p.id)].join(' '));
      return hay.indexOf(q)>-1;
    });
    var num=function(p){ var n=Number(p.price); return isFinite(n)?n:0; };
    /* Fiyatı gizli ürünler fiyat sıralamasında her zaman sona gider */
    var byPrice=function(dir){ return function(a,b){ var ha=priceHidden(a), hb=priceHidden(b); if (ha||hb) return ha===hb?0:(ha?1:-1); return dir*(num(a)-num(b)); }; };
    if (state.sort==='price_asc') out=out.slice().sort(byPrice(1));
    else if (state.sort==='price_desc') out=out.slice().sort(byPrice(-1));
    else if (state.sort==='newest') out=out.slice().sort(function(a,b){ return String(b.created_at||'').localeCompare(String(a.created_at||'')); });
    return out;
  }
  /* ---- Kategori ağacı ---- */
  var menuState = { open:false, root:null, timer:null };
  function isMobile(){ return !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches); }
  function findCat(id){
    for (var i=0;i<state.categories.length;i++){ if (state.categories[i].id===id) return state.categories[i]; }
    return null;
  }
  function childrenOf(id){ return state.categories.filter(function(c){ return (c.parent_id||null)===(id||null); }); }
  function rootsList(){ return childrenOf(null); }
  function descendantIds(id){
    var out=[id]; childrenOf(id).forEach(function(c){ out=out.concat(descendantIds(c.id)); }); return out;
  }
  function idSet(id){ var o={}; descendantIds(id).forEach(function(x){ o[x]=true; }); return o; }
  function pathOf(id){
    var p=[], c=findCat(id), guard=0;
    while (c && guard++<10){ p.unshift(c); c=c.parent_id?findCat(c.parent_id):null; }
    return p;
  }
  function productInSet(p,set){
    if (p.category_id && set[p.category_id]) return true;
    var n=(p.category||'').trim();
    return !!(n && set[n]);
  }
  function countFor(id){
    var set=idSet(id), n=0;
    for (var i=0;i<state.products.length;i++){ if (productInSet(state.products[i],set)) n++; }
    return n;
  }
  /* categories tablosu boşsa, ürünlerin düz metin kategorilerinden kök kategori türet */
  function deriveCategories(products){
    var seen={}, out=[];
    products.forEach(function(p){
      var n=(p.category||'').trim();
      if (!n || seen[n]) return; seen[n]=1;
      var o={ id:n, parent_id:null, sort_order:out.length };
      ['tr','en','ar','de','fr'].forEach(function(l){ o['name_'+l]=n; });
      out.push(o);
    });
    return out;
  }
  function selectCategory(id){
    state.category = id || '__all__';
    visibleProductLimit=PRODUCTS_PER_BATCH;
    closeMenu();
    renderChips(); renderCatBar(); renderCatStrip(); renderMenu(); renderGrid(); renderShowcase(); renderSidebar(); updateCatalogTitle();
    try { history.replaceState(null,'', id ? '#kategori='+encodeURIComponent(id) : location.pathname+location.search); } catch(e){}
    var sec=byId('koleksiyon');
    if (sec && sec.scrollIntoView){ try { sec.scrollIntoView({behavior:'smooth',block:'start'}); } catch(e){ sec.scrollIntoView(); } }
  }

  /* ---- Mega menü (Trendyol tarzı) ---- */
  function el(tag, cls, txt){
    var n=document.createElement(tag); if (cls) n.className=cls; if (txt!=null) n.textContent=txt; return n;
  }
  function chevron(){
    var ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('width','14'); svg.setAttribute('height','14');
    svg.setAttribute('fill','none'); svg.setAttribute('stroke','currentColor'); svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round'); svg.setAttribute('stroke-linejoin','round'); svg.setAttribute('aria-hidden','true');
    svg.setAttribute('class','cm-chev');
    var p=document.createElementNS(ns,'path'); p.setAttribute('d','m9 6 6 6-6 6'); svg.appendChild(p);
    return svg;
  }
  /* Ana kategori ikonları (adına göre, bulunamazsa genel etiket ikonu) */
  var CAT_ICONS={
    bed:'<path d="M3 19V5M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-8v6"/><circle cx="6.5" cy="11" r="1.8"/>',
    fabric:'<ellipse cx="6" cy="8" rx="2.5" ry="4"/><path d="M6 4h12c1.4 0 2.5 1.8 2.5 4v12H11V12H6"/>',
    kaftan:'<path d="M9 2 5 4 2 11l4 1.5 1-3-2 12.5h14l-2-12.5 1 3 4-1.5-3-7-4-2-3 3Z"/><path d="M12 5v17"/>',
    pillow:'<path d="M4 4c5 2 11 2 16 0-2 5-2 11 0 16-5-2-11-2-16 0 2-5 2-11 0-16Z"/><path d="m12 9 3 3-3 3-3-3Z"/>',
    table:'<path d="M3 8h18l-1.500 8-3-2-2.500 2-2-2-2 2-2.500-2-3 2Z"/><path d="M6 16v4M18 16v4"/>',
    wall:'<path d="m8 6 4-3 4 3M5 6h14M7 6v12l5 3 5-3V6"/><circle cx="12" cy="12" r="2.500"/>',
    jacket:'<path d="M9 3 4 6 3 20h4l.500-9V21h9V11l.500 9h4L20 6l-5-3-3 6Z"/>',
    runner:'<path d="M8 2h8v17l-4 3-4-3Z"/><path d="M10.500 2v17.500M13.500 2v17.500"/>',
    suzani:'<path d="M8 3h8v18H8ZM9 1v2M12 1v2M15 1v2M9 21v2M12 21v2M15 21v2"/><circle cx="12" cy="8" r="2"/><circle cx="12" cy="16" r="2"/>',
    gift:'<path d="M4 11h16v10H4ZM3 7h18v4H3ZM12 7v14M12 7C9 7 7 6 7 4.500S10 2 12 7c2-5 5-4 5-2.500S15 7 12 7Z"/>',
    tag:'<path d="M3 12V4h8l10 10-8 8Z"/><circle cx="7.5" cy="8.5" r="1.3"/>'
  };
  /* Simge her dilde aynı kalsın diye Türkçe ada bakılır. Sıra önemli. */
  function catIconKey(name){
    var n=String(name||'').toLocaleLowerCase('tr');
    if (/runner/.test(n)) return /suzani/.test(n) ? 'suzani' : 'runner';
    var list=[[/yatak/,'bed'],[/kumaş/,'fabric'],[/kaftan/,'kaftan'],[/yastık|kırlent/,'pillow'],[/masa ört/,'table'],[/duvar|dekor/,'wall'],[/ceket/,'jacket'],[/diğer/,'gift']];
    for (var i=0;i<list.length;i++){ if (list[i][0].test(n)) return list[i][1]; }
    return 'tag';
  }
  function catIcon(name){
    var sp=document.createElement('span'); sp.className='cm-ico'; sp.setAttribute('aria-hidden','true');
    sp.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+CAT_ICONS[catIconKey(name)]+'</svg>';
    return sp;
  }
  var PREVIEW_LIMIT = 6;
  function buildPanel(rootId){
    var root=findCat(rootId), panel=el('div','cm-panel');
    if (!root) return panel;
    var head=el('div','cm-panel-head');
    head.appendChild(el('strong','cm-panel-title',getCatName(root)));
    var all=el('button','cm-viewall',t('cat.view_all')); all.type='button';
    all.appendChild(chevron());
    all.addEventListener('click',function(){ selectCategory(root.id); });
    head.appendChild(all);
    panel.appendChild(head);
    var kids=childrenOf(root.id);
    if (!kids.length){ return panel; }
    var cols=el('div','cm-cols');
    kids.forEach(function(ch){
      var g=el('div','cm-group');
      var title=el('button','cm-group-title',getCatName(ch)); title.type='button';
      title.appendChild(chevron());
      title.addEventListener('click',function(){ selectCategory(ch.id); });
      g.appendChild(title);
      var subs=childrenOf(ch.id);
      if (subs.length){
        var ul=el('ul','cm-list');
        subs.forEach(function(sc,i){
          var li=el('li', i>=PREVIEW_LIMIT?'cm-extra':'');
          var b=el('button','cm-link',getCatName(sc)); b.type='button';
          b.addEventListener('click',function(){ selectCategory(sc.id); });
          li.appendChild(b); ul.appendChild(li);
        });
        g.appendChild(ul);
        if (subs.length>PREVIEW_LIMIT){
          var more=el('button','cm-more',t('cat.more')); more.type='button';
          more.setAttribute('aria-expanded','false');
          more.addEventListener('click',function(){
            var open=g.classList.toggle('is-expanded');
            more.textContent=t(open?'cat.less':'cat.more'); more.setAttribute('aria-expanded',String(open));
          });
          g.appendChild(more);
        }
      }
      cols.appendChild(g);
    });
    panel.appendChild(cols);
    return panel;
  }
  function renderMenu(){
    var ul=byId('cat-menu-roots'), side=byId('cat-menu-panel');
    if (!ul||!side) return;
    ul.textContent=''; side.textContent='';
    var roots=rootsList();
    /* Alt kategori yoksa boş sağ paneli gizle, listeyi düzenli iki sütun göster */
    byId('cat-menu').classList.toggle('is-flat', !roots.some(function(c){ return childrenOf(c.id).length>0; }));
    if (!isMobile() && (!menuState.root || !findCat(menuState.root))) menuState.root = roots.length?roots[0].id:null;
    roots.forEach(function(c){
      var li=el('li','cm-root'+(c.id===menuState.root?' is-active':''));
      var b=el('button','cm-root-btn'); b.type='button';
      b.appendChild(catIcon(c.name_tr || getCatName(c)));
      b.appendChild(el('span','cm-root-name',getCatName(c)));
      var cnt=countFor(c.id);
      if (cnt>0) b.appendChild(el('span','cm-count',String(cnt)));
      b.appendChild(chevron());
      var hasKids=childrenOf(c.id).length>0;
      b.setAttribute('aria-expanded', String(c.id===menuState.root));
      b.addEventListener('mouseenter',function(){ if (!isMobile()) setMenuRoot(c.id); });
      b.addEventListener('focus',function(){ if (!isMobile()) setMenuRoot(c.id); });
      b.addEventListener('click',function(){
        if (isMobile() && hasKids){ setMenuRoot(menuState.root===c.id?null:c.id); }
        else selectCategory(c.id);
      });
      li.appendChild(b);
      if (isMobile() && c.id===menuState.root) li.appendChild(buildPanel(c.id));
      ul.appendChild(li);
    });
    if (!isMobile() && menuState.root) side.appendChild(buildPanel(menuState.root));
  }
  function setMenuRoot(id){
    if (menuState.root===id && !isMobile()) return;
    menuState.root=id; renderMenu();
  }
  function renderCatBar(){
    var box=byId('cat-roots'), bar=byId('cat-bar');
    if (!box||!bar) return;
    box.textContent='';
    var roots=rootsList();
    bar.hidden = roots.length===0;
    var activeRoot = state.category!=='__all__' ? (pathOf(state.category)[0]||null) : null;
    roots.forEach(function(c){
      var b=el('button','cat-root'); b.type='button';
      /* Kategoriden bir ürün görseli; görsel yoksa kategori simgesi */
      var cover=coverProduct(c.id);
      var thumb=el('span','cat-thumb');
      thumb.appendChild(catIcon(c.name_tr || getCatName(c)));
      if (cover){ thumb.textContent=''; fillImg(thumb, cover.image_url, ''); }
      b.appendChild(thumb); b.appendChild(el('span','cat-label',getCatName(c)));
      if (activeRoot && activeRoot.id===c.id) b.setAttribute('aria-current','true');
      b.addEventListener('mouseenter',function(){ if (!isMobile() && childrenOf(c.id).length) openMenu(c.id); });
      b.addEventListener('focus',function(){ if (!isMobile() && childrenOf(c.id).length) openMenu(c.id); });
      b.addEventListener('click',function(){ selectCategory(c.id); });
      box.appendChild(b);
    });
  }
  function openMenu(rootId){
    var m=byId('cat-menu'), tg=byId('cat-toggle'); if (!m) return;
    clearTimeout(menuState.timer);
    if (rootId) menuState.root=rootId;
    menuState.open=true; m.hidden=false;
    if (tg) tg.setAttribute('aria-expanded','true');
    var bg=byId('nav-burger'); if (bg) bg.setAttribute('aria-expanded','true');
    document.body.classList.toggle('cat-menu-open', isMobile());
    renderMenu();
  }
  function closeMenu(){
    var m=byId('cat-menu'), tg=byId('cat-toggle'); if (!m) return;
    clearTimeout(menuState.timer);
    menuState.open=false; m.hidden=true;
    if (tg) tg.setAttribute('aria-expanded','false');
    var bg=byId('nav-burger'); if (bg) bg.setAttribute('aria-expanded','false');
    document.body.classList.remove('cat-menu-open');
  }
  function bindMenuEvents(){
    var tg=byId('cat-toggle'), bar=byId('cat-bar'), cl=byId('cat-menu-close'), burger=byId('nav-burger');
    if (burger) burger.addEventListener('click',function(e){ e.stopPropagation(); menuState.open?closeMenu():openMenu(null); });
    document.addEventListener('click',function(e){
      if (!menuState.open || !isMobile()) return;
      if (!e.target.isConnected) return; /* menü yeniden çizildi; dışarı tıklama değil */
      var m=byId('cat-menu'); if (m && !m.contains(e.target) && !(burger&&burger.contains(e.target))) closeMenu();
    });
    if (tg) tg.addEventListener('click',function(){ menuState.open?closeMenu():openMenu(isMobile()?null:menuState.root); });
    if (cl) cl.addEventListener('click', closeMenu);
    if (bar){
      bar.addEventListener('mouseenter',function(){ clearTimeout(menuState.timer); });
      bar.addEventListener('mouseleave',function(){
        if (isMobile()) return;
        clearTimeout(menuState.timer); menuState.timer=setTimeout(closeMenu,180);
      });
    }
    document.addEventListener('keydown',function(e){ if (e.key==='Escape' && menuState.open) closeMenu(); });
    document.addEventListener('click',function(e){
      if (menuState.open && !isMobile() && bar && !bar.contains(e.target)) closeMenu();
    });
    if (window.matchMedia){
      var mq=window.matchMedia('(max-width: 820px)');
      var onMq=function(){ closeMenu(); renderMenu(); };
      if (mq.addEventListener) mq.addEventListener('change',onMq); else if (mq.addListener) mq.addListener(onMq);
    }
  }

  /* ---- Filtre şeridi: yol (breadcrumb) + alt kategori çipleri ---- */
  function renderChips(){
    if (!els.chips) return;
    els.chips.textContent='';
    if (state.categories.length===0){ els.chips.hidden=true; return; }
    els.chips.hidden=false;
    function chip(label, pressed, fn, extra){
      var b=el('button','chip'+(extra?' '+extra:''),label); b.type='button';
      b.setAttribute('aria-pressed', String(!!pressed)); b.addEventListener('click',fn); return b;
    }
    els.chips.appendChild(chip(t('chip.all'), state.category==='__all__', function(){ selectCategory(null); }));
    if (state.category==='__all__'){
      if (isMobile()) rootsList().forEach(function(c){
        els.chips.appendChild(chip(getCatName(c), false, function(){ selectCategory(c.id); }));
      });
      return;
    }
    var path=pathOf(state.category);
    path.forEach(function(c,i){
      var last=i===path.length-1;
      els.chips.appendChild(chip(getCatName(c), last, function(){ selectCategory(c.id); }, last?'chip-current':'chip-crumb'));
    });
    childrenOf(state.category).forEach(function(c){
      els.chips.appendChild(chip(getCatName(c), false, function(){ selectCategory(c.id); }, 'chip-sub'));
    });
  }
  var PRODUCTS_PER_BATCH = 24;
  var visibleProductLimit = PRODUCTS_PER_BATCH;
  function renderGrid(){
    if (!els.grid) return;
    els.grid.setAttribute('aria-busy', String(!!state.loading));
    var oldMore=byId('load-more-products'); if(oldMore) oldMore.remove();
    if (state.loading){
      els.grid.textContent=''; els.grid.appendChild(skeletonMarkup(6));
      if (els.count) els.count.textContent=t('loading'); return;
    }
    if (state.error){
      els.grid.textContent='';
      els.grid.appendChild(stateBox({ kind:'error', title:t('state.error_title'), text:state.error,
        actionLabel:t('state.error_action'), onAction:function(){ load(); } }));
      if (els.count) els.count.textContent=''; return;
    }
    var list=filteredProducts();
    els.grid.textContent='';
    if (list.length===0){
      var isSearch = state.search.length>0 || state.category!=='__all__';
      els.grid.appendChild(stateBox({ kind:'info',
        title: isSearch?t('state.noresults_title'):t('state.empty_title'),
        text:  isSearch?t('state.noresults_text'):t('state.empty_text'),
        actionLabel: isSearch?t('state.noresults_action'):undefined,
        onAction: function(){ state.search=''; state.category='__all__'; visibleProductLimit=PRODUCTS_PER_BATCH; if(els.search) els.search.value=''; updateClearButton(); renderChips(); renderGrid(); }
      }));
      if (els.count) els.count.textContent=t('count.products',{n:0}); return;
    }
    var shown=list.slice(0,visibleProductLimit);
    var frag=document.createDocumentFragment();
    shown.forEach(function(p){ frag.appendChild(buildProductCard(p)); });
    els.grid.appendChild(frag);
    if (els.count) els.count.textContent=t('count.products',{n:list.length});
    if (list.length>shown.length){
      var more=document.createElement('button'); more.type='button'; more.id='load-more-products';
      more.className='products-load-more';
      var lang=curLang();
      more.textContent=lang==='ar'?'عرض المزيد من المنتجات':lang==='de'?'Weitere Produkte anzeigen':lang==='fr'?'Afficher plus de produits':lang==='en'?'Show more products':'Daha fazla ürün göster';
      more.setAttribute('aria-label',more.textContent);
      more.addEventListener('click',function(){
        visibleProductLimit+=PRODUCTS_PER_BATCH;
        renderGrid();
      });
      els.grid.insertAdjacentElement('afterend',more);
    }
  }
  function updateClearButton(){ if (!els.clear) return; els.clear.classList.toggle('is-visible', state.search.length>0); }

  /* ---- Yükleme (önbellekli: ikinci ziyarette anında açılır) ---- */
  var CACHE_KEY='sark-data-v3', CACHE_TTL=24*3600*1000;
  function readCache(){
    try { var c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null'); if (c&&c.t&&Date.now()-c.t<CACHE_TTL&&Array.isArray(c.products)) return c; } catch(e){}
    return null;
  }
  function writeCache(settings,cats,products){
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({t:Date.now(),settings:settings,cats:cats,products:products})); } catch(e){}
  }
  function applyData(settings,cats,products){
    applySettings(settings);
    state.products = products.filter(function(p){ return p && p.active!==false; });
    state.categories = (cats && cats.length) ? cats : deriveCategories(state.products);
    var hm=/^#kategori=(.+)$/.exec(location.hash||'');
    if (hm && state.category==='__all__'){ var hid=decodeURIComponent(hm[1]); if (findCat(hid)) state.category=hid; }
    if (state.category!=='__all__' && !findCat(state.category)) state.category='__all__';
    state.loading=false;
    renderAll();
    finishInitialRender();
  }
  function renderAll(){
    renderChips(); renderCatBar(); renderCatStrip(); renderMenu(); renderGrid(); renderShowcase(); renderSidebar(); renderHeroArt(); renderHeroProducts(); updateCatalogTitle();
  }
  function load(){
    visibleProductLimit=PRODUCTS_PER_BATCH;
    state.loading=true; state.error=null;
    var cached=readCache();
    if (cached){ applyData(cached.settings, cached.cats, cached.products); } else { renderGrid(); }
    if (!state.supabaseReady){
      state.loading=false; state.error=t('error.fetch',{detail:'Supabase bağlantısı kurulamadı.'}); renderGrid(); finishInitialRender(); return;
    }
    Promise.all([fetchSettings(), fetchCategories(), fetchProducts()])
      .then(function(results){
        var fresh=JSON.stringify([results[0],results[1],results[2]]);
        writeCache(results[0],results[1],results[2]);
        if (cached && JSON.stringify([cached.settings,cached.cats,cached.products])===fresh){ finishInitialRender(); return; }
        applyData(results[0], results[1], results[2]);
      })
      .catch(function(err){
        if (cached){ finishInitialRender(); return; }
        state.products=[]; state.categories=[]; state.loading=false;
        var detail = err&&(err.message||err.msg)?(err.message||err.msg):'bilinmeyen hata';
        state.error=t('error.fetch',{detail:detail}); renderGrid(); finishInitialRender();
        if (window.console&&console.error) console.error('[Şark Dokusu] yükleme hatası:', err);
      });
  }



  /* ---- Her ekranda görünen kategori şeridi (mobil dahil) ---- */
  function renderCatStrip(){
    var box=byId('cat-strip'); if (!box) return;
    var roots=rootsList();
    if (!roots.length){ box.hidden=true; return; }
    box.hidden=false;
    var inner=byId('cat-strip-row'), subRow=byId('cat-strip-sub');
    inner.textContent=''; subRow.textContent='';
    function pill(label,count,active,fn,cls){
      var b=el('button','cs-pill'+(cls?' '+cls:'')+(active?' is-active':'')); b.type='button';
      b.setAttribute('aria-pressed',String(!!active));
      b.appendChild(document.createTextNode(label));
      if (count!=null){ var c=el('span','cs-count',String(count)); b.appendChild(c); }
      b.addEventListener('click',fn); return b;
    }
    inner.appendChild(pill(t('chip.all'), state.products.length, state.category==='__all__', function(){ selectCategory(null); }));
    var path = state.category!=='__all__' ? pathOf(state.category) : [];
    var activeRoot = path[0]||null;
    roots.forEach(function(c){
      inner.appendChild(pill(getCatName(c), countFor(c.id), activeRoot&&activeRoot.id===c.id, function(){ selectCategory(c.id); }));
    });
    /* seçili ana kategorinin alt kategorileri */
    if (activeRoot){
      var subs=childrenOf(activeRoot.id);
      if (subs.length){
        subRow.hidden=false;
        subRow.appendChild(pill(t('cat.view_all'), countFor(activeRoot.id), state.category===activeRoot.id, function(){ selectCategory(activeRoot.id); }, 'is-sub'));
        subs.forEach(function(s2){
          subRow.appendChild(pill(getCatName(s2), countFor(s2.id), state.category===s2.id||(path[1]&&path[1].id===s2.id&&state.category!==s2.id&&false), function(){ selectCategory(s2.id); }, 'is-sub'));
        });
      } else subRow.hidden=true;
    } else subRow.hidden=true;
    var act=inner.querySelector('.is-active'); 
    if (act && act.scrollIntoView && inner.scrollWidth>inner.clientWidth){ try{ inner.scrollLeft=Math.max(0,act.offsetLeft-24); }catch(e){} }
  }

  /* ---- Kategori vitrini (yuvarlak kartlar), yan menü, hero kolajı ---- */
  function coverProduct(id){
    var set=idSet(id);
    for (var i=0;i<state.products.length;i++){
      var p=state.products[i];
      if (p.image_url && productInSet(p,set)) return p;
    }
    return null;
  }
  function fillImg(box, path, alt){
    var u=imgPublicUrl(path);
    if (!u) return;
    var im=new Image(); im.alt=alt||''; im.loading='lazy'; im.decoding='async'; im.fetchPriority='low'; im.draggable=false; im.src=u;
    im.addEventListener('error',function(){ im.remove(); });
    box.insertBefore(im, box.firstChild);
  }
  function renderShowcase(){
    var sec=byId('cat-showcase'), row=byId('showcase-row');
    if (!sec||!row) return;
    row.textContent='';
    var roots=rootsList();
    sec.hidden = roots.length===0;
    if (!roots.length) return;
    var activeRoot = state.category!=='__all__' ? (pathOf(state.category)[0]||null) : null;
    function tile(label, count, cover, pressed, fn, glyph){
      var b=el('button','showcase-tile'); b.type='button'; b.setAttribute('aria-pressed',String(!!pressed));
      var img=el('span','st-img'); 
      var ph=el('span','st-glyph',glyph||String(label||'?').trim().charAt(0).toUpperCase()); img.appendChild(ph);
      if (cover && cover.image_url) fillImg(img, cover.image_url, label);
      b.appendChild(img);
      b.appendChild(el('span','st-name',label));
      if (count!=null) b.appendChild(el('span','st-count',t('count.products',{n:count})));
      b.addEventListener('click',fn); return b;
    }
    row.appendChild(tile(t('chip.all'), state.products.length, state.products.filter(function(p){return p.image_url;})[0]||null, state.category==='__all__', function(){ selectCategory(null); }, '✦'));
    roots.forEach(function(c){
      row.appendChild(tile(getCatName(c), countFor(c.id), coverProduct(c.id), !!(activeRoot&&activeRoot.id===c.id), function(){ selectCategory(c.id); }));
    });
  }
  function renderSidebar(){
    var box=byId('side-cats'); if (!box) return;
    box.textContent='';
    var roots=rootsList();
    box.hidden = roots.length===0;
    if (!roots.length) return;
    box.appendChild(el('h3','side-title',t('cat.menu')));
    var ul=el('ul','side-list');
    function item(label, count, active, fn, sub){
      var li=el('li'); var b=el('button','side-link'+(sub?' is-sub':'')+(active?' is-active':''));
      b.type='button'; if (active) b.setAttribute('aria-current','true');
      b.appendChild(el('span','sl-name',label)); b.appendChild(el('span','sl-count',String(count)));
      b.addEventListener('click',fn); li.appendChild(b); return li;
    }
    ul.appendChild(item(t('chip.all'), state.products.length, state.category==='__all__', function(){ selectCategory(null); }));
    var path = state.category!=='__all__' ? pathOf(state.category) : [];
    var openIds={}; path.forEach(function(c){ openIds[c.id]=true; });
    roots.forEach(function(c){
      ul.appendChild(item(getCatName(c), countFor(c.id), state.category===c.id, function(){ selectCategory(c.id); }));
      if (openIds[c.id]) childrenOf(c.id).forEach(function(ch){
        ul.appendChild(item(getCatName(ch), countFor(ch.id), state.category===ch.id, function(){ selectCategory(ch.id); }, true));
      });
    });
    box.appendChild(ul);
  }
  function renderHeroArt(){
    var box=byId('hero-art'); if (!box) return;
    var hero=box.closest('.hero');
    box.textContent='';
    var photo=heroPhotoUrl();
    if (photo){
      var im=new Image(); im.alt=''; im.decoding='async'; im.draggable=false; im.src=photo; im.className='hero-photo';
      im.addEventListener('error',function(){ im.remove(); box.classList.remove('is-photo'); if(hero) hero.classList.remove('has-hero-photo'); });
      box.appendChild(im); box.classList.add('is-photo'); if(hero) hero.classList.add('has-hero-photo');
    } else {
      box.classList.remove('is-photo'); if(hero) hero.classList.remove('has-hero-photo');
      var picks=state.products.filter(function(p){ return p.image_url; }).slice(0,3);
      picks.forEach(function(p,i){
        var f=el('div','ha-card ha-'+(i+1)); fillImg(f, p.image_url, ''); box.appendChild(f);
      });
    }
  }
  /* Banner altındaki ürün şeridi: stokta olan, fotoğraflı ilk 6 ürün */
  function renderHeroProducts(){
    var wrap=byId('hero-products'), rail=byId('hp-rail'); if(!wrap||!rail) return;
    rail.textContent='';
    var picks=state.products.filter(function(p){
      if(!p.image_url) return false;
      var st=Number(p.stock); return !(p.stock!==null && p.stock!==undefined && p.stock!=='' && isFinite(st) && st<=0);
    }).slice(0,6);
    wrap.hidden = picks.length===0;
    picks.forEach(function(p){
      var li=el('li','hp-card');
      var a=el('a','hp-link'); a.href='#koleksiyon';
      var name=getProdName(p);
      var m=el('span','hp-media'); fillImg(m, p.image_url, name); a.appendChild(m);
      var b=el('span','hp-body');
      b.appendChild(el('span','hp-name',name));
      var pr=el('span','hp-price'+(priceHidden(p)?' is-ask':''), priceHidden(p)?t('price.ask'):formatPrice(p.price)); b.appendChild(pr);
      a.appendChild(b);
      a.addEventListener('click',function(e){
        e.preventDefault();
        if (goProductPage(p)) return;
        openProductDetail(p);
      });
      li.appendChild(a); rail.appendChild(li);
    });
  }
  function updateCatalogTitle(){
    var h=byId('koleksiyon-baslik'); if (!h) return;
    var c = state.category!=='__all__' ? findCat(state.category) : null;
    h.textContent = c ? getCatName(c) : t('catalog.title');
  }
  /* ---- Favoriler (yalnızca bu tarayıcıda) ---- */
  var FAV_KEY='sark-favs';
  function favSet(){ try { return JSON.parse(localStorage.getItem(FAV_KEY)||'{}')||{}; } catch(e){ return {}; } }
  function favSave(o){ try { localStorage.setItem(FAV_KEY, JSON.stringify(o)); } catch(e){} }
  function isNewProduct(p){
    var d=Date.parse(p.created_at||''); if (!isFinite(d)) return false;
    return (Date.now()-d) < 14*24*3600*1000;
  }

  /* ---- Görsel koruması (caydırıcı) ---- */
  function attachImageProtection(){
    document.addEventListener('contextmenu', function(e){
      var tg=e.target;
      if (tg && tg.tagName==='IMG' && (tg.closest('.card-media')||tg.closest('.lightbox')||tg.closest('.prod-detail-media'))){
        e.preventDefault(); toast(t('toast.image_protected'),'info');
      }
    });
    document.addEventListener('dragstart', function(e){
      var tg=e.target;
      if (tg && tg.tagName==='IMG' && (tg.closest('.card-media')||tg.closest('.lightbox')||tg.closest('.prod-detail-media'))){ e.preventDefault(); }
    });
    /* Klavye kısayolu ile kaydetmeye (Ctrl/Cmd+S, Ctrl/Cmd+U) karşı basit uyarı */
    document.addEventListener('keydown', function(e){
      if ((e.ctrlKey||e.metaKey) && (e.key==='s'||e.key==='S'||e.key==='u'||e.key==='U')){
        var active=document.activeElement;
        if (active && (active.tagName==='INPUT'||active.tagName==='TEXTAREA')) return;
        /* Sadece detay paneli veya lightbox açıkken engelle */
        if (document.querySelector('.prod-detail-overlay.is-open')||document.querySelector('.lightbox.is-open')){
          e.preventDefault();
        }
      }
    });
  }

  /* ---- Olaylar ---- */
  function bindEvents(){
    if (els.search){
      var onSearch=debounce(function(e){ state.search=e.target.value||''; visibleProductLimit=PRODUCTS_PER_BATCH; updateClearButton(); renderGrid(); }, SEARCH_DEBOUNCE);
      els.search.addEventListener('input', onSearch);
    }
    var sortEl=byId('sort-select');
    if (sortEl) sortEl.addEventListener('change', function(){ state.sort=sortEl.value||'default'; visibleProductLimit=PRODUCTS_PER_BATCH; renderGrid(); });
    if (els.clear){
      els.clear.addEventListener('click', function(){ state.search=''; visibleProductLimit=PRODUCTS_PER_BATCH; if(els.search){ els.search.value=''; els.search.focus(); } updateClearButton(); renderGrid(); });
    }
  }
  function applyConfigStatic(){
    var name=CONFIG.storeName||'Şark Dokusu';
    document.querySelectorAll('[data-store-name]').forEach(function(n){ n.textContent=name; });
    if (CONFIG.storeName) document.title=document.title.replace(/Şark Dokusu/g, name);
    var yearEl=byId('year'); if (yearEl) yearEl.textContent=String(new Date().getFullYear());
  }

  /* ---- Başlat ---- */
  function init(){
    els.grid=byId('product-grid'); els.chips=byId('category-chips');
    els.search=byId('search-input'); els.clear=byId('search-clear');
    els.count=byId('result-count'); els.toastStack=byId('toast-stack');
    applyConfigStatic();
    bindEvents();
    bindMenuEvents();
    renderSupportLink();
    attachImageProtection();
    if (window.__sarkI18n){
      window.__sarkI18n.subscribe(function(){ applyBrand(); renderSupportLink(); renderChips(); renderCatBar(); renderCatStrip(); renderMenu(); renderGrid(); renderBanner(); renderTrustItems(); renderShowcase(); renderSidebar(); renderHeroProducts(); updateCatalogTitle(); });
    }
    if (!initSupabase()){
      state.loading=false; state.error=t('error.fetch',{detail:'Supabase yapılandırması eksik veya geçersiz.'}); renderGrid(); finishInitialRender(); return;
    }
    load();
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
