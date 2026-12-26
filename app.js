const C=window.SUPABASE,$=i=>document.getElementById(i);let S=null,jobs=[],reqs=[],trs=[],site={},editing=null,fromReq=null;
const say=m=>{$('msg').textContent=m;clearTimeout(say.t);say.t=setTimeout(()=>$('msg').textContent='',3500)};
const auth=async(g,b)=>{const r=await fetch(C.url+'/auth/v1/token?grant_type='+g,{method:'POST',headers:{apikey:C.key,'Content-Type':'application/json'},body:JSON.stringify(b)});if(!r.ok)throw Error('E-posta veya şifre yanlış.');return r.json()};
async function call(path,method='GET',body,h={},again=true){const file=body instanceof Blob;
const r=await fetch(C.url+path,{method,cache:'no-store',headers:{apikey:C.key,Authorization:'Bearer '+S.access_token,...(file?{}:{'Content-Type':'application/json'}),Prefer:'return=representation',...h},body:file?body:body&&JSON.stringify(body)});
if(r.status===401&&again){S=await auth('refresh_token',{refresh_token:S.refresh_token});return call(path,method,body,h,false)}
if(!r.ok)throw Error('İşlem yapılamadı ('+r.status+'). SQL dosyaları çalıştırıldı mı?');const x=await r.text();return x?JSON.parse(x):[]}
const db=(p,m,b,h)=>call('/rest/v1/'+p,m,b,h);
const need=x=>{if(!x.length)throw Error('Yetki yok: hesabınız admins listesinde değil.')};
const run=async f=>{try{await f();await load();say('Tamam')}catch(e){say(e.message)}};
function el(tag,text,props){const e=document.createElement(tag);if(text)e.textContent=text;return Object.assign(e,props)}
function btn(t,f){return el('button',t,{type:'button',onclick:f})}
function del(f){const b=btn('Sil',()=>{if(!b.armed){b.armed=1;b.textContent='Emin misiniz?';return}run(f)});return b}
function card(box,text,...kids){const c=el('div','',{className:'c'}),d=el('div',text);d.style.whiteSpace='pre-line';c.append(d,...kids);$(box).append(c)}
const day=s=>s?s.split('-').reverse().join('.'):'',tl=n=>Number(n).toLocaleString('tr-TR')+' ₺',today=()=>new Date().toLocaleDateString('sv-SE');
const ymd=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10).replace(/-/g,'')};
const info=j=>[day(j.s),j.n,j.tel,'Kalan: '+tl(j.fee-j.dep)].filter(Boolean).join('\n');
function iphone(j){const q=v=>v.replace(/[\\;,]/g,'\\$&').replace(/\n/g,'\\n'),d=ymd(j.s,-1);
const x=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HozanRemzi//TR','BEGIN:VEVENT','UID:'+j.id+'@hozanremzi.com','DTSTAMP:'+d+'T000000Z','DTSTART:'+d+'T100000','DTEND:'+d+'T110000','SUMMARY:'+q('Yarın düğün var: '+(j.n||day(j.s))),'DESCRIPTION:'+q(info(j)),'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Yarın düğün var','TRIGGER:PT0M','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');
save(new Blob([x],{type:'text/calendar'}),'dugun-'+j.s+'.ics')}
function save(blob,name){const a=el('a','',{href:URL.createObjectURL(blob),download:name});document.body.append(a);a.click();a.remove()}
function android(j){const d=ymd(j.s,-1);window.open('https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:'Yarın düğün var: '+(j.n||day(j.s)),dates:d+'T100000/'+d+'T110000',ctz:'Europe/Istanbul',details:info(j)}),'_blank','noopener')}
function fill(j){const f=$('jf');f.reset();for(const k of['s','e','n','tel','fee','dep'])if(j[k]!=null)f[k].value=j[k]}
$('jf').onreset=()=>{editing=fromReq=null;$('jh').textContent='Yeni düğün'};
$('jf').onsubmit=ev=>{ev.preventDefault();const f=ev.target,j={s:f.s.value,e:f.e.value||f.s.value,n:f.n.value,tel:f.tel.value,fee:+f.fee.value,dep:+f.dep.value};
if(j.e<j.s||j.dep>j.fee)return say('Tarihi veya kaporayı kontrol edin.');
if(jobs.some(k=>k.id!==editing&&k.s<=j.e&&k.e>=j.s))return say('Bu tarihte zaten düğün var.');
run(async()=>{need(editing?await db('jobs?id=eq.'+editing,'PATCH',j):await db('jobs','POST',{id:'j'+Date.now(),...j}));
if(fromReq)need(await db('requests?id=eq.'+fromReq,'PATCH',{status:'tutuldu'}));f.reset()})};
function view(v){document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==v);document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v))}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>view(b.dataset.v));
const move=(k,d)=>run(async()=>{const l=[...trs];if(!l[k+d])return;[l[k],l[k+d]]=[l[k+d],l[k]];for(const[i,x]of l.entries())if(x.pos!==i+1)need(await db('tracks?id=eq.'+x.id,'PATCH',{pos:i+1}))});
function draw(){$('reqs').textContent=reqs.length?'':'Henüz talep yok.';
reqs.forEach(r=>{const booked=r.status==='tutuldu',c=el('input','',{type:'checkbox',checked:booked,disabled:booked});c.style.width='auto';
c.onchange=()=>{fill({s:r.d,n:r.name+' / '+r.city,tel:r.tel});fromReq=r.id;$('jh').textContent='Talebi düğüne çevir: ücreti yazıp kaydedin';view('job');c.checked=false;scrollTo(0,0)};
const l=el('label');l.append(c,' Düğün tutuldu');
card('reqs',[day(r.d)+' · '+r.city,r.name+' · '+r.tel,r.note].filter(Boolean).join('\n'),l,el('a','WhatsApp',{className:'b',target:'_blank',rel:'noopener',href:'https://wa.me/'+r.tel.replace(/\D/g,'').replace(/^00/,'').replace(/^0/,'90')}),del(async()=>need(await db('requests?id=eq.'+r.id,'DELETE'))))});
$('jobs').textContent='';let rest=0;
jobs.forEach(j=>{const active=j.e>=today();if(active)rest+=j.fee-j.dep;
card('jobs',(active?'🟢 Aktif':'✔ Geçti')+'\n'+info(j)+'\nÜcret: '+tl(j.fee)+' · Kapora: '+tl(j.dep),btn('🍏 iPhone hatırlat',()=>iphone(j)),btn('🤖 Android hatırlat',()=>android(j)),btn('Düzenle',()=>{fill(j);editing=j.id;$('jh').textContent='Düğünü düzenle';scrollTo(0,0)}),del(async()=>need(await db('jobs?id=eq.'+j.id,'DELETE'))))});
$('sum').textContent='Aktif düğünlerden alınacak: '+tl(rest);
$('trs').textContent='';trs.forEach((x,k)=>{const href=x.kind==='yt'?'https://www.youtube.com/watch?v='+x.src:x.src;
card('trs',(k+1)+'. '+x.title,el('a','Aç',{className:'b',href,target:'_blank',rel:'noopener'}),btn('↑',()=>move(k,-1)),btn('↓',()=>move(k,1)),
btn('Başlık',()=>{const i=el('input','',{value:x.title}),c=$('trs').children[k];c.append(i,btn('Kaydet',()=>run(async()=>need(await db('tracks?id=eq.'+x.id,'PATCH',{title:i.value})))))}),
del(async()=>need(await db('tracks?id=eq.'+x.id,'DELETE'))))})}
async function load(){[reqs,jobs,trs]=await Promise.all([db('requests?select=*&order=created_at.desc'),db('jobs?select=id,s,e,n,tel,fee,dep&order=s'),db('tracks?select=*&order=pos,id')]);draw()}
const addTrack=r=>db('tracks?on_conflict=src','POST',{...r,pos:trs.length+1},{Prefer:'resolution=merge-duplicates,return=representation'}).then(need);
$('mf').onsubmit=ev=>{ev.preventDefault();const f=ev.target,u=f.u.value.trim(),id=(u.match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([\w-]{11})/)||[])[1];
if(!u.startsWith('https://'))return say('Link https:// ile başlamalı.');
run(async()=>{await addTrack({kind:id?'yt':'link',src:id||u,title:f.t.value||new URL(u).hostname.replace('www.','')});f.reset()})};
$('mp3').onchange=ev=>run(async()=>{say('Yükleniyor…');for(const file of ev.target.files){const n=Date.now()+(/m4a$/i.test(file.name)?'.m4a':'.mp3');
await call('/storage/v1/object/songs/'+n,'POST',file,{'Content-Type':file.type||'audio/mpeg'});await addTrack({kind:'mp3',src:C.url+'/storage/v1/object/public/songs/'+n,title:file.name.replace(/\.\w+$/,'')});trs.length++}ev.target.value=''});
const F={phone:'Telefon / WhatsApp (Türkiye, 90 ile)',intl:'Yurt dışı WhatsApp (ülke koduyla)',instagram:'Instagram linki',tiktok:'TikTok linki',facebook:'Facebook linki',youtube:'YouTube kanal linki',title:'Google başlığı (60 karaktere kadar)',desc:'Google açıklaması (160 karaktere kadar)',keys:'Anahtar kelimeler',gverify:'Google doğrulama kodu (yalnızca content="..." içi veya tüm etiket)'};
for(const[k,l]of Object.entries(F)){const lb=el('label',l);lb.append(el(k==='desc'?'textarea':'input','',{id:'s_'+k}));$('sfields').append(lb)}
$('sf').onsubmit=ev=>{ev.preventDefault();const s={};for(const k in F){let v=$('s_'+k).value.trim();
if(k==='phone'||k==='intl'){v=v.replace(/\D/g,'').replace(/^00/,'').replace(/^0/,'90');if(v.length===10&&v[0]==='5')v='90'+v}
else if(k==='gverify')v=(v.match(/content=["']([^"']+)/)||[0,v])[1];
else if(v&&['instagram','tiktok','facebook','youtube'].includes(k))v='https://'+v.replace(/^https?:\/\//i,'');
if(v)s[k]=v}
run(async()=>{need(await db('site?on_conflict=id','POST',{id:1,data:s},{Prefer:'resolution=merge-duplicates,return=representation'}));site=s})};
$('dl').onclick=async()=>{const d=new DOMParser().parseFromString(await(await fetch('../index.html',{cache:'no-store'})).text(),'text/html');
const meta=(a,n,v)=>{if(!v)return;let m=d.querySelector(`meta[${a}="${n}"]`);if(!m){m=d.createElement('meta');m.setAttribute(a,n);d.head.append(m)}m.content=v};
if(site.title)d.title=site.title;meta('property','og:title',site.title);meta('name','description',site.desc);meta('property','og:description',site.desc);meta('name','keywords',site.keys);meta('name','google-site-verification',site.gverify);
save(new Blob(['<!doctype html>\n'+d.documentElement.outerHTML],{type:'text/html'}),'index.html')};
$('npb').onclick=async()=>{if($('np').value.length<8)return say('En az 8 karakter.');try{await call('/auth/v1/user','PUT',{password:$('np').value});$('np').value='';say('Şifre değişti')}catch(e){say(e.message)}};
$('login').onsubmit=async ev=>{ev.preventDefault();try{S=await auth('password',{email:$('mail').value.trim(),password:$('pw').value});
site=((await db('site?select=data&id=eq.1'))[0]||{}).data||{};for(const k in F)$('s_'+k).value=site[k]||'';await load();$('pw').value='';$('login').hidden=true;$('app').hidden=false;view('req')}catch(e){say(e.message)}};
$('out').onclick=()=>location.reload();
