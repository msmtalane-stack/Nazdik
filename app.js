(() => {
'use strict';
const cfg = window.NAZDIK_CONFIG || {};
const API = String(cfg.API_BASE || '').replace(/\/$/, '');
const $ = s => document.querySelector(s);
const app = $('#app'), nav = $('#nav'), status = $('#status');
// Keep the primary navigation outside .shell so mobile overflow/layout cannot trap fixed positioning.
if(nav && nav.parentElement !== document.body) document.body.appendChild(nav);
const cities = ['ارومیه','تبریز','تهران','اصفهان','شیراز','مشهد','سنندج','کرمانشاه'];
const cityCenters = {'ارومیه':[37.5527,45.0761],'تبریز':[38.0962,46.2738],'تهران':[35.6892,51.3890],'اصفهان':[32.6546,51.6680],'شیراز':[29.5918,52.5837],'مشهد':[36.2605,59.6168],'سنندج':[35.3149,46.9988],'کرمانشاه':[34.3142,47.0650]};
function cityDistanceKm(a,b) {
  const x=cityCenters[a], y=cityCenters[b]; if(!x||!y) return null;
  const rad=n=>n*Math.PI/180, dLat=rad(y[0]-x[0]), dLon=rad(y[1]-x[1]);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(x[0]))*Math.cos(rad(y[0]))*Math.sin(dLon/2)**2;
  return Math.round(6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h)));
}
function approximateDistance(p) {
  const own=S.profile?.city||S.user?.city||'';
  if(!own||!p.city) return 'فاصله نامشخص';
  if(own===p.city) return 'هم‌شهری';
  const km=cityDistanceKm(own,p.city);
  return km===null?'فاصله نامشخص':`حدود ${km.toLocaleString('fa-IR')} کیلومتر بین مراکز شهرها`;
}
const STORE = 'nazdik-session-v3';
let avatarData = ''; try { avatarData = localStorage.getItem('nazdik-avatar-v1') || ''; } catch (_) {}
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (_) {}
let S = {
  page: 'home', discoveryStage:'precision', token: saved.token || '', user: saved.user || null, demo: saved.demo === true,
  demoOtpMode: false,
  profile: null, profiles: [], chats: [], messages: [], hasMoreMessages:false, loadingOlder:false, plans: [],
  subscription: null, freeChats: null, adminReports: [], adminSettings: null, adminPayments: [], adminVerifications: [], presenceMode:'online', city: 'همه شهرها', gender: 'همه جنسیت‌ها',
  selected: null, selectedOtherId: null, selectedName: '', preview: false, incomingCall: null, registerStep:1, demoPhone:'', searchInterests:localStorage.getItem('nazdik-search-interests')||'', minAge:18, maxAge:99, minHeightFilter:'', maxHeightFilter:'', searchFiltersOpen:false, searchHasRun:false, searchLoading:false
};
let lastRenderedPage = null;
const normalizeIdentifier = value => String(value || '').trim().toLowerCase().replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\s-]/g, '');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn = (label, action, cls='') => `<button type="button" class="${cls}" data-action="${action}">${label}</button>`;
const field = (label, id, placeholder='', type='text', value='') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="${type}" placeholder="${placeholder}" value="${esc(value)}" ${type==='number'?'min="0"':''}></div>`;
const select = (label, id, values, value='') => `<div class="field"><label for="${id}">${label}</label><select id="${id}">${values.map(v=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(v)}</option>`).join('')}</select></div>`;
function notify(message) { if (typeof window.showToast === 'function') window.showToast(message); else window.alert(message); }
if('serviceWorker' in navigator && window.isSecureContext){navigator.serviceWorker.register('./sw.js').catch(()=>{});navigator.serviceWorker.addEventListener('message',event=>{const d=event.data||{};if(d.type==='OPEN_NAZDIK_CHAT'&&d.chatId)openChat(d.chatId,d.otherId,d.name);});}
let notificationBaselineReady=false, notificationPollBusy=false;
const knownLatestMessages=new Map();
function notificationsSupported(){return 'Notification' in window && window.isSecureContext;}
async function enableNotifications(){
  if(!notificationsSupported()){notify('اعلان مرورگر در این محیط پشتیبانی نمی‌شود؛ نزدیک را از مرورگر به‌روز و در اتصال امن باز کن.');return;}
  try{
    const permission=await Notification.requestPermission();
    if(permission==='granted'){notify('اعلان پیام‌های نزدیک فعال شد.');pollIncomingMessages(true);}
    else notify('اجازه اعلان داده نشد. از تنظیمات مرورگر، اعلان‌های نزدیک را فعال کن.');
    if(S.page==='chats')render();
  }catch(_){notify('فعال‌سازی اعلان‌ها در این مرورگر ممکن نشد.');}
}
function sendMessageNotification(chat){
  if(!notificationsSupported()||Notification.permission!=='granted')return;
  if(S.page==='chat'&&String(S.selected)===String(chat.id)&&document.visibilityState==='visible')return;
  const title='پیام جدید از '+(chat.name||'کاربر نزدیک');
  const body=String(chat.last_message||'یک پیام جدید دریافت کردی').slice(0,120);
  const options={body,tag:'nazdik-message-'+chat.id,renotify:true,data:{chatId:String(chat.id),otherId:String(chat.other_id||''),name:String(chat.name||'گفت‌وگو')}};
  if('serviceWorker' in navigator){
    navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,options)).catch(()=>{try{new Notification(title,options);}catch(_){}});
  }else{try{new Notification(title,options);}catch(_){}}
}
async function pollIncomingMessages(forceBaseline=false){
  if(notificationPollBusy||!S.token||S.demo||!navigator.onLine)return;
  notificationPollBusy=true;
  try{
    const d=await api('/api/chats'), chats=d.chats||[];
    if(!notificationBaselineReady||forceBaseline){
      knownLatestMessages.clear();
      chats.forEach(c=>knownLatestMessages.set(String(c.id),String(c.last_message_id||'')));
      notificationBaselineReady=true;
    }else{
      for(const chat of chats){
        const id=String(chat.id),latest=String(chat.last_message_id||''),previous=knownLatestMessages.get(id);
        if(latest&&(previous===undefined||latest!==previous)&&String(chat.last_sender_id)!==String(S.user?.id))sendMessageNotification(chat);
        knownLatestMessages.set(id,latest);
      }
    }
    if(S.page==='chats'){S.chats=chats;S.freeChats=d.freeChats||S.freeChats;render();}
  }catch(_){}
  finally{notificationPollBusy=false;}
}
function setStatus(message) { if (status) status.textContent = message; }
function updateConnectionState(state) {
  const el=document.getElementById('connectionState');
  if(!el)return;
  const labels={online:'آنلاین',connecting:'در حال اتصال',reconnecting:'قطع اتصال · تلاش مجدد…',offline:'قطع اینترنت · در انتظار اتصال'};
  el.textContent=labels[state]||labels.connecting;
  el.dataset.state=state;
  el.setAttribute('aria-label','وضعیت اتصال: '+el.textContent);
  el.title=state==='offline'?'اینترنت قطع است؛ از حساب خارج نمی‌شوی.':state==='reconnecting'?'سرور در دسترس نیست؛ برنامه خودکار دوباره تلاش می‌کند.':state==='connecting'?'در حال بررسی اتصال به سرور':'اتصال به سرور برقرار است';
}

