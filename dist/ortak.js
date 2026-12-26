/* Ürün kodu + ortak veri okuma */
window.sarkKod=function(id){return 'SD-'+String(id).padStart(4,'0');};
(function(){
  var C=window.SARK_CONFIG||{};
  function get(q){return fetch(C.supabaseUrl+'/rest/v1/'+q,{headers:{apikey:C.supabaseKey}}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();});}
  window.sarkVeri=function(){return get('site_settings?id=eq.1&select=*').then(function(a){var s=a[0]||{};
    if(s.whatsapp)C.whatsappNumber=String(s.whatsapp).replace(/\D/g,'');
    if(s.logo_url)C.logo=/^https?:/i.test(s.logo_url)?s.logo_url:C.supabaseUrl+'/storage/v1/object/public/site-assets/'+s.logo_url.replace(/^\/+/,'');
  },function(){}).then(function(){return Promise.all([get('products?select=*&active=eq.true&order=created_at.desc'),get('categories?select=*')]);});};
  window.sarkResim=function(v){return !v?'':/^(https?:|data:)/i.test(v)?v:C.supabaseUrl+'/storage/v1/object/public/product-images/'+v.replace(/^\/+/,'');};
  window.sarkResimler=function(p){var l=p.images;if(typeof l==='string'){try{l=JSON.parse(l);}catch(e){l=null;}}
    if(!l||!l.length)l=[p.image_url,p.image_url_2];return l.filter(Boolean).map(window.sarkResim);};
})();
