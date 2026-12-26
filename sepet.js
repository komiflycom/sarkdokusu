/* Sepet: ürünler tarayıcıda tutulur, sipariş WhatsApp'tan iletilir. Fiyatlar her açılışta güncel okunur. */
(function () {
  var C = window.SARK_CONFIG || {}, KEY = 'sark_sepet';
  var T = {
    tr: { add: 'Sepete ekle', added: 'Sepete eklendi', cart: 'Sepet', empty: 'Sepetiniz boş.', send: "Sepeti WhatsApp'tan ilet", total: 'Toplam', ask: 'Fiyat sorulacak', note: 'Kargo ücreti dahil değildir.', hello: 'Merhaba, aşağıdaki ürünleri sipariş etmek istiyorum:', del: 'Sil', close: 'Kapat', out: 'Tükendi', err: 'Ürünler yüklenemedi. Tekrar deneyin.' },
    en: { add: 'Add to cart', added: 'Added to cart', cart: 'Cart', empty: 'Your cart is empty.', send: 'Send cart via WhatsApp', total: 'Total', ask: 'Price on request', note: 'Shipping is not included.', hello: 'Hello, I would like to order these items:', del: 'Remove', close: 'Close', out: 'Sold out', err: 'Could not load products. Please try again.' },
    ar: { add: 'أضف إلى السلة', added: 'تمت الإضافة', cart: 'السلة', empty: 'سلتك فارغة.', send: 'أرسل السلة عبر واتساب', total: 'المجموع', ask: 'السعر عند الطلب', note: 'الشحن غير مشمول.', hello: 'مرحبًا، أود طلب المنتجات التالية:', del: 'حذف', close: 'إغلاق', out: 'نفدت الكمية', err: 'تعذر تحميل المنتجات. حاول مرة أخرى.' },
    de: { add: 'In den Warenkorb', added: 'Hinzugefügt', cart: 'Warenkorb', empty: 'Ihr Warenkorb ist leer.', send: 'Warenkorb per WhatsApp senden', total: 'Summe', ask: 'Preis auf Anfrage', note: 'Zzgl. Versand.', hello: 'Hallo, ich möchte folgende Artikel bestellen:', del: 'Entfernen', close: 'Schließen', out: 'Ausverkauft', err: 'Produkte konnten nicht geladen werden.' },
    fr: { add: 'Ajouter au panier', added: 'Ajouté au panier', cart: 'Panier', empty: 'Votre panier est vide.', send: 'Envoyer le panier via WhatsApp', total: 'Total', ask: 'Prix sur demande', note: 'Livraison non comprise.', hello: 'Bonjour, je souhaite commander ces articles :', del: 'Retirer', close: 'Fermer', out: 'Épuisé', err: 'Impossible de charger les produits.' }
  };
  function lang() { var l = document.documentElement.lang; return T[l] ? l : 'tr'; }
  function t(k) { return T[lang()][k]; }
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  var cart = read();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) { /* sessiz */ } badge(); }
  function el(tag, text, css) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (css) e.style.cssText = css; return e; }
  var BTN = 'font:inherit;cursor:pointer;border-radius:8px;border:1px solid #8a5a3b;background:#fff;color:#2b2420;padding:6px 12px';
  var fab, panel;
  function badge() {
    if (!fab) return;
    var n = Object.keys(cart).reduce(function (s, k) { return s + cart[k]; }, 0);
    fab.textContent = t('cart') + ' (' + n + ')';
    fab.hidden = !n;
  }
  function get(q) {
    return fetch(C.supabaseUrl + '/rest/v1/' + q, { headers: { apikey: C.supabaseKey } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function close() { if (panel) { panel.remove(); panel = null; } }
  function open() {
    close();
    panel = el('div', null, 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45)');
    var box = el('div', null, 'position:absolute;top:0;bottom:0;inset-inline-end:0;width:min(420px,100%);background:#fff;color:#2b2420;padding:18px;overflow-y:auto;box-sizing:border-box');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', t('cart'));
    var x = el('button', t('close'), BTN + ';float:inline-end');
    x.type = 'button'; x.onclick = close;
    box.appendChild(x); box.appendChild(el('h2', t('cart'), 'margin:0 0 16px'));
    var body = el('div', '…'); box.appendChild(body);
    panel.appendChild(box);
    panel.addEventListener('click', function (e) { if (e.target === panel) close(); });
    document.body.appendChild(panel);
    var ids = Object.keys(cart);
    if (!ids.length) { body.textContent = t('empty'); return; }
    Promise.all([
      get('products?select=*&active=eq.true&id=in.(' + ids.map(encodeURIComponent).join(',') + ')'),
      get('site_settings?select=*&id=eq.1').catch(function () { return []; })
    ]).then(function (res) { render(body, res[0], res[1][0] || {}); })
      .catch(function () { body.textContent = t('err'); });
  }
  function render(body, products, settings) {
    var l = lang(), rate = l === 'tr' ? Number(window.SARK_TRY_RATE || (settings.shipping_config || {}).try_rate) || 0 : 0;
    var money = new Intl.NumberFormat(l === 'tr' ? 'tr-TR' : 'en-US', { style: 'currency', currency: rate ? 'TRY' : 'USD' });
    var total = 0, lines = [];
    body.textContent = '';
    /* Silinmiş / yayından kalkmış ürünleri sepetten çıkar */
    Object.keys(cart).forEach(function (id) { if (!products.some(function (p) { return String(p.id) === id; })) delete cart[id]; });
    products.forEach(function (p) {
      var id = String(p.id), stock = p.stock === null || p.stock === undefined || p.stock === '' ? Infinity : Number(p.stock);
      var name = p['name_' + l] || p.name_tr || p.name || id;
      var code = 'SD-' + id.padStart(4, '0');
      var hidden = p.show_price === false || !(Number(p.price) > 0);
      var row = el('div', null, 'border-bottom:1px solid #eadfd2;padding:10px 0');
      row.appendChild(el('strong', name, 'display:block'));
      if (stock <= 0) row.appendChild(el('span', t('out'), 'color:#a33'));
      else {
        cart[id] = Math.min(cart[id], stock);
        var unit = hidden ? 0 : Number(p.price) * (rate || 1), qty = cart[id];
        total += unit * qty;
        row.appendChild(el('span', hidden ? t('ask') : money.format(unit * qty)));
        lines.push('• ' + qty + ' × ' + name + ' (' + code + ') - ' + (hidden ? t('ask') : money.format(unit * qty)));
      }
      var ctl = el('div', null, 'display:flex;gap:8px;align-items:center;margin-top:6px');
      function button(label, aria, fn) { var b = el('button', label, BTN); b.type = 'button'; b.setAttribute('aria-label', aria); b.onclick = function () { fn(); save(); render(body, products.filter(function (q) { return cart[String(q.id)]; }), settings); }; ctl.appendChild(b); }
      if (stock > 0) {
        button('−', '-1', function () { if (cart[id] > 1) cart[id]--; else delete cart[id]; });
        ctl.appendChild(el('span', String(cart[id])));
        button('+', '+1', function () { if (cart[id] < stock) cart[id]++; });
      }
      button(t('del'), t('del'), function () { delete cart[id]; });
      row.appendChild(ctl);
      body.appendChild(row);
    });
    save();
    if (!Object.keys(cart).length) { body.textContent = t('empty'); return; }
    if (!lines.length) return;
    if (total) {
      body.appendChild(el('p', t('total') + ': ' + money.format(total), 'font-weight:700;font-size:18px;margin-bottom:4px'));
      body.appendChild(el('small', t('note')));
    }
    var number = String(settings.whatsapp || C.whatsappNumber || '').replace(/\D/g, '');
    var msg = t('hello') + '\n\n' + lines.join('\n') + (total ? '\n\n' + t('total') + ': ' + money.format(total) : '');
    var send = el('a', t('send'), 'display:block;text-align:center;margin-top:14px;padding:13px;border-radius:10px;background:#1f7a4d;color:#fff;text-decoration:none;font-weight:600');
    send.href = 'https://wa.me/' + number + '?text=' + encodeURIComponent(msg);
    send.target = '_blank'; send.rel = 'noopener';
    body.appendChild(send);
  }
  function label(b) { b.textContent = t('add'); }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-sepet]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute('data-sepet');
    cart = read(); cart[id] = (cart[id] || 0) + 1; save();
    b.textContent = t('added');
    setTimeout(function () { label(b); }, 1200);
  }, true);
  fab = el('button', '', 'position:fixed;inset-inline-start:14px;bottom:14px;z-index:9999;font:inherit;font-weight:600;cursor:pointer;border:0;border-radius:999px;padding:13px 18px;background:#8a5a3b;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.3)');
  fab.type = 'button'; fab.onclick = open;
  document.body.appendChild(fab);
  badge();
  window.addEventListener('storage', function () { cart = read(); badge(); });
})();
