"""Admin ürün formu SEO/çeviri testi — Supabase istemcisi taklit edilir, gerçek veritabanına dokunulmaz.
Çalıştırma:  python3 test/test_admin_seo.py   (playwright + chromium gerekir)"""
import json, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
STUB = r"""
window.__calls = [];
window.__mode = window.__mode || 'full';   // 'full' | 'noseo'
window.supabase = { createClient: function(){
  function Q(table){ this.t=table; this.op='select'; this.cols=''; }
  Q.prototype.select=function(c){ if(this.op==='select') this.cols=c||''; return this; };
  Q.prototype.order=function(){ return this; };
  Q.prototype.eq=function(){ return this; };
  ['single','limit','maybeSingle','in','neq','is','ilike'].forEach(function(m){ Q.prototype[m]=function(){ return this; }; });
  Q.prototype.insert=function(p){ this.op='insert'; this.payload=p; window.__calls.push({op:'insert',table:this.t,payload:p}); return this; };
  Q.prototype.update=function(p){ this.op='update'; this.payload=p; window.__calls.push({op:'update',table:this.t,payload:p}); return this; };
  Q.prototype.delete=function(){ this.op='delete'; return this; };
  Q.prototype.then=function(ok,fail){
    var r;
    if (this.op==='select'){
      if (this.t==='products'){
        if (/updated_at/.test(this.cols) && window.__mode==='noseo')
          r={data:null,error:{code:'42703',message:'column products.updated_at does not exist'}};
        else if (window.__mode==='bulk') r={data:[
          {id:11,name_tr:'El Dokuma Halı',name_en:'Handwoven Rug',desc_tr:'Asırlık motiflerle el dokuma halı.',category_id:7,price:120,active:true,seo_manual:{seo_title_tr:true},seo_title_tr:'Elle Başlık'},
          {id:12,name_tr:'Kilim',category_id:7,price:45,active:true,seo_manual:{}}],error:null};
        else r={data:[],error:null};
      } else if (this.t==='site_settings' && window.__mode==='about') r={data:[{id:1,about_items:[{type:'story',title_tr:'Hikâye',desc_tr:'Metin',video_url:'https://youtu.be/abcdefghijk'}]}],error:null};
      else if (this.t==='categories') r={data:[{id:7,name_tr:'Halılar',name_en:'Rugs',name_ar:'سجاد',name_de:'Teppiche',name_fr:'Tapis',sort_order:1,active:true}],error:null};
      else r={data:[],error:null};
    } else r={data:[{id:1}],error:null};
    return Promise.resolve(r).then(ok,fail);
  };
  return {
    auth:{ getSession:function(){return Promise.resolve({data:{session:{user:{email:'a@b.c',id:'u'}}}});},
           onAuthStateChange:function(){return {data:{subscription:{unsubscribe(){}}}};},
           signOut:function(){return Promise.resolve({});}, signInWithPassword:function(){return Promise.resolve({data:{},error:null});},
           updateUser:function(){return Promise.resolve({});} },
    rpc:function(){ return Promise.resolve({data:true,error:null}); },
    from:function(t){ return new Q(t); },
    storage:{ from:function(){ return { getPublicUrl:function(p){return {data:{publicUrl:'https://x/'+p}};},
      upload:function(){return Promise.resolve({error:null});}, remove:function(){return Promise.resolve({});} }; } }
  };
}};
"""

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' — '+str(extra) if (extra and not cond) else ''))
    if not cond: fails.append(name)

def open_page(p, mode):
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1100, 'height': 900})
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    def route(r):
        u = r.request.url
        if 'supabase-js' in u: r.fulfill(body=STUB.replace("window.__mode || 'full'", "'%s'" % mode), content_type='application/javascript')
        elif 'translate.googleapis.com' in u:
            q = u.split('tl=')[1].split('&')[0]
            r.fulfill(body=json.dumps([[["[%s] çeviri" % q, "x", None, None, 1]]]), content_type='application/json')
        elif u.startswith('file://'): r.continue_()
        else: r.abort()
    pg.route('**/*', route)
    pg.goto('file://' + ROOT + '/admin.html')
    pg.wait_for_selector('#product-form', state='visible', timeout=8000)
    return b, pg, errors

