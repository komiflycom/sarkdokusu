/* Alt bilgi: adres, sosyal medya, Google ve Apple Haritalar. Veriler yönetici panelinden okunur. */
(function () {
  var C = window.SARK_CONFIG || {};
  var L = {
    tr: ['İletişim', 'Google Haritalar', 'Apple Haritalar (iPhone)', 'Konumumuz'],
    en: ['Contact', 'Google Maps', 'Apple Maps (iPhone)', 'Our location'],
    ar: ['تواصل معنا', 'خرائط Google', 'خرائط Apple (آيفون)', 'موقعنا'],
    de: ['Kontakt', 'Google Maps', 'Apple Karten (iPhone)', 'Unser Standort'],
    fr: ['Contact', 'Google Maps', 'Plans Apple (iPhone)', 'Notre adresse']
  };
  var ICON = {
    Instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6"/>',
    Facebook: '<path d="M15 3h-2a4 4 0 0 0-4 4v3H6v4h3v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z"/>',
    YouTube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
    WhatsApp: '<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.6-5.2A8.5 8.5 0 1 1 21 11.5z"/>'
  };
  function lang() { var l = document.documentElement.lang; return L[l] ? l : 'tr'; }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function link(href, text, ext) { var a = el('a', '', text); a.href = href; if (ext !== false) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } return a; }
  function http(v) { v = String(v || '').trim(); return /^https?:\/\//i.test(v) ? v : ''; }
  function social(v, base) { v = String(v || '').trim(); if (!v) return ''; if (http(v)) return v; if (/^(www\.)?[a-z]+\.com\//i.test(v)) return 'https://' + v; return base + v.replace(/^@/, ''); }
  function maps(address, location) {
    var u = http(location), adr = String(address || '').trim();
    var m = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i);
    var point = m ? m[1] + ',' + m[2] : '', q = point || adr;
    var isApple = /maps\.apple/i.test(u), isEmbed = /\/maps\/embed/.test(u);
    return {
      google: u && !isApple && !isEmbed ? u : (q ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : ''),
      apple: isApple ? u : (q ? 'https://maps.apple.com/?q=' + encodeURIComponent(adr || q) + (point ? '&ll=' + point : '') : ''),
      embed: isEmbed ? u : (q ? 'https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&output=embed' : '')
    };
  }
  window.sarkHarita = maps;
  function buttons(m) {
    var box = el('div', 'sf-maps'), t = L[lang()];
    if (m.google) box.appendChild(link(m.google, t[1]));
    if (m.apple) box.appendChild(link(m.apple, t[2]));
    return box;
  }
  var data = null;
  function render() {
    if (!data) return;
    var s = data, items = s.about_items, t = L[lang()];
    try { if (typeof items === 'string') items = JSON.parse(items); } catch (e) { items = []; }
    var story = (Array.isArray(items) ? items : []).filter(function (i) { return i && i.type === 'story'; })[0] || {};
    var m = maps(s.address, story.location_url);

    /* Hakkımızda sayfasındaki iletişim kutusuna da harita düğmeleri */
    var info = document.querySelector('.about-contact-info');
    if (info && !info.querySelector('.sf-maps') && (m.google || m.apple)) info.appendChild(buttons(m));

    var grid = document.querySelector('.site-footer .footer-grid'), target = grid;
    var about = document.querySelector('.about-page-footer');
    if (!target && about) target = about;
    if (!target) return;
    var col = target.querySelector('.sf-col');
    if (!col) {
      if (grid && grid.children.length > 2) { col = grid.children[grid.children.length - 1]; col.classList.add('sf-col'); }
      else { col = el('div', 'sf-col'); target.insertBefore(col, target.firstChild); }
    }
    col.textContent = '';
    col.id = 'iletisim';
    col.appendChild(el('h4', '', t[0]));
    var ul = el('ul', 'sf-contact');
    function row(node) { var li = el('li'); li.appendChild(node); ul.appendChild(li); }
    var wa = String(s.whatsapp || C.whatsappNumber || '').replace(/\D/g, '');
    if (s.address) row(el('span', '', s.address));
    if (s.phone) row(link('tel:' + String(s.phone).replace(/[^+\d]/g, ''), s.phone, false));
    if (s.email) row(link('mailto:' + s.email, s.email, false));
    col.appendChild(ul);
    col.appendChild(buttons(m));
    var soc = el('div', 'sf-social');
    [['Instagram', social(s.instagram, 'https://www.instagram.com/')], ['Facebook', social(s.facebook, 'https://www.facebook.com/')],
     ['YouTube', social(s.youtube, 'https://www.youtube.com/@')], ['WhatsApp', wa ? 'https://wa.me/' + wa : '']].forEach(function (x) {
      if (!x[1]) return;
      var a = link(x[1], '');
      a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[x[0]] + '</svg>';
      a.appendChild(document.createTextNode(x[0]));
      soc.appendChild(a);
    });
    col.appendChild(soc);
    /* Gömülü harita (Hakkımızda sayfasında zaten var) */
    if (grid && m.embed && !grid.parentNode.querySelector('.sf-map')) {
      var wrap = el('div', 'sf-map'), f = el('iframe');
      f.src = m.embed; f.loading = 'lazy'; f.title = t[3]; f.referrerPolicy = 'no-referrer-when-downgrade';
      wrap.appendChild(f); grid.parentNode.insertBefore(wrap, grid.nextSibling);
    }
    if (location.hash === '#iletisim') col.scrollIntoView();
  }
  if (C.supabaseUrl) fetch(C.supabaseUrl + '/rest/v1/site_settings?id=eq.1&select=*', { headers: { apikey: C.supabaseKey } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      data = d && d[0];
      render();
      /* Dil değişince ve sayfa içeriği sonradan yenilenince tekrar çiz */
      new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      if (document.querySelector('.about-page')) setTimeout(render, 2500);
    }).catch(function () {});

  /* Statik ürün sayfaları: küçük resimler ve büyütme */
  document.addEventListener('click', function (e) {
    var th = e.target.closest && e.target.closest('.pp-thumb');
    if (th) {
      document.querySelector('.pp-img').src = th.querySelector('img').src;
      Array.prototype.forEach.call(document.querySelectorAll('.pp-thumb'), function (b) { b.setAttribute('aria-current', String(b === th)); });
      return;
    }
    if (e.target.matches && e.target.matches('img.pp-img')) {
      var z = el('div', 'pp-zoom'), im = el('img'), x = el('button', '', '×');
      z.setAttribute('role', 'dialog'); im.src = e.target.src; im.alt = e.target.alt; x.setAttribute('aria-label', 'Kapat / Close');
      z.appendChild(im); z.appendChild(x);
      function close() { z.remove(); document.removeEventListener('keydown', esc); }
      function esc(k) { if (k.key === 'Escape') close(); }
      z.onclick = close; document.addEventListener('keydown', esc);
      document.body.appendChild(z); x.focus();
    }
  });
})();
