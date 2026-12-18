(() => {
'use strict';
const cfg = window.NAZDIK_CONFIG || {};
const API = String(cfg.API_BASE || '').replace(/\/$/, '');
const $ = s => document.querySelector(s);
const app = $('#app'), nav = $('#nav'), status = $('#status');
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
  page: 'home', token: saved.token || '', user: saved.user || null,
  profile: null, profiles: [], chats: [], messages: [], plans: [],
  subscription: null, freeChats: null, adminReports: [], city: 'همه شهرها', gender: 'همه جنسیت‌ها',
  selected: null, selectedOtherId: null, selectedName: '', preview: false
};
const normalizeIdentifier = value => String(value || '').trim().toLowerCase().replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\s-]/g, '');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn = (label, action, cls='') => `<button type="button" class="${cls}" data-action="${action}">${label}</button>`;
const field = (label, id, placeholder='', type='text', value='') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="${type}" placeholder="${placeholder}" value="${esc(value)}" ${type==='number'?'min="0"':''}></div>`;
const select = (label, id, values, value='') => `<div class="field"><label for="${id}">${label}</label><select id="${id}">${values.map(v=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(v)}</option>`).join('')}</select></div>`;
function notify(message) { if (typeof window.showToast === 'function') window.showToast(message); else window.alert(message); }
function setStatus(message) { if (status) status.textContent = message; }
function persist() { try { localStorage.setItem(STORE, JSON.stringify({token:S.token,user:S.user})); } catch (_) {} }
async function api(path, body, method) {
  if (!API) throw new Error('آدرس سرور در config.js تنظیم نشده است.');
  const verb = method || (body === undefined ? 'GET' : 'POST');
  const headers = { 'Accept':'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
  let response;
  try { response = await fetch(API + path, { method:verb, headers, body:body === undefined ? undefined : JSON.stringify(body) }); }
  catch (_) { throw new Error('ارتباط با سرور برقرار نشد. اتصال اینترنت و آدرس API را بررسی کن.'); }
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
function requireLogin() { if (S.token) return true; S.page='login'; render(); return false; }
function navState() {
  if (!nav) return;
  nav.classList.toggle('hidden', !['discover','chats','plans','profile','chat','settings','admin'].includes(S.page));
  nav.querySelectorAll('[data-owner-only="true"]').forEach(b => b.classList.toggle('hidden', S.user?.role !== 'owner'));
  nav.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === S.page || (S.page==='chat' && b.dataset.page==='chats')));
}
function render() {
  if (!app) return;
  if (S.page === 'settings' && S.user?.role !== 'owner') S.page = 'discover';
  if (S.page === 'admin' && S.user?.role !== 'owner') S.page = 'discover';
  navState();
  if (S.page === 'home') {
    app.innerHTML = `<section class="hero home-hero"><span class="eyebrow">NAZDIK · تجربه‌ای تازه برای آشنایی</span><div class="hero-orbit" aria-hidden="true"></div><h1>شاید نفر بعدی، همین نزدیکی باشد.</h1><p>یک شروع تازه، با احترام و انتخاب آگاهانه؛ گفت‌وگوهایی واقعی در فضایی امن‌تر و خوش‌ساخت.</p><div class="actions">${btn('همین حالا عضو شو','register')}${btn('ورود به حساب','login','secondary')}</div><div class="hero-footnote">آشنایی با احترام شروع می‌شود.</div></section><div class="grid2 feature-grid"><div class="card feature-card"><span class="feature-icon">✦</span><b>انتخاب آگاهانه</b><p class="tiny">پروفایل‌ها و علایق را با دقت بررسی کن.</p></div><div class="card feature-card"><span class="feature-icon">♡</span><b>گفت‌وگوی محترمانه</b><p class="tiny">مرزهای شخصی و رضایت متقابل مهم‌اند.</p></div><div class="card feature-card"><span class="feature-icon">⌖</span><b>حریم خصوصی</b><p class="tiny">کنترل اطلاعات و موقعیت با انتخاب توست.</p></div><div class="card feature-card"><span class="feature-icon">⛨</span><b>ابزارهای ایمنی</b><p class="tiny">امکان مسدودسازی و گزارش رفتار نامناسب.</p></div></div><div class="notice adult-notice">استفاده از نزدیک فقط برای افراد ۱۸ سال به بالا مجاز است. ثبت‌نام و استفاده افراد زیر ۱۸ سال ممنوع است.</div><div class="card rules-card"><b>پایه‌های یک آشنایی سالم</b><div class="tagrow"><span class="tag">۱۸ سال به بالا</span><span class="tag">رضایت متقابل</span><span class="tag">احترام</span><span class="tag">گزارش تخلف</span></div></div>`;
  } else if (S.page === 'register') {
    app.innerHTML = `<section class="auth-panel"><span class="eyebrow">شروع آشنایی</span><h2>ساخت حساب نزدیک</h2><p class="muted">کد شش‌رقمی برای تأیید ایمیل ارسال می‌شود.</p>${field('ایمیل','identifier','name@example.com','email')}${field('نام نمایشی','displayName','نامی که دیگران می‌بینند')}${field('سن','age','۱۸ تا ۹۹','number')}${select('جنسیت','gender',['زن','مرد','دیگر'],'')}${select('شهر','city',cities,'ارومیه')}<label class="checkline"><input id="adult" type="checkbox"><span>۱۸ سال یا بیشتر دارم و شرایط استفاده را می‌پذیرم.</span></label><div class="field"><label for="authCode">کد شش‌رقمی ایمیل</label><input id="authCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="کد دریافتی"></div><div class="actions">${btn('ارسال کد به ایمیل','sendRegisterCode')}${btn('ارسال مجدد کد','resendRegisterCode','secondary')}${btn('تأیید کد و ساخت حساب','verifyRegisterCode')}${btn('بازگشت','home','ghost')}</div><p class="auth-legal">کد تا ۱۰ دقیقه اعتبار دارد؛ فقط افراد ۱۸ سال به بالا مجازند.</p></section>`;
  } else if (S.page === 'login') {
    app.innerHTML = `<section class="auth-panel"><span class="eyebrow">خوش برگشتی</span><h2>ورود به نزدیک</h2><p class="muted">کد ورود شش‌رقمی به ایمیل ثبت‌شده ارسال می‌شود.</p><div class="field"><label for="identifier">ایمیل ثبت‌نامی</label><input id="identifier" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="name@example.com"></div><div class="field"><label for="authCode">کد شش‌رقمی</label><input id="authCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="کد دریافتی"></div><div class="actions">${btn('ارسال کد ورود','sendLoginCode')}${btn('ارسال مجدد کد','resendLoginCode','secondary')}${btn('تأیید کد و ورود','verifyLoginCode')}${btn('ساخت حساب','register','secondary')}</div></section>`;
  } else if (S.page === 'discover') {
    app.innerHTML = `<section class="hero"><span class="eyebrow">کشف افراد واقعی</span><h2>آشنایی‌های نزدیک</h2><p>پروفایل‌های فعال ثبت‌شده در نزدیک.</p></section><div class="card stack">${select('شهر','cityFilter',['همه شهرها',...cities],S.city)}${select('جنسیت','genderFilter',['همه جنسیت‌ها','زن','مرد','دیگر'],S.gender)}<div class="grid2">${field('حداقل سن','minAge','۱۸','number','18')}${field('حداکثر سن','maxAge','۹۹','number','99')}</div><div class="grid2">${field('حداقل قد (سانتی‌متر)','minHeight','مثلاً ۱۵۵','number','')}${field('حداکثر قد (سانتی‌متر)','maxHeight','مثلاً ۱۹۰','number','')}</div><div class="actions">${btn('جست‌وجو','searchProfiles')}</div></div><div class="notice distance-note">فاصله‌ها فعلاً بر اساس مرکز شهرها و به‌صورت تقریبی محاسبه می‌شوند؛ موقعیت دقیق هیچ‌کس نمایش داده نمی‌شود.</div><h3 class="section-title">نتایج جست‌وجو</h3>${S.profiles.length ? S.profiles.map(p=>`<div class="card profile-card"><div class="avatar">♡</div><div class="grow"><b>${esc(p.name)}, ${esc(p.age)}</b><div class="tiny">${esc(p.city||'')} · ${esc(p.bio||'')}</div><div class="distance-chip">⌖ ${esc(approximateDistance(p))}</div></div><div class="profile-actions"><button type="button" data-action="startChat" data-id="${esc(p.id)}">گفت‌وگو</button><button type="button" class="secondary" data-action="favorite" data-id="${esc(p.id)}">♡</button><button type="button" class="danger" data-action="report" data-id="${esc(p.id)}">گزارش</button></div></div>`).join('') : `<div class="empty">هنوز پروفایل عمومی دیگری برای نمایش وجود ندارد. فیلتر شهر و سن را روی همه حالت‌ها بگذار و بعداً دوباره جست‌وجو کن.</div>`}`;
  } else if (S.page === 'chats') {
    app.innerHTML = `<h2>گفت‌وگوها</h2>${S.freeChats ? `<div class="notice">گفت‌وگوهای جدید رایگان باقی‌مانده: ${esc(S.freeChats.unlimited?'نامحدود':S.freeChats.remaining)}</div>` : ''}${S.chats.length ? S.chats.map(c=>`<button type="button" class="card profile-card chat-row" data-action="openChat" data-id="${esc(c.id)}" data-other="${esc(c.other_id)}" data-name="${esc(c.name)}"><div class="avatar">♡</div><div class="grow"><b>${esc(c.name||'کاربر')}</b><div class="tiny">برای مشاهده پیام‌ها وارد گفت‌وگو شو</div></div>‹</button>`).join('') : `<div class="empty">هنوز گفت‌وگویی نداری. وقتی با یک کاربر واقعی گفت‌وگو را شروع کنی، پیام‌ها اینجا نمایش داده می‌شوند.</div>`}<div class="notice">اطلاعات مالی، رمزها و نشانی منزل را برای افراد ناشناس ارسال نکن.</div>`;
  } else if (S.page === 'chat') {
    app.innerHTML = `<div class="actions">${btn('← گفت‌وگوها','goChats','ghost')}</div><h2>${esc(S.selectedName||'گفت‌وگو')}</h2>${S.preview?'<div class="notice">این فقط پیش‌نمایش ظاهری است؛ پیام‌ها ارسال نمی‌شوند.</div>':''}<div class="chatbox">${S.messages.map(m=>`<div class="message ${m.sender_id===S.user?.id?'mine':''}">${esc(m.body)}</div>`).join('') || '<div class="empty">شروع گفت‌وگو</div>'}</div>${S.preview?'<div class="chat-preview-tools"><span>＋ عکس</span><span>🎙 ویس</span><span>◉ محو شونده</span></div>':`<div class="row"><input id="messageText" maxlength="4000" placeholder="پیام خود را بنویس..."><button type="button" data-action="sendMessage">ارسال</button></div><div class="actions">${btn('مسدودسازی کاربر','blockUser','danger')}</div>`}`;
  } else if (S.page === 'plans') {
    app.innerHTML = `<section class="hero"><span class="eyebrow">عضویت ویژه</span><h2>اشتراک نزدیک</h2><p>برای ادامه گفت‌وگوهای جدید پس از پایان سهمیه، اشتراک تهیه کن.</p></section>${S.plans.map(p=>`<div class="card"><b>${esc(p.title)}</b><h2>${Number(p.price_irr||0).toLocaleString('fa-IR')} ریال</h2><p class="tiny">${esc(p.duration_days)} روز</p><button type="button" data-action="pay" data-plan="${esc(p.id)}">درخواست پرداخت</button></div>`).join('') || '<div class="empty">در حال حاضر پلن فعالی دریافت نشد.</div>'}<div class="notice">درگاه پرداخت فقط پس از تنظیم کلید پذیرنده در سرور فعال می‌شود.</div>`;
  } else if (S.page === 'settings') {
    const isOwner = S.user?.role === 'owner';
    app.innerHTML = `<section class="settings-head"><span class="eyebrow">NAZDIK · ACCOUNT CENTER</span><h2>تنظیمات</h2><p class="muted">حساب، حریم خصوصی و کنترل‌های برنامه را از اینجا مدیریت کن.</p></section>
      <div class="card settings-account"><div class="avatar">${avatarData?`<img src="${avatarData}" alt="عکس پروفایل">`:'♡'}</div><div class="grow"><b>${esc(S.user?.name||'کاربر نزدیک')}</b><div class="tiny">${esc(S.user?.identifier||'')}</div><span class="settings-chip">${isOwner?'مدیر اصلی':'عضو نزدیک'}</span></div>${btn('ویرایش پروفایل','profile','secondary')}</div>
      <div class="settings-group"><h3>حساب کاربری</h3><button class="settings-item" data-action="profile"><span class="settings-icon">◉</span><span class="grow"><b>اطلاعات شخصی</b><small>نام، سن، شهر و عکس پروفایل</small></span><span>‹</span></button><button class="settings-item" data-action="securityInfo"><span class="settings-icon">♢</span><span class="grow"><b>امنیت حساب</b><small>کد ورود ایمیلی و نشست امن</small></span><span>‹</span></button></div>
      <div class="settings-group"><h3>حریم خصوصی و اعلان‌ها</h3><div class="settings-toggle"><span><b>اعلان‌های برنامه</b><small>ترجیحات اعلان روی همین دستگاه</small></span><input id="notifSetting" type="checkbox" ${localStorage.getItem('nazdik-notifications')!=='off'?'checked':''}></div><div class="settings-toggle"><span><b>پیش‌نمایش پیام‌ها</b><small>نمایش متن پیام در اعلان‌ها (تنظیم محلی)</small></span><input id="previewSetting" type="checkbox" ${localStorage.getItem('nazdik-message-preview')!=='off'?'checked':''}></div><div class="settings-item static"><span class="settings-icon">⛨</span><span class="grow"><b>ایمنی و حریم خصوصی</b><small>هر زمان می‌توانی کاربران را مسدود یا گزارش کنی.</small></span></div></div>
      <div class="settings-group"><h3>پشتیبانی و درباره</h3><div class="settings-item static"><span class="settings-icon">؟</span><span class="grow"><b>راهنمای نزدیک</b><small>برای افراد بالای ۱۸ سال؛ احترام و رضایت متقابل الزامی است.</small></span></div><div class="settings-item static"><span class="settings-icon">✦</span><span class="grow"><b>نسخه برنامه</b><small>NAZDIK · نسخه آزمایشی در حال توسعه</small></span></div></div>
      ${isOwner?`<div class="settings-group owner-settings"><h3>ابزارهای مالک</h3><button class="settings-item" data-action="admin"><span class="settings-icon">⚙</span><span class="grow"><b>پنل مدیریت نزدیک</b><small>آمار کاربران، پرداخت‌ها و کنترل‌های مدیریتی</small></span><span>‹</span></button></div>`:''}
      <div class="settings-group"><button class="settings-item logout-item" data-action="logout"><span class="settings-icon">⇥</span><span class="grow"><b>خروج از حساب</b><small>خروج امن از این دستگاه</small></span><span>‹</span></button></div>`;
  } else if (S.page === 'admin') {
    const a = S.admin || {};
    app.innerHTML = `<h2>پنل مدیریت نزدیک</h2><div class="grid2"><div class="stat">کاربران ثبت‌شده<b>${Number(a.users||0).toLocaleString('fa-IR')}</b></div><div class="stat">تراکنش‌های موفق<b>${Number(a.paid_transactions||0).toLocaleString('fa-IR')}</b></div><div class="stat">درآمد ثبت‌شده<b>${Number(a.revenue_irr||0).toLocaleString('fa-IR')} ریال</b></div></div><h3 class="section-title">گزارش‌های کاربران</h3>${S.adminReports.length?S.adminReports.map(r=>`<div class="card stack"><b>${esc(r.target_name||'کاربر')}</b><p class="tiny">گزارش‌دهنده: ${esc(r.reporter_name||'کاربر')} · ${esc(r.reason)} · وضعیت: ${esc(r.status)}</p><div class="actions"><button data-action="reportStatus" data-id="${esc(r.id)}" data-status="reviewed" class="secondary">بررسی شد</button><button data-action="reportStatus" data-id="${esc(r.id)}" data-status="dismissed" class="ghost">رد گزارش</button><button data-action="reportStatus" data-id="${esc(r.id)}" data-status="actioned" class="danger">اقدام انجام شد</button></div></div>`).join(''):'<div class="empty">گزارشی ثبت نشده است.</div>'}<div class="actions">${btn('بازگشت به پروفایل','profile','ghost')}</div>`;
  } else if (S.page === 'profile') {
    const p = S.profile || {};
    app.innerHTML = `<h2>پروفایل و حریم خصوصی</h2><div class="card profile-photo-card"><div class="avatar profile-avatar">${avatarData?`<img src="${avatarData}" alt="عکس پروفایل">`:'♡'}</div><div class="grow"><b>عکس پروفایل</b><p class="tiny">انتخاب عکس از گوشی؛ فعلاً روی همین دستگاه ذخیره می‌شود.</p><input id="profilePhoto" type="file" accept="image/*"></div></div><div class="card"><b>${esc(S.user?.name||'کاربر')}</b><p class="tiny">${esc(S.user?.identifier||'')}</p>${S.freeChats?`<p class="tiny">گفت‌وگوهای جدید استفاده‌شده: ${esc(S.freeChats.used)} از ۳</p>`:''}</div><div class="card stack"><b>ویرایش اطلاعات پروفایل</b>${field('سن','profileAge','سن','number',p.age||S.user?.age||'')}${select('جنسیت','profileGender',['زن','مرد','دیگر'],p.gender|| (S.user?.gender==='other'?'دیگر':S.user?.gender)||'زن')}${select('شهر','profileCity',cities,p.city||S.user?.city||'ارومیه')}${field('قد (سانتی‌متر)','profileHeight','اختیاری','number',p.height_cm||'')}<div class="field"><label for="profileBio">درباره من</label><textarea id="profileBio" maxlength="500" placeholder="چند خط درباره خودت...">${esc(p.bio||'')}</textarea></div>${btn('ذخیره پروفایل','saveProfile')}</div><div class="card stack"><b>کنترل‌های حساب</b>${btn('خروج از حساب','logout','ghost')}</div>`;
  }
}
async function loadMe() {
  const d = await api('/api/me'); S.user = d.user; S.profile = d.profile || null; S.freeChats = d.freeChats || null; S.subscription = d.subscription || null; persist();
}
let pendingOtp = { email:'', purpose:'' };
async function sendEmailCode(purpose) {
  try {
    const email=normalizeIdentifier($('#identifier')?.value);
    if(!email||!email.includes('@')) throw new Error('ایمیل معتبر را وارد کن.');
    if(purpose==='register') {
      if(!$('#adult')?.checked) throw new Error('تأیید شرط سنی الزامی است.');
      const name=$('#displayName')?.value.trim(), age=Number($('#age')?.value), gender=$('#gender')?.value, city=$('#city')?.value;
      if(!name||age<18||age>99||!gender||!city) throw new Error('اطلاعات ثبت‌نام را کامل کن.');
    }
    const d=await api('/api/auth/email/send',{email,purpose});
    pendingOtp={email,purpose}; notify(d.message||'اگر حساب معتبر باشد، کد ارسال می‌شود.');
  } catch(e) { notify(e.message); }
}
async function verifyEmailCode(purpose) {
  try {
    const email=normalizeIdentifier($('#identifier')?.value), code=String($('#authCode')?.value||'').trim();
    if(!email||!code) throw new Error('ایمیل و کد شش‌رقمی را وارد کن.');
    if(pendingOtp.email && (pendingOtp.email!==email || pendingOtp.purpose!==purpose)) throw new Error('برای این ایمیل ابتدا کد تازه بگیر.');
    const payload={email,code,purpose};
    if(purpose==='register') {
      if(!$('#adult')?.checked) throw new Error('تأیید شرط سنی الزامی است.');
      payload.name=$('#displayName').value.trim(); payload.age=Number($('#age').value);
      const gender=$('#gender').value; payload.gender=gender==='دیگر'?'other':gender; payload.city=$('#city').value;
    }
    const d=await api('/api/auth/email/verify',payload);
    S.token=d.token; S.user=d.user; S.profile=null; pendingOtp={email:'',purpose:''}; persist();
    S.page='discover'; setStatus('ورود موفق بود'); render();
  } catch(e) { notify(e.message); }
}
async function registerSubmitLegacy() {
  try {
    if (!$('#adult')?.checked) throw new Error('تأیید شرط سنی الزامی است.');
    const identifier=normalizeIdentifier($('#identifier').value), password=$('#password').value, name=$('#displayName').value.trim(), age=Number($('#age').value), gender=$('#gender').value, city=$('#city').value;
    if (!identifier || !name || password.length<10 || age<18 || age>99 || !gender) throw new Error('اطلاعات ثبت‌نام معتبر نیست؛ رمز باید حداقل ۱۰ نویسه باشد.');
    const identifier_type=identifier.includes('@')?'email':'phone';
    const d=await api('/api/auth/register',{identifier,identifier_type,password,name,age,gender:gender==='دیگر'?'other':gender,city});
    S.token=d.token; S.user=d.user; S.profile=null; persist(); S.page='discover'; setStatus('حساب ساخته شد'); render();
  } catch(e) { notify(e.message); }
}
async function loginSubmitLegacy() {
  try {
    const identifier=normalizeIdentifier($('#identifier').value), password=$('#password').value;
    if(!identifier||!password) throw new Error('شناسه و رمز عبور را وارد کن.');
    const d=await api('/api/auth/login',{identifier,password});
    S.token=d.token; S.user=d.user; S.profile=null; persist();
    S.page='discover'; setStatus('ورود موفق بود'); render();
    // Profile and subscription data are loaded later; they must not block a successful sign-in.
  } catch(e) { notify(e.status===401 ? 'شناسه یا رمز عبور درست نیست. شناسه ثبت‌نامی را دقیق وارد کن و از همان رمز زمان ساخت حساب استفاده کن؛ کد ۱۲۳۴۵۶ برای ورود فعال نیست.' : e.message); }
}
async function saveProfile() {
  try {
    const age=Number($('#profileAge').value), gender=$('#profileGender').value, city=$('#profileCity').value, heightRaw=$('#profileHeight').value.trim(), bio=$('#profileBio').value.trim();
    const height_cm=heightRaw ? Number(heightRaw) : null;
    if(!Number.isInteger(age)||age<18||age>99) throw new Error('سن باید بین ۱۸ تا ۹۹ باشد.');
    if(height_cm!==null && (!Number.isInteger(height_cm)||height_cm<100||height_cm>230)) throw new Error('قد باید بین ۱۰۰ تا ۲۳۰ سانتی‌متر باشد.');
    await api('/api/profile',{age,gender,city,height_cm,bio},'PUT'); await loadMe(); render(); notify('پروفایل ذخیره شد.');
  } catch(e) { notify(e.message); }
}
async function searchProfiles() {
  try {
    const city=$('#cityFilter').value, gender=$('#genderFilter').value, minAge=Number($('#minAge').value)||18, maxAge=Number($('#maxAge').value)||99;
    if(minAge<18||maxAge>99||minAge>maxAge) throw new Error('بازه سنی معتبر نیست.');
    const minHeight=Number($('#minHeight').value)||'', maxHeight=Number($('#maxHeight').value)||'';
    if((minHeight && (minHeight<100||minHeight>230))||(maxHeight && (maxHeight<100||maxHeight>230))||(minHeight&&maxHeight&&minHeight>maxHeight)) throw new Error('بازه قد باید بین ۱۰۰ تا ۲۳۰ سانتی‌متر و معتبر باشد.');
    const qs=query({city:city==='همه شهرها'?'':city,gender:gender==='همه جنسیت‌ها'?'':gender,minAge,maxAge,minHeight,maxHeight});
    const d=await api('/api/discover?'+qs); S.profiles=d.people||[]; S.city=city; S.gender=gender; render();
  } catch(e) { notify(e.message); }
}
async function loadChats() { const d=await api('/api/chats'); S.chats=d.chats||[]; S.freeChats=d.freeChats||S.freeChats; }
async function startChat(userId) {
  S.preview=false;
  try {
    const d=await api('/api/chats',{userId}); S.selected=d.conversationId; S.selectedOtherId=userId;
    const person=S.profiles.find(p=>String(p.id)===String(userId)); S.selectedName=person?.name||'گفت‌وگو';
    await loadChats(); await loadMessages(); S.page='chat'; render();
  } catch(e) { notify(e.message); if(e.status===402 || /اشتراک|رایگان/.test(e.message)) { try { await loadPlans(); S.page='plans'; render(); } catch(x) { notify(x.message); } } }
}
async function openChat(id, otherId, name) {
  S.preview=false;
  try { S.selected=id; S.selectedOtherId=otherId||S.chats.find(c=>String(c.id)===String(id))?.other_id||null; S.selectedName=name||'گفت‌وگو'; await loadMessages(); S.page='chat'; render(); }
  catch(e) { notify(e.message); }
}
async function loadMessages() { const d=await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages'); S.messages=d.messages||[]; }
async function sendMessage() {
  try { const text=$('#messageText').value.trim(); if(!text)return; await api('/api/chats/'+encodeURIComponent(S.selected)+'/messages',{text}); await loadMessages(); render(); }
  catch(e) { notify(e.message); }
}
async function loadPlans() { const d=await api('/api/plans'); S.plans=d.plans||[]; }
async function loadAdmin() {
  if(S.user?.role!=='owner') throw new Error('دسترسی غیرمجاز.');
  const [summary,reports]=await Promise.all([api('/api/admin/summary'),api('/api/admin/reports')]);
  S.admin=summary; S.adminReports=reports.reports||[];
}
async function reviewReport(reportId,nextStatus) {
  try { await api('/api/admin/reports/action',{reportId,status:nextStatus}); await loadAdmin(); render(); notify('وضعیت گزارش به‌روزرسانی شد.'); }
  catch(e) { notify(e.message); }
}
async function pay(planId) { try { const d=await api('/api/payments/zarinpal/request',{planId:planId||'premium-30'}); if(d.paymentUrl) window.location.href=d.paymentUrl; else notify('درگاه پرداخت آماده نیست.'); } catch(e) { notify(e.message); } }
async function favorite(userId) { try { await api('/api/favorites',{userId}); notify('به علاقه‌مندی‌ها اضافه شد.'); } catch(e) { notify(e.message); } }
async function report(userId) { const reason=window.prompt('دلیل گزارش را بنویس:'); if(!reason)return; try { await api('/api/reports',{userId,reason}); notify('گزارش ثبت شد.'); } catch(e) { notify(e.message); } }
async function blockUser() {
  if(!S.selectedOtherId) { notify('شناسه طرف گفت‌وگو پیدا نشد.'); return; }
  if(!window.confirm('این کاربر مسدود شود؟')) return;
  try { await api('/api/blocks',{userId:S.selectedOtherId}); S.page='chats'; await loadChats(); render(); notify('کاربر مسدود شد.'); }
  catch(e) { notify(e.message); }
}
async function logout() {
  try { await api('/api/auth/logout',{}); } catch(_) {}
  S.token=''; S.user=null; S.profile=null; S.freeChats=null; S.chats=[]; S.profiles=[]; S.messages=[]; S.page='home'; persist(); render(); setStatus('از حساب خارج شدی');
}
async function goPage(page) {
  S.preview=false;
  if(!requireLogin()) return;
  if((page==='settings'||page==='admin') && S.user?.role!=='owner') { notify('این بخش فقط برای مالک نزدیک فعال است.'); return; }
  try {
    if(page==='chats') await loadChats();
    if(page==='plans') await loadPlans();
    if(page==='profile') await loadMe();
    if(page==='admin') await loadAdmin();
    S.page=page; render();
  } catch(e) { notify(e.message); }
}
if(app) app.addEventListener('click', async event => {
  const target=event.target.closest('[data-action]'); if(!target)return;
  const action=target.dataset.action;
  if(['home','register','login'].includes(action)) { S.page=action; render(); return; }
  if(action==='sendRegisterCode' || action==='resendRegisterCode') return sendEmailCode('register');
  if(action==='verifyRegisterCode') return verifyEmailCode('register');
  if(action==='sendLoginCode' || action==='resendLoginCode') return sendEmailCode('login');
  if(action==='verifyLoginCode') return verifyEmailCode('login');
  if(action==='loginSubmit') return loginSubmit();
  if(action==='searchProfiles') return searchProfiles();
  if(action==='reportStatus') return reviewReport(target.dataset.id,target.dataset.status);
  if(action==='startChat') return startChat(target.dataset.id);
  if(action==='openChat') return openChat(target.dataset.id,target.dataset.other,target.dataset.name);
  if(action==='sendMessage') return sendMessage();
  if(action==='pay') return pay(target.dataset.plan);
  if(action==='favorite') return favorite(target.dataset.id);
  if(action==='report') return report(target.dataset.id);
  if(action==='blockUser') return blockUser();
  if(action==='saveProfile') return saveProfile();
  if(action==='previewChat') { S.preview=true; S.selectedName='پیش‌نمایش محیط چت'; S.messages=[{sender_id:'demo-other',body:'سلام! خوش اومدی به نزدیک 👋'},{sender_id:S.user?.id,body:'سلام، ممنون. این محیط گفت‌وگوست؟'},{sender_id:'demo-other',body:'بله؛ اینجا پیام‌ها به‌صورت حباب‌های جدا نمایش داده می‌شن.'}]; S.page='chat'; render(); return; }
  if(action==='logout') return logout();
  if(action==='goChats') { S.preview=false; return goPage('chats'); }
  if(action==='admin') return goPage('admin');
  if(action==='profile') return goPage('profile');
  if(action==='settings') return goPage('settings');
  if(action==='securityInfo') { notify('ورود نزدیک با کد یک‌بارمصرف ایمیل انجام می‌شود؛ کد را در اختیار هیچ‌کس نگذار.'); return; }
  if(action==='togglePassword') { const p=$('#password'); if(p) p.type=p.type==='password'?'text':'password'; return; }
});
if(app) app.addEventListener('change', event => { if(event.target.id==='profilePhoto') saveAvatar(event.target.files?.[0]); if(event.target.id==='notifSetting') localStorage.setItem('nazdik-notifications',event.target.checked?'on':'off'); if(event.target.id==='previewSetting') localStorage.setItem('nazdik-message-preview',event.target.checked?'on':'off'); });
async function saveAvatar(file) { if(!file) return; if(!file.type.startsWith('image/')) { notify('فقط فایل تصویر انتخاب کن.'); return; } if(file.size>8*1024*1024) { notify('حجم عکس باید کمتر از ۸ مگابایت باشد.'); return; } const reader=new FileReader(); reader.onload=()=>{ const img=new Image(); img.onload=()=>{ const canvas=document.createElement('canvas'), max=480, scale=Math.min(1,max/Math.max(img.width,img.height)); canvas.width=Math.round(img.width*scale); canvas.height=Math.round(img.height*scale); canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height); avatarData=canvas.toDataURL('image/jpeg',.78); try { localStorage.setItem('nazdik-avatar-v1',avatarData); } catch(_) { notify('فضای ذخیره‌سازی گوشی کافی نیست.'); return; } render(); notify('عکس پروفایل روی این دستگاه ذخیره شد.'); }; img.onerror=()=>notify('خواندن تصویر ناموفق بود.'); img.src=reader.result; }; reader.readAsDataURL(file); }
if(nav) nav.addEventListener('click', event => { const target=event.target.closest('[data-page]'); if(target) goPage(target.dataset.page); });
(async function boot() {
  // A query-string flag is not proof of payment. Only a verified server callback may activate a subscription.
  if(S.token) {
    try { await loadMe(); }
    catch(e) {
      if(e.status===401) { S.token=''; S.user=null; S.profile=null; persist(); S.page='home'; setStatus('نشست منقضی شده؛ دوباره وارد شو.'); }
      else { S.page='discover'; setStatus('حساب حفظ شد؛ بارگذاری اطلاعات با تأخیر مواجه شد.'); }
    }
    if(S.token) S.page='discover';
    render();
  } else render();
})();
})();