function persist() { try { localStorage.setItem(STORE, JSON.stringify({token:S.token,user:S.user,demo:S.demo===true})); } catch (_) {} }
async function api(path, body, method, extraHeaders = {}) {
  if (!API) throw new Error('آدرس سرور در config.js تنظیم نشده است.');
  const verb = method || (body === undefined ? 'GET' : 'POST');
  const headers = { 'Accept':'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
  Object.assign(headers, extraHeaders || {});
  let response;
  try { response = await fetch(API + path, { method:verb, headers, body:body === undefined ? undefined : JSON.stringify(body) }); }
  catch (_) { updateConnectionState(navigator.onLine?'reconnecting':'offline'); throw new Error('اتصال به سرور قطع است؛ برنامه باز می‌ماند و دوباره تلاش می‌کند.'); }
  updateConnectionState(response.status>=500?'reconnecting':'online');
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || `درخواست ناموفق بود (${response.status})`);
    error.status = response.status; error.code = data.code || null; throw error;
  }
  return data;
}
function query(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k,v]) => { if (v !== '' && v !== null && v !== undefined) search.set(k, String(v)); });
  return search.toString();
}
const TERMS_VERSION = '1.0';
function termsStorageKey() { return 'nazdik-terms-v' + TERMS_VERSION + '-' + String(S.user?.id || S.user?.phone || 'account'); }
function hasAcceptedTerms() { try { return localStorage.getItem(termsStorageKey()) === 'accepted'; } catch (_) { return false; } }
function requireLogin() { if (S.token) return true; S.page='login'; render(); return false; }
function navState() {
  if (!nav) return;
  nav.classList.toggle('hidden', !['discover','chats','plans','profile','chat','settings','admin'].includes(S.page));
  nav.querySelectorAll('[data-owner-only="true"]').forEach(b => b.classList.toggle('hidden', S.user?.role !== 'owner'));
  nav.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === S.page || (S.page==='chat' && b.dataset.page==='chats')));
}
function conversationStarters(){
  const person=S.profiles.find(p=>p.id===S.selectedOtherId)||{};
  const own=String(S.profile?.interests||'').split(/[،,؛;|/]+/).map(x=>x.trim()).filter(Boolean);
  const theirs=String(person.interests||'').split(/[،,؛;|/]+/).map(x=>x.trim()).filter(Boolean);
  const shared=own.filter(x=>theirs.some(y=>y.toLocaleLowerCase('fa')===x.toLocaleLowerCase('fa')));
  const topics=(shared.length?shared:[...new Set([...own,...theirs])]).slice(0,2);
  const prompts=topics.map(t=>({label:'درباره '+t,text:'دیدم به '+t+' علاقه داری؛ چه چیزی در این موضوع برات جذابه؟'}));
  prompts.push({label:'شروع محترمانه',text:'سلام، خوشحالم فرصت آشنایی پیش اومده. دوست داری از چه موضوعی شروع کنیم؟'});
  prompts.push({label:'علایق و تجربه‌ها',text:'اگه فرصت آزاد داشته باشی، معمولاً دوست داری چطور بگذرونیش؟'});
  return prompts.slice(0,3);
}
function renderDiscoveryProfile(p) {
  const name=esc(p.name||'کاربر'), age=esc(p.age??'—'), city=esc(p.city||''), bio=esc(p.bio||'');
  const photo=p.photo_url?'<img src="'+esc(p.photo_url)+'" alt="">':'♡';
  const interests=p.interests?'<div class="tiny">علاقه‌ها: '+esc(p.interests)+'</div>':'';
  const intent=p.seeking_intent?'<div class="tiny">هدف آشنایی: '+esc(p.seeking_intent)+'</div>':'';
  const shared=Array.isArray(p.shared_interests)&&p.shared_interests.length?'<div class="shared-interest-chip">✦ علایق مشترک: '+esc(p.shared_interests.join('، '))+'</div>':'';
  const reasons=Array.isArray(p.match_reasons)&&p.match_reasons.length?'<div class="tiny match-reasons">'+esc(p.match_reasons.join(' · '))+'</div>':'';
  const score=p.match_score===undefined?'—':Number(p.match_score).toLocaleString('fa-IR');
  const distance=Number.isFinite(p.distance_km)?'حدود '+p.distance_km.toLocaleString('fa-IR')+' کیلومتر از تو':approximateDistance(p);
  const locationText='⌖ موقعیت تقریبی: '+esc(distance)+(p.city?' · '+city:'');
  return '<div class="card profile-card"><div class="avatar">'+photo+'</div><div class="grow"><b>'+name+', '+age+' <span class="presence-dot '+(p.presence_mode==='offline'?'offline':'')+'"></span></b><div class="tiny">'+city+' · '+bio+interests+intent+shared+reasons+'</div><div class="match-score-chip">✦ امتیاز سازگاری تخمینی: '+score+'٪</div></div><div class="profile-location">'+locationText+'</div><div class="profile-actions"><button type="button" data-action="startChat" data-id="'+esc(p.id)+'">گفت‌وگو</button><button type="button" class="secondary" data-action="favorite" data-id="'+esc(p.id)+'">♡</button><button type="button" class="danger" data-action="report" data-id="'+esc(p.id)+'">گزارش</button></div></div>';
}
function renderDiscoverPage() {
  const filterClass='card stack discover-filters'+(S.searchFiltersOpen?'':' hidden');
  const results=S.searchHasRun
    ? '<section class="nearby-results-head"><div><h2>افراد نزدیک تو</h2><p class="muted">نتایج جست‌وجو · '+S.profiles.length.toLocaleString('fa-IR')+' نفر</p></div></section>'+(S.profiles.length?S.profiles.map(renderDiscoveryProfile).join(''):'<div class="empty">نتیجه‌ای پیدا نشد. فیلترها را تغییر بده و دوباره جست‌وجو کن.</div>')
    : '<section class="discover-head search-settings-heading"><div><h2>تنظیمات جست‌وجو</h2><p class="muted">محدوده و ویژگی‌های افراد موردنظرت را انتخاب کن.</p></div></section>';
  const filters='<section class="'+filterClass+'" id="searchSettings" aria-label="فیلترهای جست‌وجو"><div class="filters-panel-head"><b>فیلترهای جست‌وجو</b><div class="filters-head-actions"><button type="button" class="ghost filters-reset" data-action="resetSearchFilters">پاک کردن</button><button type="button" class="gps-search-button" data-action="searchProfiles">⌕ جست‌وجو</button></div></div>'+
    select('شهر','cityFilter',['همه شهرها',...cities],S.city)+select('جنسیت','genderFilter',['همه جنسیت‌ها','زن','مرد','دیگر'],S.gender)+
    '<div class="grid2">'+field('حداقل سن','minAge','۱۸','number',String(S.minAge))+field('حداکثر سن','maxAge','۹۹','number',String(S.maxAge))+'</div>'+
    '<div class="grid2">'+field('حداقل قد (سانتی‌متر)','minHeight','مثلاً ۱۵۵','number',String(S.minHeightFilter))+field('حداکثر قد (سانتی‌متر)','maxHeight','مثلاً ۱۹۰','number',String(S.maxHeightFilter))+'</div>'+
    '<div class="field"><label for="searchInterests">علاقه‌های موردنظر</label><input id="searchInterests" placeholder="موسیقی، سفر، ورزش" value="'+esc(S.searchInterests)+'"><small>برای پیشنهاد افراد با علایق مشترک.</small></div>'+
    '<div class="nearby-panel gps-nearby-panel"><div><b><span class="gps-mark">⌖ GPS</span> جست‌وجوی افراد اطراف</b><small>فقط پس از اجازه تو؛ مختصات دقیق در نتایج دیگران نمایش داده نمی‌شود.</small></div><label class="switch"><input id="nearbyEnabled" type="checkbox"><span></span></label></div>'+
    '<div class="field"><label for="radiusKm">شعاع جست‌وجو</label><select id="radiusKm"><option value="5">۵ کیلومتر</option><option value="10">۱۰ کیلومتر</option><option value="25" selected>۲۵ کیلومتر</option><option value="50">۵۰ کیلومتر</option><option value="100">۱۰۰ کیلومتر</option></select></div></section>';
  const backTab='<div class="discover-stage-back"><button type="button" class="secondary precision-return-button" data-action="backToPrecision">↩ بازگشت به آشنایی دقیق</button></div>';
  if(S.searchHasRun) return '<section class="discovery-results-only">'+backTab+results+'</section>';
  return '<section class="discovery-search-only">'+backTab+results+filters+'</section>';
}
function render() {
  if (!app) return;
  app.classList.toggle('register-view', S.page === 'register');
  // Settings are available to all authenticated members; admin remains owner-only.
  if (S.page === 'admin' && S.user?.role !== 'owner') S.page = 'discover';
  navState();
  if (S.page === 'home') {
    app.innerHTML = `<section class="hero home-hero"><span class="eyebrow">NAZDIK · تجربه‌ای تازه برای آشنایی</span><img class="welcome-image" src="${location.pathname.indexOf('/app/')>=0?'../':''}file_00000000d39c8210a6be9c5669f1f11e.png" alt="تصویر صفحه خوش‌آمدگویی نزدیک" loading="eager" decoding="async" fetchpriority="low"><h1>شاید نفر بعدی، همین نزدیکی باشد.</h1><p>یک شروع تازه، با احترام و انتخاب آگاهانه؛ گفت‌وگوهایی واقعی در فضایی امن‌تر و خوش‌ساخت.</p><div class="actions">${btn('همین حالا عضو شو','register')}${btn('ورود به حساب','login','secondary')}</div><div class="hero-footnote">آشنایی با احترام شروع می‌شود.</div></section><div class="grid2 feature-grid"><div class="card feature-card"><span class="feature-icon">✦</span><div><b>انتخاب آگاهانه</b><p class="tiny">پروفایل‌ها و علایق را با دقت بررسی کن.</p></div></div><div class="card feature-card"><span class="feature-icon">♡</span><div><b>گفت‌وگوی محترمانه</b><p class="tiny">مرزهای شخصی و رضایت متقابل مهم‌اند.</p></div></div><div class="card feature-card privacy-feature"><span class="feature-icon">⌖</span><div><b>حریم خصوصی</b><p class="tiny">کنترل اطلاعات و موقعیت با انتخاب توست.</p></div></div><div class="card feature-card"><span class="feature-icon">⛨</span><div><b>ابزارهای ایمنی</b><p class="tiny">امکان مسدودسازی و گزارش رفتار نامناسب.</p></div></div></div><div class="home-terms">ویژه افراد بالای ۱۸ سال · احترام، رضایت متقابل و رعایت حریم خصوصی الزامی است.</div>`;
  } else if (S.page === 'register') {
    app.innerHTML = `<section class="auth-panel auth-panel-wide"><span class="eyebrow">ثبت‌نام در نزدیک</span><h2>حساب خودت را بساز</h2><p class="muted">برای تأیید حساب، یک کد شش‌رقمی به شماره موبایلت ارسال می‌شود. کد تا ۱۰ دقیقه اعتبار دارد.</p>
      <div class="field"><label for="identifier">شماره موبایل</label><input id="identifier" type="tel" inputmode="tel" autocomplete="tel" maxlength="14" placeholder="09xxxxxxxxx"></div>
      ${field('نام نمایشی','displayName','نامی که دیگران می‌بینند')}
      <div class="grid2">${field('سن','age','۱۸ تا ۹۹','number')}${select('جنسیت','gender',['زن','مرد','دیگر'],'')}</div>
      ${select('شهر','city',cities,'ارومیه')}
      <label class="checkline"><input id="adult" type="checkbox"><span>۱۸ سال یا بیشتر دارم و شرایط استفاده را می‌پذیرم.</span></label>
      <div class="field"><label for="authCode">کد تأیید شش‌رقمی</label><input id="authCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9۰-۹٠-٩]{6}" placeholder="کد پیامک‌شده"></div>
      <div class="otp-actions"><div class="otp-send-row"><button type="button" class="otp-send" data-action="sendRegisterCode" ${cfg.SMS_ENABLED===true?'':'disabled'}>ارسال کد تأیید</button><button type="button" class="otp-resend" data-action="resendRegisterCode" ${cfg.SMS_ENABLED===true?'':'disabled'}>ارسال مجدد کد</button></div><button type="button" class="otp-verify" data-action="verifyRegisterCode" ${cfg.SMS_ENABLED===true?'':'disabled'}>تأیید کد و ساخت حساب</button>${btn('بازگشت به صفحه اصلی','home','otp-back')}</div>
      <p class="auth-legal">${cfg.SMS_ENABLED===true?'کد را در اختیار هیچ‌کس قرار نده. ثبت‌نام فقط برای افراد ۱۸ سال به بالا مجاز است.':'ارسال پیامک پس از اتصال پنل پیامک و تنظیم امن سرور فعال می‌شود. ثبت‌نام عمومی هنوز باز نشده است.'}</p></section>`;
  } else if (S.page === 'login') {
    app.innerHTML = `<section class="auth-panel"><span class="eyebrow">NAZDIK · ورود</span><h2>ورود به نزدیک</h2><p class="muted">برای ورود، شماره موبایلی را وارد کن که با آن ثبت‌نام کرده‌ای.</p>
      <div class="field"><label for="identifier">شماره موبایل</label><input id="identifier" type="tel" inputmode="tel" autocomplete="tel" maxlength="14" placeholder="09xxxxxxxxx"></div>
      <div class="field"><label for="authCode">کد تأیید شش‌رقمی</label><input id="authCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="کد پیامک‌شده"></div>
      <div class="otp-actions"><button type="button" class="otp-send" data-action="sendLoginCode">دریافت کد آزمایشی</button><button type="button" class="otp-verify" data-action="verifyLoginCode">تأیید و ورود</button></div>
      <p class="auth-legal">${cfg.SMS_ENABLED===true?'کد ورود را فقط در همین صفحه وارد کن.':'حالت آزمایشی: برای ورود کد ۱۲۳۴۵۶ را وارد کن. این ورود فقط روی همین دستگاه است و دسترسی مالک یا پرداخت واقعی نمی‌دهد.'}</p></section>`;
  } else if (S.page === 'terms') {
    app.innerHTML = `<section class="auth-panel terms-panel"><span class="eyebrow">NAZDIK · پیش از ورود</span><h2>قوانین استفاده</h2><p class="muted">استفاده از نزدیک مستلزم رعایت قوانین جاری کشور و احترام به حقوق سایر کاربران است.</p><div class="card terms-copy"><p>مزاحمت، تهدید، کلاهبرداری، جعل هویت و انتشار محتوای غیرقانونی ممنوع است.</p><p>اطلاعات شخصی مطابق سیاست حفظ حریم خصوصی استفاده می‌شود.</p><p>با پذیرش، رعایت این شرایط را متعهد می‌شوید.</p><a href="privacy.html" target="_blank" rel="noopener">مطالعه سیاست حفظ حریم خصوصی</a></div><label class="checkline"><input id="termsAccepted" type="checkbox"><span>متن را مطالعه کردم و می‌پذیرم.</span></label><button type="button" class="otp-verify" data-action="acceptTerms">پذیرش و ورود به نزدیک</button></section>`;
  } else if (S.page === 'discover' && S.discoveryStage === 'precision') {
    app.innerHTML = '<section class="discover-precision"><div id="precisionPreferences"></div></section>';
  } else if (S.page === 'discover' && S.searchLoading) {
    app.innerHTML = `<section class="nearby-loading-screen"><div class="nearby-loader-orbit"><span></span><i>⌖</i></div><span class="nearby-loading-kicker">NAZDIK · SMART DISCOVERY</span><h2>در حال پیدا کردن افراد نزدیک…</h2><p>داریم محدوده انتخابی و فیلترهای تو را بررسی می‌کنیم.</p><div class="nearby-loading-steps"><div class="nearby-step active"><span>✓</span> آماده‌سازی جست‌وجو</div><div class="nearby-step active"><span class="nearby-pulse"></span> بررسی محدوده و موقعیت</div><div class="nearby-step"><span>3</span> مرتب‌سازی پروفایل‌ها</div></div><small>موقعیت دقیق تو یا دیگران در پروفایل نمایش داده نمی‌شود.</small></section>`;
  } else if (S.page === 'discover') {
     app.innerHTML = renderDiscoverPage();
  } else if (S.page === 'chats') {
    app.innerHTML = `${S.incomingCall?`<div class="incoming-call"><div><b>تماس ورودی از ${esc(S.incomingCall.caller_name||'کاربر نزدیک')}</b><small>برای پاسخ وارد گفت‌وگو شو.</small></div><button data-action="openIncomingCall">مشاهده</button><button class="danger" data-action="rejectCall">رد</button></div>`:''}<div class="chats-heading"><h2>گفت‌وگوها</h2><button type="button" class="notification-enable" data-action="enableNotifications">${notificationsSupported()&&Notification.permission==="granted"?"اعلان‌ها فعال‌اند":"فعال‌سازی اعلان پیام‌ها"}</button></div>${S.freeChats ? `<div class="notice">گفت‌وگوهای جدید رایگان باقی‌مانده: ${esc(S.freeChats.unlimited?'نامحدود':S.freeChats.remaining)}</div>` : ''}${S.chats.length ? S.chats.map(c=>`<button type="button" class="card profile-card chat-row" data-action="openChat" data-id="${esc(c.id)}" data-other="${esc(c.other_id)}" data-name="${esc(c.name)}"><div class="avatar">♡</div><div class="grow"><b>${esc(c.name||'کاربر')}</b><div class="tiny">${esc(c.last_message||'برای شروع گفت‌وگو وارد شو')}</div>${Number(c.unread_count)>0?`<span class="unread-count">${Number(c.unread_count).toLocaleString('fa-IR')}</span>`:''}</div>‹</button>`).join('') : `<div class="empty">هنوز گفت‌وگویی نداری. وقتی با یک کاربر واقعی گفت‌وگو را شروع کنی، پیام‌ها اینجا نمایش داده می‌شوند.</div>`}<div class="notice">اطلاعات مالی، رمزها و نشانی منزل را برای افراد ناشناس ارسال نکن.</div>`;
  } else if (S.page === 'chat') {
    app.innerHTML = `<section class="chat-screen"><header class="chat-topbar"><button class="ghost back-chat" data-action="goChats" aria-label="بازگشت">‹</button><div class="avatar small-avatar">♡</div><div class="grow"><b>${esc(S.selectedName||'گفت‌وگو')}</b><small>آخرین وضعیت · گفت‌وگوی خصوصی</small></div><button type="button" class="chat-head-call" data-action="startVideoCall" aria-label="تماس تصویری" title="تماس تصویری">▣</button><details class="chat-more"><summary aria-label="گزینه‌های بیشتر">⋮</summary><div class="chat-more-menu"><button type="button" data-action="startAudioCall">☎ تماس صوتی</button><button type="button" data-action="proposeSafeDate">قرار امن</button><button type="button" data-action="openDuoRoom">اتاق دونفره</button><button type="button" data-action="requestProfileVerification">درخواست تأیید حساب</button><button type="button" class="danger" data-action="blockUser">مسدود کردن کاربر</button></div></details></header>${S.preview?`<div class="notice">${S.demo?'پیام‌ها فقط روی همین دستگاه ذخیره می‌شوند.':'این فقط پیش‌نمایش ظاهری است؛ پیام‌ها ارسال نمی‌شوند.'}</div>`:''}${S.incomingCall && S.incomingCall.conversation_id===S.selected?`<div class="incoming-call"><div><b>تماس ${S.incomingCall.kind==='video'?'تصویری':'صوتی'} ورودی</b><small>${esc(S.incomingCall.caller_name||'کاربر نزدیک')}</small></div><button data-action="answerCall">پاسخ</button><button class="danger" data-action="rejectCall">رد</button></div>`:''}<div class="chatbox" id="chatMessages">${S.messages.map(renderMessage).join('') || '<div class="empty">هنوز پیامی وجود ندارد. گفت‌وگو را شروع کن.</div>'}</div>${S.preview&&!S.demo?'<div class="chat-preview-tools"><span>＋ عکس</span><span>🎙 ویس</span><span>تماس</span></div>' : `<div class="chat-compose-area"><div class="emoji-picker hidden" id="emojiPicker" aria-label="انتخاب ایموجی"><div class="emoji-picker-head"><b>حال‌وهواتو با ایموجی نشون بده</b><button type="button" data-action="toggleEmoji" aria-label="بستن">×</button></div><div class="emoji-grid"><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😀">😀</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😃">😃</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😄">😄</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😁">😁</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😆">😆</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😅">😅</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😂">😂</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙂">🙂</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙃">🙃</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😉">😉</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😊">😊</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😍">😍</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥰">🥰</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😘">😘</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😋">😋</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😜">😜</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤪">🤪</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤗">🤗</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤭">🤭</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🫢">🫢</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🫣">🫣</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤫">🤫</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤔">🤔</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🫡">🫡</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😐">😐</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😏">😏</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙄">🙄</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😬">😬</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😌">😌</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😔">😔</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😪">😪</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😴">😴</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😷">😷</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤒">🤒</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤢">🤢</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤮">🤮</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥵">🥵</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥶">🥶</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤯">🤯</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥳">🥳</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😎">😎</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🧐">🧐</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥺">🥺</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😢">😢</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😭">😭</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😱">😱</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😤">😤</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😡">😡</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤬">🤬</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="😈">😈</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👻">👻</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤖">🤖</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💩">💩</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙈">🙈</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙉">🙉</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙊">🙊</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐵">🐵</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐶">🐶</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐱">🐱</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🦁">🦁</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐯">🐯</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐻">🐻</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐼">🐼</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐨">🐨</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐸">🐸</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐰">🐰</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🦊">🦊</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐷">🐷</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐮">🐮</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐔">🐔</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐧">🐧</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🦄">🦄</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐝">🐝</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🦋">🦋</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐢">🐢</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐬">🐬</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🐳">🐳</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🦖">🦖</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌸">🌸</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌹">🌹</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌷">🌷</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌻">🌻</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌈">🌈</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="☀️">☀️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌙">🌙</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="⭐">⭐</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌟">🌟</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="⚡">⚡</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🔥">🔥</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💧">💧</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="❄️">❄️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍀">🍀</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌿">🌿</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍎">🍎</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍓">🍓</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍒">🍒</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍉">🍉</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍑">🍑</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍍">🍍</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥑">🥑</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍕">🍕</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍔">🍔</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍟">🍟</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌮">🌮</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍣">🍣</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍰">🍰</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🍫">🍫</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="☕">☕</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🧋">🧋</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="❤️">❤️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🧡">🧡</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💛">💛</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💚">💚</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💙">💙</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💜">💜</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🖤">🖤</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤍">🤍</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤎">🤎</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💔">💔</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="❤️‍🔥">❤️‍🔥</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💕">💕</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💞">💞</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💓">💓</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💗">💗</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💖">💖</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💘">💘</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💝">💝</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💟">💟</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💌">💌</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💋">💋</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💍">💍</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🫶">🫶</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤝">🤝</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👋">👋</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="✋">✋</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👌">👌</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤌">🤌</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="✌️">✌️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤞">🤞</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🫰">🫰</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤟">🤟</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤘">🤘</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🤙">🤙</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👍">👍</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👎">👎</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="✊">✊</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👊">👊</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👏">👏</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙌">🙌</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🙏">🙏</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💪">💪</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🧠">🧠</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👀">👀</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👁️">👁️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👅">👅</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="👄">👄</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎉">🎉</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎊">🎊</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎈">🎈</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎁">🎁</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🏆">🏆</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🥇">🥇</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎮">🎮</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎧">🎧</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎵">🎵</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🎶">🎶</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🚀">🚀</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="✨">✨</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💫">💫</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💯">💯</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="✅">✅</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="❌">❌</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="⚠️">⚠️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🔒">🔒</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🔑">🔑</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🛡️">🛡️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🧿">🧿</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🕊️">🕊️</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🏡">🏡</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="🌍">🌍</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="📱">📱</button><button type="button" class="emoji-choice" data-action="insertEmoji" data-emoji="💬">💬</button></div></div><div class="composer"><button type="button" class="composer-emoji" data-action="toggleEmoji" aria-label="ایموجی">😊</button><button type="button" class="composer-gif" data-action="chooseGif" aria-label="ارسال گیف">GIF</button><button type="button" class="composer-attach" data-action="chooseImage" aria-label="ارسال عکس" title="ارسال عکس">＋</button><button type="button" class="composer-voice" data-action="recordVoice" id="recordVoice" aria-label="برای ضبط ویس نگه دار" title="برای ضبط ویس نگه دار">🎙</button><div class="voice-hold-indicator hidden" id="voiceHoldIndicator" aria-live="polite"><span class="voice-hold-label" id="voiceHoldLabel">در حال ضبط… با رها کردن ارسال می‌شود</span><span class="voice-hold-time" id="voiceHoldTime">۰:۰۰</span><span class="voice-live-wave" id="voiceLiveWave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></div><textarea id="messageText" rows="1" maxlength="4000" placeholder="پیام بنویس..."></textarea><button class="send-button" data-action="sendMessage" aria-label="ارسال پیام">➤</button></div></div><div class="photo-duration-picker hidden" id="photoDurationPicker" role="dialog" aria-label="مدت نمایش عکس"><div class="photo-duration-sheet"><b>مدت نمایش عکس</b><small>عکس پس از باز شدن توسط گیرنده ناپدید می‌شود.</small><div class="photo-duration-options"><button type="button" data-action="photoDuration" data-seconds="0">عادی</button><button type="button" data-action="photoDuration" data-seconds="3">۳ ثانیه</button><button type="button" data-action="photoDuration" data-seconds="10">۱۰ ثانیه</button><button type="button" data-action="photoDuration" data-seconds="30">۳۰ ثانیه</button></div><button type="button" class="photo-duration-cancel" data-action="cancelPhoto">انصراف</button></div></div><input id="chatImageFile" type="file" accept="image/*" hidden><input id="chatGifFile" type="file" accept="image/gif,.gif" hidden>`}</section>${S.callActive?`<div class="call-panel"><div class="call-videos"><video id="remoteVideo" autoplay playsinline></video><video id="localVideo" autoplay muted playsinline></video></div><p id="callStatus">در حال برقراری تماس…</p><button class="danger" data-action="hangup">پایان تماس</button></div>`:''}`;
  } else if (S.page === 'plans') {
    app.innerHTML = `<section class="hero"><span class="eyebrow">عضویت ویژه</span><h2>اشتراک نزدیک</h2><p>برای ادامه گفت‌وگوهای جدید پس از پایان سهمیه، اشتراک تهیه کن.</p></section>${S.plans.map(p=>`<div class="card"><b>${esc(p.title)}</b><h2>${(Number(p.price_irr||0)/10).toLocaleString('fa-IR')} تومان</h2><p class="tiny">${esc(p.duration_days)} روز</p><button type="button" data-action="pay" data-plan="${esc(p.id)}">درخواست پرداخت</button></div>`).join('') || '<div class="empty">در حال حاضر پلن فعالی دریافت نشد.</div>'}<div class="notice">درگاه پرداخت فقط پس از تنظیم کلید پذیرنده در سرور فعال می‌شود.</div>`;
  } else if (S.page === 'settings') {
    const isOwner = S.user?.role === 'owner';
    app.innerHTML = `
      <div class="card settings-account"><div class="avatar">${avatarData?`<img src="${avatarData}" alt="عکس پروفایل">`:'♡'}</div><div class="grow"><b>${esc(S.user?.name||'کاربر نزدیک')}</b><div class="tiny">${esc(S.user?.identifier||'')}</div><span class="settings-chip">${isOwner?'مدیر اصلی':'عضو نزدیک'}</span></div>${btn('ویرایش پروفایل','profile','secondary')}</div>
      <div class="settings-group"><h3>حساب کاربری</h3><button class="settings-item" data-action="profile"><span class="settings-icon">◉</span><span class="grow"><b>اطلاعات شخصی</b><small>نام، سن، شهر و عکس پروفایل</small></span><span>‹</span></button></div>
      <div class="settings-group"><h3>حریم خصوصی و اعلان‌ها</h3><div class="settings-item"><label for="presenceMode"><b>وضعیت حضور</b><small>در حالت آفلاین نشان آنلاین برای دیگران نمایش داده نمی‌شود.</small></label><select id="presenceMode"><option value="online" ${S.presenceMode==='online'?'selected':''}>آنلاین</option><option value="offline" ${S.presenceMode==='offline'?'selected':''}>آفلاین</option></select></div><div class="settings-toggle"><span><b>اعلان‌های برنامه</b><small>ترجیحات اعلان روی همین دستگاه</small></span><input id="notifSetting" type="checkbox" ${localStorage.getItem('nazdik-notifications')!=='off'?'checked':''}></div><div class="settings-toggle"><span><b>پیش‌نمایش پیام‌ها</b><small>نمایش متن پیام در اعلان‌ها (تنظیم محلی)</small></span><input id="previewSetting" type="checkbox" ${localStorage.getItem('nazdik-message-preview')!=='off'?'checked':''}></div><div class="settings-item static"><span class="settings-icon">⛨</span><span class="grow"><b>ایمنی و حریم خصوصی</b><small>هر زمان می‌توانی کاربران را مسدود یا گزارش کنی.</small></span></div></div>
      <div class="settings-group"><h3>پشتیبانی و درباره</h3><div class="settings-item static"><span class="settings-icon">؟</span><span class="grow"><b>راهنمای نزدیک</b><small>برای افراد بالای ۱۸ سال؛ احترام و رضایت متقابل الزامی است.</small></span></div><div class="settings-item static"><span class="settings-icon">✦</span><span class="grow"><b>نسخه برنامه</b><small>NAZDIK · نسخه آزمایشی در حال توسعه</small></span></div></div>
      <div class="settings-group feedback-panel"><h3>پیشنهادات و نظرات</h3><p class="tiny muted">برای ارتقای برنامه، پیشنهادها و ایرادهایی را که می‌بینی</p><div class="field"><label for="feedbackTopic">موضوع پیام</label><select id="feedbackTopic"><option value="پیشنهاد جدید">پیشنهاد جدید</option><option value="گزارش مشکل">گزارش مشکل</option><option value="نظر درباره برنامه">نظر درباره برنامه</option><option value="امنیت و حریم خصوصی">امنیت و حریم خصوصی</option></select></div><div class="field"><label for="feedbackMessage">متن پیشنهاد یا نظر</label><textarea id="feedbackMessage" maxlength="1800" rows="4" placeholder="متن پیشنهاد یا نظر را اینجا بنویس..."></textarea></div><button type="button" data-action="sendFeedback">ارسال به پشتیبانی</button><small class="tiny muted">برنامه ایمیل گوشی را برای ارسال پیام باز می‌کند.</small></div>
      ${isOwner?`<div class="settings-group owner-settings"><h3>ابزارهای مالک</h3><button class="settings-item" data-action="admin"><span class="settings-icon">⚙</span><span class="grow"><b>پنل مدیریت نزدیک</b><small>آمار کاربران، پرداخت‌ها و کنترل‌های مدیریتی</small></span><span>‹</span></button></div>`:''}
      <div class="settings-group danger-zone"><button class="settings-item" data-action="deleteAccount"><span class="settings-icon">⌫</span><span class="grow"><b>حذف کامل حساب و اطلاعات</b><small>حذف دائمی حساب؛ این کار قابل بازگشت نیست.</small></span><span>‹</span></button></div>
      <div class="settings-group account-exit-group"><h3>خروج و پایان استفاده</h3><button class="settings-item logout-item" data-action="logout"><span class="settings-icon">⇥</span><span class="grow"><b>خروج از حساب</b><small>نشست این دستگاه بسته می‌شود؛ اخطارها و مسدودیت‌های ثبت‌شده روی سرور باقی می‌مانند.</small></span><span>‹</span></button><button class="settings-item exit-app-item" data-action="exitApp"><span class="settings-icon">⌂</span><span class="grow"><b>خروج از برنامه</b><small>بستن پنجره برنامه بدون خروج از حساب</small></span><span>‹</span></button></div>`;
  } else if (S.page === 'admin') {
    const a = S.admin || {}, cfg = S.adminSettings || {};
    app.innerHTML = `<section class="settings-head"><span class="eyebrow">NAZDIK · OWNER CONTROL</span><h2>پنل اختصاصی مالک</h2><p class="muted">این بخش فقط برای حساب مالک فعال است؛ تغییرات قیمت و سهمیه روی سرور ذخیره می‌شوند.</p></section>
      <div class="grid2"><div class="stat">گزارش‌های باز<b>${Number(a.open_reports||0).toLocaleString("fa-IR")}</b></div><div class="stat">پرونده‌های نیازمند بررسی<b>${Number(a.moderation_cases||0).toLocaleString("fa-IR")}</b></div><div class="stat">کاربران ثبت‌شده<b>${Number(a.users||0).toLocaleString('fa-IR')}</b></div><div class="stat">ثبت‌نام امروز<b>${Number(a.new_users_day||0).toLocaleString('fa-IR')}</b></div><div class="stat">ثبت‌نام هفته<b>${Number(a.new_users_week||0).toLocaleString('fa-IR')}</b></div><div class="stat">ثبت‌نام ماه<b>${Number(a.new_users_month||0).toLocaleString('fa-IR')}</b></div><div class="stat">تراکنش‌های موفق<b>${Number(a.paid_transactions||0).toLocaleString('fa-IR')}</b></div><div class="stat">درآمد تأییدشده<b>${Number(a.revenue_irr||0).toLocaleString('fa-IR')} ریال</b></div></div>
      <h3 class="section-title">آخرین تراکنش‌ها</h3>${S.adminPayments.length?S.adminPayments.map(p=>`<div class="card stack"><b>${esc(p.user_name||'کاربر')}</b><span class="tiny">${Number(p.amount_irr||0).toLocaleString('fa-IR')} ریال · ${esc(p.status)} · ${esc(p.created_at||'')}</span><small class="tiny">شناسه پیگیری: ${esc(p.ref_id||'—')}</small></div>`).join(''):'<div class="empty">هنوز تراکنشی ثبت نشده است.</div>'}
      <section class="card stack owner-pricing-panel"><div><span class="eyebrow">SUBSCRIPTION CONTROL</span><h3>قیمت و محدودیت‌ها</h3><p class="tiny muted">واحد قیمت تومان است؛ قیمت متناظر ریالی پلن پرداخت هم خودکار به‌روزرسانی می‌شود.</p></div>
        ${field('قیمت اشتراک (تومان)','adminPrice','مثلاً ۱۰۰۰۰۰','number',String(cfg.subscription_price ?? 100000))}
        ${field('مدت اشتراک (روز)','adminDuration','مثلاً ۳۰','number',String(cfg.subscription_duration_days ?? 30))}
        <div class="field"><label for="adminFreeChats">تعداد گفت‌وگوی رایگان</label><input id="adminFreeChats" type="number" min="-1" max="1000" step="1" value="${Number(cfg.free_chat_limit ?? 3)}"><small>۰ یعنی هیچ گفت‌وگوی رایگانی نباشد؛ ۱- یعنی نامحدود.</small></div>
        <label class="checkline"><input id="adminFemaleUnlimited" type="checkbox" ${cfg.female_unlimited !== false ? 'checked' : ''}><span>گفت‌وگوی نامحدود برای حساب‌های زن فعال باشد</span></label>
        <div class="actions">${btn('ذخیره تنظیمات اشتراک','saveAdminSettings')}</div>
      </section>
      <h3 class="section-title">درخواست‌های تأیید حساب</h3>${S.adminVerifications.length?S.adminVerifications.map(v=>`<div class="card stack"><b>${esc(v.display_name||"کاربر")} · ${esc(v.identifier||"")}</b><p class="tiny">وضعیت: ${esc(v.status)} · ${esc(v.created_at||"")} ${v.reference_note? " · "+esc(v.reference_note):""}</p>${v.status==="pending"?`<div class="actions"><button data-action="reviewVerification" data-id="${esc(v.id)}" data-status="verified">تأیید حساب</button><button class="danger" data-action="reviewVerification" data-id="${esc(v.id)}" data-status="rejected">رد درخواست</button></div>`:""}</div>`).join(""):'<div class="empty">درخواست تأییدی ثبت نشده است.</div>'}
      <h3 class="section-title">گزارش‌ها و ربات مدیریت تخلف</h3><p class="tiny muted">۱۰ گزارش مستقل در ۳۰ روز: اخطار؛ ۲۰ گزارش مستقل: مسدودی تا بررسی مالک. موارد زیر ۱۸ سال فوراً به بررسی فوری می‌روند. گزینه‌های عدم علاقه فقط محدودیت کوتاه‌مدت دارند.</p>${S.adminReports.length?S.adminReports.map(r=>`<div class="card stack moderation-report-card"><b>${esc(r.target_name||'کاربر')} · ${Number(r.report_count||0).toLocaleString('fa-IR')} گزارش مستقل</b><p class="tiny">از طرف: ${esc(r.reporter_name||'کاربر')} · ${esc(r.reason)} · دسته: ${esc(r.category||'other')} · سطح: ${esc(r.severity||'normal')}</p><p class="tiny">اقدام خودکار: ${esc(r.automation_action||'در صف بررسی')} · وضعیت: ${esc(r.status)} · حساب: ${esc(r.target_status||'—')}</p>${r.details?'<p class="tiny">توضیح: '+esc(r.details)+'</p>':''}<div class="actions"><button data-action="reportStatus" data-id="${esc(r.id)}" data-status="reviewed" class="secondary">بررسی شد</button><button data-action="reportStatus" data-id="${esc(r.id)}" data-status="dismissed" class="ghost">رد گزارش</button><button data-action="reportStatus" data-id="${esc(r.id)}" data-status="actioned" class="danger">اقدام انجام شد</button>${r.target_status==='suspended'?'<button data-action="suspendReportedUser" data-id="${esc(r.target_id)}" data-status="restore" class="secondary">رفع تعلیق</button>':'<button data-action="suspendReportedUser" data-id="${esc(r.target_id)}" data-status="suspend" class="danger">تعلیق حساب</button>'}</div></div>`).join(''):'<div class="empty">گزارشی ثبت نشده است.</div>'}
      <div class="actions">${btn('بازگشت به پروفایل','profile','ghost')}</div>`;
  } else if (S.page === 'profile') {
    const p = S.profile || {};
    app.innerHTML = `<h2>پروفایل و حریم خصوصی</h2><div class="card profile-photo-card"><div class="avatar profile-avatar">${avatarData?`<img src="${avatarData}" alt="عکس پروفایل">`:'♡'}</div><div class="grow"><b>عکس پروفایل</b><p class="tiny">انتخاب عکس از گوشی؛ فعلاً روی همین دستگاه ذخیره می‌شود.</p><input id="profilePhoto" type="file" accept="image/*"></div></div><div class="card"><b>${esc(S.user?.name||'کاربر')}</b><p class="tiny">${esc(S.user?.identifier||'')}</p>${S.freeChats?`<p class="tiny">گفت‌وگوهای جدید استفاده‌شده: ${esc(S.freeChats.used)} از ${S.freeChats.unlimited?'نامحدود':(S.freeChats.limit ?? 3)}</p>`:''}</div><div class="card stack"><b>ویرایش اطلاعات پروفایل</b>${field('سن','profileAge','سن','number',p.age||S.user?.age||'')}${select('جنسیت','profileGender',['زن','مرد','دیگر'],p.gender|| (S.user?.gender==='other'?'دیگر':S.user?.gender)||'زن')}${select('شهر','profileCity',cities,p.city||S.user?.city||'ارومیه')}<div class="grid2">${field('قد (سانتی‌متر)','profileHeight','مثلاً ۱۷۵','number',p.height_cm||'')}${field('وزن (کیلوگرم)','profileWeight','مثلاً ۷۰','number',p.weight_kg||localStorage.getItem('nazdik-weight')||'')}</div><div class="field"><label for="profileInterests">علاقه‌های من</label><input id="profileInterests" maxlength="180" placeholder="موسیقی، ورزش، سفر..." value="${esc(p.interests||localStorage.getItem('nazdik-profile-interests')||'')}"></div><div class="field"><label for="profileBio">درباره من</label><textarea id="profileBio" maxlength="500" placeholder="چند خط درباره خودت...">${esc(p.bio||'')}</textarea></div><div class="field"><label for="profileVisibility">نمایش پروفایل در جست‌وجو</label><select id="profileVisibility"><option value="public" ${ (p.visibility||"public")==="public" ? "selected" : "" }>نمایش برای افراد سازگار</option><option value="hidden" ${ p.visibility==="hidden" ? "selected" : "" }>مخفی کردن پروفایل</option></select><small>با مخفی‌کردن پروفایل، در پیشنهادهای جدید نمایش داده نمی‌شوی.</small></div>${btn('ذخیره پروفایل','saveProfile')}</div><div class="card stack"><b>کنترل‌های حساب</b>${btn('خروج از حساب','logout','ghost')}</div>`;
  }
  if(S.page==='chat'){armViewOnceImages();bindChatHistory();}
  // Reset the viewport only when changing pages, not during message refreshes.
  if(lastRenderedPage !== S.page){
    lastRenderedPage = S.page;
    scrollScreenTop();
  }
}
function armViewOnceImages(){document.querySelectorAll('.viewonce-wrap[data-expires]').forEach(w=>{if(w.dataset.armed==='1')return;w.dataset.armed='1';const expiry=Date.parse(w.dataset.expires||'');const ms=Number.isFinite(expiry)?Math.max(0,expiry-Date.now()):10000;setTimeout(()=>{const img=w.querySelector('img');if(img){img.removeAttribute('src');img.replaceWith(document.createTextNode('عکس زمان‌دار منقضی شد'));}w.removeAttribute('data-expires');},ms);});}
function sendFeedback(){
 const topic=$('#feedbackTopic')?.value||'نظر درباره برنامه';
 const message=($('#feedbackMessage')?.value||'').trim();
 if(!message){notify('متن پیشنهاد یا نظر را بنویس.');return;}
 const subject=encodeURIComponent('NAZDIK · '+topic);
 const body=encodeURIComponent(message+'\n\nنسخه برنامه: NAZDIK');
 window.location.href='mailto:Msmtalane@gmail.com?subject='+subject+'&body='+body;
}
async function savePresence(mode){try{if(!['online','offline'].includes(mode))return;const d=await api('/api/presence',{mode},'PUT');S.presenceMode=d.presence_mode;notify(mode==='offline'?'وضعیت آفلاین ذخیره شد.':'وضعیت آنلاین ذخیره شد.');}catch(e){notify(e.message);}}
async function loadMe() {
  const d = await api('/api/me'); S.user = d.user; S.profile = d.profile || null; S.freeChats = d.freeChats || null; S.subscription = d.subscription || null; persist(); if(d.user?.moderation_notice) notify(d.user.moderation_notice);
}
let pendingPhoneOtp = { phone:'', purpose:'' };
function normalizeIranPhone(value) {
  let phone=normalizeIdentifier(value).replace(/^\+?98/,'0').replace(/^0098/,'0');
  if(/^9\d{9}$/.test(phone)) phone='0'+phone;
  return phone;
}
async function sendPhoneCode(purpose) {
  try {
    const phone=normalizeIranPhone($('#identifier')?.value);
    if(!/^09\d{9}$/.test(phone)) throw new Error('شماره موبایل معتبر ایران را وارد کن؛ نمونه: 09123456789');
    if(cfg.SMS_ENABLED!==true) {
      if(purpose==='login') { pendingPhoneOtp={phone,purpose}; notify('کد آزمایشی ورود: ۱۲۳۴۵۶'); return; }
      throw new Error('برای ثبت‌نام واقعی باید پنل پیامک را به سرور متصل کنیم.');
    }
    pendingPhoneOtp={phone,purpose};
    const d=await api('/api/auth/phone/send',{phone,purpose});
    notify(d.message||'اگر شماره معتبر باشد، کد ارسال می‌شود.');
  } catch(e) { notify(e.message); }
}
async function verifyPhoneCode(purpose) {
  try {
    const phone=normalizeIranPhone($('#identifier')?.value), code=normalizeIdentifier($('#authCode')?.value);
    if(!/^09\d{9}$/.test(phone)) throw new Error('شماره موبایل معتبر ایران را وارد کن.');
    if(!/^\d{6}$/.test(code)) throw new Error('کد تأیید باید شش رقم باشد.');
    if(cfg.SMS_ENABLED!==true) {
      if(purpose!=='login') throw new Error('ثبت‌نام واقعی پس از اتصال پنل پیامک فعال می‌شود.');
      if(code!=='123456') throw new Error('کد آزمایشی نادرست است؛ کد ۱۲۳۴۵۶ را وارد کن.');
      if(pendingPhoneOtp.phone!==phone||pendingPhoneOtp.purpose!==purpose) throw new Error('ابتدا روی «دریافت کد آزمایشی» بزن.');
      S.token='nazdik-local-demo'; S.user={id:'demo-'+phone,identifier:phone,phone,name:'کاربر آزمایشی',role:'member',age:18,city:'ارومیه',gender:'زن'};
      S.profile={age:18,city:'ارومیه',gender:'زن',visibility:'public'}; S.demo=true; pendingPhoneOtp={phone:'',purpose:''}; persist();
      S.page='terms'; setStatus('ورود آزمایشی فعال شد'); render(); notify('ورود آزمایشی انجام شد؛ اطلاعات فقط روی همین دستگاه است.'); return;
    }
    if(pendingPhoneOtp.phone!==phone||pendingPhoneOtp.purpose!==purpose) throw new Error('ابتدا برای همین شماره کد تازه بگیر.');
    const payload={phone,code,purpose,adultAccepted:purpose==='register'&&$('#adult')?.checked===true};
    if(purpose==='register') {
      payload.name=$('#displayName')?.value.trim();
      payload.age=Number($('#age')?.value);
      const gender=$('#gender')?.value;
      payload.gender=gender==='دیگر'?'other':gender;
      payload.city=$('#city')?.value;
      if(!payload.adultAccepted||!payload.name||payload.age<18||payload.age>99||!payload.gender||!payload.city) throw new Error('اطلاعات ثبت‌نام و تأیید ۱۸ سال را کامل کن.');
    }
    const d=await api('/api/auth/phone/verify',payload);
    S.token=d.token;S.user=d.user;S.profile=null;S.demo=false;pendingPhoneOtp={phone:'',purpose:''};persist();S.page=hasAcceptedTerms()? 'discover':'terms';setStatus(S.page==='terms'?'پذیرش قوانین':'ورود موفق بود');render();
  } catch(e) { notify(e.message); }
}
async function saveProfile() {
  try {
    const age=Number($('#profileAge').value), gender=$('#profileGender').value, city=$('#profileCity').value, heightRaw=$('#profileHeight').value.trim(), weightRaw=$('#profileWeight').value.trim(), interests=$('#profileInterests').value.trim(), bio=$('#profileBio').value.trim();
    const height_cm=heightRaw ? Number(heightRaw) : null, weight_kg=weightRaw?Number(weightRaw):null;
    if(!Number.isInteger(age)||age<18||age>99) throw new Error('سن باید بین ۱۸ تا ۹۹ باشد.');
    if(height_cm!==null && (!Number.isInteger(height_cm)||height_cm<100||height_cm>230)) throw new Error('قد باید بین ۱۰۰ تا ۲۳۰ سانتی‌متر باشد.');
    if(weight_kg!==null && (!Number.isFinite(weight_kg)||weight_kg<25||weight_kg>300)) throw new Error('وزن باید بین ۲۵ تا ۳۰۰ کیلوگرم باشد.');
    if(S.demo){S.profile={...(S.profile||{}),age,gender,city,height_cm,weight_kg,interests,bio,visibility};S.user={...S.user,age,city};localStorage.setItem('nazdik-weight',weight_kg??'');localStorage.setItem('nazdik-profile-interests',interests);persist();render();notify('اطلاعات آزمایشی ذخیره شد.');return;}
    await api('/api/profile',{age,gender,city,height_cm,bio,visibility},'PUT');if(weight_kg!==null)localStorage.setItem('nazdik-weight',String(weight_kg));localStorage.setItem('nazdik-profile-interests',interests);await loadMe();render();notify('پروفایل ذخیره شد؛ وزن فعلاً فقط روی این دستگاه نگهداری می‌شود.');
  } catch(e) { notify(e.message); }
}
async function searchProfiles() {
  try {
    const city=$('#cityFilter')?.value||'همه شهرها', gender=$('#genderFilter')?.value||'همه جنسیت‌ها', minAge=Number($('#minAge')?.value)||18, maxAge=Number($('#maxAge')?.value)||99;S.searchInterests=$('#searchInterests')?.value.trim()||'';try{localStorage.setItem('nazdik-search-interests',S.searchInterests)}catch(_){}S.minAge=minAge;S.maxAge=maxAge;S.city=city;S.gender=gender;
    if(minAge<18||maxAge>99||minAge>maxAge) throw new Error('بازه سنی معتبر نیست.');
    const minHeight=Number($('#minHeight')?.value)||'', maxHeight=Number($('#maxHeight')?.value)||''; S.minHeightFilter=minHeight?String(minHeight):''; S.maxHeightFilter=maxHeight?String(maxHeight):'';
    if((minHeight && (minHeight<100||minHeight>230))||(maxHeight && (maxHeight<100||maxHeight>230))||(minHeight&&maxHeight&&minHeight>maxHeight)) throw new Error('بازه قد باید بین ۱۰۰ تا ۲۳۰ سانتی‌متر و معتبر باشد.');
    const near=$('#nearbyEnabled')?.checked===true, radiusKm=Number($('#radiusKm')?.value)||25;
    S.searchFiltersOpen=false; S.searchLoading=true; render();
    if(S.demo){const mp=JSON.parse(localStorage.getItem('nazdik-match-prefs-v1')||'null');if(!mp?.seeking_gender)throw new Error('ابتدا ترجیحات آشنایی را در کارت تنظیم دقیق آشنایی ذخیره کن.');const ownGender=S.profile?.gender||S.user?.gender||'زن';const samples=[{id:'sample-1',name:'آوا',age:24,gender:'زن',seeking_gender:'مرد',intent:'آشنایی',city:'ارومیه',bio:'کافه‌گردی و طبیعت',interests:'موسیقی، سفر، کافه'},{id:'sample-2',name:'آرمان',age:27,gender:'مرد',seeking_gender:'زن',intent:'آشنایی',city:'تبریز',bio:'کتاب و عکاسی',interests:'کتاب، طبیعت، عکاسی'},{id:'sample-3',name:'نیلوفر',age:22,gender:'زن',seeking_gender:'مرد',intent:'آشنایی',city:'ارومیه',bio:'فیلم دیدن و ورزش',interests:'ورزش، فیلم، موسیقی'}];S.profiles=samples.filter(p=>p.age>=Math.max(minAge,Number(mp.min_age||18))&&p.age<=Math.min(maxAge,Number(mp.max_age||99))&&(city==='همه شهرها'||p.city===city)&&(mp.seeking_gender==='همه'||p.gender===mp.seeking_gender)&&(p.seeking_gender==='همه'||p.seeking_gender===ownGender)&&(mp.intent==='آشنایی'||p.intent==='آشنایی'||p.intent===mp.intent)&&(!S.searchInterests||S.searchInterests.split(/[،,]/).some(t=>(p.bio+' '+p.interests).toLowerCase().includes(t.trim().toLowerCase())))).map(p=>({...p,shared_interests:(mp.interests||'').toLowerCase().split(/[،,؛;]+/).map(x=>x.trim()).filter(x=>x&&(p.interests||'').toLowerCase().includes(x))}));S.city=city;S.gender=gender;S.searchHasRun=true;render();await new Promise(resolve=>setTimeout(resolve,850));notify('این‌ها پروفایل‌های ساختگی هستند؛ تطبیق واقعی فقط در حساب سرور انجام می‌شود.');return;}
    if(near) {
      if(!navigator.geolocation) throw new Error('این مرورگر موقعیت مکانی را پشتیبانی نمی‌کند.');
      const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(new Error('اجازه موقعیت مکانی داده نشد یا دریافت موقعیت ممکن نبود.')), {enableHighAccuracy:false,timeout:12000,maximumAge:300000}));
      await api('/api/location',{latitude:pos.coords.latitude,longitude:pos.coords.longitude});
    }
    const qs=query({city:city==='همه شهرها'?'':city,gender:gender==='همه جنسیت‌ها'?'':gender,minAge,maxAge,minHeight,maxHeight,near:near?'1':'',radiusKm:near?radiusKm:'',interest:S.searchInterests});
    const d=await api('/api/discover?'+qs); S.profiles=d.people||[]; S.city=city; S.gender=gender; S.searchHasRun=true; render();
  } catch(e) { notify(e.message); }
  finally { S.searchLoading=false; if(S.page==='discover') render(); }
}
async function loadChats() {if(S.demo){S.chats=[{id:'sample-chat-1',other_id:'sample-1',name:'آوا'},{id:'sample-chat-2',other_id:'sample-2',name:'رها'}];S.freeChats={remaining:3,used:0};return;}const d=await api('/api/chats');S.chats=d.chats||[];S.freeChats=d.freeChats||S.freeChats;}
async function startChat(userId) {
  S.preview=false;
  if(S.demo){const p=S.profiles.find(x=>String(x.id)===String(userId))||{name:'کاربر نمونه'};S.selected='sample-'+userId;S.selectedOtherId=userId;S.selectedName=p.name;S.messages=[{id:'sample-msg',sender_id:userId,body:'سلام! این گفت‌وگوی نمایشی نزدیک است.'}];S.preview=true;S.page='chat';render();return;}
  try {
    const d=await api('/api/chats',{userId}); S.selected=d.conversationId; S.selectedOtherId=userId;
    const person=S.profiles.find(p=>String(p.id)===String(userId)); S.selectedName=person?.name||'گفت‌وگو';
    await loadChats(); await loadMessages(); S.page='chat'; render();
  } catch(e) { notify(e.message); if(e.status===402 || /اشتراک|رایگان/.test(e.message)) { try { await loadPlans(); S.page='plans'; render(); } catch(x) { notify(x.message); } } }
}
async function openChat(id, otherId, name) {
  if(S.demo){S.selected=id;S.selectedOtherId=otherId;S.selectedName=name||'گفت‌وگوی نمونه';S.preview=true;S.messages=[{id:'sample-msg',sender_id:otherId||'sample-1',body:'سلام! این محیط چت آزمایشی است.'}];S.page='chat';render();return;}
  S.preview=false;
  try { S.selected=id; S.selectedOtherId=otherId||S.chats.find(c=>String(c.id)===String(id))?.other_id||null; S.selectedName=name||'گفت‌وگو'; await loadMessages(); S.page='chat'; render(); }
  catch(e) { notify(e.message); }
}
async function loadMessages(preserveHistory=false) {
  const d=await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages');
  const incoming=d.messages||[];
  if(preserveHistory&&S.messages.length>0){
    const merged=new Map(S.messages.map(m=>[String(m.id),m]));
    incoming.forEach(m=>merged.set(String(m.id),m));
    S.messages=[...merged.values()].sort((x,y)=>String(x.created_at).localeCompare(String(y.created_at)));
  } else S.messages=incoming;
  S.hasMoreMessages=preserveHistory?S.hasMoreMessages||d.hasMore===true:d.hasMore===true;
}
async function loadOlderMessages(){
  if(S.loadingOlder||!S.hasMoreMessages||!S.selected||S.preview)return;
  const first=S.messages[0],before=first?.created_at,beforeId=first?.id;if(!before)return;
  const box=$('#chatMessages');if(!box)return;
  const oldHeight=box.scrollHeight,oldTop=box.scrollTop;S.loadingOlder=true;
  try{
    const d=await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages?before='+encodeURIComponent(before)+'&beforeId='+encodeURIComponent(beforeId||''));
    const older=d.messages||[];
    if(!older.length){S.hasMoreMessages=false;return;}
    const seen=new Set(S.messages.map(m=>String(m.id)));
    S.messages=[...older.filter(m=>!seen.has(String(m.id))),...S.messages];
    S.hasMoreMessages=d.hasMore===true;
    render();
    const next=$('#chatMessages');if(next)next.scrollTop=next.scrollHeight-oldHeight+oldTop;
  }catch(e){notify(e.message);}finally{S.loadingOlder=false;}
}
function bindChatHistory(){
  const box=$('#chatMessages');if(!box||box.dataset.historyBound==='1')return;
  box.dataset.historyBound='1';
  box.addEventListener('scroll',()=>{if(box.scrollTop<24)loadOlderMessages();},{passive:true});
}
function renderMessage(m){
  const own=m.sender_id===S.user?.id, gone=Number(m.deleted_for_everyone)===1;
  const seconds=[3,10,30].includes(Number(m.view_once_duration))?Number(m.view_once_duration):10, durationLabel=seconds.toLocaleString('fa-IR')+' ثانیه';
   const content=gone?'<span class="deleted-message">این پیام برای همه حذف شد</span>':Number(m.view_once)===1&&own?`<span class="viewonce-sent">◉ عکس زمان‌دار ارسال شد · ${durationLabel}</span>`:Number(m.view_once)===1&&!own&&!m.opened_at?`<button type="button" class="viewonce-open" data-action="openViewOnce" data-id="${esc(m.id)}">◉ مشاهده عکس · ${durationLabel}</button>`:Number(m.view_once)===1&&!m.media_data?'<span class="deleted-message">این عکس قبلاً باز شده یا مهلتش تمام شده است</span>':Number(m.view_once)===1&&m.media_data?`<div class="viewonce-wrap" data-expires="${esc(m.expires_at||'')}"><img class="chat-image viewonce-image" src="${esc(m.media_data)}" alt="عکس زمان‌دار" loading="eager"><small>عکس زمان‌دار · ${durationLabel}</small></div>`:(m.kind==='image'||m.kind==='gif')&&m.media_data?`<img class="chat-image ${m.kind==='gif'?'chat-gif':''}" src="${esc(m.media_data)}" alt="${m.kind==='gif'?'گیف متحرک':'تصویر ارسال‌شده'}" loading="lazy">`:m.kind==='audio'&&m.media_data?`<div class="voice-message"><span>🎙 پیام صوتی</span><audio controls preload="none" src="${esc(m.media_data)}"></audio></div>`:esc(m.body);
  const actions=gone||S.preview?'':`<div class="message-actions"><button type="button" data-action="deleteForMe" data-id="${esc(m.id)}">حذف برای من</button>${own? `<button type="button" class="delete-everyone" data-action="deleteForEveryone" data-id="${esc(m.id)}">حذف برای همه</button>`:''}</div>`;
  return `<div class="message ${own?'mine':''} ${gone?'deleted':''}">${content}<small class="message-time">${m.created_at?new Date(m.created_at).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'}):''} ${own?(m.read_at?'✓✓':'✓'):''}</small>${actions}</div>`;
}
async function openViewOnce(id){
  try{
    const d=await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages/'+encodeURIComponent(id)+'/open',{});
    const message=S.messages.find(m=>String(m.id)===String(id));
    if(message){message.media_data=d.mediaData;message.opened_at=d.opened_at;message.expires_at=d.expires_at;message.view_once_duration=d.view_once_duration;}
    render();
  }catch(e){notify(e.message);}
}
async function deleteChatMessage(id,mode){
  const promptText=mode==='everyone'?'این پیام از صفحه گفت‌وگوی هر دو طرف حذف می‌شود. ادامه می‌دهی؟':'این پیام فقط از صفحه تو حذف می‌شود. ادامه می‌دهی؟';
  if(!window.confirm(promptText))return;
  try{await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages/'+encodeURIComponent(id)+'/delete',{mode});await loadMessages(true);render();}
  catch(e){notify(e.message);}
}
async function sendMessage() {
  try { const text=$('#messageText').value.trim(); if(!text)return; if(S.demo){S.messages.push({id:'local-'+Date.now(),sender_id:S.user.id,body:text});render();return;} await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages',{text}); await loadMessages(true); render(); scrollChat(); }
  catch(e) { notify(e.message); }
}
function scrollChat(){const box=$('#chatMessages');if(box)box.scrollTop=box.scrollHeight;}
let selectedPhotoDuration=0;
async function sendMedia(file,kind) {
  try {
    if(!file) return;
    if(kind==='image' && !file.type.startsWith('image/')) throw new Error('فقط تصویر انتخاب کن.');
    if(kind==='gif' && (file.type!=='image/gif'||!file.name.toLowerCase().endsWith('.gif'))) throw new Error('فقط فایل GIF معتبر انتخاب کن.');
    if(kind==='audio' && !file.type.startsWith('audio/')) throw new Error('فایل صوتی معتبر نیست.');
    if(file.size>(kind==='gif'?350:5*1024*1024)) throw new Error(kind==='gif'?'حجم گیف باید کمتر از ۳۵۰ کیلوبایت باشد.':'حجم فایل اولیه نباید بیشتر از ۵ مگابایت باشد.');
    let dataUrl;
    if(kind==='gif') {dataUrl=await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=reject;rd.readAsDataURL(file);});}
    else if(kind==='image') {
      const image=await new Promise((resolve,reject)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);resolve(im)};im.onerror=reject;im.src=u;});
      const canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(image.width,image.height));canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);dataUrl=canvas.toDataURL('image/jpeg',.68);
      if(dataUrl.length>690000) dataUrl=canvas.toDataURL('image/jpeg',.48);
    } else {
      dataUrl=await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=reject;rd.readAsDataURL(file);});
    }
    if(dataUrl.length>500000) throw new Error('حجم فایل برای ارسال زیاد است؛ تصویر کوچک‌تر یا ویس کوتاه‌تر بفرست.');
    const viewOnce=kind==='image'&&selectedPhotoDuration>0;
     await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages',{kind,viewOnce,viewOnceDuration:viewOnce?selectedPhotoDuration:0,mediaData:dataUrl,mediaMime:kind==='image'?'image/jpeg':file.type,mediaName:file.name|| (kind==='audio'?'voice.webm':kind==='gif'?'animation.gif':'image.jpg')});
     selectedPhotoDuration=0;
    await loadMessages(true);render();scrollChat();
  } catch(e){notify(e.message);}
}
let mediaRecorder=null,voiceChunks=[],voiceStream=null,voiceAnalyser=null,voiceAudioContext=null,voiceWaveFrame=0,voiceStartedAt=0,voiceHoldPending=false,voiceHoldReleased=false;
let voicePointerId=null,voiceStartX=0,voiceCancelGesture=false,voiceDiscardRecording=false;
async function startVoiceHold(button){
 if(mediaRecorder?.state==='recording'||voiceHoldPending)return;
 voiceHoldPending=true;voiceHoldReleased=false;
 try{
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('ضبط ویس در این مرورگر در دسترس نیست.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(voiceHoldReleased){stream.getTracks().forEach(t=>t.stop());voiceHoldPending=false;return;}
  voiceStream=stream;
  const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t))||'';
  mediaRecorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);voiceChunks=[];
  mediaRecorder.ondataavailable=e=>{if(e.data.size)voiceChunks.push(e.data);};
  mediaRecorder.onstop=async()=>{
   const blob=new Blob(voiceChunks,{type:mediaRecorder?.mimeType||'audio/webm'});
   voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;
   if(voiceAudioContext){try{await voiceAudioContext.close()}catch(_){}voiceAudioContext=null;}
   if(voiceWaveFrame)cancelAnimationFrame(voiceWaveFrame);voiceWaveFrame=0;voiceAnalyser=null;
   $('#voiceHoldIndicator')?.classList.add('hidden');$('#recordVoice')?.classList.remove('recording');
   voiceHoldPending=false;voiceHoldReleased=false;
   const discard=voiceDiscardRecording;voiceDiscardRecording=false;
   if(blob.size&&!discard)await sendMedia(new File([blob],'voice.webm',{type:blob.type}),'audio');
  };
  mediaRecorder.start(100);voiceStartedAt=Date.now();button?.classList.add('recording');
  $('#voiceHoldIndicator')?.classList.remove('hidden');
  try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(AudioCtx){voiceAudioContext=new AudioCtx();const source=voiceAudioContext.createMediaStreamSource(stream);voiceAnalyser=voiceAudioContext.createAnalyser();voiceAnalyser.fftSize=64;source.connect(voiceAnalyser);drawVoiceWave();}}catch(_){}
  updateVoiceDuration();
 }catch(e){voiceHoldPending=false;voiceHoldReleased=false;voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;$('#voiceHoldIndicator')?.classList.add('hidden');button?.classList.remove('recording');notify(e.message);}
}
function drawVoiceWave(){
 if(!voiceAnalyser)return;const values=new Uint8Array(voiceAnalyser.frequencyBinCount),bars=$('#voiceLiveWave')?.children;
 const paint=()=>{if(!voiceAnalyser||!bars)return;voiceAnalyser.getByteFrequencyData(values);for(let i=0;i<bars.length;i++){const v=values[Math.floor(i*values.length/bars.length)]||0;bars[i].style.height=(4+Math.round(v/255*25))+'px';}voiceWaveFrame=requestAnimationFrame(paint);};paint();
}
function updateVoiceDuration(){
 if(!mediaRecorder||mediaRecorder.state!=='recording')return;const seconds=Math.floor((Date.now()-voiceStartedAt)/1000);
 $('#voiceHoldTime').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
 if(seconds>=60){notify('حداکثر زمان هر ویس ۶۰ ثانیه است.');stopVoiceHold();return;}setTimeout(updateVoiceDuration,250);
}
function stopVoiceHold(cancelled=false){
 if(voiceHoldPending&&!mediaRecorder){voiceHoldReleased=true;voiceCancelGesture=cancelled;return;}
 if(mediaRecorder?.state==='recording'){voiceDiscardRecording=cancelled;mediaRecorder.stop();}
}
function updateVoiceCancelHint(cancel){
 const label=$('#voiceHoldLabel');
 if(label)label.textContent=cancel?'← رها کن تا ویس لغو شود':'برای لغو، انگشت را به چپ بکش';
 $('#voiceHoldIndicator')?.classList.toggle('voice-cancel-mode',cancel);
 $('#recordVoice')?.classList.toggle('voice-cancel-mode',cancel);
}
async function loadPlans() { const d=await api('/api/plans'); S.plans=d.plans||[]; }
async function loadAdmin() {
  if(S.user?.role!=='owner') throw new Error('دسترسی غیرمجاز.');
  const [summary,reports,settings,payments,verifications]=await Promise.all([api('/api/admin/summary'),api('/api/admin/reports'),api('/api/admin/settings'),api('/api/admin/payments'),api('/api/admin/verifications')]);
  S.admin=summary; S.adminReports=reports.reports||[]; S.adminSettings=settings.settings||{}; S.adminPayments=payments.payments||[]; S.adminVerifications=verifications.requests||[];
}
async function saveAdminSettings() {
  try {
    if(S.user?.role!=='owner') throw new Error('دسترسی غیرمجاز.');
    const subscription_price=Number($('#adminPrice')?.value);
    const subscription_duration_days=Number($('#adminDuration')?.value);
    const free_chat_limit=Number($('#adminFreeChats')?.value);
    const female_unlimited=$('#adminFemaleUnlimited')?.checked===true;
    if(!Number.isSafeInteger(subscription_price)||subscription_price<0||subscription_price>100000000) throw new Error('قیمت اشتراک معتبر نیست.');
    if(!Number.isInteger(subscription_duration_days)||subscription_duration_days<1||subscription_duration_days>3650) throw new Error('مدت اشتراک باید بین ۱ تا ۳۶۵۰ روز باشد.');
    if(!Number.isInteger(free_chat_limit)||free_chat_limit< -1||free_chat_limit>1000) throw new Error('تعداد چت رایگان باید بین ۱- تا ۱۰۰۰ باشد.');
    await api('/api/admin/settings',{subscription_price,subscription_duration_days,free_chat_limit,female_unlimited},'PUT');
    await loadAdmin(); render(); notify('تنظیمات اشتراک با موفقیت ذخیره شد.');
  } catch(e) { notify(e.message); }
}
async function suspendReportedUser(userId,action){
  if(S.user?.role!=='owner'||!userId)return;
  const verb=action==='suspend'?'تعلیق':'فعال‌سازی مجدد';
  if(!window.confirm('حساب این کاربر '+verb+' شود؟'))return;
  try{await api('/api/admin/users/action',{userId,action});await loadAdmin();render();notify('وضعیت حساب به‌روزرسانی شد.');}
  catch(e){notify(e.message);}
}
async function reviewVerification(requestId,status){
 if(S.user?.role!=='owner'||!requestId)return;
 const label=status==='verified'?'تأیید':'رد';
 if(!window.confirm('درخواست بررسی حساب '+label+' شود؟'))return;
 try{await api('/api/admin/verifications/action',{requestId,status},'POST');await loadAdmin();render();notify('نتیجه بررسی ذخیره شد.');}
 catch(e){notify(e.message);}
}
async function reviewReport(reportId,nextStatus) {
  try { await api('/api/admin/reports/action',{reportId,status:nextStatus}); await loadAdmin(); render(); notify('وضعیت گزارش به‌روزرسانی شد.'); }
  catch(e) { notify(e.message); }
}
async function pay(planId) {if(S.demo){notify('پیش‌نمایش اشتراک است؛ پرداخت واقعی در حالت آزمایشی انجام نمی‌شود.');return;}try { const d=await api('/api/payments/zarinpal/request',{planId:planId||'premium-30'}); if(d.paymentUrl) window.location.href=d.paymentUrl; else notify('درگاه پرداخت آماده نیست.'); } catch(e) { notify(e.message); } }
async function favorite(userId) {if(S.demo){notify('علاقه‌مندی در نسخه آزمایشی فقط نمایشی است.');return;}try { await api('/api/favorites',{userId}); notify('به علاقه‌مندی‌ها اضافه شد.'); } catch(e) { notify(e.message); } }

