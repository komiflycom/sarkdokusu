import json, urllib.parse
from playwright.sync_api import sync_playwright
import os
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..'))
prods=[
 {"id":1,"name":"Halı","name_tr":"Halı","price":120,"stock":5,"active":True,"created_at":"2026-10-01T10:00:00Z","show_price":True},
 {"id":2,"name":"Kilim","name_tr":"Kilim","price":0,"stock":5,"active":True,"created_at":"2026-10-02T10:00:00Z","show_price":False},
 {"id":3,"name":"Cezve","name_tr":"Cezve","price":30,"stock":5,"active":True,"created_at":"2026-10-03T10:00:00Z","show_price":True}]
JS_CARDS="""els=>els.map(x=>{const e=x.closest('li');return {t:x.textContent,p:e.querySelector('.price').textContent,b:e.querySelector('.btn-wa').textContent,h:e.querySelector('.btn-wa').href}})"""
def run(with_col):
    with sync_playwright() as p:
        b=p.chromium.launch(); pg=b.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        def route(r):
            u=r.request.url
            if '/rest/v1/products' in u:
                if not with_col and 'show_price' in u:
                    r.fulfill(status=400,body=json.dumps({"code":"42703","message":"column products.show_price does not exist"}),content_type='application/json')
                else:
                    rows=prods if with_col else [{k:v for k,v in x.items() if k!='show_price'} for x in prods]
                    r.fulfill(body=json.dumps(rows),content_type='application/json')
            elif '/rest/v1/' in u: r.fulfill(body='[]',content_type='application/json')
            elif u.startswith('file://'): r.continue_()
            else: r.abort()
        pg.route('**/*',route)
        pg.goto('file://'+ROOT+'/index.html'); pg.wait_for_selector('.card-title',timeout=8000)
        cards=pg.eval_on_selector_all('.card-title',JS_CARDS)
        pg.select_option('#sort-select','price_asc'); pg.wait_for_timeout(300)
        asc=pg.eval_on_selector_all('.card-title',"els=>els.map(e=>e.textContent)")
        pg.select_option('#sort-select','price_desc'); pg.wait_for_timeout(300)
        desc=pg.eval_on_selector_all('.card-title',"els=>els.map(e=>e.textContent)")
        b.close(); return cards,asc,desc,errs
fails=[]
def check(n,c):
    print(('PASS ' if c else 'FAIL ')+n)
    if not c: fails.append(n)
c,a,d,e=run(True)
k=[x for x in c if x['t']=='Kilim'][0]; h=[x for x in c if x['t']=='Halı'][0]
check('Vitrin: gizli fiyatlı üründe fiyat yerine "WhatsApp\'tan yazın"', 'WhatsApp' in k['p'] and '$' not in k['p'])
check('Vitrin: gizli fiyatlı ürünün düğmesi "Fiyat sor"', 'Fiyat sor' in k['b'])
check('Vitrin: gizli fiyatlı ürünün WhatsApp mesajında fiyat sorulur', 'fiyat bilgisini' in urllib.parse.unquote(k['h']) and 'Fiyat: $' not in urllib.parse.unquote(k['h']))
check('Vitrin: fiyatı açık ürün normal', '$120' in h['p'] and 'sipariş' in h['b'])
check('Vitrin: fiyat sıralamasında gizli ürün sonda', a[-1]=='Kilim' and d[-1]=='Kilim')
check('Vitrin: sayfa hatası yok', not e)
c,a,d,e=run(False)
check('Vitrin: show_price sütunu yoksa vitrin yine açılır', len(c)==3 and not e)
import sys; sys.exit(1 if fails else 0)