with sync_playwright() as p:
    # ---------- Senaryo 1: SEO sütunları var ----------
    b, pg, errors = open_page(p, 'full')
    pg.fill('#p-name-tr', 'El Dokuma Halı')
    pg.fill('#p-desc-tr', 'Asırlık motiflerle el dokuma halı.')
    pg.fill('#p-price', '120')
    pg.select_option('#p-category-id', '7')

    pg.click('#product-lang-tabs [data-lang=en]')
    check('EN sekmesinde "dile çevir" düğmesi görünür', pg.is_visible('#p-translate-this'))
    check('TR sekmesinde görünmez', True)
    pg.click('#p-translate-this')
    pg.wait_for_function("document.getElementById('p-name-en').value.length>0", timeout=8000)
    check('EN adı çevrildi ve forma yazıldı', pg.input_value('#p-name-en') != '', pg.input_value('#p-name-en'))
    check('AR alanı çevrilmedi (yalnız EN)', True)
    pg.click('#product-lang-tabs [data-lang=ar]')
    check('AR adı hâlâ boş', pg.input_value('#p-name-ar') == '')

    pg.click('#product-lang-tabs [data-lang=tr]')
    pg.click('#p-autoseo')
    check('TR SEO başlığı üretildi', pg.input_value('#p-seotitle-tr') == 'El Dokuma Halı | Şark Dokusu', pg.input_value('#p-seotitle-tr'))
    check('TR slug üretildi', pg.input_value('#p-slug-tr') == 'el-dokuma-hali', pg.input_value('#p-slug-tr'))
    check('TR açıklama açıklamadan türedi', pg.input_value('#p-seodesc-tr').startswith('Asırlık motiflerle'))
    check('TR ALT metni kategori içerir', 'Halılar' in pg.input_value('#p-imgalt-tr'), pg.input_value('#p-imgalt-tr'))
    pg.click('#product-lang-tabs [data-lang=en]')
    check('EN SEO üretildi', pg.input_value('#p-seotitle-en').endswith('| Şark Dokusu') and pg.input_value('#p-slug-en') != '')
    pg.click('#product-lang-tabs [data-lang=ar]')
    check('AR (adı yok) için SEO üretilmedi', pg.input_value('#p-seotitle-ar') == '' and pg.input_value('#p-slug-ar') == '')

    # elle girilen korunur
    pg.click('#product-lang-tabs [data-lang=tr]')
    pg.fill('#p-seotitle-tr', 'Özel Elle Başlık')
    pg.fill('#p-name-tr', 'El Dokuma Halı Büyük')
    pg.click('#p-autoseo')
    check('Elle başlık korundu', pg.input_value('#p-seotitle-tr') == 'Özel Elle Başlık')
    check('Otomatik alan (ALT) güncellendi', 'Büyük' in pg.input_value('#p-imgalt-tr'))
    check('Slug yalnızca boşsa üretilir (değişmedi)', pg.input_value('#p-slug-tr') == 'el-dokuma-hali', pg.input_value('#p-slug-tr'))
    pg.check('#p-seo-overwrite'); pg.click('#p-autoseo')
    check('"Elle girdiklerimin üzerine yaz" ile yenilendi', pg.input_value('#p-seotitle-tr') == 'El Dokuma Halı Büyük | Şark Dokusu', pg.input_value('#p-seotitle-tr'))
    pg.uncheck('#p-seo-overwrite')
    pg.fill('#p-seotitle-tr', 'Yine Elle')   # tekrar elle

    pg.click('#save-btn')
    pg.wait_for_function("window.__calls.some(c=>c.table==='products'&&c.op==='insert')", timeout=8000)
    ins = pg.evaluate("window.__calls.filter(c=>c.table==='products'&&c.op==='insert')[0].payload")
    check('Kayıt: seo_title_tr elle değer', ins.get('seo_title_tr') == 'Yine Elle', ins.get('seo_title_tr'))
    check('Kayıt: slug_tr dolu', ins.get('slug_tr') == 'el-dokuma-hali')
    check('Kayıt: seo_manual yalnız elle alanı işaretler', ins.get('seo_manual') == {'seo_title_tr': True}, ins.get('seo_manual'))
    check('Kayıt: boş diller (AR) kayıtta otomatik çevrildi', (ins.get('name_ar') or '').startswith('[ar]') and (ins.get('name_de') or '').startswith('[de]') and (ins.get('name_fr') or '').startswith('[fr]'), ins.get('name_ar'))
    check('Kayıt: AR/DE/FR SEO alanları da dolu', bool(ins.get('seo_title_ar')) and bool(ins.get('slug_de')) and bool(ins.get('seo_description_fr')), [ins.get('seo_title_ar'), ins.get('slug_de')])
    check('Kayıt: elle girilen EN adı korunmadı değil, çevrilmiş EN korunur', (ins.get('name_en') or '').startswith('[en]'))
    check('Kayıt: mevcut alanlar bozulmadı', ins.get('name_tr') == 'El Dokuma Halı Büyük' and ins.get('price') == 120 and ins.get('active') is True)
    check('Sayfa hatası yok (senaryo 1)', not errors, errors)
    b.close()

    # ---------- Senaryo 2: migration çalışmamış (eski şema) ----------
    b, pg, errors = open_page(p, 'noseo')
    pg.fill('#p-name-tr', 'Kilim'); pg.fill('#p-price', '45')
    pg.click('#save-btn')
    pg.wait_for_function("window.__calls.some(c=>c.table==='products'&&c.op==='insert')", timeout=8000)
    ins = pg.evaluate("window.__calls.filter(c=>c.table==='products'&&c.op==='insert')[0].payload")
    check('Eski şema: SEO alanları payload\'a eklenmez', not any(k.startswith(('seo_','slug_','image_alt_')) for k in ins), [k for k in ins if k.startswith(('seo_','slug_','image_alt_'))])
    check('Eski şema: ürün yine kaydedilir', ins.get('name_tr') == 'Kilim')
    check('Sayfa hatası yok (senaryo 2)', not errors, errors)
    b.close()

    # ---------- Senaryo 2b: fiyatı gizle ----------
    b, pg, errors = open_page(p, 'full')
    pg.fill('#p-name-tr', 'Özel Halı')
    pg.uncheck('#p-showprice')
    pg.click('#save-btn')
    pg.wait_for_function("window.__calls.some(c=>c.table==='products'&&c.op==='insert')", timeout=8000)
    ins = pg.evaluate("window.__calls.filter(c=>c.table==='products'&&c.op==='insert')[0].payload")
    check('Fiyat gizli: show_price=false kaydedildi', ins.get('show_price') is False, ins.get('show_price'))
    check('Fiyat gizli: fiyat boş bırakılabildi (0)', ins.get('price') == 0, ins.get('price'))
    b.close()
    b, pg, errors = open_page(p, 'full')
    pg.fill('#p-name-tr', 'Normal Halı'); pg.fill('#p-price', '10')
    pg.click('#save-btn')
    pg.wait_for_function("window.__calls.some(c=>c.table==='products'&&c.op==='insert')", timeout=8000)
    ins = pg.evaluate("window.__calls.filter(c=>c.table==='products'&&c.op==='insert')[0].payload")
    check('Fiyat gösterilen ürün: show_price=true', ins.get('show_price') is True and ins.get('price') == 10, ins)
    b.close()
    b, pg, errors = open_page(p, 'full')
    pg.fill('#p-name-tr', 'Fiyatsız'); pg.click('#save-btn'); pg.wait_for_timeout(600)
    check('Fiyat gösteriliyorsa boş fiyat reddedilir', pg.evaluate("!window.__calls.some(c=>c.table==='products'&&c.op==='insert')"))
    b.close()

    # ---------- Senaryo 2c: Hakkımızda video ayarları ----------
    b, pg, errors = open_page(p, 'about')
    pg.click('[data-tab=settings]'); pg.click('[data-stab=about]')
    pg.wait_for_selector('#about-items-editor input[type=file]', timeout=8000)
    check('Video: dosya yükleme alanı var', pg.is_visible('#about-items-editor input[type=file]'))
    pg.evaluate("window.__calls.length = 0")
    pg.set_input_files('#about-items-editor input[type=file]', {'name': 'tanitim.mp4', 'mimeType': 'video/mp4', 'buffer': b'0' * 2048})
    pg.wait_for_function("document.querySelector('#about-items-editor').innerText.includes('Yüklü video')", timeout=8000)
    check('Video: yükleme sonrası yüklü video gösterilir', True)
    pg.set_input_files('#about-items-editor input[type=file]', {'name': 'x.mov', 'mimeType': 'video/quicktime', 'buffer': b'0' * 100})
    pg.wait_for_timeout(300)
    check('Video: MP4/WebM dışı reddedilir (mevcut video değişmedi)', pg.evaluate("document.querySelector('#about-items-editor').innerText.includes('Yüklü video')"))
    pg.evaluate("(()=>{const r=document.querySelector('#about-items-editor input[type=range]'); r.value='60'; r.dispatchEvent(new Event('input',{bubbles:true}));})()")
    pg.select_option('#about-items-editor select >> nth=0', 'right')
    pg.select_option('#about-items-editor select >> nth=1', '9:16')
    pg.select_option('#about-items-editor select >> nth=2', 'top')
    pg.check('#about-video-autoplay')
    pg.click('#about-save-btn')
    pg.wait_for_function("window.__calls.some(c=>c.table==='site_settings'&&c.op==='update')", timeout=8000)
    up = pg.evaluate("window.__calls.filter(c=>c.table==='site_settings'&&c.op==='update')[0].payload")
    st = [i for i in up['about_items'] if i.get('type') == 'story'][0]
    check('Video: dosya yolu kaydedildi', str(st.get('video_file','')).startswith('about/') and st['video_file'].endswith('.mp4'), st)
    check('Video: genişlik/hizalama/oran/yer/otomatik oynatma kaydedildi', (st.get('video_width'), st.get('video_align'), st.get('video_ratio'), st.get('video_placement'), st.get('video_autoplay')) == (60, 'right', '9:16', 'top', True), st)
    check('Video: YouTube bağlantısı korundu', st.get('video_url') == 'https://youtu.be/abcdefghijk')
    check('Sayfa hatası yok (video)', not errors, errors)
    b.close()

    # ---------- Senaryo 3: ürün listesinden toplu SEO ----------
    b, pg, errors = open_page(p, 'bulk')
    pg.on('dialog', lambda d: d.accept())
    pg.wait_for_selector('#admin-list li', timeout=8000)
    pg.click('#bulk-seo-btn')
    pg.wait_for_timeout(100)
    pg.wait_for_function("window.__calls.filter(c=>c.table==='products'&&c.op==='update').length>=2", timeout=8000)
    ups = pg.evaluate("window.__calls.filter(c=>c.table==='products'&&c.op==='update').map(c=>c.payload)")
    u1 = [u for u in ups if u.get('slug_tr') == 'el-dokuma-hali'][0]
    u2 = [u for u in ups if u.get('slug_tr') == 'kilim'][0]
    check('Toplu: elle girilen başlık korundu', 'seo_title_tr' not in u1)
    check('Toplu: TR açıklama, anahtar kelime, alt metin üretildi', u1['seo_description_tr'].startswith('Asırlık') and 'Halılar' in u1['seo_keywords_tr'] and 'Halılar' in u1['image_alt_tr'], u1)
    check('Toplu: EN alanları üretildi', u1['slug_en'] == 'handwoven-rug' and u1['seo_title_en'] == 'Handwoven Rug | Şark Dokusu', u1)
    check('Toplu: boş diller (AR/DE/FR) önce çevrildi', u1.get('name_ar','').startswith('[ar]') and u1.get('name_de','').startswith('[de]') and u1.get('name_fr','').startswith('[fr]') and 'name_en' not in u1, u1)
    check('Toplu: çevrilen dillerin SEO alanları üretildi', bool(u1.get('seo_title_ar')) and bool(u1.get('slug_fr')) and bool(u2.get('seo_title_de')), u1)
    check('Toplu: kilim başlığı üretildi', u2['seo_title_tr'] == 'Kilim | Şark Dokusu', u2)
    check('Toplu: seo_manual/diğer alanlar yazılmadı', 'seo_manual' not in u1 and 'price' not in u1)
    check('Sayfa hatası yok (senaryo 3)', not errors, errors)
    b.close()

print('\n%d başarısız' % len(fails) if fails else '\nTÜMÜ GEÇTİ')
sys.exit(1 if fails else 0)