const duoQuestions = [
 'یک روز ایده‌آل برای تو چه شکلی است؟',
 'در یک رابطه سالم، چه چیزی برایت از همه مهم‌تر است؟',
 'دوست داری در چند سال آینده چه تجربه‌ای داشته باشی؟',
 'وقتی روز سختی داری، چه نوع حمایتی کمکت می‌کند؟',
 'کدام خاطره ساده هنوز لبخند به لبت می‌آورد؟',
 'ترجیح می‌دهی وقت آزاد را در طبیعت بگذرانی یا شهر؟',
 'چه مهارتی را دوست داری یاد بگیری؟',
 'از نظر تو اعتماد چطور ساخته می‌شود؟',
 'چه چیزی باعث می‌شود در گفت‌وگو احساس راحتی کنی؟',
 'اگر بتوانی یک سفر کوتاه بروی، کجا را انتخاب می‌کنی؟',
 'چه ارزش‌هایی در زندگی برایت غیرقابل‌چشم‌پوشی هستند؟',
 'یک سرگرمی تازه که دوست داری دونفره امتحان کنی چیست؟'
];
async function requestProfileVerification(){
 try{
  const note=window.prompt('درخواست بررسی حساب ثبت می‌شود. اگر توضیحی برای بررسی داری بنویس (اختیاری):')||'';
  const d=await api('/api/verification',{note},'POST');
  notify(d.message||'درخواست بررسی ثبت شد. نشان تأیید پس از بررسی مالک فعال می‌شود.');
 }catch(e){notify(e.message);}
}
async function proposeSafeDate(){
 if(!S.selected||S.preview){notify('ابتدا وارد یک گفت‌وگوی واقعی شو.');return;}
 try{
  const existing=await api('/api/date-plans?conversationId='+encodeURIComponent(S.selected));
  const pending=(existing.plans||[]).find(p=>p.status==='proposed'&&p.created_by!==S.user?.id);
  if(pending){
   const accept=window.confirm('پیشنهاد قرار: '+pending.place_name+'، '+pending.city+'، '+new Date(pending.scheduled_at).toLocaleString('fa-IR')+'\\n\\nبرای پذیرش تأیید کن؛ برای رد، لغو را بزن و سپس رد را انتخاب کن.');
   const status=accept?'accepted':(window.confirm('پیشنهاد قرار رد شود؟')?'declined':'');
   if(status){await api('/api/date-plans/'+encodeURIComponent(pending.id)+'/respond',{status},'POST');notify(status==='accepted'?'قرار پذیرفته شد. جزئیات را در گفت‌وگو هماهنگ کنید.':'پیشنهاد قرار رد شد.');}
   return;
  }
  const place_name=(window.prompt('نام یک مکان عمومی و امن (مثلاً کافه یا مرکز فرهنگی):')||'').trim();
  if(!place_name)return;
  const city=(window.prompt('شهر محل قرار:')||S.profile?.city||S.user?.city||'').trim();
  if(!city)return;
  const localTime=(window.prompt('زمان قرار را به شکل YYYY-MM-DDTHH:mm وارد کن (مثلاً 2026-12-25T18:00):')||'').trim();
  const time=new Date(localTime);
  if(!localTime||!Number.isFinite(time.getTime()))throw new Error('قالب زمان معتبر نیست.');
  const notes=(window.prompt('توضیح کوتاه (اختیاری):')||'').trim();
  const d=await api('/api/date-plans',{conversationId:S.selected,place_name,city,scheduled_at:time.toISOString(),notes,public_place:true},'POST');
  const input=$('#messageText');
  if(input){input.value='پیشنهاد قرار امن در مکان عمومی: '+place_name+'، '+city+'؛ زمان پیشنهادی: '+time.toLocaleString('fa-IR')+' . اگر موافقی درباره جزئیات هماهنگ کنیم.';input.focus();}
  notify('پیشنهاد در سرور ثبت شد. متن آن هم در کادر پیام آماده ارسال است؛ برای طرف مقابل خودکار ارسال نمی‌شود.');
 }catch(e){notify(e.message);}
}
async function openDuoRoom(){
 if(!S.selected||S.preview){notify('ابتدا وارد یک گفت‌وگوی واقعی شو.');return;}
 try{
  let d=await api('/api/duo-rooms?conversationId='+encodeURIComponent(S.selected));
  if(!d.room){const question_index=Math.floor(Math.random()*duoQuestions.length);d=await api('/api/duo-rooms',{conversationId:S.selected,question_index},'POST');}
  const index=Math.max(0,Math.min(duoQuestions.length-1,Number(d.room.question_index)||0));
  const question=duoQuestions[index];
  const answer=(window.prompt('چالش شناخت دونفره:\n'+question+'\n\nپاسخت را بنویس:')||'').trim();
  if(answer){
   const saved=await api('/api/duo-rooms/'+encodeURIComponent(d.room.id)+'/answer',{answer},'POST');
   const other=(saved.answers||[]).find(x=>x.user_id!==S.user?.id);
   const input=$('#messageText');
   if(input){input.value='✦ چالش شناخت دونفره: '+question+'\nپاسخ من: '+answer;input.focus();}
   notify(other?'پاسخ هر دو نفر ثبت شده؛ می‌توانید درباره آن گفت‌وگو کنید.':'پاسخت ثبت شد. طرف مقابل هم می‌تواند همین چالش را باز کند و پاسخ بدهد.');
  }else{
   const input=$('#messageText');if(input){input.value='✦ چالش دونفره: '+question;input.focus();}
  }
 }catch(e){notify(e.message);}
}

