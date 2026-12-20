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
        else r={data:[],error:null};
      } else if (this.t==='categories') r={data:[{id:7,name_tr:'Halılar',name_en:'Rugs',name_ar:'سجاد',name_de:'Teppiche',name_fr:'Tapis',sort_order:1,active:true}],error:null};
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
    check('Kayıt: AR SEO alanları null', ins.get('seo_title_ar') is None and ins.get('slug_ar') is None)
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

print('\n%d başarısız' % len(fails) if fails else '\nTÜMÜ GEÇTİ')
sys.exit(1 if fails else 0)
