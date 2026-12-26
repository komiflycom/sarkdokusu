/* BUILD: 2026-10-28-hero-tab-fix (Hero Bölümü ayrı yönetim sekmesi) */
/* ==========================================================================
   ŞARK DOKUSU — admin.js (v2)
   Çok panelli yönetim: ürünler, kategoriler, banner, ayarlar, hakkımızda, hesap.
   --------------------------------------------------------------------------
   GÜVENLİK: Arayüz kontrolü yalnızca görünürlük içindir. Asıl yetki Supabase
   RLS politikalarındadır (yazma/yükleme sadece is_admin() kullanıcısına).
   ========================================================================== */
(function () {
  'use strict';

  var CONFIG = window.SARK_CONFIG || {};
  var IMG_BUCKET = 'product-images';
  var ASSETS_BUCKET = 'site-assets';
  var MAX_FILE_BYTES = 3 * 1024 * 1024;
  var MAX_ASSET_BYTES = 5 * 1024 * 1024;
  var ALLOWED = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' };
  var LANGS = ['tr','en','ar','de','fr'];
  var PANEL_TITLES = {
    products:'Ürünler', categories:'Kategoriler', banner:'Banner',
    settings:'Site Ayarları', about:'Hakkımızda', account:'Hesap'
  };

  var sb = null, session = null, busy = false;
  var products = [], categories = [], settings = null;
  var editingId = null, prodLang = 'tr';
  var MAX_IMAGES = 8;
  var gallery = [];          /* [{path:'products/x.jpg'} | {file:File, url:'blob:...'}] — sıra = vitrin sırası */
  var originalPaths = [];    /* düzenlenen ürünün kayıtlı görselleri (temizlik için) */
  var hasImg2Col = true, hasImagesCol = true;
  /* SEO alanları (supabase/migrations/001_seo_fields.sql). seoManual: elle girilen alanların işareti. */
  var SEO_FIELDS = ['seotitle','seodesc','slug','seokw','imgalt'];
  var SEO_COL = { seotitle:'seo_title', seodesc:'seo_description', slug:'slug', seokw:'seo_keywords', imgalt:'image_alt' };
  var SEO_SELECT = 'updated_at,seo_manual,'+['slug','seo_title','seo_description','seo_keywords','image_alt'].map(function(c){ return LANGS_SQL(c); }).join(',');
  var hasSeoCols = true, seoManual = {};
  var hasShowPriceCol = true;   /* 003_show_price.sql çalıştırılmadıysa false: seçenek gizlenir */
  function LANGS_SQL(c){ return ['tr','en','ar','de','fr'].map(function(l){ return c+'_'+l; }).join(','); }
  var catEditingId = null, catLang = 'tr';
  var bannerLang = 'tr', bannerPendingFile = null;
  var logoPendingFile = null;
  var heroBackgroundPendingFile = null;
  var els = {};

  /* ===================== Yardımcılar ===================== */
  function byId(id){ return document.getElementById(id); }
  function errText(err){
    if (!err) return 'Bilinmeyen hata.';
    var m = err.message||err.error_description||err.msg||err.error;
    return m ? String(m) : 'Bilinmeyen hata.';
  }
  /* .select('id').single() boş sonuçta 406 (PGRST116) üretir. Satır RLS select
     politikası nedeniyle geri okunamıyorsa işlem başarılı olduğu hâlde hata
     gösterilirdi. Diziyi doğrudan ele alıyoruz. */
  function expectOneRow(res, isInsert){
    if (res.error) throw res.error;
    var rows = Array.isArray(res.data) ? res.data : (res.data ? [res.data] : []);
    if (rows.length > 0) return rows[0];
    if (isInsert) return null; /* eklendi, yalnızca geri okunamadı */
    throw new Error('Kayıt güncellenemedi: satır bulunamadı ya da görünmüyor (yetki/RLS).');
  }
  function isDuplicateKey(err){
    var c = String((err&&err.code)||'');
    return c==='23505' || /duplicate key|already exists/i.test(String((err&&err.message)||''));
  }
  /* site_settings tek satırlık tablodur (id = 1). Satır henüz yoksa update
     0 satır etkiler ve .single() ile 406 alınırdı; burada satırı oluştururuz.
     RLS yönetici politikaları gerektiği gibi yürürlükte kalır. */
  function upsertSettings(payload){
    return sb.from('site_settings').update(payload).eq('id',1).select('id')
      .then(function(res){
        if (res.error) throw res.error;
        var rows = Array.isArray(res.data) ? res.data : (res.data ? [res.data] : []);
        if (rows.length > 0) return res;
        var row = { id: 1 };
        for (var k in payload){
          if (Object.prototype.hasOwnProperty.call(payload,k)) row[k] = payload[k];
        }
        return sb.from('site_settings').insert(row).select('id').single()
          .then(function(ins){
            if (!ins.error) return ins;
            if (!isDuplicateKey(ins.error)) throw ins.error;
            /* Satır bu arada oluştu: güncellemeyi tekrar dene. */
            return sb.from('site_settings').update(payload).eq('id',1).select('id')
              .then(function(retry){
                if (retry.error) throw retry.error;
                if (!Array.isArray(retry.data) || retry.data.length===0)
                  throw new Error('Site ayarları satırı güncellenemedi (yetki veya satır durumu).');
                return retry;
              });
          });
      });
  }
  function formatPrice(v){
    var n = Number(v);
    if (!isFinite(n)) return '—';
    try { return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n); }
    catch(e){ return '$'+n.toFixed(2); }
  }
  function parsePrice(raw){
    var s = String(raw==null?'':raw).replace(/[^\d.,-]/g,'').trim();
    if (!s) return NaN;
    if (s.indexOf(',')>-1 && s.indexOf('.')>-1 && s.lastIndexOf('.')<s.lastIndexOf(',')) s = s.replace(/\./g,'').replace(',','.');
    else if (s.indexOf(',')>-1 && s.indexOf('.')===-1) s = s.replace(',','.');
    var n = Number(s); return isFinite(n)?n:NaN;
  }
  function imgPublicUrl(path){
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    if (!sb) return '';
    var r = sb.storage.from(IMG_BUCKET).getPublicUrl(path.replace(/^\/+/,''));
    return (r&&r.data&&r.data.publicUrl)||'';
  }
  function assetPublicUrl(path){
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    if (!sb) return '';
    var r = sb.storage.from(ASSETS_BUCKET).getPublicUrl(path.replace(/^\/+/,''));
    return (r&&r.data&&r.data.publicUrl)||'';
  }
  function randomId(){
    if (window.crypto && typeof window.crypto.randomUUID==='function') return window.crypto.randomUUID();
    return 'a'+Date.now()+Math.random().toString(36).slice(2,10);
  }
  function toast(msg, kind){
    if (!els.toastStack) return;
    var el = document.createElement('div');
    el.className = 'toast'+(kind?' is-'+kind:'');
    el.setAttribute('role','status');
    el.textContent = msg;
    els.toastStack.appendChild(el);
    setTimeout(function(){
      el.style.transition='opacity .3s, transform .3s';
      el.style.opacity='0'; el.style.transform='translateY(6px)';
      setTimeout(function(){ el.remove(); },320);
    },4200);
  }
  function showAlert(el, msg, kind){
    if (!el) return;
    if (!msg){ el.hidden=true; el.textContent=''; return; }
    el.className='alert is-'+(kind||'error');
    el.textContent=msg; el.hidden=false;
  }
  function setBusy(state, label){
    busy=state;
    if (els.saveBtn){ els.saveBtn.disabled=state; if(els.saveLabel) els.saveLabel.textContent = state ? (label||'Kaydediliyor…') : 'Ürünü kaydet'; }
  }

  /* ===================== Görsel hazırlama (telefon fotoğrafları için) =====================
     Telefon kameraları 4–12 MB fotoğraf üretir. Yüklemeden önce tarayıcıda
     yeniden boyutlandırıp sıkıştırıyoruz; iPhone HEIC ve Android kamera çıktıları
     da JPEG/WebP'ye çevrilir. EXIF yönü uygulanır (yan dönmüş fotoğraf olmaz). */
  function loadBitmap(file){
    if (window.createImageBitmap){
      return createImageBitmap(file, { imageOrientation:'from-image' }).catch(function(){ return createImageBitmap(file); }).catch(function(){ return loadViaImg(file); });
    }
    return loadViaImg(file);
  }
  function loadViaImg(file){
    return new Promise(function(resolve, reject){
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function(){ URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function(){ URL.revokeObjectURL(url); reject(new Error('Görsel okunamadı')); };
      img.src = url;
    });
  }
  function canvasToBlob(canvas, type, q){
    return new Promise(function(res){ canvas.toBlob(function(b){ res(b); }, type, q); });
  }
  function prepareImage(file, maxBytes, maxDim){
    var type = String(file.type||'').toLowerCase();
    var isImage = /^image\//.test(type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name||'');
    if (!isImage) return Promise.resolve(file);
    if (ALLOWED[type] && file.size <= maxBytes * 0.6) return Promise.resolve(file); // zaten küçük
    return loadBitmap(file).then(function(bmp){
      var w = bmp.width, h = bmp.height, scale = Math.min(1, maxDim / Math.max(w, h));
      var cw = Math.max(1, Math.round(w*scale)), ch = Math.max(1, Math.round(h*scale));
      var attempts = [ [cw,ch,0.86], [cw,ch,0.76], [Math.round(cw*.8),Math.round(ch*.8),0.74], [Math.round(cw*.6),Math.round(ch*.6),0.7] ];
      var keepPng = (type === 'image/png');
      function run(i){
        var a = attempts[Math.min(i, attempts.length-1)];
        var c = document.createElement('canvas'); c.width=a[0]; c.height=a[1];
        var ctx = c.getContext('2d');
        var outType = (keepPng && i===0) ? 'image/png' : 'image/jpeg';
        if (outType === 'image/jpeg'){ ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height); }
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        return canvasToBlob(c, outType, a[2]).then(function(blob){
          if (!blob) throw new Error('Görsel sıkıştırılamadı');
          if (blob.size > maxBytes && i < attempts.length-1) return run(i+1);
          var ext = outType==='image/png' ? 'png' : 'jpg';
          var base = String(file.name||'foto').replace(/\.[^.]+$/,'') || 'foto';
          return new File([blob], base+'.'+ext, { type: outType, lastModified: Date.now() });
        });
      }
      return run(0);
    });
  }
  /* input değişince dosyayı hazırla, sonra asıl işleyiciyi çalıştır */
  function withPrepare(input, handler, maxBytes, maxDim){
    return function(){
      var f = input.files && input.files[0];
      if (!f) return handler();
      showAlert(els.globalAlert, 'Fotoğraf hazırlanıyor…', 'info');
      prepareImage(f, maxBytes, maxDim).then(function(nf){
        try { var dt = new DataTransfer(); dt.items.add(nf); input.files = dt.files; } catch(e){}
        showAlert(els.globalAlert, '');
        handler();
      }).catch(function(){
        showAlert(els.globalAlert, '');
        handler(); // orijinal dosya ile devam; boyut/format hatası normal şekilde gösterilir
      });
    };
  }
  function validateFile(file, max){
    if (!file) return null;
    var type = String(file.type||'').toLowerCase();
    if (!ALLOWED[type]) return 'Yalnızca JPG, PNG veya WebP formatında görsel yükleyebilirsiniz.';
    if (file.size > (max||MAX_FILE_BYTES)) {
      var mb = (file.size/1024/1024).toFixed(1);
      return 'Görsel çok büyük ('+mb+' MB). En fazla '+(((max||MAX_FILE_BYTES)/1048576).toFixed(0))+' MB olmalıdır.';
    }
    return null;
  }
  /* ===================== Supabase ===================== */
  function initSupabase(){
    var url = String(CONFIG.supabaseUrl||'').trim();
    var key = String(CONFIG.supabaseKey||'').trim();
    if (!url || !key) return 'config.js içinde Supabase URL veya anahtar eksik.';
    if (!window.supabase || typeof window.supabase.createClient!=='function')
      return 'Supabase kitaplığı yüklenemedi. İnternet bağlantınızı kontrol edin.';
    try {
      sb = window.supabase.createClient(url, key, {
        auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, storageKey:'sark-dokusu-auth' }
      });
      return null;
    } catch(e){ return 'Supabase istemcisi başlatılamadı: '+errText(e); }
  }
  function checkIsAdmin(){
    return sb.rpc('is_admin').then(function(res){
      if (res.error) return { ok:false, error:res.error };
      return { ok: res.data===true, error:null };
    }, function(e){ return { ok:false, error:e }; });
  }

  /* ===================== Görünüm geçişi ===================== */
  function showLogin(msg){
    if (els.adminView) els.adminView.hidden = true;
    if (els.loginView) els.loginView.hidden = false;
    showAlert(els.loginAlert, msg||'', 'error');
  }
  function showAdmin(){
    if (els.loginView) els.loginView.hidden = true;
    if (els.adminView) els.adminView.hidden = false;
    showAlert(els.loginAlert, '');
  }

  /* ===================== Panel geçişi ===================== */
  function switchPanel(name){
    document.querySelectorAll('.snav-item[data-tab]').forEach(function(b){
      b.classList.toggle('is-active', b.getAttribute('data-tab')===name);
    });
    document.querySelectorAll('.tab-panel').forEach(function(p){ p.hidden = true; });
    var panel = byId('tab-'+name);
    if (panel) panel.hidden = false;
    if (els.panelTitle) els.panelTitle.textContent = PANEL_TITLES[name] || '';
    if (name==='products') loadProducts();
    if (name==='categories') loadCategories();
    if (name==='banner' || name==='settings' || name==='about') loadSettings();
    if (name==='account' && session && session.user)
      if (els.accountEmail) els.accountEmail.textContent = session.user.email || '—';
  }

  /* ===================== Dil sekmesi yöneticisi ===================== */
  function bindLangTabs(tabsEl, onSwitch){
    if (!tabsEl) return;
    tabsEl.querySelectorAll('.ltab').forEach(function(tab){
      tab.addEventListener('click', function(){
        var lang = tab.getAttribute('data-lang');
        tabsEl.querySelectorAll('.ltab').forEach(function(t){
          t.classList.toggle('is-active', t===tab);
          t.setAttribute('aria-selected', String(t===tab));
        });
        if (typeof onSwitch==='function') onSwitch(lang);
      });
    });
  }
  function setLangTabsActive(tabsEl, lang){
    if (!tabsEl) return;
    tabsEl.querySelectorAll('.ltab').forEach(function(t){
      t.classList.toggle('is-active', t.getAttribute('data-lang')===lang);
      t.setAttribute('aria-selected', String(t.getAttribute('data-lang')===lang));
    });
  }
  function upper(lang){ return String(lang||'tr').toUpperCase(); }

  /* ===================== ÜRÜNLER ===================== */
  /* ---- Sosyal medya (products.social_media jsonb) ---- */
  var hasSocialCol = false;
  function probeSocial(){
    return sb.from('products').select('social_media').limit(1).then(function(r){
      hasSocialCol = !r.error;
      byId('social-warn').hidden = hasSocialCol;
    }, function(){});
  }
  function normTags(raw){
    var seen = {}, out = [];
    (Array.isArray(raw) ? raw : String(raw||'').split(/[\s,،#]+/)).forEach(function(t){
      t = String(t).replace(/[^\p{L}\p{M}\p{N}_]/gu,'');
      if (t && !seen[t.toLowerCase()]){ seen[t.toLowerCase()] = 1; out.push('#'+t); }
    });
    return out;
  }
  function setSocial(data, overwrite){
    LANGS.forEach(function(l){
      var d = (data && data[l]) || {}, n = byId('p-sname-'+l), t = byId('p-stags-'+l), tags = normTags(d.tags).slice(0,5);
      if (d.name && (overwrite || !n.value.trim())) n.value = String(d.name).slice(0,120);
      if (tags.length && (overwrite || !t.value.trim())) t.value = tags.join(' ');
    });
  }
  /* Sosyal medya adı = o dildeki ürün adı (ürün adı boşsa alandaki değer kalır). */
  function syncSocialNames(){
    LANGS.forEach(function(l){ var v = String(els['pName_'+l]||'').trim(); if (v) byId('p-sname-'+l).value = v; });
    renderSocialText();
  }
  /* Kopyalanacak metin: 5 dildeki ad alt alta + altında 5 etiket. Yapay zekâ beklenmez. */
  function socialTags(){
    var i = byId('p-name-tr'), name = String((i && i.value) || els.pName_tr || '').toLocaleLowerCase('tr');
    var auto = ['ŞarkDokusu'];
    var sel = els.categoryId;
    if (sel && sel.value && sel.selectedIndex >= 0) name += ' ' + sel.options[sel.selectedIndex].text.toLocaleLowerCase('tr');
    [[/ceket/,'İşlemeliCeket'],[/kaftan/,'Kaftan'],[/yastık|kırlent/,'SuzaniYastık'],[/yatak/,'YatakÖrtüsü'],[/masa ört/,'MasaÖrtüsü'],[/runner/,'MasaRunner'],[/kumaş/,'İpekKumaş'],[/duvar/,'DuvarDekoru']].forEach(function(x){ if (x[0].test(name)) auto.push(x[1]); });
    auto = auto.concat(['Suzani','ElEmeği','Handmade','ElNakışı','OtantikGiyim']);
    /* Önce elle girilen / kayıtlı TR etiketleri, eksik kalırsa otomatik olanlar */
    return normTags(normTags(byId('p-stags-tr').value).concat(normTags(auto))).slice(0,5);
  }
  function renderSocialText(){
    var names = LANGS.map(function(l){ var i = byId('p-name-'+l); return String((i && i.value) || els['pName_'+l] || byId('p-sname-'+l).value).trim(); }).filter(Boolean);
    byId('p-social-all').value = names.length ? names.join('\n') + '\n\n' + socialTags().join(' ') : '';
  }
  function copySocial(which){
    var text = byId('p-social-all').value;
    if (!text){ toast('Önce sosyal medya içeriği oluşturun.','error'); return; }
    navigator.clipboard.writeText(text).then(function(){ toast('Kopyalandı.','success'); },
      function(){ toast('Kopyalanamadı. Metni kutudan seçip kopyalayın.','error'); });
  }
  /* Instagram için JPG olarak indirir (ilk ürün fotoğrafı). */
  function downloadPhoto(){
    var item = gallery[0];
    if (!item){ toast('Fotoğraf yok.','error'); return; }
    var get = item.file ? Promise.resolve(item.file) : fetch(imgPublicUrl(item.path)).then(function(r){ if (!r.ok) throw new Error('indirilemedi'); return r.blob(); });
    get.then(createImageBitmap).then(function(img){
      var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(img,0,0);
      var a = document.createElement('a'); a.href = c.toDataURL('image/jpeg',0.92);
      a.download = (seoSlugify(els.pName_tr) || 'urun') + '.jpg';
      document.body.appendChild(a); a.click(); a.remove();
    }).catch(function(){ toast('Fotoğraf indirilemedi.','error'); });
  }
  function collectSocial(){
    var out = {}, bad = [];
    LANGS.forEach(function(l){
      var tags = normTags(byId('p-stags-'+l).value);
      var name = String(els['pName_'+l]||'').trim() || byId('p-sname-'+l).value.trim();
      if (tags.length && (!name || tags.length !== 5)) bad.push(l.toUpperCase()+(name ? '' : ' ad boş,')+' ('+tags.length+' etiket)');
      if (tags.length) out[l] = { name: name, tags: tags };
    });
    return { value: out, bad: bad };
  }
  /* Aynı 5 etiketin (sıra ve büyük/küçük harf fark etmez) başka üründe kullanıldığı diller */
  function sameTagLangs(value){
    var key = function(tags){ return normTags(tags).map(function(t){ return t.toLowerCase(); }).sort().join(' '); };
    return LANGS.filter(function(l){
      var mine = value[l] && key(value[l].tags);
      return !!mine && (products||[]).some(function(p){
        var d = p.id !== editingId && p.social_media && p.social_media[l];
        return !!d && key(d.tags) === mine;
      });
    }).map(upper);
  }
  function socialFill(){
    var status = byId('p-social-status');
    saveProductLangFromFields(prodLang);
    syncSocialNames();
    if (!byId('p-social-all').value){ status.style.color = '#b3261e'; status.textContent = 'Önce ürün adını yazın.'; return; }
    status.style.color = '#1e6b34'; status.textContent = 'Hazır.';
  }

  function probeShowPrice(){
    return sb.from('products').select('show_price').limit(1).then(function(r){
      hasShowPriceCol = !(r.error && (String(r.error.code||'')==='42703' || /show_price|does not exist|schema cache/i.test(String(r.error.message||''))));
      if (els.showPriceRow) els.showPriceRow.hidden = !hasShowPriceCol;
    }, function(){ });
  }
  function syncPriceRequired(){
    var show = !els.showPrice || els.showPrice.checked || !hasShowPriceCol;
    var r = byId('p-price-req'); if (r) r.hidden = !show;
  }
  function loadProducts(){
    return probeShowPrice().then(probeSocial).then(loadProductsNow);
  }
  function loadProductsNow(){
    if (els.listState){ els.listState.hidden=false; els.listState.textContent='Ürünler yükleniyor…'; }
    var COLS=(hasShowPriceCol?'show_price,':'')+(hasSocialCol?'social_media,':'')+'id,name,description,price,category,category_id,image_url,stock,active,sort_order,created_at,name_tr,name_en,name_ar,name_de,name_fr,desc_tr,desc_en,desc_ar,desc_de,desc_fr';
    function q(cols){ return sb.from('products').select(cols).order('created_at',{ascending:false}); }
    function isSchemaErr(err){ return /image_url_2|images|does not exist|schema cache/i.test(String(err.message||'')) || String(err.code||'')==='42703'; }
    return q(COLS+',image_url_2,images,'+SEO_SELECT).then(function(res0){
      if (!res0.error){ hasSeoCols=true; return res0; }
      if (!isSchemaErr(res0.error)) return res0;
      hasSeoCols=false;                         /* 001_seo_fields.sql çalıştırılmamış: eski davranış */
      return q(COLS+',image_url_2,images');
    }).then(function(res){
      if (!res.error){ hasImg2Col=true; hasImagesCol=true; return res; }
      if (!isSchemaErr(res.error)) return res;
      return q(COLS+',image_url_2').then(function(r2){
        if (!r2.error){ hasImg2Col=true; hasImagesCol=false; return r2; }
        if (!isSchemaErr(r2.error)) return r2;
        hasImg2Col=false; hasImagesCol=false; return q(COLS);
      });
    })
      .then(function(res){
        if (res.error) throw res.error;
        products = Array.isArray(res.data) ? res.data : [];
        if (els.img2Warn) els.img2Warn.hidden = hasImagesCol;
        renderProductList();
        populateProductCategorySelect();
      })
      .catch(function(err){
        products = []; renderProductList(); populateProductCategorySelect();
        showAlert(els.globalAlert,'Ürünler yüklenemedi: '+errText(err),'error');
        if (window.console&&console.error) console.error('[admin] ürün listesi:',err);
      });
  }
  /* ===================== Arama + toplu işlem ===================== */
  var selected = {}, lastBulk = null;
  function normText(s){
    return String(s||'').toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  }
  function filteredProducts(){
    var box = byId('admin-search'), words = normText(box && box.value).split(/\s+/).filter(Boolean);
    if (!words.length) return products;
    return products.filter(function(p){
      var hay = normText([p.name, p.name_tr, p.name_en, p.name_ar, p.name_de, p.name_fr, 'SD-'+String(p.id).padStart(4,'0'), categoryNameForProduct(p)].join(' '));
      return words.every(function(w){ return hay.indexOf(w) >= 0; });
    });
  }
  /* Yalnızca ekranda listelenen seçili ürünler işlenir: gizli kalan seçim yanlışlıkla değişmesin. */
  function selectedVisible(){ return filteredProducts().filter(function(p){ return selected[p.id]; }); }
  function updateBulkCount(){
    var el = byId('bulk-count'), all = byId('bulk-all'), n = selectedVisible().length;
    if (el) el.textContent = n+' seçili';
    if (all) all.checked = n>0 && n===filteredProducts().length;
  }
  function writeRows(changes){
    var done = [], failed = 0;
    return changes.reduce(function(chain, c){
      return chain.then(function(){
        return sb.from('products').update(c.next).eq('id', c.id).select('id').then(function(res){
          if (res.error || !res.data || !res.data.length) failed++; else done.push(c);
        }, function(){ failed++; });
      });
    }, Promise.resolve()).then(function(){ return { done: done, failed: failed }; });
  }
  function applyBulk(){
    var list = selectedVisible(), op = byId('bulk-op').value;
    if (!list.length){ toast('Önce ürün seçin.','error'); return; }
    var priceOp = op==='pct' || op==='add' || op==='set';
    var val = Number(String(byId('bulk-value').value).trim().replace(',','.'));
    if (priceOp && (!String(byId('bulk-value').value).trim() || !isFinite(val))){ toast('Geçerli bir değer yazın.','error'); return; }
    if (!priceOp && !hasShowPriceCol){ toast('Önce 003_show_price.sql çalıştırılmalı.','error'); return; }
    var changes = [], skipped = 0;
    list.forEach(function(p){
      if (!priceOp){ changes.push({ id:p.id, next:{ show_price: op==='show' }, prev:{ show_price: p.show_price!==false } }); return; }
      var old = Number(p.price);
      if (op!=='set' && (p.price===null || p.price==='' || !isFinite(old))){ skipped++; return; }
      var nw = Math.round((op==='pct' ? old*(1+val/100) : op==='add' ? old+val : val)*100)/100;
      if (!(nw>0)){ skipped++; return; }
      changes.push({ id:p.id, next:{ price:nw }, prev:{ price:p.price } });
    });
    if (!changes.length){ toast('Değiştirilecek ürün yok (yeni fiyat 0 veya altında olamaz).','error'); return; }
    var sample = priceOp ? '\nÖrnek: '+formatPrice(changes[0].prev.price)+' → '+formatPrice(changes[0].next.price) : '';
    if (!window.confirm(changes.length+' ürün güncellenecek.'+sample+(skipped?'\n'+skipped+' ürün atlanacak.':'')+'\nDevam edilsin mi?')) return;
    var btn = byId('bulk-apply'); btn.disabled = true;
    writeRows(changes).then(function(r){
      lastBulk = r.done; byId('bulk-undo').hidden = !r.done.length;
      toast(r.done.length+' ürün güncellendi'+(r.failed?', '+r.failed+' hata':'')+'.', r.failed?'error':'success');
      btn.disabled = false; return loadProducts();
    });
  }
  function undoBulk(){
    if (!lastBulk || !window.confirm(lastBulk.length+' ürün eski haline dönsün mü?')) return;
    writeRows(lastBulk.map(function(c){ return { id:c.id, next:c.prev }; })).then(function(r){
      if (!r.failed){ lastBulk = null; byId('bulk-undo').hidden = true; }
      toast(r.done.length+' ürün geri alındı'+(r.failed?', '+r.failed+' hata':'')+'.', r.failed?'error':'success');
      return loadProducts();
    });
  }

  /* ===================== Kargo & kur ===================== */
  function shipRow(code, k){
    var tr = document.createElement('tr');
    var vals = [code||'', (k.diller||['en']).join(','), k.ucret, (k.hazirlik||[1,3])[0], (k.hazirlik||[1,3])[1], (k.teslimat||[5,15])[0], (k.teslimat||[5,15])[1]];
    var cells = [[0],[1],[2],[3,4],[5,6]];
    cells.forEach(function(idx){
      var td = document.createElement('td'); td.style.whiteSpace='nowrap';
      idx.forEach(function(i){
        var inp = document.createElement('input'); inp.className='input'; inp.dataset.i=i;
        inp.value = vals[i]==null?'':vals[i]; inp.style.cssText='width:'+(i===1?'90px':'64px')+';margin:2px';
        td.appendChild(inp);
      });
      tr.appendChild(td);
    });
    var del = document.createElement('button'); del.type='button'; del.className='btn btn-outline btn-sm'; del.textContent='Sil';
    del.addEventListener('click', function(){ tr.remove(); });
    var last = document.createElement('td'); last.appendChild(del); tr.appendChild(last);
    byId('ship-rows').appendChild(tr);
  }
  /* ---- Arama motoru doğrulama kodları (HTML etiketi yöntemi) ---- */
  var SEO_META = {google:'google-site-verification',bing:'msvalidate.01',yandex:'yandex-verification',pinterest:'p:domain_verify',facebook:'facebook-domain-verification'};
  function parseVerifyCode(key, raw){
    var s = String(raw||'').trim();
    if (!s) return '';
    if (s.charAt(0)==='<'){
      var name = (s.match(/name\s*=\s*["']([^"']+)["']/i)||[])[1];
      if (name !== SEO_META[key]) return null;
      s = (s.match(/content\s*=\s*["']([^"']*)["']/i)||[])[1]||'';
    }
    s = s.replace(/^google-site-verification=/i,'');
    return /^[A-Za-z0-9_\-]{8,128}$/.test(s) ? s : null;
  }
  function renderSeoForm(){
    var v = (settings && settings.seo_verification) || {};
    Object.keys(SEO_META).forEach(function(k){ byId('v-'+k).value = v[k]||''; });
    var ready = !!settings && Object.prototype.hasOwnProperty.call(settings,'seo_verification');
    byId('seo-save').disabled = !ready;
    if (!ready) showAlert(byId('seo-alert'),'Bu bölüm için veritabanı kolonu henüz yok. 008_seo_verification.sql dosyasını Supabase SQL Editor\'de çalıştırıp sayfayı yenileyin.','error');
  }
  function saveSeoVerification(e){
    e.preventDefault();
    var out = {}, bad = [];
    Object.keys(SEO_META).forEach(function(k){
      var c = parseVerifyCode(k, byId('v-'+k).value);
      if (c===null) bad.push(k); else if (c) out[k]=c;
    });
    if (bad.length) return showAlert(byId('seo-alert'),'Geçersiz kod: '+bad.join(', '),'error');
    upsertSettings({seo_verification:out, updated_at:new Date().toISOString()}).then(function(){
      settings.seo_verification = out; renderSeoForm();
      showAlert(byId('seo-alert'),'Kaydedildi. Sitede sonraki SEO derlemesinden sonra görünür.','success');
    }).catch(function(err){ showAlert(byId('seo-alert'),'Kaydedilemedi: '+errText(err),'error'); });
  }

  function renderShippingForm(){
    if (!byId('ship-rows')) return;
    var cfg = (settings && settings.shipping_config) || {};
    byId('ship-rate').value = cfg.try_rate || '';
    byId('ship-store').value = cfg.store_code || '';
    byId('ship-auto').checked = !!cfg.try_auto;
    var saved = cfg.kargo && Object.keys(cfg.kargo).length ? Promise.resolve(cfg.kargo)
      : fetch('/kargo.json').then(function(r){ return r.ok ? r.json() : {}; }).catch(function(){ return {}; });
    saved.then(function(kargo){
      byId('ship-rows').textContent='';
      Object.keys(kargo).forEach(function(c){ shipRow(c, kargo[c]); });
    });
  }
  function saveShipping(){
    var kargo = {}, error = '';
    function num(s){ s=String(s).trim().replace(',','.'); return s==='' ? NaN : Number(s); }
    byId('ship-rows').querySelectorAll('tr').forEach(function(tr){
      var v = []; tr.querySelectorAll('input').forEach(function(i){ v[Number(i.dataset.i)] = i.value.trim(); });
      var code = v[0].toUpperCase(), diller = v[1].toLowerCase().split(/[\s,]+/).filter(function(l){ return LANGS.indexOf(l)>=0; });
      var n = [num(v[2]),num(v[3]),num(v[4]),num(v[5]),num(v[6])];
      if (!/^[A-Z]{2}$/.test(code) || kargo[code] || !diller.length || n.some(function(x){ return !(x>=0); }) || n[1]>n[2] || n[3]>n[4])
        error = 'Hatalı satır: '+(code||'(boş)')+' (ülke kodu 2 harf ve tekil, dil tr/en/ar/de/fr, sayılar dolu olmalı)';
      kargo[code] = { diller: diller, ucret: n[0], hazirlik: [n[1],n[2]], teslimat: [n[3],n[4]] };
    });
    var rateText = byId('ship-rate').value.trim(), rate = rateText ? num(rateText) : null;
    if (rateText && !(rate>0)) error = 'Kur pozitif bir sayı olmalı.';
    if (!Object.keys(kargo).length) error = 'En az bir ülke olmalı.';
    if (error){ toast(error,'error'); return; }
    upsertSettings({ shipping_config: { try_rate: rate, try_auto: byId('ship-auto').checked, store_code: byId('ship-store').value.trim(), kargo: kargo }, updated_at: new Date().toISOString() })
      .then(function(){ toast('Kargo ayarları kaydedildi.','success'); return loadSettings(); })
      .catch(function(err){ showAlert(els.globalAlert,'Kaydedilemedi (006_kargo_ayari.sql çalıştırıldı mı?): '+errText(err),'error'); });
  }

  function getProdName(p, lang){
    lang = lang || 'tr';
    return p['name_'+lang] || p.name || p.name_tr || '';
  }
  function renderProductList(){
    if (!els.list) return;
    els.list.textContent = '';
    if (els.productCount) els.productCount.textContent = products.length+' ürün';
    if (products.length===0){
      if (els.listState){
        els.listState.hidden=false;
        var s = document.createElement('strong'); s.textContent='Henüz ürün yok';
        els.listState.textContent='';
        els.listState.appendChild(s);
        els.listState.appendChild(document.createTextNode(' Soldaki formdan ilk ürününüzü ekleyin.'));
      }
      return;
    }
    if (els.listState) els.listState.hidden=true;
    var list = filteredProducts();
    var q = byId('admin-search') && byId('admin-search').value.trim();
    if (q && els.productCount) els.productCount.textContent = list.length+' / '+products.length+' ürün';
    var frag = document.createDocumentFragment();
    list.forEach(function(p){
      var li = buildProductRow(p), cb = document.createElement('input');
      cb.type='checkbox'; cb.checked=!!selected[p.id]; cb.setAttribute('aria-label','Seç: '+getProdName(p,'tr'));
      cb.addEventListener('change', function(){ if (cb.checked) selected[p.id]=true; else delete selected[p.id]; updateBulkCount(); });
      li.insertBefore(cb, li.firstChild);
      frag.appendChild(li);
    });
    els.list.appendChild(frag);
    updateBulkCount();
  }
  function buildProductRow(p){
    var li = document.createElement('li');
    li.className = 'admin-item'+(p.active===false?' is-inactive':'')+(editingId===p.id?' is-editing':'');
    li.dataset.id = p.id;
    var thumb = document.createElement('div'); thumb.className='admin-thumb';
    var src = imgPublicUrl(p.image_url);
    if (src){
      var img = new Image(); img.alt=''; img.loading='lazy';
      img.style.cssText='width:100%;height:100%;object-fit:cover;';
      img.src=src;
      img.addEventListener('error', function(){ img.remove(); thumb.textContent='Fotoğraf yok'; });
      thumb.appendChild(img);
    } else thumb.textContent='Fotoğraf yok';
    var body = document.createElement('div'); body.className='admin-item-body';
    var title = document.createElement('div'); title.className='admin-item-title';
    title.textContent = getProdName(p,'tr') || 'İsimsiz ürün'; title.title = title.textContent;
    var meta = document.createElement('div'); meta.className='admin-item-meta';
    var priceSpan = document.createElement('span'); priceSpan.textContent=(p.show_price===false?'—':formatPrice(p.price)); meta.appendChild(priceSpan);
    meta.appendChild(sep());
    var stockSpan = document.createElement('span'); stockSpan.textContent='Stok: '+(p.stock==null?'—':String(p.stock)); meta.appendChild(stockSpan);
    meta.appendChild(sep());
    var catName = categoryNameForProduct(p);
    if (catName){ var catSpan=document.createElement('span'); catSpan.textContent=catName; meta.appendChild(catSpan); meta.appendChild(sep()); }
    if (p.show_price===false){ var hp=document.createElement('span'); hp.className='status-tag off'; hp.textContent='Fiyat gizli'; meta.appendChild(hp); meta.appendChild(sep()); }
    var tag = document.createElement('span'); tag.className='status-tag '+(p.active===false?'off':'on');
    tag.textContent = p.active===false?'Yayında değil':'Yayında'; meta.appendChild(tag);
    body.appendChild(title); body.appendChild(meta);
    var actions = document.createElement('div'); actions.className='admin-item-actions';
    actions.appendChild(actionBtn(p.active===false?'Yayına al':'Yayından kaldır', p.active===false?'eye':'eyeOff', function(){ toggleProductActive(p); }));
    actions.appendChild(actionBtn('Düzenle','edit', function(){ startEditProduct(p); }));
    actions.appendChild(actionBtn('Kopyala','copy', function(){ duplicateProduct(p); }));
    actions.appendChild(actionBtn('Sil','trash', function(){ deleteProduct(p); }, true));
    li.appendChild(thumb); li.appendChild(body); li.appendChild(actions);
    return li;
  }
  function actionBtn(label, iconName, onClick, danger){
    var b = document.createElement('button');
    b.type='button'; b.className='icon-btn'+(danger?' is-danger':'');
    b.title=label; b.setAttribute('aria-label',label);
    b.appendChild(iconSvg(iconName));
    b.addEventListener('click', onClick);
    return b;
  }
  function sep(){ var s=document.createElement('span'); s.className='sep'; s.textContent='·'; return s; }
  function iconSvg(name){
    var ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor'); svg.setAttribute('stroke-width','1.7');
    svg.setAttribute('stroke-linecap','round'); svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    var D = {
      edit:['M12 20h9','M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
      trash:['M3 6h18','M8 6V4h8v2','M19 6l-1 14H6L5 6','M10 11v6','M14 11v6'],
      eye:['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z','M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
      eyeOff:['M3 3l18 18','M10.6 6.2A9.9 9.9 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.4 4.1','M6.2 7.4C3.7 9.1 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 4-.8'],
      copy:['M9 9h11v11H9z','M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
      plus:['M12 5v14','M5 12h14'],
      save:['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z','M17 21v-8H7v8','M7 3v5h8']
    };
    (D[name]||D.edit).forEach(function(d){ var p=document.createElementNS(ns,'path'); p.setAttribute('d',d); svg.appendChild(p); });
    return svg;
  }
  function categoryNameForProduct(p){
    if (p.category_id){
      for (var i=0;i<categories.length;i++){ if (categories[i].id===p.category_id) return categories[i].name_tr||''; }
    }
    return p.category || '';
  }

  /* ---- Ürün formu: çok dilli ---- */
  function bindProductLangTabs(){
    bindLangTabs(els.productLangTabs, function(lang){
      saveProductLangFromFields(prodLang);
      prodLang = lang;
      loadProductLangToFields(lang);
    });
  }
  /* HTML her dil için ayrı alan kullanır: #p-name-tr / #p-desc-tr … */
  function saveProductLangFromFields(lang){
    LANGS.forEach(function(l){
      var n = byId('p-name-'+l), d = byId('p-desc-'+l);
      if (n) els['pName_'+l] = n.value;
      if (d) els['pDesc_'+l] = d.value;
      SEO_FIELDS.forEach(function(f){ var i = byId('p-'+f+'-'+l); if (i) els['pSeo_'+f+'_'+l] = i.value; });
    });
  }
  function loadProductLangToFields(lang){
    LANGS.forEach(function(l){
      var n = byId('p-name-'+l), d = byId('p-desc-'+l);
      if (n) n.value = els['pName_'+l] || '';
      if (d) d.value = els['pDesc_'+l] || '';
      var nf = byId('pf-name-'+l), df = byId('pf-desc-'+l);
      if (nf) nf.hidden = (l!==lang);
      if (df) df.hidden = (l!==lang);
      SEO_FIELDS.forEach(function(f){ var i = byId('p-'+f+'-'+l); if (i) i.value = els['pSeo_'+f+'_'+l] || ''; });
      var sf = byId('pf-seo-'+l);
      if (sf) sf.hidden = (l!==lang);
    });
    var tb = els.translateThis;
    if (tb){
      tb.hidden = (lang==='tr');
      tb.textContent = '🌐 Türkçeden '+lang.toUpperCase()+' diline çevir';
    }
    syncSocialNames();
  }
  /* Elle düzenlenen SEO alanını işaretle (otomatik üretim bunlara dokunmaz). */
  function bindSeoManualFlags(){
    LANGS.forEach(function(l){
      SEO_FIELDS.forEach(function(f){
        var i = byId('p-'+f+'-'+l);
        if (!i) return;
        i.addEventListener('input', function(){
          var key = SEO_COL[f]+'_'+l;
          if (i.value.trim()) seoManual[key] = true; else delete seoManual[key];
        });
      });
    });
  }
  function seoSlugify(str){
    var map = { 'ç':'c','ğ':'g','ı':'i','ö':'o','ş':'s','ü':'u','Ç':'c','Ğ':'g','İ':'i','I':'i','Ö':'o','Ş':'s','Ü':'u' };
    return String(str||'').replace(/[çğıöşüÇĞİIÖŞÜ]/g, function(c){ return map[c]; })
      .normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
      .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60);
  }
  function seoTrunc(str, n){
    str = String(str||'').replace(/\s+/g,' ').trim();
    if (str.length <= n) return str;
    return str.slice(0, n-1).replace(/\s+\S*$/, '')+'…';
  }
  function seoBrand(l){
    var nm = settings && settings.store_name_i18n && typeof settings.store_name_i18n==='object' ? settings.store_name_i18n : null;
    return (nm && (nm[l]||nm.tr)) || (settings && settings.store_name) || 'Şark Dokusu';
  }
  function seoCategoryName(l){
    var id = els.categoryId ? els.categoryId.value : '';
    if (!id) return '';
    for (var i=0;i<categories.length;i++){
      if (String(categories[i].id)===String(id)) return categories[i]['name_'+l] || categories[i].name_tr || '';
    }
    return '';
  }

  /* Anahtar kelimeler: ürün adı + ad sözcükleri + kategori + marka (virgülle, en çok 200 karakter). */
  function seoKeywords(name, cat, brand){
    var out = [], seen = {};
    function add(w){ w = String(w||'').replace(/\s+/g,' ').trim(); var k = w.toLowerCase(); if (w.length < 3 || seen[k]) return; seen[k] = 1; out.push(w); }
    add(name); if (cat) add(cat);
    String(name||'').split(/[\s,;:|\/\-–—()]+/).forEach(add);
    add(brand);
    var s = '';
    for (var i=0;i<out.length;i++){ var n = s ? s+', '+out[i] : out[i]; if (n.length > 200) break; s = n; }
    return s;
  }
  function seoCategoryNameFor(p, l){
    if (!p.category_id) return '';
    for (var i=0;i<categories.length;i++){
      if (String(categories[i].id)===String(p.category_id)) return categories[i]['name_'+l] || categories[i].name_tr || '';
    }
    return '';
  }
  /* Kayıtlı bir ürün için SEO yükü üretir (forma dokunmaz). Elle girilenler (seo_manual) korunur;
     slug yalnızca boşsa üretilir; refresh=false ise yalnızca BOŞ alanlar doldurulur. */
  function seoPayloadForProduct(p, refresh){
    var manual = (p.seo_manual && typeof p.seo_manual==='object' && !Array.isArray(p.seo_manual)) ? p.seo_manual : {};
    var payload = {}, filled = 0;
    var slugs = {};
    LANGS.forEach(function(l){ slugs[l] = seoSlugify(p['name_'+l] || (l==='tr' ? (p.name||'') : '')); });
    LANGS.forEach(function(l){
      var name = String(p['name_'+l] || (l==='tr' ? (p.name||'') : '')).trim();
      if (!name) return;
      var desc = String(p['desc_'+l] || (l==='tr' ? (p.description||'') : '')).trim();
      var cat = seoCategoryNameFor(p, l), brand = seoBrand(l);
      var want = {
        seotitle: seoTrunc(name, 52)+' | '+brand,
        seodesc:  seoTrunc(desc || (name + (cat ? ' — '+cat : '') + ' | ' + brand), 155),
        slug:     slugs[l] || slugs.en || slugs.tr,
        seokw:    seoKeywords(name, cat, brand),
        imgalt:   seoTrunc(name + (cat ? ' — '+cat : ''), 125)
      };
      SEO_FIELDS.forEach(function(f){
        var col = SEO_COL[f]+'_'+l, cur = String(p[col]||'').trim(), v = want[f];
        if (!v || cur===v) return;
        if (cur && (manual[col] || !refresh)) return;     /* elle girilen / yenileme kapalıyken dolu olan korunur */
        if (f==='slug' && cur) return;                    /* slug değişirse sayfa adresi değişir */
        payload[col] = v; filled++;
      });
    });
    return { payload: payload, filled: filled };
  }
  /* ===================== TOPLU ÇEVİRİ + SEO (urun-analiz, mode:'bulk') =====================
     Tamamlanma durumu ayrı tabloda değil, ürünün kendi verisinden okunur; yarıda kalırsa kaldığı yerden sürer. */
  var BULK_WORKERS = 1, BULK_TRIES = 4, BULK_TIMEOUT = 140000, BULK_ERR_KEY = 'sark-bulk-errors';
  var bulk = { running:false, paused:false, rows:[], errors:{}, active:{}, cooldown:0, note:'' };
  var bulkWait = 2000;
  function str(v){ return String(v||'').trim(); }
  function socialOk(s){ return !!(s && str(s.name) && normTags(s.tags).length === 5); }
  function bulkComplete(p){
    var hasDesc = !!str(p.desc_tr || p.description);
    return LANGS.every(function(l){
      return str(p['name_'+l]) && (!hasDesc || str(p['desc_'+l])) && str(p['seo_title_'+l]) && str(p['seo_description_'+l])
        && socialOk(p.social_media && p.social_media[l]);
    });
  }
  function bulkFail(msg, o){ var e = new Error(msg); Object.assign(e, o||{}); return e; }
  function bulkSleep(ms){ return new Promise(function(ok){ setTimeout(ok, ms); }); }
  /* Sunucu satır sınırı ne olursa olsun tüm ürünler sayfa sayfa okunur. */
  async function fetchAllProducts(){
    var all = [];
    for (;;){
      var r = await sb.from('products').select('*').order('id').range(all.length, all.length+199);
      if (r.error) throw r.error;
      if (!r.data.length) return all;
      all = all.concat(r.data);
    }
  }
  /* ---- Ücretsiz içerik: Chrome'un yerleşik çevirmeni (anahtar ve ücret yok) ---- */
  var translators = {};
  /* İlk kullanımda Chrome paketi kurarken create() hemen reddedebilir: kurulum bitene kadar yeniden dene. */
  var TR_TRIES = 12, TR_WAIT = 15000;
  async function createTranslator(l){
    var pair = { sourceLanguage:'tr', targetLanguage:l };
    for (var n=1; ; n++){
      try {
        var t = await window.Translator.create(pair);
        if (n > 1){ bulk.note = ''; bulkRender(); }
        return t;
      } catch(e){
        var state = '';
        try { state = await window.Translator.availability(pair); } catch(x){}
        if (!e || e.name!=='NotSupportedError' || state==='unavailable' || n>=TR_TRIES || bulk.paused){ bulk.note = ''; throw e; }
        bulk.note = 'Chrome dil paketi hazırlanıyor ('+l+'), deneme '+n+'/'+TR_TRIES+'. Sayfayı açık tutun.'; bulkRender();
        await bulkSleep(TR_WAIT);
      }
    }
  }
  function getTranslator(l){
    if (!('Translator' in window)) return Promise.reject(bulkFail('Ücretsiz çeviri için bilgisayarda güncel Google Chrome kullanın.', {fatal:true}));
    if (!translators[l]) translators[l] = createTranslator(l).catch(function(e){
      delete translators[l];
      throw bulkFail('Chrome çevirmeni açılamadı ('+l+'). Düğmeye tekrar basın. '+(e && e.message || ''), {fatal:true});
    });
    return translators[l];
  }
  /* Tıklama anında çağrılır: dil paketinin indirilmesi kullanıcı tıklaması ister. */
  function prepareTranslators(){ LANGS.forEach(function(l){ if (l!=='tr') getTranslator(l).catch(function(){}); }); }
  /* Çeviriler tek tek yapılır; hata veren çevirmen kapatılıp yeniden açılır. */
  var trQueue = Promise.resolve();
  function trLine(line, l){
    var job = trQueue.then(async function(){
      for (var n=1; ; n++){
        var t = await getTranslator(l);
        try { return await t.translate(line); }
        catch(e){
          try { t.destroy(); } catch(x){}
          delete translators[l];
          if (n>=3) throw bulkFail('Çeviri başarısız (tr→'+l+', '+line.length+' karakter): '+(e && e.name || '')+' '+(e && e.message || ''));
          await bulkSleep(2000*n);
        }
      }
    });
    trQueue = job.catch(function(){});
    return job;
  }
  async function trText(text, l){
    if (!text || l==='tr') return text || '';
    var out = [], lines = String(text).split('\n');
    for (var i=0;i<lines.length;i++) out.push(lines[i].trim() ? await trLine(lines[i], l) : '');
    return out.join('\n');
  }
  var TAG_TYPES = [
    [/ceket/, ['İşlemeliCeket','EmbroideredJacket','سترة_مطرزة','BestickteJacke','VesteBrodée']],
    [/kaftan/, ['Kaftan','Kaftan','قفطان','Kaftan','Caftan']],
    [/yastık|kırlent/, ['SuzaniYastık','SuzaniPillow','وسادة','Kissenbezug','Coussin']],
    [/yatak/, ['YatakÖrtüsü','Bedspread','غطاء_سرير','Tagesdecke','CouvreLit']],
    [/masa ört/, ['MasaÖrtüsü','Tablecloth','مفرش_طاولة','Tischdecke','Nappe']],
    [/runner/, ['MasaRunner','TableRunner','ممر_طاولة','Tischläufer','CheminDeTable']],
    [/kumaş/, ['İpekKumaş','SilkFabric','قماش_حرير','Seidenstoff','TissuSoie']],
    [/duvar/, ['DuvarDekoru','WallDecor','ديكور_جداري','Wanddeko','DécoMurale']]
  ];
  var TAG_BASE = { tr:['ŞarkDokusu','Suzani','ElEmeği','ElNakışı'], en:['SarkDokusu','Suzani','Handmade','Embroidery'],
    ar:['SarkDokusu','سوزاني','صناعة_يدوية','تطريز'], de:['SarkDokusu','Suzani','Handarbeit','Stickerei'], fr:['SarkDokusu','Suzani','FaitMain','Broderie'] };
  /* 5. etiket ürün kodu: her ürünün etiket seti benzersiz kalır. */
  function localTags(nameTr, l, id){
    var n = String(nameTr).toLocaleLowerCase('tr'), i = LANGS.indexOf(l), base = TAG_BASE[l];
    var type = TAG_TYPES.filter(function(x){ return x[0].test(n); })[0];
    var code = 'SD' + (id ? String(id).padStart(4,'0') : String(Date.now()).slice(-6));
    var list = [base[0]].concat(type ? [type[1][i]] : [], base.slice(1));
    return normTags(list).slice(0,4).concat('#'+code);
  }
  async function freeContent(nameTr, descTr, id){
    nameTr = String(nameTr||'').trim(); descTr = String(descTr||'').trim();
    if (!nameTr) throw bulkFail('Önce Türkçe ürün adını yazın.');
    var out = { social:{} };
    for (var i=0;i<LANGS.length;i++){
      var l = LANGS[i], name = (await trText(nameTr, l)).slice(0,120), desc = await trText(descTr, l);
      var seodesc = (desc || name).replace(/\s+/g,' ').slice(0,300);
      out[l] = { name:name, desc:desc, seotitle:(name+' | Şark Dokusu').slice(0,120), seodesc:seodesc };
      out.social[l] = { name:name, tags:localTags(nameTr, l, id) };
    }
    return out;
  }
  async function bulkGenerate(p){ return freeContent(p.name_tr||p.name, p.desc_tr||p.description, p.id); }
  async function bulkOne(id){
    /* Güncel satır okunur: bu arada elle yapılan değişiklikler ezilmez. */
    var r = await sb.from('products').select('*').eq('id', id).single();
    if (r.error) throw bulkFail(errText(r.error), {retry:true});
    var p = r.data;
    if (bulkComplete(p)) return p;
    var nameTr = str(p.name_tr||p.name), descTr = str(p.desc_tr||p.description);
    if (!nameTr) throw bulkFail('Türkçe ürün adı boş.');
    var key = function(t){ return normTags(t).map(function(x){ return x.toLowerCase(); }).sort().join(' '); };
    var others = bulk.rows.filter(function(x){ return x.id!==id && x.social_media; });
    var avoid = others.slice(-15).reduce(function(all, x){ LANGS.forEach(function(l){ var d=x.social_media && x.social_media[l]; if (d && Array.isArray(d.tags)) all.push(d.tags); }); return all; }, []);
    var out = await bulkGenerate(p, avoid);
    var payload = {}, social = Object.assign({}, p.social_media||{}), manual = p.seo_manual || {};
    LANGS.forEach(function(l){
      var d = (out && out[l]) || {}, fresh = l!=='tr' && (!str(p['name_'+l]) || (descTr && !str(p['desc_'+l])));
      function put(col, v, max, force){ v = str(v).slice(0,max); if (v && (!str(p[col]) || force)) payload[col] = v; }
      put('name_'+l, l==='tr' ? nameTr : d.name, 120);
      if (descTr) put('desc_'+l, l==='tr' ? descTr : d.desc, 4900);
      /* Yeni çevrilen dilde eski şablon SEO yenilenir; elle girilen korunur. */
      put('seo_title_'+l, d.seotitle, 120, fresh && !manual['seo_title_'+l]);
      put('seo_description_'+l, d.seodesc, 320, fresh && !manual['seo_description_'+l]);
      if (!socialOk(social[l])){
        var s = out && out.social && out.social[l], tags = normTags(s && s.tags).slice(0,5);
        if (!s || !str(s.name) || tags.length!==5) throw bulkFail('Eksik sosyal medya yanıtı ('+upper(l)+')', {retry:true});
        if (others.some(function(x){ return x.social_media[l] && key(x.social_media[l].tags)===key(tags); })) throw bulkFail('Hashtag seti başka üründe var ('+upper(l)+')', {retry:true});
        social[l] = { name:str(s.name).slice(0,120), tags:tags };
      }
    });
    LANGS.forEach(function(l){ social[l] = { name:str(payload['name_'+l] || p['name_'+l]).slice(0,120), tags:social[l].tags }; });
    payload.social_media = social;
    var merged = Object.assign({}, p, payload);
    /* slug, görsel alt metni, anahtar kelimeler: mevcut şablon (yalnızca boşsa) */
    var extra = seoPayloadForProduct(merged, false).payload;
    Object.assign(payload, extra); Object.assign(merged, extra);
    if (!bulkComplete(merged)) throw bulkFail('Yapay zekâ yanıtı eksik.', {retry:true});
    var u = await sb.from('products').update(payload).eq('id', id).select('*');
    if (u.error) throw bulkFail(errText(u.error), {retry:/fetch|network|timeout|50\d/i.test(u.error.message||''), fatal:/row-level security|permission denied|JWT/i.test(u.error.message||'')});
    /* Yazıldığını dönen satırdan doğrula (RLS engelinde 0 satır döner). */
    if (!u.data || u.data.length!==1 || !bulkComplete(u.data[0])) throw bulkFail('Kayıt Supabase\'e yazılamadı (yetkiyi kontrol edin).');
    return u.data[0];
  }
  async function bulkWorker(queue){
    while (queue.length && !bulk.paused){
      var row = queue.shift();
      bulk.active[row.id] = str(row.name_tr||row.name) || row.id; bulkRender();
      for (var n=1; ; n++){
        try {
          while (Date.now() < bulk.cooldown) await bulkSleep(500);
          Object.assign(row, await bulkOne(row.id));
          delete bulk.errors[row.id];
          break;
        } catch(e){
          if (e.fatal){ bulk.paused = true; bulk.note = 'Durduruldu: '+errText(e); break; }
          var retry = e.retry || /fetch|network/i.test(e.message||'');
          if (retry && n < BULK_TRIES && !bulk.paused){
            var wait = Math.max((e.after||0)*1000, bulkWait*Math.pow(3, n-1));
            if (e.rate) bulk.cooldown = Date.now()+wait;
            await bulkSleep(wait); continue;
          }
          if (!(retry && bulk.paused)) bulk.errors[row.id] = errText(e);
          break;
        }
      }
      delete bulk.active[row.id];
      try { localStorage.setItem(BULK_ERR_KEY, JSON.stringify(bulk.errors)); } catch(e){}
      bulkRender();
      if (queue.length && !bulk.paused) await bulkSleep(bulkWait/2);
    }
  }
  async function bulkRun(retryFailed){
    if (bulk.running || busy) return;
    if (!hasSeoCols || !hasSocialCol){ toast('Önce 001_seo_fields.sql ve 009_social_media.sql çalıştırılmalı.','error'); return; }
    prepareTranslators();
    bulk.running = true; bulk.paused = false; bulk.note = ''; bulk.cooldown = 0;
    try { bulk.errors = JSON.parse(localStorage.getItem(BULK_ERR_KEY)) || {}; } catch(e){}
    byId('bulk-panel').hidden = false; bulkRender();
    try {
      bulk.rows = await fetchAllProducts();
      bulk.rows.forEach(function(p){ if (retryFailed || bulkComplete(p)) delete bulk.errors[p.id]; });
      var queue = bulk.rows.filter(function(p){ return !bulkComplete(p) && !bulk.errors[p.id]; });
      var jobs = []; for (var i=0;i<BULK_WORKERS;i++) jobs.push(bulkWorker(queue));
      await Promise.all(jobs);
    } catch(e){ bulk.note = 'Durduruldu: '+errText(e); }
    bulk.running = false; bulkRender();
    await loadProducts();
  }
  function bulkRender(){
    var total = bulk.rows.length, done = bulk.rows.filter(bulkComplete).length;
    var active = Object.keys(bulk.active).map(function(k){ return bulk.active[k]; });
    var failed = bulk.rows.filter(function(p){ return bulk.errors[p.id] && !bulkComplete(p); });
    var pending = Math.max(0, total-done-failed.length-active.length), pct = total ? Math.floor(done*100/total) : 0;
    var state = bulk.note || (bulk.running ? (bulk.paused ? 'Duraklatılıyor: süren ürünler bitiriliyor…' : 'Çalışıyor. Sayfayı açık tutun.')
      : !total ? 'Ürün yok.' : done===total ? '✓ Tüm ürünler tamamlandı.' : bulk.paused ? 'Duraklatıldı.' : 'Bitmedi: '+(total-done)+' ürün eksik.');
    byId('bulk-progress').value = pct;
    byId('bulk-stats').textContent = 'Toplam '+total+' · Tamamlanan '+done+' · İşlemde '+active.length+' · Bekleyen '+pending+' · Hatalı '+failed.length+' · %'+pct;
    byId('bulk-state').textContent = state + (active.length ? ' İşlenen: '+active.join(', ') : '');
    var list = byId('bulk-errors'); list.textContent = '';
    failed.forEach(function(p){ var li = document.createElement('li'); li.textContent = str(p.name_tr||p.name||p.id)+': '+bulk.errors[p.id]; list.appendChild(li); });
    var pause = byId('bulk-pause');
    pause.textContent = bulk.running ? 'Duraklat' : 'Devam et';
    pause.disabled = bulk.running ? bulk.paused : (!!total && done===total);
    byId('bulk-retry').disabled = bulk.running || !failed.length;
  }
  function bulkStart(){
    if (bulk.running) return;
    if (window.confirm('Eksik ürünler Türkçe metinden çevrilip SEO ve sosyal medya içeriğiyle kaydedilecek. Dolu alanlar korunur. Çeviri Chrome ile ücretsiz yapılır. Başlansın mı?')) bulkRun(false);
  }
  function bulkBind(){
    byId('bulk-pause').addEventListener('click', function(){ if (bulk.running){ bulk.paused = true; bulkRender(); } else bulkRun(false); });
    byId('bulk-retry').addEventListener('click', function(){ bulkRun(true); });
    window.addEventListener('beforeunload', function(e){ if (bulk.running){ e.preventDefault(); e.returnValue = ''; } });
  }

  /* Boş / otomatik alanları doldurur. overwriteManual=true ise elle girilenler de yenilenir (slug hariç, bkz. ipucu). */
  function autoSeoProduct(overwriteManual, silent){
    saveProductLangFromFields(prodLang);
    var filled = 0;
    var slugs = {};
    LANGS.forEach(function(l){ slugs[l] = seoSlugify(els['pName_'+l]); });
    LANGS.forEach(function(l){
      var name = (els['pName_'+l]||'').trim();
      if (!name) return;                       /* çevirisi olmayan dil için SEO üretme */
      var desc = (els['pDesc_'+l]||'').trim(), cat = seoCategoryName(l), brand = seoBrand(l);
      function put(f, value){
        var key = SEO_COL[f]+'_'+l, cur = (els['pSeo_'+f+'_'+l]||'').trim();
        if (!value) return;
        if (cur && seoManual[key] && !overwriteManual) return;     /* elle girilen korunur */
        if (f==='slug' && cur) return;                              /* slug yalnızca boşsa üretilir */
        if (cur===value) return;
        els['pSeo_'+f+'_'+l] = value; delete seoManual[key]; filled++;
      }
      put('seotitle', seoTrunc(name, 52)+' | '+brand);
      put('seodesc', seoTrunc(desc || (name + (cat ? ' — '+cat : '') + ' | ' + brand), 155));
      put('slug', slugs[l] || slugs.en || slugs.tr);
      put('imgalt', seoTrunc(name + (cat ? ' — '+cat : ''), 125));
      put('seokw', seoKeywords(name, cat, brand));
    });
    loadProductLangToFields(prodLang);
    if (!silent) toast(filled ? 'SEO alanları oluşturuldu ('+filled+'). Kontrol edip kaydedin.' : 'Doldurulacak SEO alanı yok (elle girilenler korunur).', filled ? 'success' : 'info');
    return filled;
  }

  /* ---- Otomatik çeviri (TR → EN/AR/DE/FR) ----
     Ek kurulum gerektirmez. Birincil: Google çeviri uç noktası (gtx),
     yedek: MyMemory. Daha kararlı/kurumsal çözüm için aşağıdaki
     translateText() içini Supabase Edge Function + DeepL ile değiştirebilirsiniz. */
  var translating = false;

  function splitForTranslate(text, max){
    var parts = [], cur = '';
    text.split(/(?<=[.!?\n])/).forEach(function(s){
      if ((cur + s).length > max && cur){ parts.push(cur); cur = ''; }
      while (s.length > max){ parts.push(s.slice(0, max)); s = s.slice(max); }
      cur += s;
    });
    if (cur) parts.push(cur);
    return parts;
  }
  function translateViaGoogle(text, target){
    var url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=tr&tl='+target+'&dt=t&q='+encodeURIComponent(text);
    return fetch(url).then(function(r){
      if (!r.ok) throw new Error('google '+r.status);
      return r.json();
    }).then(function(d){
      if (!d || !d[0]) throw new Error('google boş yanıt');
      return d[0].map(function(seg){ return seg && seg[0] ? seg[0] : ''; }).join('');
    });
  }
  function translateViaMyMemory(text, target){
    var chunks = splitForTranslate(text, 450);
    return chunks.reduce(function(chain, chunk){
      return chain.then(function(acc){
        var url = 'https://api.mymemory.translated.net/get?q='+encodeURIComponent(chunk)+'&langpair=tr|'+target;
        return fetch(url).then(function(r){ return r.json(); }).then(function(d){
          if (!d || !d.responseData || d.responseStatus!==200 && d.responseStatus!=='200') throw new Error('mymemory');
          return acc + d.responseData.translatedText;
        });
      });
    }, Promise.resolve(''));
  }
  function translateText(text, target){
    text = String(text||'').trim();
    if (!text) return Promise.resolve('');
    /* uzun metin adres sınırını aşmasın diye parça parça çevrilir; parça sonundaki boşluk/satır sonu korunur */
    return splitForTranslate(text, 1200).reduce(function(chain, part){
      return chain.then(function(acc){
        var tail = part.match(/\s*$/)[0], body = part.trim();
        if (!body) return acc + part;
        return translateViaGoogle(body, target).catch(function(){ return translateViaMyMemory(body, target); })
          .then(function(out){ return acc + String(out).trim() + (tail || ' '); });
      });
    }, Promise.resolve('')).then(function(out){ return out.trim(); });
  }

  function autoTranslateProduct(onlyLang){
    if (typeof onlyLang !== 'string') onlyLang = null;
    if (translating) return;
    saveProductLangFromFields(prodLang);
    var nameTr = (els['pName_tr']||'').trim();
    var descTr = (els['pDesc_tr']||'').trim();
    if (!nameTr && !descTr){ toast('Önce Türkçe ad / açıklama yazın.','error'); return; }
    var overwrite = !!(els.translateOverwrite && els.translateOverwrite.checked);
    var targets = onlyLang ? [onlyLang] : LANGS.filter(function(l){ return l!=='tr'; });
    var jobs = [];
    targets.forEach(function(l){
      if (nameTr && (overwrite || !(els['pName_'+l]||'').trim())) jobs.push({ key:'pName_'+l, lang:l, text:nameTr, max:120 });
      if (descTr && (overwrite || !(els['pDesc_'+l]||'').trim())) jobs.push({ key:'pDesc_'+l, lang:l, text:descTr, max:4900 });
    });
    if (!jobs.length){ toast('Çevrilecek boş alan yok (üzerine yazmayı işaretleyebilirsiniz).','info'); return; }

    translating = true;
    var btn = onlyLang ? els.translateThis : els.autoTranslate, oldLabel = btn ? btn.textContent : '';
    if (btn){ btn.disabled = true; btn.textContent = 'Çevriliyor…'; }

    var failed = 0;
    // Diller arası paralel, istekler tek tek (hız sınırına takılmamak için dil başına sıralı)
    var byLang = {};
    jobs.forEach(function(job){ (byLang[job.lang] = byLang[job.lang] || []).push(job); });
    Promise.all(Object.keys(byLang).map(function(l){
      return byLang[l].reduce(function(chain, job){
        return chain.then(function(){
          return translateText(job.text, job.lang).then(function(out){
            els[job.key] = out.slice(0, job.max);
          }).catch(function(){ failed++; });
        });
      }, Promise.resolve());
    })).then(function(){
      loadProductLangToFields(prodLang);
      if (failed===jobs.length) toast('Çeviri servisine ulaşılamadı. Daha sonra tekrar deneyin.','error');
      else if (failed) toast('Bazı alanlar çevrilemedi ('+failed+'/'+jobs.length+'). Tekrar deneyebilirsiniz.','error');
      else toast('Çeviri tamam. Dil sekmelerinden kontrol edip kaydedin.','success');
    }).then(function(){
      translating = false;
      if (btn){ btn.disabled = false; btn.textContent = oldLabel; }
    });
  }

  /* Çevrilecek (boş) ad/açıklama alanlarını döndürür: kaynak = Türkçe. */
  function missingTranslationJobs(get, nameTr, descTr){
    var jobs = [];
    LANGS.forEach(function(l){
      if (l==='tr') return;
      if (nameTr && !String(get('name',l)||'').trim()) jobs.push({ field:'name', lang:l, text:nameTr, max:120 });
      if (descTr && !String(get('desc',l)||'').trim()) jobs.push({ field:'desc', lang:l, text:descTr, max:4900 });
    });
    return jobs;
  }
  /* İşleri dil başına sıralı, diller arası paralel çalıştırır; set(job, çeviri) ile sonucu yazar. Hata sayısını döndürür. */
  function runTranslationJobs(jobs, set){
    var failed = 0, byLang = {};
    jobs.forEach(function(job){ (byLang[job.lang] = byLang[job.lang] || []).push(job); });
    return Promise.all(Object.keys(byLang).map(function(l){
      return byLang[l].reduce(function(chain, job){
        return chain.then(function(){
          return translateText(job.text, job.lang).then(function(out){
            out = String(out||'').trim().slice(0, job.max);
            if (out) set(job, out); else failed++;
          }).catch(function(){ failed++; });
        });
      }, Promise.resolve());
    })).then(function(){ return failed; });
  }
  /* Kayıt öncesi: formdaki boş dilleri Türkçeden doldurur. Çeviri başarısız olsa da kayıt engellenmez. */
  function ensureFormTranslations(){
    if (!els.autoTranslateSave || !els.autoTranslateSave.checked) return Promise.resolve();
    saveProductLangFromFields(prodLang);
    var jobs = missingTranslationJobs(function(f,l){ return els[(f==='name'?'pName_':'pDesc_')+l]; },
      (els['pName_tr']||'').trim(), (els['pDesc_tr']||'').trim());
    if (!jobs.length) return Promise.resolve();
    setBusy(true, 'Diller çevriliyor…');
    return runTranslationJobs(jobs, function(job, out){ els[(job.field==='name'?'pName_':'pDesc_')+job.lang] = out; })
      .then(function(failed){
        loadProductLangToFields(prodLang);
        if (failed) toast('Bazı çeviriler yapılamadı ('+failed+'/'+jobs.length+'); o diller Türkçe metinle yayınlanır. Ürünü sonra düzenleyip "çevir"e basabilirsiniz.','error');
      });
  }

  function autoTranslateCategory(){
    if (translating) return;
    saveCatLangFromFields(catLang);
    var nameTr = (els['catName_tr']||'').trim();
    if (!nameTr){ toast('Önce Türkçe kategori adını yazın.','error'); return; }
    var overwrite = !!(els.catTranslateOverwrite && els.catTranslateOverwrite.checked);
    var jobs = LANGS.filter(function(l){ return l!=='tr' && (overwrite || !(els['catName_'+l]||'').trim()); });
    if (!jobs.length){ toast('Çevrilecek boş alan yok (üzerine yazmayı işaretleyebilirsiniz).','info'); return; }
    translating = true;
    var btn = els.catAutoTranslate, oldLabel = btn ? btn.textContent : '';
    if (btn){ btn.disabled = true; btn.textContent = 'Çevriliyor…'; }
    var failed = 0;
    Promise.all(jobs.map(function(l){
      return translateText(nameTr, l).then(function(out){
        els['catName_'+l] = out.slice(0, 80);
      }).catch(function(){ failed++; });
    })).then(function(){
      loadCatLangToFields(catLang);
      if (failed===jobs.length) toast('Çeviri servisine ulaşılamadı. Daha sonra tekrar deneyin.','error');
      else if (failed) toast('Bazı diller çevrilemedi ('+failed+'/'+jobs.length+'). Tekrar deneyebilirsiniz.','error');
      else toast('Çeviri tamam. Dil sekmelerinden kontrol edip kaydedin.','success');
    }).then(function(){
      translating = false;
      if (btn){ btn.disabled = false; btn.textContent = oldLabel; }
    });
  }

  function clearProductForm(){
    if (byId('p-ai-status')) byId('p-ai-status').textContent = '';
    editingId = null; setGallery([], []);
    LANGS.forEach(function(l){ els['pName_'+l]=''; els['pDesc_'+l]=''; SEO_FIELDS.forEach(function(f){ els['pSeo_'+f+'_'+l]=''; }); });
    seoManual = {};
    if (byId('p-social-status')) byId('p-social-status').textContent = '';
    if (els.productForm) els.productForm.reset();
    if (els.productId) els.productId.value='';
    if (els.active) els.active.checked=true;
    syncPriceRequired();
    if (els.formTitle) els.formTitle.textContent='Yeni ürün';
    if (els.cancelEdit) els.cancelEdit.hidden=true;
    setLangTabsActive(els.productLangTabs, 'tr');
    prodLang='tr'; loadProductLangToFields('tr');
    setBusy(false);
    renderProductList();
  }
  function startEditProduct(p){
    editingId = p.id;
    var paths = productImagePaths(p);
    setGallery(paths.map(function(x){ return {path:x}; }), paths);
    if (els.productId) els.productId.value = p.id;
    LANGS.forEach(function(l){
      els['pName_'+l] = p['name_'+l] || (l==='tr' ? (p.name||'') : '');
      els['pDesc_'+l] = p['desc_'+l] || (l==='tr' ? (p.description||'') : '');
      SEO_FIELDS.forEach(function(f){ els['pSeo_'+f+'_'+l] = p[SEO_COL[f]+'_'+l] || ''; });
    });
    LANGS.forEach(function(l){ byId('p-sname-'+l).value=''; byId('p-stags-'+l).value=''; });
    byId('p-social-status').textContent = '';
    setSocial(p.social_media, true);
    var sm = p.seo_manual;
    if (typeof sm === 'string'){ try { sm = JSON.parse(sm); } catch(e){ sm = null; } }
    seoManual = (sm && typeof sm==='object' && !Array.isArray(sm)) ? JSON.parse(JSON.stringify(sm)) : {};
    if (els.showPrice) els.showPrice.checked = p.show_price!==false;
    if (els.price) els.price.value = (p.show_price===false && Number(p.price)===0) ? '' : (p.price==null?'':String(p.price));
    syncPriceRequired();
    if (els.stock) els.stock.value = p.stock==null?'':String(p.stock);
    if (els.categoryId) els.categoryId.value = p.category_id || '';
    if (els.active) els.active.checked = p.active!==false;
    if (els.formTitle) els.formTitle.textContent='Ürünü düzenle';
    if (els.cancelEdit) els.cancelEdit.hidden=false;
    setLangTabsActive(els.productLangTabs,'tr'); prodLang='tr'; loadProductLangToFields('tr');
    renderProductList();
    if (els.formTitle && els.formTitle.scrollIntoView) els.formTitle.scrollIntoView({behavior:'smooth',block:'center'});
    var first = byId('p-name-tr');
    if (first) first.focus({preventScroll:true});
  }
  /* ---------- Çoklu ürün fotoğrafı (galeri) ---------- */
  function productImagePaths(p){
    var list = p && p.images;
    if (typeof list === 'string'){ try { list = JSON.parse(list); } catch(e){ list = null; } }
    if (Array.isArray(list)){
      list = list.filter(function(x){ return typeof x==='string' && x.trim(); });
      if (list.length) return list;
    }
    return [p && p.image_url, p && p.image_url_2].filter(function(x){ return x && String(x).trim(); });
  }
  function revokeGalleryUrls(items){
    (items||[]).forEach(function(it){ if (it.url){ try { URL.revokeObjectURL(it.url); } catch(e){} } });
  }
  function setGallery(items, saved){
    revokeGalleryUrls(gallery);
    gallery = items || [];
    originalPaths = saved || [];
    if (els.images) els.images.value = '';
    renderGallery();
  }
  function renderGallery(){
    if (!els.galleryGrid) return;
    els.galleryGrid.textContent = '';
    gallery.forEach(function(it, i){
      var cell = document.createElement('div'); cell.className = 'gal-item'+(i===0?' is-cover':'');
      var th = document.createElement('div'); th.className = 'gal-thumb';
      var src = it.url || imgPublicUrl(it.path);
      if (src) th.style.backgroundImage = 'url("'+String(src).replace(/"/g,'%22')+'")';
      if (i===0){ var bd = document.createElement('span'); bd.className='gal-badge'; bd.textContent='Ana'; th.appendChild(bd); }
      if (it.file){ var nw = document.createElement('span'); nw.className='gal-new'; nw.textContent='Yeni'; th.appendChild(nw); }
      cell.appendChild(th);
      var act = document.createElement('div'); act.className = 'gal-actions';
      function mk(label, aria, cls, disabled, fn){
        var b = document.createElement('button'); b.type='button'; b.textContent=label;
        b.setAttribute('aria-label', aria); if (cls) b.className = cls; b.disabled = !!disabled;
        b.addEventListener('click', fn); act.appendChild(b);
      }
      mk('◀','Sola taşı','',i===0,function(){ moveGallery(i,-1); });
      mk('▶','Sağa taşı','',i===gallery.length-1,function(){ moveGallery(i,1); });
      mk('✕','Fotoğrafı kaldır','gal-del',false,function(){ removeGalleryItem(i); });
      cell.appendChild(act);
      els.galleryGrid.appendChild(cell);
    });
  }
  function moveGallery(i, d){
    var j = i + d; if (j<0 || j>=gallery.length) return;
    var t = gallery[i]; gallery[i] = gallery[j]; gallery[j] = t;
    renderGallery();
  }
  function removeGalleryItem(i){
    var it = gallery.splice(i,1)[0];
    if (it) revokeGalleryUrls([it]);
    renderGallery();
  }
  function onGalleryFilesChange(ev){
    var input = (ev && ev.target) || els.images;
    var files = input && input.files ? Array.prototype.slice.call(input.files) : [];
    if (!files.length) return;
    var room = MAX_IMAGES - gallery.length;
    if (room <= 0){ showAlert(els.globalAlert,'En fazla '+MAX_IMAGES+' fotoğraf ekleyebilirsiniz.','error'); input.value=''; return; }
    var skipped = Math.max(0, files.length - room);
    files = files.slice(0, room);
    showAlert(els.globalAlert, files.length>1 ? 'Fotoğraflar hazırlanıyor…' : 'Fotoğraf hazırlanıyor…', 'info');
    var errors = [];
    files.reduce(function(chain, f){
      return chain.then(function(){
        return prepareImage(f, 600*1024, 1200).catch(function(){ return f; }).then(function(nf){
          var problem = validateFile(nf, MAX_FILE_BYTES);
          if (problem){ errors.push((f.name||'Fotoğraf')+': '+problem); return; }
          gallery.push({ file: nf, url: URL.createObjectURL(nf) });
        });
      });
    }, Promise.resolve()).then(function(){
      input.value = '';
      renderGallery();
      var msg = errors.slice();
      if (skipped) msg.push('En fazla '+MAX_IMAGES+' fotoğraf eklenebilir; '+skipped+' dosya atlandı.');
      showAlert(els.globalAlert, msg.join(' '), msg.length ? 'error' : '');
    });
  }
  /* ---- Resimden otomatik ad / açıklama / SEO (Supabase Edge Function: urun-analiz) ---- */
  function aiImageData(item){
    var get = item.file ? Promise.resolve(item.file) : fetch(imgPublicUrl(item.path)).then(function(r){
      if (!r.ok) throw new Error('Fotoğraf indirilemedi.'); return r.blob(); });
    return get.then(function(blob){
      return new Promise(function(ok, fail){
        var r = new FileReader();
        r.onload = function(){ ok({ image: String(r.result).split(',')[1], media_type: blob.type || 'image/jpeg' }); };
        r.onerror = function(){ fail(new Error('Fotoğraf okunamadı.')); };
        r.readAsDataURL(blob);
      });
    });
  }
  function aiFill(){
    var btn = byId('p-ai'), status = byId('p-ai-status');
    if (!gallery.length){ toast('Önce bir ürün fotoğrafı ekleyin.','error'); return; }
    saveProductLangFromFields(prodLang);
    var filled = function(k){ return !!String(els[k]||'').trim(); };
    var full = LANGS.some(function(l){ return filled('pName_'+l) || filled('pDesc_'+l) || SEO_FIELDS.some(function(f){ return f!=='slug' && filled('pSeo_'+f+'_'+l); }); });
    var overwrite = full && window.confirm('Bazı alanlar dolu.\n\nTamam: yeni metinlerle değiştir\nİptal: dolu alanları koru, yalnızca boşları doldur\n\n(Mevcut sayfa adresleri her durumda korunur.)');
    var target = gallery[0], forId = editingId;
    var label = btn.textContent;
    btn.disabled = true; btn.textContent = '⏳ Çevriliyor…'; btn.setAttribute('aria-busy','true');
    status.style.color = ''; status.textContent = 'Çevriliyor… (ilk seferde dil paketi inebilir)';
    var sellerNotes = [els.pName_tr, els.pDesc_tr].filter(Boolean).join('\n').slice(0,1500);
    var otherNames = (products||[]).filter(function(p){ return p.id!==forId; }).map(function(p){ return p.name_tr||p.name||''; }).filter(Boolean).slice(0,200);
    var fail = function(msg){ status.style.color = '#b3261e'; status.textContent = 'Olmadı: ' + msg; toast('İçerik oluşturulamadı.','error'); };
    saveProductLangFromFields(prodLang);
    freeContent(els.pName_tr, els.pDesc_tr, forId).then(function(data){
      /* Bu arada başka ürüne geçildiyse sonucu yazma */
      if (gallery[0] !== target || editingId !== forId){ status.textContent = 'Form değiştiği için sonuç uygulanmadı.'; return; }
      if (!data || !LANGS.every(function(l){ return data[l] && data[l].name; })) throw new Error('Servis eksik yanıt verdi. Tekrar deneyin.');
      saveProductLangFromFields(prodLang);
      var put = function(k, v){ if (!v || (!overwrite && filled(k))) return false; els[k] = v; return true; };
      LANGS.forEach(function(l){
        var d = data[l];
        put('pName_'+l, String(d.name).slice(0,120));
        put('pDesc_'+l, String(d.desc).slice(0,4900));
        SEO_FIELDS.forEach(function(f){
          var v = f==='slug' ? seoSlugify(d.name) : String(d[f]||'');
          if (f === 'slug' && filled('pSeo_slug_'+l)) return; /* yayındaki adres değişmesin */
          if (!put('pSeo_'+f+'_'+l, v)) return;
          if (f !== 'slug') seoManual[SEO_COL[f]+'_'+l] = true; /* kayıtta şablon metinle ezilmesin */
        });
      });
      setSocial(data.social, overwrite);
      loadProductLangToFields(prodLang);
      if (els.categoryId && !els.categoryId.value && data.category_id) els.categoryId.value = data.category_id;
      status.style.color = '#1e6b34'; status.textContent = 'Başarılı. Alanları kontrol edip düzenleyin, sonra Kaydet’e basın.';
      var short = collectSocial().bad;
      if (short.length){ status.style.color = '#b3261e'; status.textContent = 'Sosyal medya bölümünde eksik var: '+short.join(', ')+'. Kaydetmeden önce tamamlayın.'; }
      toast(overwrite || !full ? 'Ad, açıklama ve SEO 5 dilde dolduruldu.' : 'Boş alanlar dolduruldu, mevcut metinler korundu.','success');
    }).catch(function(e){
      fail(errText(e));
    }).then(function(){ btn.disabled = false; btn.textContent = label; btn.removeAttribute('aria-busy'); });
  }
  function uploadImage(file){
    var ext = ALLOWED[String(file.type).toLowerCase()];
    var path = 'products/'+randomId()+'.'+ext;
    return sb.storage.from(IMG_BUCKET).upload(path, file, {cacheControl:'3600',upsert:false,contentType:file.type})
      .then(function(res){ if (res.error) throw res.error; return path; });
  }
  function collectProductForm(){
    saveProductLangFromFields(prodLang);
    var nameTr = (els['pName_tr']||'').trim();
    if (!nameTr) return { error:'Ürün adı (Türkçe) zorunludur.' };
    if (nameTr.length>120) return { error:'Ürün adı en fazla 120 karakter olabilir.' };
    var showPrice = !hasShowPriceCol || !els.showPrice || els.showPrice.checked;
    var priceRaw = els.price ? String(els.price.value).trim() : '';
    var price = (!showPrice && priceRaw==='') ? 0 : parsePrice(priceRaw);
    if (!isFinite(price)||price<0) return { error:'Geçerli bir fiyat girin (örn. 49.99).' };
    var stockRaw = els.stock?String(els.stock.value).trim():'';
    var stock = stockRaw===''?null:Number(stockRaw);
    if (stock!==null && (!isFinite(stock)||stock<0||Math.floor(stock)!==stock)) return { error:'Stok sıfır veya pozitif tam sayı olmalıdır.' };
    var payload = {
      name: nameTr, price: Math.round(price*100)/ 100, stock: stock,
      category_id: (els.categoryId?els.categoryId.value:'') || null,
      description: (els['pDesc_tr']||'').trim() || null,
      active: !!(els.active && els.active.checked)
    };
    if (hasShowPriceCol) payload.show_price = showPrice;
    payload.name_tr = nameTr;
    payload.name_en = (els['pName_en']||'').trim() || null;
    payload.name_ar = (els['pName_ar']||'').trim() || null;
    payload.name_de = (els['pName_de']||'').trim() || null;
    payload.name_fr = (els['pName_fr']||'').trim() || null;
    payload.desc_tr = (els['pDesc_tr']||'').trim() || null;
    payload.desc_en = (els['pDesc_en']||'').trim() || null;
    payload.desc_ar = (els['pDesc_ar']||'').trim() || null;
    payload.desc_de = (els['pDesc_de']||'').trim() || null;
    payload.desc_fr = (els['pDesc_fr']||'').trim() || null;
    if (hasSeoCols){
      autoSeoProduct(false, true);              /* boş SEO alanlarını kayıt anında doldur (elle girilenler korunur) */
      LANGS.forEach(function(l){
        SEO_FIELDS.forEach(function(f){
          var v = String(els['pSeo_'+f+'_'+l]||'').trim();
          if (f==='slug') v = seoSlugify(v);    /* elle yazılsa bile güvenli URL biçimine getir */
          payload[SEO_COL[f]+'_'+l] = v || null;
        });
      });
      var cleanManual = {};
      Object.keys(seoManual).forEach(function(k){ if (seoManual[k] && payload[k]) cleanManual[k] = true; });
      payload.seo_manual = cleanManual;
    }
    var social = collectSocial();
    if (hasSocialCol){
      if (social.bad.length) return { error:'Sosyal medyada her dil için ad ve tam 5 farklı hashtag gerekli: '+social.bad.join(', ') };
      var same = sameTagLangs(social.value);
      if (same.length) return { error:'Bu 5 hashtag başka bir üründe aynen kullanılmış ('+same.join(', ')+'). En az birini değiştirin.' };
      payload.social_media = social.value;
    } else if (Object.keys(social.value).length){
      return { error:'Sosyal medya içeriği kaydedilemiyor. 009_social_media.sql çalıştırıldıktan sonra sayfayı yenileyin (yazdıklarınızı önce kopyalayın).' };
    }
    var catId = payload.category_id;
    if (catId){ for (var i=0;i<categories.length;i++){ if (categories[i].id===catId){ payload.category = categories[i].name_tr || null; break; } } }
    else payload.category = null;
    return { value: payload };
  }
  var savingStarted = false;
  function saveProduct(e){
    if (e) e.preventDefault();
    if (busy || savingStarted) return;
    savingStarted = true;
    var trName = (els['pName_tr']||'').trim();
    saveProductLangFromFields(prodLang);
    trName = (els['pName_tr']||'').trim();
    var pre = trName ? ensureFormTranslations() : Promise.resolve();
    pre.catch(function(){}).then(function(){ setBusy(false); savingStarted = false; saveProductNow(); });
  }
  function saveProductNow(){
    if (busy) return;
    showAlert(els.globalAlert,'');
    var collected = collectProductForm();
    if (collected.error){ showAlert(els.globalAlert,collected.error,'error'); toast(collected.error,'error'); return; }
    var payload = collected.value;
    if (!hasImagesCol && gallery.length > 2){
      var m = 'Veritabanında "images" sütunu olmadığı için en fazla 2 fotoğraf kaydedilebilir. supabase/migrations/000a_urun_gorselleri.sql dosyasını Supabase SQL Editor\'de çalıştırın.';
      showAlert(els.globalAlert, m, 'error'); toast(m,'error'); return;
    }
    var pendingCount = gallery.filter(function(g){ return g.file; }).length;
    setBusy(true, pendingCount ? (pendingCount>1 ? 'Fotoğraflar yükleniyor…' : 'Fotoğraf yükleniyor…') : 'Kaydediliyor…');
    var uploadedNow = [], dbSaved = false;
    var finalPaths = [];
    var uploadStep = gallery.reduce(function(chain, g){
      return chain.then(function(){
        if (!g.file){ finalPaths.push(g.path); return; }
        return uploadImage(g.file).then(function(path){ uploadedNow.push(path); finalPaths.push(path); });
      });
    }, Promise.resolve());
    uploadStep.then(function(){
      payload.image_url = finalPaths[0] || null;
      if (hasImg2Col) payload.image_url_2 = finalPaths[1] || null;
      if (hasImagesCol) payload.images = finalPaths;
      var isEdit = !!editingId;
      var q = isEdit
        ? sb.from('products').update(payload).eq('id',editingId).select('id')
        : sb.from('products').insert(payload).select('id');
      return q.then(function(r){ expectOneRow(r, !isEdit); dbSaved = true; return { error:null }; });
    }).then(function(res){
      if (!res) return;
      if (res.error) throw res.error;
      /* Kullanıcının kaldırdığı eski dosyaları depodan sil */
      if (editingId) originalPaths.forEach(function(op){ if (finalPaths.indexOf(op) === -1) removeStoredImage(op); });
      var wasEdit = !!editingId;
      toast(wasEdit?'Ürün güncellendi.':'Ürün eklendi.','success');
      showAlert(els.globalAlert, wasEdit?'Ürün başarıyla güncellendi.':'Yeni ürün başarıyla eklendi.','success');
      clearProductForm();
      return loadProducts();
    }).catch(function(err){
      /* Kayıt başarısızsa bu denemede yüklenen yetim dosyaları temizle */
      if (!dbSaved) uploadedNow.forEach(function(p){ removeStoredImage(p); });
      var msg = errText(err);
      if (/row-level security|permission denied|not authorized|new row violates/i.test(msg))
        msg = 'Bu işlem için yetkiniz yok. Hesabınızın yönetici olarak tanımlı olduğundan ve RLS politikalarının kurulu olduğundan emin olun. ('+msg+')';
      showAlert(els.globalAlert,'Kaydedilemedi: '+msg,'error');
      toast('Kaydedilemedi.','error');
      if (window.console&&console.error) console.error('[admin] kaydet:',err);
    }).then(function(){ setBusy(false); });
  }
  /* Dosyayı yalnızca hiçbir ürün (ör. kopyası) kullanmıyorsa depodan siler. */
  function removeStoredImage(path){
    if (!path || /^https?:\/\//i.test(path)) return Promise.resolve();
    var key = path.replace(/^\/+/,'');
    function uyar(){ toast('Resim depodan silinemedi (005_resim_silme.sql çalıştırın).','error'); }
    return sb.from('products').select('*').then(function(r){
      if (r.error) throw r.error;
      var used = (r.data||[]).some(function(p){
        return productImagePaths(p).concat([p.image_url, p.image_url_2]).indexOf(path) > -1;
      });
      if (used) return;
      return sb.storage.from(IMG_BUCKET).remove([key]).then(function(x){
        if (x.error || !(x.data||[]).length) uyar();
      });
    }).catch(uyar);
  }
  function toggleProductActive(p){
    var next = p.active===false;
    sb.from('products').update({active:next}).eq('id',p.id).then(function(res){
      if (res.error) throw res.error;
      p.active = next;
      toast(next?'Ürün yayına alındı.':'Ürün yayından kaldırıldı.','success');
      renderProductList();
    }).catch(function(err){ showAlert(els.globalAlert,'Durum değiştirilemedi: '+errText(err),'error'); });
  }
  function deleteProduct(p){
    if (!window.confirm('"'+(getProdName(p,'tr')||'Ürün')+'" kalıcı olarak silinecek.\n\nBu işlem geri alınamaz. Devam edilsin mi?')) return;
    showAlert(els.globalAlert,'');
    sb.from('products').delete().eq('id',p.id).then(function(res){
      if (res.error) throw res.error;
      productImagePaths(p).forEach(function(x){ removeStoredImage(x); });
      if (editingId===p.id) clearProductForm();
      toast('Ürün silindi.','success');
      return loadProducts();
    }).catch(function(err){ showAlert(els.globalAlert,'Ürün silinemedi: '+errText(err),'error'); });
  }
  function duplicateProduct(p){
    var copy = {};
    ['name_tr','name_en','name_ar','name_de','name_fr','desc_tr','desc_en','desc_ar','desc_de','desc_fr','price','category','category_id','stock'].concat(hasShowPriceCol?['show_price']:[]).forEach(function(k){
      if (p[k]!==undefined) copy[k]=p[k];
    });
    copy.name_tr = (p.name_tr||p.name||'Kopya') + ' (kopya)';
    copy.name = copy.name_tr;
    copy.active = false;
    copy.image_url = p.image_url || null;
    if (hasImg2Col) copy.image_url_2 = p.image_url_2 || null;
    if (hasImagesCol) copy.images = productImagePaths(p);
    sb.from('products').insert(copy).select('id').then(function(res){
      expectOneRow(res, true);
      toast('Ürün kopyalandı (pasif). Düzenleyip yayına alın.','success');
      return loadProducts();
    }).catch(function(err){ showAlert(els.globalAlert,'Kopyalanamadı: '+errText(err),'error'); });
  }

  function populateProductCategorySelect(){
    if (!els.categoryId) return;
    var prev = els.categoryId.value;
    els.categoryId.textContent='';
    var def = document.createElement('option'); def.value=''; def.textContent='— Kategori seçin —'; els.categoryId.appendChild(def);
    var roots = categories.filter(function(c){ return !c.parent_id; });
    roots.sort(bySort).forEach(function(c){
      var opt = document.createElement('option'); opt.value=c.id; opt.textContent=c.name_tr||'(İsimsiz)';
      els.categoryId.appendChild(opt);
      categories.filter(function(ch){ return ch.parent_id===c.id; }).sort(bySort).forEach(function(ch){
        var o2 = document.createElement('option'); o2.value=ch.id; o2.textContent='— '+(ch.name_tr||'(İsimsiz)');
        els.categoryId.appendChild(o2);
      });
    });
    els.categoryId.value = prev;
  }
  function bySort(a,b){ return (a.sort_order||0)-(b.sort_order||0); }


  /* ===================== EXCEL'E AKTAR ===================== */
  var XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  var exporting = false;
  function loadXlsxLib(){
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function(resolve, reject){
      var s = document.createElement('script');
      s.src = XLSX_URL; s.async = true; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer';
      s.onload = function(){ window.XLSX ? resolve(window.XLSX) : reject(new Error('XLSX yok')); };
      s.onerror = function(){ reject(new Error('Excel kitaplığı yüklenemedi')); };
      document.head.appendChild(s);
    });
  }
  function exportRows(){
    return products.map(function(p){
      var stock = (p.stock===null || p.stock===undefined || p.stock==='') ? '' : Number(p.stock);
      var price = Number(p.price);
      return {
        'Ürün ID': String(p.id==null?'':p.id),
        'Resim Link': imgPublicUrl(p.image_url),
        'Resim 2 Link': imgPublicUrl(productImagePaths(p)[1]),
        'Diğer Resim Linkleri': productImagePaths(p).slice(2).map(imgPublicUrl).join(' | '),
        'Ürün Kodu': 'SD-' + String(p.id).padStart(4,'0'),
        'Ürün İsmi': getProdName(p,'tr'),
        'SEO Başlığı': p.seo_title_tr || '',
        'SEO Açıklaması': p.seo_description_tr || '',
        'SEO Anahtar Kelimeler': p.seo_keywords_tr || seoKeywords(getProdName(p,'tr'), categoryNameForProduct(p), 'Şark Dokusu'),
        'Açıklama': p.desc_tr || p.description || '',
        'Kategori İsmi': categoryNameForProduct(p),
        'Adet': isFinite(stock) ? stock : '',
        'Fiyat ($)': isFinite(price) ? price : ''
      };
    });
  }
  var EXPORT_COLS = ['Ürün ID','Resim Link','Ürün Kodu','Ürün İsmi','Açıklama','Kategori İsmi','Adet','Fiyat ($)','SEO Başlığı','SEO Açıklaması','SEO Anahtar Kelimeler'];
  function exportFileName(ext){
    var d = new Date(), pad = function(n){ return (n<10?'0':'')+n; };
    return 'urunler-'+d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'.'+ext;
  }
  function downloadBlob(blob, name){
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  /* Kitaplık yüklenemezse: Excel'in doğrudan açabildiği CSV (UTF-8 BOM, ; ayırıcı). */
  function exportCsvFallback(rows){
    function cell(v){
      var s = String(v==null?'':v);
      if (typeof v==='number') s = s.replace('.',','); /* Türkçe Excel ondalık virgül bekler */
      else if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* formül enjeksiyonunu engelle */
      return '"' + s.replace(/"/g,'""') + '"';
    }
    var lines = [EXPORT_COLS.map(cell).join(';')];
    rows.forEach(function(r){ lines.push(EXPORT_COLS.map(function(c){ return cell(r[c]); }).join(';')); });
    downloadBlob(new Blob(['\ufeff'+lines.join('\r\n')], {type:'text/csv;charset=utf-8'}), exportFileName('csv'));
  }
  function exportProductsExcel(){
    if (exporting || !sb) return;
    exporting = true;
    var btn = byId('export-xlsx-btn'), lbl = byId('export-xlsx-label');
    if (btn) btn.disabled = true;
    if (lbl) lbl.textContent = 'Hazırlanıyor…';
    showAlert(els.globalAlert,'');
    /* Güncel veri + kategori adları için ikisini de yeniden oku */
    Promise.all([loadCategories(), loadProducts()]).then(function(){
      if (!products.length){ toast('Aktarılacak ürün yok.','error'); return; }
      var rows = exportRows();
      return loadXlsxLib().then(function(XLSX){
        var ws = XLSX.utils.json_to_sheet(rows, { header: EXPORT_COLS });
        ws['!cols'] = [{wch:38},{wch:60},{wch:34},{wch:60},{wch:22},{wch:8},{wch:12}];
        var range = XLSX.utils.decode_range(ws['!ref']);
        ws['!autofilter'] = { ref: ws['!ref'] };
        for (var r = 1; r <= range.e.r; r++){
          var link = ws[XLSX.utils.encode_cell({r:r,c:1})];
          if (link && link.v) link.l = { Target: String(link.v), Tooltip: 'Resmi aç' };
          var pr = ws[XLSX.utils.encode_cell({r:r,c:7})];
          if (pr && typeof pr.v==='number') pr.z = '0.00';
        }
        var wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Ürünler');
        XLSX.writeFile(wb, exportFileName('xlsx'));
        toast(rows.length+' ürün Excel dosyasına aktarıldı.','success');
      }, function(){
        exportCsvFallback(rows);
        toast('Excel kitaplığı yüklenemedi; ürünler CSV olarak indirildi (Excel ile açılır).','success');
      });
    }).catch(function(err){
      showAlert(els.globalAlert,'Excel dosyası oluşturulamadı: '+errText(err),'error');
    }).then(function(){
      exporting = false;
      if (btn) btn.disabled = false;
      if (lbl) lbl.textContent = "Excel'e aktar";
    });
  }

  /* ===================== KATEGORİLER ===================== */
  function loadCategories(){
    if (els.catListState){ els.catListState.hidden=false; els.catListState.textContent='Kategoriler yükleniyor…'; }
    return sb.from('categories').select('id,name_tr,name_en,name_ar,name_de,name_fr,parent_id,sort_order,active,created_at')
      .order('sort_order',{ascending:true}).then(function(res){
        if (res.error) throw res.error;
        categories = Array.isArray(res.data) ? res.data : [];
        renderCategoryList();
        populateCategoryParentSelect();
        populateProductCategorySelect();
      }).catch(function(err){
        categories=[]; renderCategoryList(); populateCategoryParentSelect();
        showAlert(els.globalAlert,'Kategoriler yüklenemedi: '+errText(err),'error');
      });
  }
  function renderCategoryList(){
    if (!els.catListEl) return;
    els.catListEl.textContent='';
    if (els.categoryCount) els.categoryCount.textContent = categories.length+' kategori';
    if (categories.length===0){
      if (els.catListState){ els.catListState.hidden=false; var s=document.createElement('strong'); s.textContent='Henüz kategori yok'; els.catListState.textContent=''; els.catListState.appendChild(s); els.catListState.appendChild(document.createTextNode(' Soldaki formdan ekleyin.')); }
      return;
    }
    if (els.catListState) els.catListState.hidden=true;
    var roots = categories.filter(function(c){ return !c.parent_id; }).sort(bySort);
    var frag = document.createDocumentFragment();
    roots.forEach(function(c){
      frag.appendChild(buildCatRow(c,0));
      categories.filter(function(ch){ return ch.parent_id===c.id; }).sort(bySort).forEach(function(ch){ frag.appendChild(buildCatRow(ch,1)); });
    });
    els.catListEl.appendChild(frag);
  }
  function buildCatRow(c, depth){
    var li=document.createElement('li');
    li.className='admin-item'+(c.active===false?' is-inactive':'')+(catEditingId===c.id?' is-editing':'');
    li.dataset.id=c.id;
    var body=document.createElement('div'); body.className='admin-item-body'; body.style.paddingLeft=(depth*18)+'px';
    var title=document.createElement('div'); title.className='admin-item-title';
    title.textContent = (c.name_tr||'(İsimsiz)') + (depth>0?' ↳':'');
    var meta=document.createElement('div'); meta.className='admin-item-meta';
    var tag=document.createElement('span'); tag.className='status-tag '+(c.active===false?'off':'on');
    tag.textContent = c.active===false?'Pasif':'Aktif'; meta.appendChild(tag);
    body.appendChild(title); body.appendChild(meta);
    var actions=document.createElement('div'); actions.className='admin-item-actions';
    actions.appendChild(actionBtn('Düzenle','edit', function(){ startEditCategory(c); }));
    actions.appendChild(actionBtn('Sil','trash', function(){ deleteCategory(c); }, true));
    li.appendChild(body); li.appendChild(actions);
    return li;
  }
  function populateCategoryParentSelect(){
    if (!els.catParent) return;
    var prev = els.catParent.value;
    els.catParent.textContent='';
    var def=document.createElement('option'); def.value=''; def.textContent='— Üst kategori yok (ana kategori) —'; els.catParent.appendChild(def);
    categories.filter(function(c){ return !c.parent_id; }).sort(bySort).forEach(function(c){
      var o=document.createElement('option'); o.value=c.id; o.textContent=c.name_tr||'(İsimsiz)'; els.catParent.appendChild(o);
    });
    els.catParent.value = prev;
  }
  function bindCategoryLangTabs(){
    bindLangTabs(els.catLangTabs, function(lang){
      saveCatLangFromFields(catLang); catLang=lang; loadCatLangToFields(lang);
    });
  }
  /* HTML her dil için ayrı alan kullanır: #cat-name-tr … */
  function saveCatLangFromFields(lang){
    LANGS.forEach(function(l){
      var el = byId('cat-name-'+l);
      if (el) els['catName_'+l] = el.value;
    });
  }
  function loadCatLangToFields(lang){
    LANGS.forEach(function(l){
      var el = byId('cat-name-'+l);
      if (el) el.value = els['catName_'+l] || '';
      var block = byId('cf-name-'+l);
      if (block) block.hidden = (l!==lang);
    });
  }
  function clearCategoryForm(){
    catEditingId=null; catLang='tr';
    LANGS.forEach(function(l){ els['catName_'+l]=''; });
    if (els.categoryForm) els.categoryForm.reset();
    if (els.catId) els.catId.value='';
    if (els.catActive) els.catActive.checked=true;
    if (els.catSort) els.catSort.value='0';
    if (els.catFormTitle) els.catFormTitle.textContent='Yeni kategori';
    if (els.catCancelEdit) els.catCancelEdit.hidden=true;
    setLangTabsActive(els.catLangTabs,'tr'); loadCatLangToFields('tr');
    renderCategoryList();
  }
  function startEditCategory(c){
    catEditingId=c.id;
    LANGS.forEach(function(l){ els['catName_'+l] = c['name_'+l] || (l==='tr'?(c.name_tr||''):''); });
    if (els.catId) els.catId.value=c.id;
    if (els.catParent) els.catParent.value=c.parent_id||'';
    if (els.catSort) els.catSort.value=String(c.sort_order||0);
    if (els.catActive) els.catActive.checked=c.active!==false;
    if (els.catFormTitle) els.catFormTitle.textContent='Kategoriyi düzenle';
    if (els.catCancelEdit) els.catCancelEdit.hidden=false;
    setLangTabsActive(els.catLangTabs,'tr'); catLang='tr'; loadCatLangToFields('tr');
    renderCategoryList();
    if (els.catFormTitle && els.catFormTitle.scrollIntoView) els.catFormTitle.scrollIntoView({behavior:'smooth',block:'center'});
    var firstCat = byId('cat-name-tr');
    if (firstCat) firstCat.focus({preventScroll:true});
  }
  function saveCategory(e){
    if (e) e.preventDefault();
    saveCatLangFromFields(catLang);
    var nameTr=(els['catName_tr']||'').trim();
    if (!nameTr){ showAlert(els.globalAlert,'Kategori adı (Türkçe) zorunludur.','error'); return; }
    var payload = {
      name_tr: nameTr,
      name_en: (els['catName_en']||'').trim()||null,
      name_ar: (els['catName_ar']||'').trim()||null,
      name_de: (els['catName_de']||'').trim()||null,
      name_fr: (els['catName_fr']||'').trim()||null,
      parent_id: (els.catParent?els.catParent.value:'')||null,
      sort_order: Number(els.catSort?els.catSort.value:0)||0,
      active: !!(els.catActive && els.catActive.checked)
    };
    var btn = els.catSaveBtn; if (btn){ btn.disabled=true; if(els.catSaveLabel) els.catSaveLabel.textContent='Kaydediliyor…'; }
    var catIsEdit = !!catEditingId;
    var step = catIsEdit
      ? sb.from('categories').update(payload).eq('id',catEditingId).select('id')
      : sb.from('categories').insert(payload).select('id');
    step.then(function(res){
      expectOneRow(res, !catIsEdit);
      toast(catEditingId?'Kategori güncellendi.':'Kategori eklendi.','success');
      clearCategoryForm();
      return loadCategories();
    }).catch(function(err){
      showAlert(els.globalAlert,'Kategori kaydedilemedi: '+errText(err),'error');
    }).then(function(){ if(btn){ btn.disabled=false; if(els.catSaveLabel) els.catSaveLabel.textContent='Kategoriyi kaydet'; } });
  }
  function deleteCategory(c){
    var children = categories.filter(function(ch){ return ch.parent_id===c.id; });
    var msg = '"'+(c.name_tr||'Kategori')+'" silinecek.';
    if (children.length) msg += '\n\nBu kategoriye bağlı alt kategoriler var; onların üst kategorisi boşaltılacaktır.';
    msg += '\n\nDevam edilsin mi?';
    if (!window.confirm(msg)) return;
    sb.from('categories').delete().eq('id',c.id).then(function(res){
      if (res.error) throw res.error;
      toast('Kategori silindi.','success');
      if (catEditingId===c.id) clearCategoryForm();
      return loadCategories();
    }).catch(function(err){ showAlert(els.globalAlert,'Kategori silinemedi: '+errText(err),'error'); });
  }

  /* ===================== AYARLAR / BANNER / HAKKIMIZDA ===================== */
  /* Tek satır beklenir ama satır henüz oluşmamış olabilir: .single() boş sonuçta
     406 (PGRST116) döndürür. Boş sonucu "ayar yok" kabul edip formları varsayılan
     değerlerle açarız; gerçek hatalar yine bildirilir. */
  function loadSettings(){
    return sb.from('site_settings').select('*').eq('id',1)
      .order('id',{ascending:true}).limit(1)
      .then(function(res){
      if (res.error) throw res.error;
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      settings = row || {};
      renderSettingsForm();
      renderBannerForm();
      renderAboutForm();
      renderHeroBackgroundForm();
      renderShippingForm();
      renderSeoForm();
      applySettingsToSidebar();
    }).catch(function(err){
      showAlert(els.globalAlert,'Site ayarları yüklenemedi: '+errText(err),'error');
    });
  }
  function jget(obj, lang, fallback){
    if (!obj) return fallback||'';
    if (typeof obj==='string') return obj;
    return obj[lang] || obj.tr || fallback || '';
  }
  function applySettingsToSidebar(){
    if (settings.store_name){
      document.querySelectorAll('[data-store-name]').forEach(function(n){ n.textContent = settings.store_name; });
    }
    if (settings.logo_url){
      var u = assetPublicUrl(settings.logo_url);
      if (els.sidebarLogo) els.sidebarLogo.src = u;
    }
  }
  function renderSettingsForm(){
    if (!els.sStoreName) return;
    var nm = settings.store_name_i18n;
    try { if (typeof nm==='string') nm = JSON.parse(nm); } catch(e){ nm = null; }
    nm = nm && typeof nm==='object' ? nm : {};
    LANGS.forEach(function(l){
      var el = els['sStoreName_'+l]; if (!el) return;
      el.value = nm[l] || (l==='tr' ? (settings.store_name||'') : '');
    });
    if (els.sLogoW) els.sLogoW.value = settings.logo_width || '';
    if (els.sLogoH) els.sLogoH.value = settings.logo_height || '';
    els.sWhatsapp.value = settings.whatsapp || '';
    els.sPhone.value = settings.phone || '';
    els.sEmail.value = settings.email || '';
    els.sAddress.value = settings.address || '';
    els.sInstagram.value = settings.instagram || '';
    els.sFacebook.value = settings.facebook || '';
    els.sYoutube.value = settings.youtube || '';
    logoPendingFile = null;
    updateLogoPreview(settings.logo_url || '');
    if (els.sLogoRemove) els.sLogoRemove.hidden = !settings.logo_url;
  }
  function updateLogoPreview(pathOrUrl){
    if (!els.logoPreview) return;
    var src = pathOrUrl ? (/^blob:/i.test(pathOrUrl)||/^https?:/i.test(pathOrUrl)?pathOrUrl:assetPublicUrl(pathOrUrl)) : '';
    els.logoPreview.style.backgroundImage = src ? 'url("'+src.replace(/"/g,'%22')+'")' : '';
    els.logoPreview.textContent = src ? '' : 'Logo yok';
  }
  function onLogoFileChange(){
    var file = els.sLogo && els.sLogo.files ? els.sLogo.files[0] : null;
    if (!file){ logoPendingFile=null; return; }
    var problem = validateFile(file, MAX_ASSET_BYTES);
    if (problem){ showAlert(els.globalAlert,problem,'error'); els.sLogo.value=''; logoPendingFile=null; updateLogoPreview(settings&&settings.logo_url||''); return; }
    showAlert(els.globalAlert,'');
    logoPendingFile = file;
    updateLogoPreview(URL.createObjectURL(file));
  }
  function uploadAsset(file, prefix){
    var ext = ALLOWED[String(file.type).toLowerCase()];
    var path = prefix+'/'+randomId()+'.'+ext;
    return sb.storage.from(ASSETS_BUCKET).upload(path, file, {cacheControl:'3600',upsert:false,contentType:file.type})
      .then(function(res){ if (res.error) throw res.error; return path; });
  }
  function numOrNull(el, min, max){
    if (!el) return null;
    var n = parseInt(el.value, 10);
    if (!isFinite(n)) return null;
    return Math.max(min, Math.min(max, n));
  }
  function saveSettings(e){
    if (e) e.preventDefault();
    var storeNames = {};
    LANGS.forEach(function(l){ var el=els['sStoreName_'+l]; var v=el?(el.value||'').trim():''; if (v) storeNames[l]=v; });
    var payload = {
      store_name: storeNames.tr || storeNames.en || null,
      store_name_i18n: storeNames,
      logo_width: numOrNull(els.sLogoW, 24, 200),
      logo_height: numOrNull(els.sLogoH, 24, 200),
      whatsapp: (els.sWhatsapp.value||'').trim() || null,
      phone: (els.sPhone.value||'').trim() || null,
      email: (els.sEmail.value||'').trim() || null,
      address: (els.sAddress.value||'').trim() || null,
      instagram: (els.sInstagram.value||'').trim() || null,
      facebook: (els.sFacebook.value||'').trim() || null,
      youtube: (els.sYoutube.value||'').trim() || null,
      updated_at: new Date().toISOString()
    };
    var btn = els.settingsSaveBtn; if (btn) btn.disabled=true;
    var uploadStep = logoPendingFile ? uploadAsset(logoPendingFile,'logo') : Promise.resolve(null);
    uploadStep.then(function(newLogo){
      if (newLogo) payload.logo_url = newLogo;
      return upsertSettings(payload);
    }).then(function(res){
      if (res.error) throw res.error;
      toast('Site ayarları kaydedildi.','success');
      logoPendingFile=null;
      return loadSettings();
    }).catch(function(err){ showAlert(els.globalAlert,'Ayarlar kaydedilemedi: '+errText(err),'error'); })
      .then(function(){ if(btn) btn.disabled=false; });
  }
  function removeLogo(){
    logoPendingFile=null;
    if (els.sLogo) els.sLogo.value='';
    if (settings && settings.logo_url){
      sb.storage.from(ASSETS_BUCKET).remove([settings.logo_url.replace(/^\/+/,'')]).then(function(){},function(){});
      settings.logo_url=null;
      sb.from('site_settings').update({logo_url:null,updated_at:new Date().toISOString()}).eq('id',1).then(function(){});
    }
    updateLogoPreview('');
    if (els.sLogoRemove) els.sLogoRemove.hidden=true;
    if (els.sidebarLogo) els.sidebarLogo.src='logo.png';
    toast('Logo kaldırıldı.','success');
  }

  /* ---- Banner ---- */
  function bindBannerLangTabs(){
    bindLangTabs(els.bannerLangTabs, function(lang){
      saveBannerLangFromFields(bannerLang); bannerLang=lang; loadBannerLangToFields(lang);
    });
  }
  /* HTML her dil için ayrı alan kullanır: #s-banner-text-tr … */
  function saveBannerLangFromFields(lang){
    LANGS.forEach(function(l){
      var el = byId('s-banner-text-'+l);
      if (el) els['bannerText_'+l] = el.value;
    });
  }
  function loadBannerLangToFields(lang){
    LANGS.forEach(function(l){
      var el = byId('s-banner-text-'+l);
      if (el) el.value = els['bannerText_'+l] || '';
      var block = byId('bf-'+l);
      if (block) block.hidden = (l!==lang);
    });
  }
  function renderBannerForm(){
    if (!settings) return;
    LANGS.forEach(function(l){ els['bannerText_'+l] = jget(settings.banner_text, l, ''); });
    if (els.bannerActive) els.bannerActive.checked = !!settings.banner_active;
    if (els.bannerLink) els.bannerLink.value = settings.banner_link || '';
    if (els.bannerHeight) els.bannerHeight.value = settings.banner_height || '';
    bannerPendingFile=null;
    setLangTabsActive(els.bannerLangTabs,'tr'); bannerLang='tr'; loadBannerLangToFields('tr');
    updateBannerPreview(settings.banner_url || '');
    if (els.bannerRemoveImage) els.bannerRemoveImage.hidden = !settings.banner_url;
  }
  function updateBannerPreview(pathOrUrl){
    if (!els.bannerPreview) return;
    var src = pathOrUrl ? (/^blob:/i.test(pathOrUrl)||/^https?:/i.test(pathOrUrl)?pathOrUrl:assetPublicUrl(pathOrUrl)) : '';
    els.bannerPreview.style.backgroundImage = src ? 'url("'+src.replace(/"/g,'%22')+'")' : '';
    els.bannerPreview.textContent = src ? '' : 'Görsel yok';
  }
  function onBannerFileChange(){
    var file = els.bannerImage && els.bannerImage.files ? els.bannerImage.files[0] : null;
    if (!file){ bannerPendingFile=null; return; }
    var problem = validateFile(file, MAX_ASSET_BYTES);
    if (problem){ showAlert(els.globalAlert,problem,'error'); els.bannerImage.value=''; bannerPendingFile=null; updateBannerPreview(settings&&settings.banner_url||''); return; }
    showAlert(els.globalAlert,'');
    bannerPendingFile = file;
    updateBannerPreview(URL.createObjectURL(file));
  }
  function saveBanner(e){
    if (e) e.preventDefault();
    saveBannerLangFromFields(bannerLang);
    var btext = {};
    LANGS.forEach(function(l){ var v=(els['bannerText_'+l]||'').trim(); if (v) btext[l]=v; });
    var payload = {
      banner_active: !!(els.bannerActive && els.bannerActive.checked),
      banner_link: (els.bannerLink?els.bannerLink.value:'').trim() || null,
      banner_text: btext,
      banner_height: numOrNull(els.bannerHeight, 30, 400),
      updated_at: new Date().toISOString()
    };
    var btn = els.bannerSaveBtn; if (btn) btn.disabled=true;
    var uploadStep = bannerPendingFile ? uploadAsset(bannerPendingFile,'banner') : Promise.resolve(null);
    uploadStep.then(function(newBanner){
      if (newBanner) payload.banner_url = newBanner;
      return upsertSettings(payload);
    }).then(function(res){
      if (res.error) throw res.error;
      toast('Banner kaydedildi.','success');
      bannerPendingFile=null;
      return loadSettings();
    }).catch(function(err){ showAlert(els.globalAlert,'Banner kaydedilemedi: '+errText(err),'error'); })
      .then(function(){ if(btn) btn.disabled=false; });
  }
  function removeBannerImage(){
    bannerPendingFile=null;
    if (els.bannerImage) els.bannerImage.value='';
    if (settings && settings.banner_url){
      sb.storage.from(ASSETS_BUCKET).remove([settings.banner_url.replace(/^\/+/,'')]).then(function(){},function(){});
      settings.banner_url=null;
      sb.from('site_settings').update({banner_url:null,updated_at:new Date().toISOString()}).eq('id',1).then(function(){});
    }
    updateBannerPreview('');
    if (els.bannerRemoveImage) els.bannerRemoveImage.hidden=true;
    toast('Banner görseli kaldırıldı.','success');
  }

  /* ---- Ana sayfa hero arka planı ----
     Yeni kolon gerektirmemek için görsel yolu site_settings.about_items JSON
     dizisinde type=hero_background kaydı olarak saklanır. */
  function getSettingsItems(){
    var items=[];
    try { items=settings&&settings.about_items||[]; if(typeof items==='string') items=JSON.parse(items); if(!Array.isArray(items)) items=[]; }
    catch(e){ items=[]; }
    return items;
  }
  function getHeroBackgroundItem(){
    var items=getSettingsItems();
    for(var i=0;i<items.length;i++) if(items[i]&&items[i].type==='hero_background') return items[i];
    return null;
  }
  function updateHeroBackgroundPreview(pathOrUrl){
    var box=byId('hero-background-preview'); if(!box) return;
    var src=pathOrUrl ? (/^blob:/i.test(pathOrUrl)||/^https?:/i.test(pathOrUrl)?pathOrUrl:assetPublicUrl(pathOrUrl)) : '';
    box.style.backgroundImage=src?'url("'+src.replace(/"/g,'%22')+'")':'';
    box.textContent=src?'':'Görsel seçilmedi';
  }
  function renderHeroBackgroundForm(){
    var item=getHeroBackgroundItem();
    heroBackgroundPendingFile=null;
    var input=byId('hero-background-image'); if(input) input.value='';
    updateHeroBackgroundPreview(item&&item.image_url||'');
    var rm=byId('hero-background-remove'); if(rm) rm.hidden=!(item&&item.image_url);
  }
  function onHeroBackgroundFileChange(){
    var input=byId('hero-background-image'), file=input&&input.files?input.files[0]:null;
    if(!file){heroBackgroundPendingFile=null;return;}
    var problem=validateFile(file,MAX_ASSET_BYTES);
    if(problem){showAlert(els.globalAlert,problem,'error');input.value='';heroBackgroundPendingFile=null;renderHeroBackgroundForm();return;}
    showAlert(els.globalAlert,'');heroBackgroundPendingFile=file;updateHeroBackgroundPreview(URL.createObjectURL(file));
  }
  function saveHeroBackground(){
    var btn=byId('hero-background-save'); if(btn) btn.disabled=true;
    var oldItem=getHeroBackgroundItem();
    var upload=heroBackgroundPendingFile?uploadAsset(heroBackgroundPendingFile,'hero'):Promise.resolve(null);
    upload.then(function(newPath){
      var items=getSettingsItems().filter(function(it){return !(it&&it.type==='hero_background');});
      var path=newPath||(oldItem&&oldItem.image_url)||null;
      if(path) items.push({type:'hero_background',image_url:path});
      return upsertSettings({about_items:items,updated_at:new Date().toISOString()}).then(function(res){
        if(res.error) throw res.error;
        if(newPath&&oldItem&&oldItem.image_url&&oldItem.image_url!==newPath) sb.storage.from(ASSETS_BUCKET).remove([String(oldItem.image_url).replace(/^\/+/, '')]).then(function(){},function(){});
        heroBackgroundPendingFile=null;toast('Ana sayfa arka planı kaydedildi.','success');return loadSettings();
      });
    }).catch(function(err){showAlert(els.globalAlert,'Arka plan kaydedilemedi: '+errText(err),'error');})
      .then(function(){if(btn)btn.disabled=false;});
  }
  function removeHeroBackground(){
    var oldItem=getHeroBackgroundItem();
    var items=getSettingsItems().filter(function(it){return !(it&&it.type==='hero_background');});
    var btn=byId('hero-background-remove'); if(btn)btn.disabled=true;
    upsertSettings({about_items:items,updated_at:new Date().toISOString()}).then(function(res){
      if(res.error)throw res.error;
      if(oldItem&&oldItem.image_url) sb.storage.from(ASSETS_BUCKET).remove([String(oldItem.image_url).replace(/^\/+/, '')]).then(function(){},function(){});
      toast('Arka plan kaldırıldı.','success');return loadSettings();
    }).catch(function(err){showAlert(els.globalAlert,'Arka plan kaldırılamadı: '+errText(err),'error');})
      .then(function(){if(btn)btn.disabled=false;});
  }

  /* ---- Hakkımızda (güven şeridi maddeleri) ---- */
  /* Sitede ilk açılışta görünen varsayılan metinler. about_items boşsa form
     bunlarla dolar; böylece mevcut metinleri görüp doğrudan düzenleyebilirsiniz. */
  var ABOUT_DEFAULTS = [
    { type:'story', title_tr:'Geçmişten gelen dokular, zamana yayılan hikâyeler', desc_tr:'Şark Dokusu; geleneksel halıların, el emeği dokumaların ve kültürel miras taşıyan özel parçaların izini sürer. Her ürünü yalnızca bir eşya olarak değil, ustalığı ve hikâyesi olan bir parça olarak seçeriz. Koleksiyonumuzda geçmişin desenlerine, doğal dokulara ve zamansız tasarımlara yer açıyoruz.', title_en:'Textures from the past, stories that endure', desc_en:'Şark Dokusu brings together traditional rugs, handmade textiles and distinctive pieces shaped by cultural heritage. We see each item as more than an object: it carries craftsmanship and a story.', title_ar:'أنسجة من الماضي وحكايات باقية', desc_ar:'يجمع Şark Dokusu السجاد التقليدي والمنسوجات اليدوية والقطع المميزة التي تحمل إرثًا ثقافيًا. نرى في كل قطعة حرفةً وحكايةً تتجاوز كونها مجرد غرض.', title_de:'Texturen aus der Vergangenheit, Geschichten für die Zukunft', desc_de:'Şark Dokusu vereint traditionelle Teppiche, handgefertigte Textilien und besondere Stücke mit kulturellem Erbe. Jedes Stück erzählt von Handwerkskunst und Geschichte.', title_fr:'Des textures anciennes, des histoires intemporelles', desc_fr:'Şark Dokusu réunit tapis traditionnels, textiles faits main et pièces singulières porteuses d’un héritage culturel. Chaque objet raconte une histoire et témoigne d’un savoir-faire.' },
    { title_tr:'Doğal malzeme', desc_tr:'Ürünlerimiz doğal içerik ve geleneksel yöntemlerle, küçük partiler hâlinde hazırlanır.',
      title_en:'Natural materials', desc_en:'Our products are prepared in small batches using natural ingredients and traditional methods.',
      title_ar:'مواد طبيعية', desc_ar:'تُحضَّر منتجاتنا بمواد طبيعية وأساليب تقليدية في دفعات صغيرة.',
      title_de:'Natürliche Materialien', desc_de:'Unsere Produkte werden in kleinen Chargen mit natürlichen Zutaten und traditionellen Methoden hergestellt.',
      title_fr:'Matières naturelles', desc_fr:'Nos produits sont préparés en petites séries avec des ingrédients naturels et des méthodes traditionnelles.' },
    { title_tr:'Kolay sipariş', desc_tr:"Üyelik gerekmez. Beğendiğiniz ürünü WhatsApp'tan tek dokunuşla bize iletin.",
      title_en:'Easy ordering', desc_en:'No account needed. Just tap to send your favourite product to us on WhatsApp.',
      title_ar:'طلب سهل', desc_ar:'لا تحتاج لحساب. أرسل المنتج المفضل لديك مباشرة عبر واتساب.',
      title_de:'Einfach bestellen', desc_de:'Kein Konto nötig. Sende dein Lieblingsprodukt direkt über WhatsApp an uns.',
      title_fr:'Commande facile', desc_fr:'Pas de compte nécessaire. Envoyez simplement votre produit préféré via WhatsApp.' },
    { title_tr:'Özenli paketleme', desc_tr:'Her sipariş, yola çıkmadan önce tek tek kontrol edilerek özenle paketlenir.',
      title_en:'Careful packaging', desc_en:'Each order is individually checked and thoughtfully packed before it leaves.',
      title_ar:'تغليف عناية', desc_ar:'يُفحص كل طلب بشكل فردي ويُعبَّأ بعناية قبل الشحن.',
      title_de:'Sorgfältige Verpackung', desc_de:'Jede Bestellung wird einzeln geprüft und liebevoll verpackt, bevor sie das Haus verlässt.',
      title_fr:'Emballage soigné', desc_fr:"Chaque commande est vérifiée individuellement et emballée avec soin avant d'être expédiée." }
  ];
  var aboutItems = [], aboutLang = 'tr';

  function loadAboutState(){
    var items = [];
    try { items = settings && settings.about_items || []; if (typeof items==='string') items = JSON.parse(items); if (!Array.isArray(items)) items=[]; }
    catch(e){ items=[]; }
    if (items.length===0) items = ABOUT_DEFAULTS;
    aboutItems = items.filter(function(it){ return !(it && it.type==='hero_background'); }).map(function(it){ return Object.assign({}, it); });
    if (!aboutItems.some(function(it){ return it && it.type==='story'; })) aboutItems.unshift(Object.assign({}, ABOUT_DEFAULTS[0]));
  }
  function renderAboutForm(){
    loadAboutState();
    renderAboutView();
  }
  /* ---- Hakkımızda: video dosyası yükleme ve görünüm ayarları ---- */
  var VIDEO_TYPES = { 'video/mp4':'mp4', 'video/webm':'webm' };
  var VIDEO_MAX_BYTES = 50 * 1024 * 1024;     /* Supabase varsayılan yükleme sınırı 50 MB */
  var videoRemovals = [];                     /* değiştirilen/kaldırılan eski dosyalar: Kaydet sonrası depodan silinir */
  function uploadVideoFile(file){
    var ext = VIDEO_TYPES[String(file.type).toLowerCase()];
    if (!ext) return Promise.reject(new Error('Yalnızca MP4 veya WebM video yüklenebilir.'));
    if (file.size > VIDEO_MAX_BYTES) return Promise.reject(new Error('Video en fazla 50 MB olabilir (seçilen: '+(file.size/1048576).toFixed(1)+' MB). Videoyu sıkıştırın veya YouTube bağlantısı kullanın.'));
    var path = 'about/'+randomId()+'.'+ext;
    return sb.storage.from(ASSETS_BUCKET).upload(path, file, {cacheControl:'3600',upsert:false,contentType:file.type})
      .then(function(res){ if (res.error) throw res.error; return path; });
  }
  function videoPublicUrl(path){
    try { var r = sb.storage.from(ASSETS_BUCKET).getPublicUrl(String(path).replace(/^\/+/,'')); return (r&&r.data&&r.data.publicUrl)||''; } catch(e){ return ''; }
  }
  function videoOptsOf(item){
    var w = parseInt(item.video_width,10); if (!isFinite(w)) w = 100; w = Math.max(30, Math.min(100, w));
    return {
      w: w,
      align: ['left','center','right'].indexOf(item.video_align)>-1 ? item.video_align : 'center',
      ratio: ['auto','16:9','4:3','1:1','9:16'].indexOf(item.video_ratio)>-1 ? item.video_ratio : 'auto',
      placement: ['top','middle','bottom'].indexOf(item.video_placement)>-1 ? item.video_placement : 'bottom',
      autoplay: item.video_autoplay === true
    };
  }
  /* Canlı önizleme: sitedeki gibi genişlik / hizalama / oran uygulanır. */
  function paintVideoPreview(host, item){
    host.textContent = '';
    var o = videoOptsOf(item), file = item.video_file ? videoPublicUrl(item.video_file) : '';
    var box = document.createElement('div');
    box.style.cssText = 'width:'+o.w+'%;background:#111;border-radius:10px;overflow:hidden;color:#bbb;font-size:.85rem;display:flex;align-items:center;justify-content:center;text-align:center;'
      + 'margin-left:'+(o.align==='left'?'0':'auto')+';margin-right:'+(o.align==='right'?'0':'auto')+';';
    var ar = o.ratio==='auto' ? (file ? '' : '16 / 9') : o.ratio.replace(':',' / ');
    box.style.aspectRatio = ar || 'auto';
    if (file){
      var v = document.createElement('video'); v.src = file; v.controls = true; v.muted = true; v.preload = 'metadata'; v.playsInline = true;
      v.style.cssText = 'display:block;width:100%;height:'+(ar?'100%':'auto')+';object-fit:contain';
      box.appendChild(v);
    } else {
      box.textContent = String(item.video_url||'').trim() ? 'YouTube / Vimeo videosu (önizleme sitede görünür)' : 'Video yok';
      box.style.padding = '10px';
    }
    host.appendChild(box);
  }
  function buildVideoControls(block, item, opts){
    var uid = (opts && opts.uid) ? '-'+opts.uid : '';
    var head = document.createElement('h3'); head.className='about-item-head'; head.textContent='Video dosyası yükle (isteğe bağlı)'; block.appendChild(head);
    var uf = document.createElement('div'); uf.className='field';
    var fi = document.createElement('input'); fi.type='file'; fi.className='input'; fi.accept='video/mp4,video/webm';
    uf.appendChild(fi); block.appendChild(uf);
    var st = document.createElement('p'); st.className='hint'; block.appendChild(st);
    var rm = document.createElement('button'); rm.type='button'; rm.className='btn btn-outline btn-sm'; rm.textContent='Yüklü videoyu kaldır'; rm.style.marginBottom='10px'; block.appendChild(rm);
    var prev = document.createElement('div'); prev.style.cssText='margin:6px 0 14px;max-width:560px'; block.appendChild(prev);
    function refresh(){
      st.textContent = item.video_file
        ? 'Yüklü video: '+String(item.video_file).split('/').pop()+' — YouTube bağlantısı yerine bu oynatılır. Değişiklik "Kaydet" ile yayınlanır.'
        : 'MP4 (H.264) veya WebM, en fazla 50 MB. Dosya yüklerseniz YouTube/Vimeo bağlantısı yerine o oynatılır.';
      rm.hidden = !item.video_file;
      paintVideoPreview(prev, item);
    }
    fi.addEventListener('change', function(){
      var f = fi.files && fi.files[0]; if (!f) return;
      st.textContent = 'Yükleniyor… ('+(f.size/1048576).toFixed(1)+' MB)'; fi.disabled = true;
      uploadVideoFile(f).then(function(path){
        if (item.video_file) videoRemovals.push(item.video_file);
        item.video_file = path; toast('Video yüklendi. Kaydet\'e basarak yayınlayın.','success');
      }).catch(function(err){ toast('Video yüklenemedi: '+errText(err),'error'); })
        .then(function(){ fi.disabled = false; fi.value = ''; refresh(); });
    });
    rm.addEventListener('click', function(){
      if (item.video_file) videoRemovals.push(item.video_file);
      item.video_file = ''; refresh();
    });
    /* Boyut / yer ayarları */
    var o = videoOptsOf(item);
    var wf = document.createElement('div'); wf.className='field';
    var wl = document.createElement('label'); wf.appendChild(wl);
    var wr = document.createElement('input'); wr.type='range'; wr.min='30'; wr.max='100'; wr.step='5'; wr.value=String(o.w); wr.style.width='100%';
    function wLabel(){ wl.textContent = 'Video genişliği: %'+wr.value; }
    wLabel();
    wr.addEventListener('input', function(){ item.video_width = parseInt(wr.value,10); wLabel(); paintVideoPreview(prev, item); });
    wf.appendChild(wr); block.appendChild(wf);
    function select(label, key, opts, cur, hint){
      var f = document.createElement('div'); f.className='field';
      var l = document.createElement('label'); l.textContent = label; f.appendChild(l);
      var s = document.createElement('select'); s.className='input';
      opts.forEach(function(p){ var op = document.createElement('option'); op.value=p[0]; op.textContent=p[1]; if (p[0]===cur) op.selected=true; s.appendChild(op); });
      s.addEventListener('change', function(){ item[key] = s.value; paintVideoPreview(prev, item); });
      f.appendChild(s); block.appendChild(f);
      if (hint){ var h = document.createElement('p'); h.className='hint'; h.textContent = hint; block.appendChild(h); }
    }
    select('Video hizalaması','video_align',[['left','Sola'],['center','Ortada'],['right','Sağa']], o.align);
    select('Video oranı (şekli)','video_ratio',[['auto','Videonun kendi oranı (dosya) / 16:9 (YouTube)'],['16:9','Yatay 16:9'],['4:3','Yatay 4:3'],['1:1','Kare 1:1'],['9:16','Dikey 9:16 (telefon videosu)']], o.ratio);
    if (!(opts && opts.extra)) select('Videonun Hakkımızda sayfasındaki yeri','video_placement',[['top','Hikâye metninin üstünde'],['middle','Hikâye metninin altında, kartların üstünde'],['bottom','Sayfanın en altında']], o.placement,
      'Video, 5 dildeki Hakkımızda sayfalarında (/hakkimizda/, /en/about/ …) gösterilir.');
    var ap = document.createElement('div'); ap.className='check-row';
    var ac = document.createElement('input'); ac.type='checkbox'; ac.id='about-video-autoplay'+uid; ac.checked = o.autoplay;
    ac.addEventListener('change', function(){ item.video_autoplay = ac.checked; });
    var al = document.createElement('label'); al.setAttribute('for','about-video-autoplay'+uid); al.textContent = 'Otomatik oynat (sessiz, döngülü — yalnızca yüklenen dosyada)';
    ap.appendChild(ac); ap.appendChild(al); block.appendChild(ap);
    refresh();
  }
  function renderAboutView(){
    var box = els.aboutItemsContainer; if (!box) return;
    box.textContent='';
    var tabs = document.createElement('div'); tabs.className='lang-tabs'; tabs.setAttribute('role','tablist');
    LANGS.forEach(function(l){
      var tb = document.createElement('button'); tb.type='button';
      tb.className='ltab'+(l===aboutLang?' is-active':''); tb.textContent=upper(l);
      tb.addEventListener('click', function(){ aboutLang=l; renderAboutView(); });
      tabs.appendChild(tb);
    });
    box.appendChild(tabs);
    aboutItems.forEach(function(item, idx){
      var block = document.createElement('div'); block.className='about-item-block';
      var h = document.createElement('div'); h.className='about-item-head'; h.textContent=item.type==='story'?'Ana Hakkımızda Hikâyesi':'Madde '+(idx+1);
      block.appendChild(h);
      var tf = document.createElement('div'); tf.className='field';
      var tl = document.createElement('label'); tl.textContent='Başlık ('+upper(aboutLang)+')'; tf.appendChild(tl);
      var ti = document.createElement('input'); ti.className='input'; ti.type='text'; ti.maxLength=80;
      ti.value = item['title_'+aboutLang] || '';
      if (aboutLang!=='tr') ti.placeholder = item.title_tr || '';
      ti.addEventListener('input', function(){ item['title_'+aboutLang] = ti.value; });
      if (aboutLang==='ar') ti.dir='rtl';
      tf.appendChild(ti); block.appendChild(tf);
      var df = document.createElement('div'); df.className='field';
      var dl = document.createElement('label'); dl.textContent='Açıklama ('+upper(aboutLang)+')'; df.appendChild(dl);
      var di = document.createElement('textarea'); di.className='textarea'; di.rows=2; di.maxLength=300;
      di.value = item['desc_'+aboutLang] || '';
      if (aboutLang!=='tr') di.placeholder = item.desc_tr || '';
      di.addEventListener('input', function(){ item['desc_'+aboutLang] = di.value; });
      if (aboutLang==='ar') di.dir='rtl';
      df.appendChild(di); block.appendChild(df);
      if (item.type==='story') {
        var mediaHead=document.createElement('h3'); mediaHead.className='about-item-head'; mediaHead.textContent='Firma tanıtım videosu ve konumu'; block.appendChild(mediaHead);
        var vf=document.createElement('div'); vf.className='field';
        var vl=document.createElement('label'); vl.textContent='Firma / mağaza tanıtım videosu bağlantısı'; vf.appendChild(vl);
        var vi=document.createElement('input'); vi.className='input'; vi.type='url'; vi.maxLength=500; vi.placeholder='https://www.youtube.com/watch?v=...'; vi.value=item.video_url||'';
        vi.addEventListener('input',function(){ item.video_url=vi.value.trim(); }); vf.appendChild(vi); block.appendChild(vf);
        var vh=document.createElement('p'); vh.className='hint'; vh.textContent='YouTube veya Vimeo bağlantısı girin. Aşağıdan video dosyası da yükleyebilirsiniz; dosya yüklüyse o kullanılır.'; block.appendChild(vh);
        buildVideoControls(block, item);
        var exHead=document.createElement('h3'); exHead.className='about-item-head'; exHead.textContent='Ek videolar (istediğiniz kadar ekleyebilirsiniz)'; block.appendChild(exHead);
        if (!Array.isArray(item.videos)) item.videos=[];
        item.videos.forEach(function(xv, xi){
          var sub=document.createElement('div'); sub.className='about-item-block'; sub.style.margin='10px 0';
          var sh=document.createElement('div'); sh.className='about-item-head'; sh.textContent='Ek video '+(xi+1); sub.appendChild(sh);
          var xf=document.createElement('div'); xf.className='field';
          var xl=document.createElement('label'); xl.textContent='YouTube / Vimeo bağlantısı'; xf.appendChild(xl);
          var xin=document.createElement('input'); xin.className='input'; xin.type='url'; xin.maxLength=500; xin.placeholder='https://www.youtube.com/watch?v=...'; xin.value=xv.video_url||'';
          xin.addEventListener('input',function(){ xv.video_url=xin.value.trim(); }); xf.appendChild(xin); sub.appendChild(xf);
          buildVideoControls(sub, xv, {extra:true, uid:'x'+xi});
          var xr=document.createElement('button'); xr.type='button'; xr.className='btn btn-outline btn-sm'; xr.textContent='Bu videoyu sil';
          xr.addEventListener('click', function(){ if (xv.video_file) videoRemovals.push(xv.video_file); item.videos.splice(xi,1); renderAboutView(); });
          sub.appendChild(xr); block.appendChild(sub);
        });
        var xa=document.createElement('button'); xa.type='button'; xa.className='btn btn-outline btn-sm'; xa.textContent='+ Video ekle'; xa.style.margin='6px 0 14px';
        xa.addEventListener('click', function(){ item.videos.push({}); renderAboutView(); });
        block.appendChild(xa);
        var mf=document.createElement('div'); mf.className='field';
        var ml=document.createElement('label'); ml.textContent='Firma konum bağlantısı (Google Maps veya Apple Haritalar)'; mf.appendChild(ml);
        var mi=document.createElement('input'); mi.className='input'; mi.type='url'; mi.maxLength=1000; mi.placeholder='https://maps.google.com/... veya https://maps.apple.com/...'; mi.value=item.location_url||'';
        mi.addEventListener('input',function(){ item.location_url=mi.value.trim(); }); mf.appendChild(mi); block.appendChild(mf);
        var mh=document.createElement('p'); mh.className='hint'; mh.textContent='Ziyaretçiler bu bağlantıya dokunarak firmanızın konumunu telefonlarında Google Haritalar veya Apple Haritalar ile açabilir.'; block.appendChild(mh);
      } else {
        var rm = document.createElement('button'); rm.type='button'; rm.className='btn btn-outline btn-sm';
        rm.textContent='Bu maddeyi kaldır';
        rm.addEventListener('click', function(){ aboutItems.splice(idx,1); renderAboutView(); });
        block.appendChild(rm);
      }
      box.appendChild(block);
    });
  }
  function addAboutItem(){
    aboutItems.push({ title_tr:'', desc_tr:'' });
    renderAboutView();
  }
  function saveAbout(e){
    if (e) e.preventDefault();
    /* Türkçe başlık ve açıklaması boş olan maddeler kaydedilmez */
    var items = aboutItems.filter(function(it){ return it.type==='story' || (it.title_tr||'').trim() || (it.desc_tr||'').trim(); });
    items.forEach(function(it){
      if (it.type==='story') {
        it.video_url=String(it.video_url||'').trim();
        it.location_url=String(it.location_url||'').trim();
        var vo=videoOptsOf(it);
        it.video_width=vo.w; it.video_align=vo.align; it.video_ratio=vo.ratio; it.video_placement=vo.placement; it.video_autoplay=vo.autoplay;
        it.video_file=String(it.video_file||'').trim();
        if (!it.video_file) delete it.video_file;
        it.videos = (Array.isArray(it.videos) ? it.videos : []).filter(function(x){ return x && (String(x.video_url||'').trim() || String(x.video_file||'').trim()); }).map(function(x){
          var xo=videoOptsOf(x), o2={ video_url:String(x.video_url||'').trim(), video_width:xo.w, video_align:xo.align, video_ratio:xo.ratio, video_autoplay:xo.autoplay };
          if (String(x.video_file||'').trim()) o2.video_file=String(x.video_file).trim();
          return o2;
        });
        if (!it.videos.length) delete it.videos;
      }
    });
    var heroItem = getHeroBackgroundItem(); if (heroItem && heroItem.image_url) items.push(heroItem);
    var btn = els.aboutSaveBtn; if (btn) btn.disabled=true;
    upsertSettings({about_items: items, updated_at:new Date().toISOString()})
      .then(function(res){
        if (res.error) throw res.error;
        toast('Hakkımızda içeriği kaydedildi.','success');
        var keep = {}; items.forEach(function(it){ if (it && it.video_file) keep[it.video_file]=1; (it && it.videos || []).forEach(function(x){ if (x && x.video_file) keep[x.video_file]=1; }); });
        var drop = videoRemovals.filter(function(p){ return p && !keep[p]; }); videoRemovals = [];
        if (drop.length) sb.storage.from(ASSETS_BUCKET).remove(drop.map(function(p){ return String(p).replace(/^\/+/,''); })).then(function(){},function(){});
        return loadSettings();
      }).catch(function(err){ showAlert(els.globalAlert,'İçerik kaydedilemedi: '+errText(err),'error'); })
      .then(function(){ if(btn) btn.disabled=false; });
  }
  function saveContact(e){
    if (e) e.preventDefault();
    var payload = {
      address: (byId('s-address')?byId('s-address').value:'').trim()||null,
      phone:   (byId('s-phone')?byId('s-phone').value:'').trim()||null,
      whatsapp:(byId('s-whatsapp')?byId('s-whatsapp').value:'').replace(/\s/g,'').trim()||null,
      email:   (byId('s-email')?byId('s-email').value:'').trim()||null,
      instagram:(byId('s-instagram')?byId('s-instagram').value:'').trim()||null,
      facebook: (byId('s-facebook')?byId('s-facebook').value:'').trim()||null,
      youtube:  (byId('s-youtube')?byId('s-youtube').value:'').trim()||null,
      updated_at: new Date().toISOString()
    };
    var btn = byId('contact-save-btn'); if (btn) btn.disabled=true;
    upsertSettings(payload)
      .then(function(res){ if (res.error) throw res.error; toast('İletişim bilgileri kaydedildi.','success'); return loadSettings(); })
      .catch(function(err){ showAlert(els.globalAlert,'İletişim bilgileri kaydedilemedi: '+errText(err),'error'); })
      .then(function(){ if(btn) btn.disabled=false; });
  }
  /* ===================== HESAP ===================== */
  function changePassword(e){
    if (e) e.preventDefault();
    showAlert(els.accountAlert,'');
    var p1 = els.newPassword?els.newPassword.value:'', p2 = els.newPasswordConfirm?els.newPasswordConfirm.value:'';
    if (!p1 || p1.length<6){ showAlert(els.accountAlert,'Şifre en az 6 karakter olmalıdır.','error'); return; }
    if (p1!==p2){ showAlert(els.accountAlert,'Şifreler eşleşmiyor.','error'); return; }
    var btn = els.accountSaveBtn; if (btn) btn.disabled=true;
    sb.auth.updateUser({password:p1}).then(function(res){
      if (res.error) throw res.error;
      showAlert(els.accountAlert,'Şifre güncellendi.','success');
      if (els.accountForm) els.accountForm.reset();
    }).catch(function(err){ showAlert(els.accountAlert,'Şifre güncellenemedi: '+errText(err),'error'); })
      .then(function(){ if(btn) btn.disabled=false; });
  }

  /* ===================== OTURUM ===================== */
  function signIn(e){
    if (e) e.preventDefault();
    var email=(els.email?els.email.value:'').trim(), password=els.password?els.password.value:'';
    showAlert(els.loginAlert,'');
    if (!email||!password){ showAlert(els.loginAlert,'E-posta ve şifre gereklidir.','error'); return; }
    if (els.loginBtn){ els.loginBtn.disabled=true; els.loginBtn.textContent='Giriş yapılıyor…'; }
    sb.auth.signInWithPassword({email:email,password:password}).then(function(res){
      if (res.error) throw res.error;
      return afterLogin(res.data.session);
    }).catch(function(err){
      var msg=errText(err);
      if (/invalid login credentials/i.test(msg)) msg='E-posta veya şifre hatalı.';
      if (/email not confirmed/i.test(msg)) msg='E-posta adresi henüz doğrulanmamış.';
      showAlert(els.loginAlert,msg,'error');
    }).then(function(){ if(els.loginBtn){ els.loginBtn.disabled=false; els.loginBtn.textContent='Giriş yap'; } });
  }
  function afterLogin(sess){
    session = sess;
    if (!session) return showLogin('Oturum açılamadı.');
    return checkIsAdmin().then(function(result){
      if (!result.ok){
        var detail = result.error?' ('+errText(result.error)+')':'';
        return sb.auth.signOut().then(function(){ showLogin('Bu hesabın yönetici yetkisi yok.'+detail); });
      }
      showAdmin();
      if (els.adminEmail) els.adminEmail.textContent = (session.user&&session.user.email)||'—';
      /* Kenar çubuğundaki mağaza adı ve logo site_settings'ten gelir; panel
         değiştirilmeden önce bir kez yüklenmeli. */
      loadSettings();
      loadCategories();
      switchPanel('products');
    });
  }
  function signOut(){
    if (!sb) return;
    sb.auth.signOut().then(function(){
      session=null; clearProductForm(); products=[]; categories=[]; settings=null;
      if (els.list) els.list.textContent='';
      if (els.productCount) els.productCount.textContent='—';
      showLogin('');
      toast('Çıkış yapıldı.','success');
    });
  }

  /* ===================== Başlat ===================== */
  function bind(){
    if (els.loginForm) els.loginForm.addEventListener('submit', signIn);
    if (els.productForm) els.productForm.addEventListener('submit', saveProduct);
    if (els.autoTranslate) els.autoTranslate.addEventListener('click', function(){ autoTranslateProduct(); });
    if (els.translateThis) els.translateThis.addEventListener('click', function(){ autoTranslateProduct(prodLang); });
    if (els.autoSeo) els.autoSeo.addEventListener('click', function(){ autoSeoProduct(!!(els.seoOverwrite && els.seoOverwrite.checked), false); });
    bindSeoManualFlags();
    if (els.showPrice) els.showPrice.addEventListener('change', syncPriceRequired);
    if (els.bulkSeo) els.bulkSeo.addEventListener('click', bulkStart);
    bulkBind();
    if (els.catAutoTranslate) els.catAutoTranslate.addEventListener('click', autoTranslateCategory);
    var exportBtn = byId('export-xlsx-btn');
    if (exportBtn) exportBtn.addEventListener('click', exportProductsExcel);
    byId('admin-search').addEventListener('input', renderProductList);
    byId('bulk-all').addEventListener('change', function(){
      var on = this.checked; filteredProducts().forEach(function(p){ if (on) selected[p.id]=true; else delete selected[p.id]; });
      renderProductList();
    });
    byId('bulk-apply').addEventListener('click', applyBulk);
    byId('bulk-undo').addEventListener('click', undoBulk);
    byId('ship-add').addEventListener('click', function(){ shipRow('', {}); });
    byId('p-social-ai').addEventListener('click', socialFill);
    byId('social-box').addEventListener('input', renderSocialText);
    byId('p-social-photo').addEventListener('click', downloadPhoto);
    document.querySelectorAll('[data-scopy]').forEach(function(b){ b.addEventListener('click', function(){ copySocial(b.getAttribute('data-scopy')); }); });
    LANGS.forEach(function(l){ byId('p-name-'+l).addEventListener('input', function(e){ byId('p-sname-'+l).value = e.target.value; renderSocialText(); }); });
    byId('ship-save').addEventListener('click', saveShipping);
    byId('seo-verify-form').addEventListener('submit', saveSeoVerification);
    if (els.logoutBtn) els.logoutBtn.addEventListener('click', signOut);
    if (els.cancelEdit) els.cancelEdit.addEventListener('click', function(){ clearProductForm(); showAlert(els.globalAlert,''); });
    if (els.resetBtn) els.resetBtn.addEventListener('click', function(){
      setTimeout(function(){ if (editingId){ var p=products.filter(function(x){return x.id===editingId;})[0]; if (p){ startEditProduct(p); return; } } clearProductForm(); },0);
    });
    if (byId('p-ai')) byId('p-ai').addEventListener('click', aiFill);
    if (els.images) els.images.addEventListener('change', onGalleryFilesChange);
    if (els.camera) els.camera.addEventListener('change', onGalleryFilesChange);
    if (els.cameraBtn && els.camera) els.cameraBtn.addEventListener('click', function(){ els.camera.click(); });
    document.querySelectorAll('.snav-item[data-tab]').forEach(function(b){
      b.addEventListener('click', function(){ switchPanel(b.getAttribute('data-tab')); });
    });
    if (els.sidebarToggle) els.sidebarToggle.addEventListener('click', function(){
      if (els.sidebar) els.sidebar.classList.toggle('is-open');
    });
    document.addEventListener('click', function(e){
      if (els.sidebar && els.sidebar.classList.contains('is-open')){
        if (!els.sidebar.contains(e.target) && !(els.sidebarToggle&&els.sidebarToggle.contains(e.target)))
          els.sidebar.classList.remove('is-open');
      }
    });
    if (els.categoryForm) els.categoryForm.addEventListener('submit', saveCategory);
    if (els.catCancelEdit) els.catCancelEdit.addEventListener('click', function(){ clearCategoryForm(); showAlert(els.globalAlert,''); });
    if (els.catResetBtn) els.catResetBtn.addEventListener('click', function(){
      setTimeout(function(){ if (catEditingId){ var c=categories.filter(function(x){return x.id===catEditingId;})[0]; if (c){ startEditCategory(c); return; } } clearCategoryForm(); },0);
    });
    if (els.bannerForm) els.bannerForm.addEventListener('submit', saveBanner);
    if (els.bannerImage) els.bannerImage.addEventListener('change', withPrepare(els.bannerImage, onBannerFileChange, MAX_ASSET_BYTES, 2000));
    if (els.bannerRemoveImage) els.bannerRemoveImage.addEventListener('click', removeBannerImage);
    if (els.settingsForm) els.settingsForm.addEventListener('submit', saveSettings);
    if (els.sLogo) els.sLogo.addEventListener('change', withPrepare(els.sLogo, onLogoFileChange, MAX_ASSET_BYTES, 1024));
    if (els.sLogoRemove) els.sLogoRemove.addEventListener('click', removeLogo);
    var heroBgInput=byId('hero-background-image'); if(heroBgInput) heroBgInput.addEventListener('change',withPrepare(heroBgInput,onHeroBackgroundFileChange,MAX_ASSET_BYTES,2200));
    var heroBgSave=byId('hero-background-save'); if(heroBgSave) heroBgSave.addEventListener('click',saveHeroBackground);
    var heroBgRemove=byId('hero-background-remove'); if(heroBgRemove) heroBgRemove.addEventListener('click',removeHeroBackground);
    // İletişim formu
    var contactForm = byId('contact-form');
    if (contactForm) contactForm.addEventListener('submit', saveContact);
    // Hakkımızda kaydet butonu
    var aboutSaveBtn = byId('about-save-btn');
    if (aboutSaveBtn) aboutSaveBtn.addEventListener('click', saveAbout);
    // Madde ekle butonu
    var addAboutBtn = byId('add-about-item');
    if (addAboutBtn) addAboutBtn.addEventListener('click', addAboutItem);
    if (els.accountForm) els.accountForm.addEventListener('submit', changePassword);
    // Ayarlar alt sekmeleri
    document.querySelectorAll('.stab[data-stab]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var stab = btn.getAttribute('data-stab');
        document.querySelectorAll('.stab[data-stab]').forEach(function(b){ b.classList.toggle('is-active', b===btn); });
        document.querySelectorAll('.stab-panel[id^="stab-"]').forEach(function(p){ p.hidden = true; p.classList.remove('is-active'); });
        var panel = byId('stab-'+stab);
        if (panel){ panel.hidden = false; panel.classList.add('is-active'); }
      });
    });
    bindProductLangTabs();
    bindCategoryLangTabs();
    bindBannerLangTabs();
  }
  function applyConfig(){
    document.querySelectorAll('[data-store-name]').forEach(function(n){ n.textContent = CONFIG.storeName||'Şark Dokusu'; });
  }
  function collectEls(){
    els.loginView=byId('login-view'); els.adminView=byId('admin-view');
    els.loginForm=byId('login-form'); els.email=byId('login-email'); els.password=byId('login-password');
    els.loginBtn=byId('login-submit'); els.loginAlert=byId('login-alert');
    els.globalAlert=byId('global-alert'); els.toastStack=byId('toast-stack');
    els.sidebar=byId('admin-sidebar'); els.sidebarToggle=byId('sidebar-toggle');
    els.sidebarLogo=byId('sidebar-logo'); 
    els.adminEmail=byId('admin-email'); els.logoutBtn=byId('logout-btn');
    els.panelTitle=byId('topbar-title');
    els.productForm=byId('product-form'); els.productId=byId('product-id');
    els.productLangTabs=byId('product-lang-tabs');
    els.autoTranslate=byId('p-autotranslate'); els.autoTranslateSave=byId('p-autotranslate-save'); els.translateOverwrite=byId('p-translate-overwrite');
    els.translateThis=byId('p-translate-this'); els.autoSeo=byId('p-autoseo'); els.seoOverwrite=byId('p-seo-overwrite');
    LANGS.forEach(function(l){ els['pName_'+l]=''; els['pDesc_'+l]=''; SEO_FIELDS.forEach(function(f){ els['pSeo_'+f+'_'+l]=''; }); });
    els.showPrice=byId('p-showprice'); els.showPriceRow=byId('p-showprice-row'); els.price=byId('p-price'); els.stock=byId('p-stock'); els.categoryId=byId('p-category-id');
    els.images=byId('p-images'); els.camera=byId('p-camera'); els.cameraBtn=byId('p-camera-btn'); els.galleryGrid=byId('gallery-grid'); els.img2Warn=byId('img2-warn');
    els.active=byId('p-active'); els.saveBtn=byId('save-btn'); els.saveLabel=byId('save-label');
    els.resetBtn=byId('reset-btn'); els.cancelEdit=byId('cancel-edit'); els.formTitle=byId('form-title');
    els.bulkSeo=byId('bulk-seo-btn'); els.bulkSeoRefresh=byId('bulk-seo-refresh'); els.bulkSeoTranslate=byId('bulk-seo-translate');
    els.list=byId('admin-list'); els.productCount=byId('product-count'); els.listState=byId('list-state');
    els.categoryForm=byId('category-form'); els.catId=byId('cat-id'); els.catLangTabs=byId('cat-lang-tabs');
    LANGS.forEach(function(l){ els['catName_'+l]=''; });
    els.catAutoTranslate=byId('cat-autotranslate'); els.catTranslateOverwrite=byId('cat-translate-overwrite');
    els.catParent=byId('cat-parent'); els.catSort=byId('cat-sort'); els.catActive=byId('cat-active');
    els.catSaveBtn=byId('cat-save-btn'); els.catSaveLabel=byId('cat-save-label');
    els.catResetBtn=byId('cat-reset-btn'); els.catCancelEdit=byId('cat-cancel-edit');
    els.catFormTitle=byId('cat-form-title'); els.catListTitle=byId('cat-list-title');
    els.catListEl=byId('cat-list'); els.categoryCount=byId('cat-count'); els.catListState=byId('cat-list-state');
    els.bannerForm=byId('banner-form'); els.bannerActive=byId('s-banner-active'); els.bannerLangTabs=byId('banner-lang-tabs');
    LANGS.forEach(function(l){ els['bannerText_'+l]=''; }); /* değerler metin olarak tutulur, alanlar byId ile okunur */
    els.bannerLink=byId('s-banner-link'); els.bannerImage=byId('s-banner-img');
    els.bannerPreview=byId('banner-preview'); els.bannerRemoveImage=byId('remove-banner-img'); els.bannerSaveBtn=byId('banner-save-btn');
    els.settingsForm=byId('branding-form'); els.settingsSaveBtn=byId('branding-save-btn');
    LANGS.forEach(function(l){ els['sStoreName_'+l]=byId('s-store-name-'+l); }); els.sStoreName=els.sStoreName_tr; els.sLogoW=byId('s-logo-w'); els.sLogoH=byId('s-logo-h'); els.bannerHeight=byId('s-banner-h'); els.sLogo=byId('s-logo'); els.logoPreview=byId('logo-preview'); els.sLogoRemove=byId('remove-logo');
    els.sWhatsapp=byId('s-whatsapp'); els.sPhone=byId('s-phone'); els.sEmail=byId('s-email'); els.sAddress=byId('s-address');
    els.sInstagram=byId('s-instagram'); els.sFacebook=byId('s-facebook'); els.sYoutube=byId('s-youtube');
    els.aboutForm=null; els.aboutItemsContainer=byId('about-items-editor'); els.aboutSaveBtn=byId('about-save-btn');
    els.accountEmail=byId('acct-email-display'); els.accountForm=byId('pw-form');
    els.newPassword=byId('pw-new'); els.newPasswordConfirm=byId('pw-confirm');
    els.accountSaveBtn=byId('pw-save-btn'); els.accountAlert=byId('pw-alert');
  }
  function boot(){
    collectEls();
    applyConfig();
    bind();
    renderGallery();
    var initError = initSupabase();
    if (initError){ showLogin(initError); return; }
    sb.auth.getSession().then(function(res){
      var sess = res&&res.data?res.data.session:null;
      if (!sess) return showLogin('');
      return afterLogin(sess);
    });
    sb.auth.onAuthStateChange(function(event){
      if (event==='SIGNED_OUT'){ session=null; showLogin(''); }
      else if (event==='TOKEN_REFRESHED'||event==='USER_UPDATED'){
        sb.auth.getSession().then(function(r){ if (r&&r.data) session=r.data.session; });
      }
    });
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