async function report(userId) {
 if(S.demo){notify('گزارش در نسخه آزمایشی به سرور ارسال نمی‌شود.');return;}
 const options=[
  ['sexual_content','ارسال محتوای جنسی یا پورنوگرافی'],
  ['impersonation','جعل هویت یا جا زدن خود به‌جای شخص دیگر'],
  ['underage','احتمال زیر ۱۸ سال بودن'],
  ['harassment','مزاحمت، تهدید یا آزار'],
  ['abuse','توهین و فحاشی'],
  ['inappropriate','محتوای نامناسب دیگر'],
  ['dislike','خوشم نیامد'],
  ['no_interest','علاقه‌ای نداشتم']
 ];
 const menu='دلیل گزارش را انتخاب کن:\n'+options.map((x,i)=>(i+1)+'. '+x[1]).join('\n')+'\n\nشماره گزینه را وارد کن:';
 const choice=Number(window.prompt(menu)||0),selected=options[choice-1];
 if(!selected)return;
 const details=selected[0]==='harassment'?(window.prompt('شرح دقیق تهدید یا آزار را بنویس. اگر متن تهدید در گفت‌وگو وجود دارد، عین عبارت را داخل «گیومه» قرار بده تا ربات بتواند آن را با پیام ثبت‌شده تطبیق دهد:')||''): (window.prompt('توضیح تکمیلی (اختیاری):')||''); if(selected[0]==='harassment'&&details.trim().length<12){notify('برای بررسی تهدید، شرح دقیق‌تری بنویس.');return;}
 try{const d=await api('/api/reports',{userId,category:selected[0],details});notify(d.message||'گزارش ثبت شد.');}
 catch(e){notify(e.message);}
}
async function blockUser() {
  if(!S.selectedOtherId) { notify('شناسه طرف گفت‌وگو پیدا نشد.'); return; }
  if(!window.confirm('این کاربر مسدود شود؟')) return;
  try { await api('/api/blocks',{userId:S.selectedOtherId}); S.page='chats'; await loadChats(); render(); notify('کاربر مسدود شد.'); }
  catch(e) { notify(e.message); }
}
async function deleteAccount(){
  if(S.demo){notify('حساب آزمایشی فقط روی این دستگاه است؛ داده‌های سایت را از تنظیمات مرورگر پاک کن.');return;}
  if(!window.confirm('حذف کامل حساب نزدیک و اطلاعات وابسته؟ این عملیات دائمی و غیرقابل بازگشت است.'))return;
  if(window.prompt('برای تأیید، عبارت DELETE را دقیق وارد کن:')!=='DELETE'){notify('حذف حساب لغو شد.');return;}
  try{await api('/api/account',{},'DELETE',{'X-Account-Delete-Confirm':'DELETE-MY-NAZDIK-ACCOUNT'});S.token='';S.user=null;S.profile=null;S.chats=[];S.profiles=[];S.messages=[];S.demo=false;S.page='home';persist();render();notify('درخواست حذف حساب انجام شد.');}catch(e){notify(e.message||'حذف حساب انجام نشد.');}
}
async function logout() {
  try { await api('/api/auth/logout',{}); } catch(_) {}
  S.token=''; S.user=null; S.demo=false; S.profile=null; S.freeChats=null; S.chats=[]; S.profiles=[]; S.messages=[]; S.page='home'; persist(); render(); setStatus('از حساب خارج شدی');
}
function scrollScreenTop() {
  const jump=()=> {
    window.scrollTo({top:0,left:0,behavior:'instant'});
    document.documentElement.scrollTop=0;
    document.body.scrollTop=0;
    const main=document.querySelector('.main');
    const root=document.getElementById('app');
    if(main) main.scrollTop=0;
    if(root) root.scrollTop=0;
  };
  jump();
  requestAnimationFrame(jump);
}
async function goPage(page) {
  S.preview=false;
  if(!requireLogin()) return;
  if(page==='discover'){S.discoveryStage='precision';S.searchFiltersOpen=false;S.searchHasRun=false;}
  scrollScreenTop();
  if(S.demo){
    if(page==='chats')await loadChats();
    if(page==='plans')S.plans=[{id:'demo-month',title:'اشتراک یک‌ماهه آزمایشی',price_irr:0,duration_days:30},{id:'demo-plus',title:'اشتراک سه‌ماهه آزمایشی',price_irr:0,duration_days:90}];
    if(page==='profile')S.profile=S.profile||{age:S.user?.age||18,city:S.user?.city||'ارومیه',gender:S.user?.gender||'زن'};
    S.page=page;render();scrollScreenTop();return;
  }
  if(page==='admin' && S.user?.role!=='owner') { notify('این بخش فقط برای مالک نزدیک است.'); return; }
  try {
    if(page==='chats') await loadChats();
    if(page==='plans') await loadPlans();
    if(page==='profile') await loadMe();
    if(page==='settings'){const p=await api('/api/presence');S.presenceMode=p.presence_mode||'online';}
    if(page==='admin') await loadAdmin();
    S.page=page;render();scrollScreenTop();
  } catch(e) { notify(e.message); }
}
if(app) app.addEventListener('pointerdown',event=>{
 const b=event.target.closest('#recordVoice');if(!b||voicePointerId!==null)return;
 event.preventDefault();voicePointerId=event.pointerId;voiceStartX=event.clientX;voiceCancelGesture=false;
 try{b.setPointerCapture(event.pointerId)}catch(_){}updateVoiceCancelHint(false);startVoiceHold(b);
});
if(app) app.addEventListener('pointermove',event=>{
 if(voicePointerId===null||event.pointerId!==voicePointerId)return;
 const cancel=voiceStartX-event.clientX>=90;
 if(cancel!==voiceCancelGesture){voiceCancelGesture=cancel;updateVoiceCancelHint(cancel);}
});
if(app) app.addEventListener('pointerup',event=>{
 if(voicePointerId===null||event.pointerId!==voicePointerId)return;
 event.preventDefault();const cancel=voiceCancelGesture;voicePointerId=null;voiceCancelGesture=false;
 stopVoiceHold(cancel);updateVoiceCancelHint(false);
});
if(app) app.addEventListener('pointercancel',event=>{
 if(voicePointerId===null||event.pointerId!==voicePointerId)return;
 voicePointerId=null;voiceCancelGesture=false;stopVoiceHold(true);updateVoiceCancelHint(false);
});
if(app) app.addEventListener('contextmenu',event=>{if(event.target.closest('#recordVoice'))event.preventDefault();});
app.addEventListener('click', async event => {
  const target=event.target.closest('[data-action]'); if(!target)return;
  const action=target.dataset.action;
  if(['home','register','login'].includes(action)) { S.page=action; render(); return; }
  if(action==='sendRegisterCode' || action==='resendRegisterCode') return sendPhoneCode('register');
  if(action==='verifyRegisterCode') return verifyPhoneCode('register');
  if(action==='sendLoginCode' || action==='resendLoginCode') return sendPhoneCode('login');
  if(action==='verifyLoginCode') return verifyPhoneCode('login');
  if(action==='acceptTerms'){S.discoveryStage='precision';if(!$('#termsAccepted')?.checked){notify('برای ادامه، پذیرش قوانین را تأیید کن.');return;}try{localStorage.setItem(termsStorageKey(),'accepted');}catch(_){notify('ذخیره پذیرش قوانین ممکن نیست؛ فضای مرورگر را بررسی کن.');return;}S.page='discover';render();return;}
  if(action==='loginSubmit') return loginSubmit();
  if(action==='searchProfiles'){S.discoveryStage='search';S.searchHasRun=false;S.profiles=[];return searchProfiles();}
  if(action==='toggleSearchSettings'){S.searchFiltersOpen=!S.searchFiltersOpen;render();if(S.searchFiltersOpen)requestAnimationFrame(()=>document.getElementById('searchSettings')?.scrollIntoView({behavior:'smooth',block:'start'}));return;}
  if(action==='backToSearch'){S.searchHasRun=false;S.searchFiltersOpen=true;S.discoveryStage='search';render();requestAnimationFrame(()=>document.getElementById('searchSettings')?.scrollIntoView({behavior:'smooth',block:'start'}));return;}
  if(action==='backToPrecision'){S.discoveryStage='precision';S.searchHasRun=false;S.searchFiltersOpen=false;S.profiles=[];render();scrollScreenTop();return;}
  if(action==='resetSearchFilters'){S.city='همه شهرها';S.gender='همه جنسیت‌ها';S.minAge=18;S.maxAge=99;S.minHeightFilter='';S.maxHeightFilter='';S.searchInterests='';S.searchHasRun=false;S.searchFiltersOpen=true;S.profiles=[];try{localStorage.removeItem('nazdik-search-interests')}catch(_){}render();return;}
  if(action==='saveAdminSettings') return saveAdminSettings();
  if(action==='reviewVerification') return reviewVerification(target.dataset.id,target.dataset.status);
  if(action==='reportStatus') return reviewReport(target.dataset.id,target.dataset.status);
  if(action==='suspendReportedUser') return suspendReportedUser(target.dataset.id,target.dataset.status);
  if(action==='startChat') return startChat(target.dataset.id);
  if(action==='openChat') return openChat(target.dataset.id,target.dataset.other,target.dataset.name);
  if(action==='enableNotifications') return enableNotifications();
  if(action==='toggleEmoji'){ $('#emojiPicker')?.classList.toggle('hidden'); return; }
  if(action==='insertEmoji'){const input=$('#messageText');if(input){const start=input.selectionStart??input.value.length,end=input.selectionEnd??input.value.length,emoji=target.dataset.emoji||'';input.value=input.value.slice(0,start)+emoji+input.value.slice(end);input.focus();input.selectionStart=input.selectionEnd=start+emoji.length;input.dispatchEvent(new Event('input',{bubbles:true}));}return;}
  if(action==='chooseGif'){const picker=$('#chatGifFile');if(picker){picker.value='';picker.click();}return;}
  if(action==='sendMessage') return sendMessage();
  if(action==='useStarter'){const s=conversationStarters()[Number(target.dataset.index)];const input=$('#messageText');if(s&&input){input.value=s.text;input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));}return;}
  if(action==='openViewOnce') return openViewOnce(target.dataset.id);
  if(action==='deleteForMe') return deleteChatMessage(target.dataset.id,'me');
  if(action==='deleteForEveryone') return deleteChatMessage(target.dataset.id,'everyone');
  if(action==='chooseImage') { selectedPhotoDuration=0; $('#photoDurationPicker')?.classList.remove('hidden'); return; }
   if(action==='photoDuration'){selectedPhotoDuration=Math.max(0,Math.min(30,Number(target.dataset.seconds)||0));$('#photoDurationPicker')?.classList.add('hidden');const picker=$('#chatImageFile');if(picker){picker.value='';picker.click();}return;}
   if(action==='cancelPhoto'){selectedPhotoDuration=0;$('#photoDurationPicker')?.classList.add('hidden');return;}
  if(action==='recordVoice') return;
  if(action==='startAudioCall') return startCall('audio');
  if(action==='startVideoCall') return startCall('video');
  if(action==='answerCall') return answerCall();
  if(action==='openIncomingCall') { const c=S.incomingCall;if(!c)return;S.selected=c.conversation_id;S.selectedOtherId=c.caller_id;S.selectedName=c.caller_name||'تماس ورودی';try{await loadMessages();S.page='chat';render();}catch(e){notify(e.message);}return; }
  if(action==='rejectCall') return rejectIncomingCall();
  if(action==='hangup') return hangupCall();

  if(action==='pay') return pay(target.dataset.plan);
  if(action==='favorite') return favorite(target.dataset.id);
  if(action==='report') return report(target.dataset.id);
  if(action==='sendFeedback') return sendFeedback();
  if(action==='proposeSafeDate') return proposeSafeDate();
  if(action==='openDuoRoom') return openDuoRoom();
  if(action==='requestProfileVerification') return requestProfileVerification();
  if(action==='blockUser') return blockUser();
  if(action==='saveProfile') return saveProfile();
  if(action==='previewChat') { S.preview=true; S.selectedName='پیش‌نمایش محیط چت'; S.messages=[{sender_id:'demo-other',body:'سلام! خوش اومدی به نزدیک 👋'},{sender_id:S.user?.id,body:'سلام، ممنون. این محیط گفت‌وگوست؟'},{sender_id:'demo-other',body:'بله؛ اینجا پیام‌ها به‌صورت حباب‌های جدا نمایش داده می‌شن.'}]; S.page='chat'; render(); return; }
  if(action==='logout') return logout();
   if(action==='exitApp') { try { window.close(); } catch(_) {} if(!window.closed) notify('برای بستن نزدیک، از دکمه بازگشت یا صفحه اصلی گوشی استفاده کن. حساب کاربری همچنان واردشده باقی می‌ماند.'); return; }
  if(action==='deleteAccount') return deleteAccount();
  if(action==='goChats') { S.preview=false; return goPage('chats'); }
  if(action==='admin') return goPage('admin');
  if(action==='profile') return goPage('profile');
  if(action==='settings') return goPage('settings');
  if(action==='securityInfo') { notify('ورود نزدیک با کد یک‌بارمصرف پیامکی انجام می‌شود؛ پس از اتصال پنل پیامک فعال خواهد شد.'); return; }
  if(action==='togglePassword') { const p=$('#password'); if(p) p.type=p.type==='password'?'text':'password'; return; }
});
if(app) app.addEventListener('keydown', event => { if(event.target.id==='messageText' && event.key==='Enter' && !event.shiftKey){event.preventDefault();sendMessage();} });
if(app) app.addEventListener('cancel', event => { if(event.target.id==='chatImageFile') selectedPhotoDuration=0; }, true);
if(app) app.addEventListener('input', event => { if(event.target.id==='messageText'){event.target.style.height='auto';event.target.style.height=Math.min(event.target.scrollHeight,120)+'px';} });
if(app) app.addEventListener('change', event => { if(event.target.id==='profilePhoto') saveAvatar(event.target.files?.[0]); if(event.target.id==='chatImageFile'){const file=event.target.files?.[0];if(file)sendMedia(file,'image');else selectedPhotoDuration=0;} if(event.target.id==='chatGifFile'){const file=event.target.files?.[0];if(file)sendMedia(file,'gif');} if(event.target.id==='presenceMode') savePresence(event.target.value); if(event.target.id==='nearbyEnabled' && !event.target.checked) api('/api/location',{enabled:false}).then(()=>notify('موقعیت ذخیره‌شده پاک شد.')).catch(e=>notify(e.message)); if(event.target.id==='notifSetting') localStorage.setItem('nazdik-notifications',event.target.checked?'on':'off'); if(event.target.id==='previewSetting') localStorage.setItem('nazdik-message-preview',event.target.checked?'on':'off'); });
async function saveAvatar(file) { if(!file) return; if(!file.type.startsWith('image/')) { notify('فقط فایل تصویر انتخاب کن.'); return; } if(file.size>8*1024*1024) { notify('حجم عکس باید کمتر از ۸ مگابایت باشد.'); return; } const reader=new FileReader(); reader.onload=()=>{ const img=new Image(); img.onload=()=>{ const canvas=document.createElement('canvas'), max=480, scale=Math.min(1,max/Math.max(img.width,img.height)); canvas.width=Math.round(img.width*scale); canvas.height=Math.round(img.height*scale); canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height); avatarData=canvas.toDataURL('image/jpeg',.78); try { localStorage.setItem('nazdik-avatar-v1',avatarData); } catch(_) { notify('فضای ذخیره‌سازی گوشی کافی نیست.'); return; } render(); notify('عکس پروفایل روی این دستگاه ذخیره شد.'); }; img.onerror=()=>notify('خواندن تصویر ناموفق بود.'); img.src=reader.result; }; reader.readAsDataURL(file); }
window.NAZDIK_OPEN_PEOPLE_SEARCH=()=>{S.discoveryStage='search';S.searchHasRun=false;S.searchFiltersOpen=true;S.profiles=[];render();scrollScreenTop();};
window.NAZDIK_BACK_TO_PRECISION=()=>{S.discoveryStage='precision';S.searchHasRun=false;S.searchFiltersOpen=false;S.profiles=[];render();scrollScreenTop();};
if(nav) nav.addEventListener('click', event => { const target=event.target.closest('[data-page]'); if(target) goPage(target.dataset.page); });
let callRuntime=null;
function callStatus(t){const el=$('#callStatus');if(el)el.textContent=t;}
async function callSignal(type,payload){if(!callRuntime)return;await api('/api/calls/'+encodeURIComponent(callRuntime.callId)+'/signals',{type,payload});}
function setupPeer(stream){
  const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
  callRuntime.pc=pc;stream.getTracks().forEach(track=>pc.addTrack(track,stream));
  const local=$('#localVideo');if(local){local.srcObject=stream;local.classList.toggle('audio-only',stream.getVideoTracks().length===0);}
  pc.ontrack=e=>{const remote=$('#remoteVideo');if(remote){remote.srcObject=e.streams[0];remote.classList.toggle('audio-only',callRuntime.kind==='audio');}};
  pc.onicecandidate=e=>{if(e.candidate)callSignal('candidate',e.candidate.toJSON()).catch(()=>{});};
  pc.onconnectionstatechange=()=>callStatus(pc.connectionState==='connected'?'تماس برقرار است':pc.connectionState==='failed'?'اتصال برقرار نشد؛ شبکه ممکن است به TURN نیاز داشته باشد.':'در حال اتصال…');
  return pc;
}
async function startCall(kind){
  let localStream=null;
  try{
    if(!S.selected||S.preview)throw new Error('ابتدا وارد گفت‌وگوی واقعی شو.');
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('تماس فقط در مرورگر امن HTTPS و با دسترسی میکروفون/دوربین کار می‌کند.');
    localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:kind==='video'});
    const d=await api('/api/calls',{conversationId:S.selected,kind});
    S.callActive=true;render();
    callRuntime={callId:d.call.id,kind,stream:localStream,pc:null,lastSeq:0,queued:[]};
    const pc=setupPeer(localStream),offer=await pc.createOffer();await pc.setLocalDescription(offer);await callSignal('offer',pc.localDescription.toJSON());callStatus('در انتظار پاسخ طرف مقابل…');
  }catch(e){if(callRuntime)await cleanupCall();else localStream?.getTracks().forEach(t=>t.stop());notify(e.message);}
}
async function answerCall(){
  let localStream=null;
  try{
    const call=S.incomingCall;if(!call)throw new Error('تماس ورودی موجود نیست.');
    localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:call.kind==='video'});
    await api('/api/calls/'+encodeURIComponent(call.id)+'/accept',{});
    S.callActive=true;render();
    callRuntime={callId:call.id,kind:call.kind,stream:localStream,pc:null,lastSeq:0,queued:[]};
    const pc=setupPeer(localStream),d=await api('/api/calls/'+encodeURIComponent(call.id)+'/signals?after=0');
    const offer=d.signals.find(x=>x.signal_type==='offer');
    if(!offer)throw new Error('درخواست تماس منقضی شده است.');
    await pc.setRemoteDescription(JSON.parse(offer.payload));
    for(const c of d.signals.filter(x=>x.signal_type==='candidate'))try{await pc.addIceCandidate(JSON.parse(c.payload));}catch(_){}
    callRuntime.lastSeq=Math.max(0,...d.signals.map(x=>Number(x.seq)||0));
    const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await callSignal('answer',pc.localDescription.toJSON());S.incomingCall=null;callStatus('در حال اتصال…');
  }catch(e){notify(e.message);if(callRuntime)await cleanupCall();else localStream?.getTracks().forEach(t=>t.stop());}
}
async function rejectIncomingCall(){if(!S.incomingCall)return;try{await api('/api/calls/'+encodeURIComponent(S.incomingCall.id)+'/reject',{});}catch(_){}S.incomingCall=null;render();}
async function hangupCall(){if(callRuntime)try{await api('/api/calls/'+encodeURIComponent(callRuntime.callId)+'/end',{});}catch(_){}await cleanupCall();}
async function cleanupCall(){if(callRuntime){try{callRuntime.pc?.close();}catch(_){}callRuntime.stream?.getTracks().forEach(t=>t.stop());}callRuntime=null;S.callActive=false;render();}
async function pollCall(){
  if(!S.token)return;
  try{
    if(!callRuntime){
      const incoming=await api('/api/calls/incoming');
      const next=(incoming.calls||[])[0];
      if(next && (!S.incomingCall||S.incomingCall.id!==next.id)){S.incomingCall=next;if((S.page==='chat' && S.selected===next.conversation_id) || S.page==='chats')render();else notify('تماس ورودی از '+(next.caller_name||'کاربر نزدیک')+'؛ برای پاسخ وارد گفت‌وگوها شو.');}
      return;
    }
    const d=await api('/api/calls/'+encodeURIComponent(callRuntime.callId)+'/signals?after='+callRuntime.lastSeq);
    for(const sig of d.signals||[]){
      callRuntime.lastSeq=Math.max(callRuntime.lastSeq,Number(sig.seq)||0);
      const payload=JSON.parse(sig.payload);
      if(sig.signal_type==='answer' && callRuntime.pc.signalingState==='have-local-offer')await callRuntime.pc.setRemoteDescription(payload);
      if(sig.signal_type==='candidate'){try{await callRuntime.pc.addIceCandidate(payload);}catch(_){}}
    }
    const status=await api('/api/calls/'+encodeURIComponent(callRuntime.callId));
    if(['ended','rejected','missed'].includes(status.call.status)){notify('تماس پایان یافت.');await cleanupCall();}
  }catch(_){}
}
setInterval(()=>{if(document.visibilityState==='visible')pollCall();},6000);
setInterval(()=>{if(document.visibilityState==='visible'||document.visibilityState==='hidden')pollIncomingMessages();},7000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pollIncomingMessages();});
setInterval(async()=>{if(document.visibilityState==='visible' && S.token && S.page==='chat' && S.selected && !S.preview && !S.callActive){try{await loadMessages(true);const box=$('#chatMessages');if(box){const nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;if(nearBottom){const html=S.messages.map(renderMessage).join('');if(box.innerHTML!==html){box.innerHTML=html;armViewOnceImages();}box.scrollTop=box.scrollHeight;}}}catch(_){}}},4000);

let connectionProbeRunning=false;
async function probeServerConnection(){
  if(connectionProbeRunning||!S.token||S.demo||!navigator.onLine)return;
  connectionProbeRunning=true;
  updateConnectionState('connecting');
  try{
    await api('/api/me');
    updateConnectionState('online');
    if(status && /اتصال|همگام‌سازی/.test(status.textContent||''))setStatus('اتصال برقرار است');
  }catch(e){
    if(e.status===401){updateConnectionState('online');setStatus('نشست منقضی شده؛ برای ادامه دوباره وارد شو.');}
    else updateConnectionState(navigator.onLine?'reconnecting':'offline');
  }finally{connectionProbeRunning=false;}
}
window.addEventListener('online',()=>{updateConnectionState('connecting');probeServerConnection();});
window.addEventListener('offline',()=>updateConnectionState('offline'));
updateConnectionState(navigator.onLine?'connecting':'offline');
setInterval(()=>{if(document.visibilityState==='visible')probeServerConnection();},15000);

(async function boot() {
  try { if ('scrollRestoration' in history) history.scrollRestoration='manual'; } catch (_) {}
  window.scrollTo(0,0);
  // Local demo sessions never authenticate against the server.
  if(S.demo && S.token==='nazdik-local-demo') {
    S.token=''; S.user=null; S.profile=null; S.demo=false; S.page='home'; persist();
    setStatus('ورود آزمایشی در نسخه انتشار غیرفعال است.'); render(); return;
  }
  // Paint the app immediately; network hydration must never hold the first screen.
  if(S.token) {
    S.page=hasAcceptedTerms()?'discover':'terms';
    setStatus('در حال همگام‌سازی…');
    render(); window.scrollTo(0,0);
    try { await loadMe(); }
    catch(e) {
      if(e.status===401) { S.token=''; S.user=null; S.profile=null; persist(); S.page='home'; setStatus('نشست منقضی شده؛ دوباره وارد شو.'); }
      else { setStatus('اتصال کند است؛ اطلاعات پس از برقراری ارتباط تازه می‌شود.'); }
    }
    if(S.token) S.page=hasAcceptedTerms()?'discover':'terms';
    render(); window.scrollTo(0,0);
  } else {
    render(); window.scrollTo(0,0);
  }
})();
})();
