(() => {
'use strict';
const cfg=window.NAZDIK_CONFIG||{};
const API=String(cfg.API_BASE||'').replace(/\/$/,'');
const app=document.getElementById('app'), nav=document.getElementById('nav');
const STORE='nazdik-session-v3', PREFS='nazdik-match-prefs-v1';
const readSession=()=>{try{return JSON.parse(localStorage.getItem(STORE)||'{}')}catch(_){return {}}};
const readPrefs=()=>{try{return JSON.parse(localStorage.getItem(PREFS)||'null')}catch(_){return null}};
let prefs=readPrefs(), loadedToken='', busy=false, showAllDaily=false;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notice(s){window.alert(s)}
async function request(path,body,method){
 const session=readSession(),headers={Accept:'application/json'};
 if(session.token)headers.Authorization='Bearer '+session.token;
 if(body!==undefined)headers['Content-Type']='application/json';
 const res=await fetch(API+path,{method:method||(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)});
 const data=await res.json().catch(()=>({}));
 if(!res.ok||data.ok===false)throw new Error(data.error||'درخواست انجام نشد.');
 return data;
}
function selectOptions(items,value){return items.map(x=>'<option value="'+esc(x[0])+'" '+(x[0]===value?'selected':'')+'>'+esc(x[1])+'</option>').join('')}
function prefsCard(){
 const p=prefs||{};
 return '<section class="card match-preferences" id="matchPreferences"><div class="match-heading"><span class="match-icon">✦</span><div><b>تنظیم دقیق آشنایی</b><small>فقط افرادی نمایش داده می‌شوند که انتخاب شما و انتخاب آن‌ها با هم سازگار باشد.</small></div></div>'+
 '<div class="field"><label for="mpGender">مایل به آشنایی با</label><select id="mpGender">'+selectOptions([['','انتخاب کن'],['زن','زن'],['مرد','مرد'],['دیگر','دیگر'],['همه','همه جنسیت‌ها']],p.seeking_gender||'')+'</select></div>'+
 '<div class="field"><label for="mpIntent">هدف آشنایی</label><select id="mpIntent">'+selectOptions([['دوستی','دوستی'],['ازدواج','ازدواج و رابطه جدی'],['آشنایی','آشنایی و شناخت اولیه']],p.intent||'آشنایی')+'</select></div>'+
 '<div class="grid2"><div class="field"><label for="mpMinAge">حداقل سن موردنظر</label><input id="mpMinAge" type="number" min="18" max="99" value="'+esc(p.min_age??18)+'"></div><div class="field"><label for="mpMaxAge">حداکثر سن موردنظر</label><input id="mpMaxAge" type="number" min="18" max="99" value="'+esc(p.max_age??99)+'"></div></div>'+
 '<div class="field"><label for="mpInterests">علاقه‌های تو</label><input id="mpInterests" maxlength="300" placeholder="مثلاً کتاب، سفر، موسیقی، ورزش" value="'+esc(p.interests||'')+'"><small>علایق مشترک در اولویت پیشنهادها قرار می‌گیرند.</small></div>'+
 '<button type="button" class="match-save" data-feature="savePrefs">ذخیره انتخاب‌ها و جست‌وجوی دقیق</button>'+
 '<p class="match-note">برای تطبیق دوطرفه، طرف مقابل هم باید ترجیحاتش را تکمیل کرده باشد. هیچ گرایش یا سلیقه‌ای از روی جنسیت حدس زده نمی‌شود.</p></section>';
}
async function loadPrefs(){
 const s=readSession(); if(!s.token||s.demo===true||s.token==='nazdik-local-demo')return;
 if(loadedToken===s.token)return; loadedToken=s.token;
 try{const d=await request('/api/preferences');prefs=d.preferences||null;if(prefs)localStorage.setItem(PREFS,JSON.stringify(prefs));else localStorage.removeItem(PREFS);
 const old=document.getElementById('matchPreferences');if(old){const wrap=document.createElement('div');wrap.innerHTML=prefsCard();old.replaceWith(wrap.firstElementChild);}
 }catch(e){loadedToken='';console.warn('NAZDIK preferences:',e.message)}
}
function injectDiscover(){
 if(!document.querySelector('.discover-head')||document.getElementById('matchPreferences'))return;
 const filters=document.querySelector('.discover-filters');
 if(filters)filters.insertAdjacentHTML('beforebegin',prefsCard());
 loadPrefs();
}
const prompts=['چه چیزی در یک دوستی برایت از همه مهم‌تر است؟','یک روز ایده‌آل از نظر تو چه شکلی است؟','چه تجربه‌ای دوست داری امسال داشته باشی؟','چه چیزی سریع حال تو را بهتر می‌کند؟','در رابطه، گفت‌وگوی صادقانه برایت چه معنایی دارد؟','بهترین خاطره‌ات از یک سفر چیست؟','چه ویژگی‌ای باعث می‌شود به کسی اعتماد کنی؟','دوست داری آخر هفته را چطور بگذرانی؟','چه کتاب یا فیلمی روی نگاهت تأثیر گذاشته؟','از نظر تو یک قرار اول خوب چه ویژگی‌ای دارد؟'];
function chatTools(){
 if(!document.querySelector('.chat-topbar')||document.getElementById('chatConnectionTools'))return;
 const box=document.querySelector('.chatbox');if(!box)return;
 box.insertAdjacentHTML('beforebegin','<section class="connection-tools" id="chatConnectionTools"><div class="connection-tools-head"><b>گفت‌وگوی باکیفیت‌تر</b><small>برای شناخت بهتر، نه عجله در قضاوت</small></div><div class="connection-actions"><button type="button" data-feature="prompt">✦ سؤال پیشنهادی</button><button type="button" data-feature="birthday">🎂 بازی ماه تولد</button></div><div id="birthdayPanel" class="birthday-panel hidden"><p>ماه و روز تولد هر دو نفر را وارد کنید؛ نتیجه فقط یک سرگرمی است.</p><div class="grid2"><div class="field"><label>تولد شما</label><div class="grid2"><select id="bdM1">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD1" type="number" min="1" max="31" placeholder="روز"></div></div><div class="field"><label>تولد طرف مقابل</label><div class="grid2"><select id="bdM2">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD2" type="number" min="1" max="31" placeholder="روز"></div></div></div><button type="button" data-feature="calcBirthday">دیدن نتیجه سرگرمی</button><div id="birthdayResult" class="birthday-result" aria-live="polite"></div></div></section>');
}
function guidePage(){
 const s=readSession(),city=s.user?.city||'شهر شما';
 const map=(q)=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q+' '+city);
 app.innerHTML='<section class="guide-hero"><span class="eyebrow">NAZDIK · CONNECTION GUIDE</span><h2>ارتباط بهتر، انتخاب آگاهانه‌تر</h2><p>نزدیک فقط برای پیدا کردن افراد نیست؛ برای ساختن ارتباط محترمانه و باکیفیت است.</p></section>'+
 '<section class="guide-section"><h3>پیشنهاد مکان برای قرار</h3><p class="tiny">مکان عمومی، روشن و پرتردد انتخاب کنید؛ هر دو نفر باید درباره زمان و مکان توافق داشته باشند. نشانی خانه یا محل کار را در شروع آشنایی به اشتراک نگذارید.</p><div class="date-grid">'+[['☕','کافه عمومی','کافه‌های عمومی و پرتردد',map('کافه عمومی')],['🌳','پارک و فضای باز','ملاقات روزانه در فضای عمومی',map('پارک عمومی')],['🍽️','رستوران','مکان شلوغ با دسترسی آسان',map('رستوران عمومی')],['🏛️','موزه و فرهنگ','قرار بر پایه علاقه مشترک',map('موزه و مرکز فرهنگی')]].map(x=>'<a class="date-card" href="'+x[3]+'" target="_blank" rel="noopener"><span>'+x[0]+'</span><b>'+x[1]+'</b><small>'+x[2]+'</small><em>دیدن مکان‌ها در نقشه ↗</em></a>').join('')+'</div><small class="tiny">این پیوندها جست‌وجوی نقشه را باز می‌کنند؛ ساعات کاری و ایمنی مکان را پیش از رفتن بررسی کنید.</small></section>'+
 '<section class="guide-section"><h3>راهنمای دوستی</h3><div class="guide-card"><b>شروع آرام</b><p>از علایق مشترک و تجربه‌های روزمره بپرسید؛ برای پاسخ‌دادن یا ادامه گفت‌وگو فشار وارد نکنید.</p></div><div class="guide-card"><b>مرزهای روشن</b><p>به حریم خصوصی، زمان پاسخ‌گویی و تفاوت دیدگاه‌ها احترام بگذارید. اعتماد با رفتار پیوسته ساخته می‌شود.</p></div></section>'+
 '<section class="guide-section"><h3>راهنمای رابطه جدی و ازدواج</h3><div class="guide-card"><b>موضوعات مهم را زودتر بشناسید</b><p>ارزش‌ها، هدف‌های زندگی، خانواده، مسائل مالی، محل زندگی، فرزندآوری و شیوه حل اختلاف را در زمان مناسب و با احترام مطرح کنید.</p></div><div class="guide-card"><b>تصمیم عجولانه نگیرید</b><p>سازگاری را در رفتار واقعی و در طول زمان بسنجید؛ در تصمیم‌های مهم می‌توانید از مشاور خانواده دارای صلاحیت کمک بگیرید.</p></div></section>'+
 '<section class="guide-section"><h3>پیشنهاد برای گفت‌وگوی امروز</h3><div class="guide-card"><p id="guidePrompt">«چه چیزی باعث می‌شود در یک رابطه احساس احترام و امنیت کنی؟»</p><button type="button" data-feature="newGuidePrompt">سؤال تازه</button></div></section>'+
 '<button class="match-save" data-feature="backDiscover">بازگشت به افراد نزدیک</button>';
}
function birthdayCalc(){
 const m1=Number(document.getElementById('bdM1')?.value),m2=Number(document.getElementById('bdM2')?.value),d1=Number(document.getElementById('bdD1')?.value),d2=Number(document.getElementById('bdD2')?.value);
 if(!d1||!d2||d1<1||d1>31||d2<1||d2>31){notice('ماه و روز تولد هر دو نفر را کامل وارد کنید.');return}
 const score=50+((m1*17+d1*11+m2*7+d2*13)%51);
 const lines=['شروع گفت‌وگو می‌تواند با شوخی و علایق مشترک جذاب‌تر شود.','یک موضوع مشترک پیدا کنید و بیشتر درباره تجربه‌ها حرف بزنید.','تفاوت‌ها هم می‌توانند شروع یک گفت‌وگوی جالب باشند.','برای شناخت بهتر، درباره ارزش‌ها و انتظاراتتان صحبت کنید.'];
 const panel=document.getElementById('birthdayResult');if(panel)panel.innerHTML='<b>امتیاز سرگرمی: '+score+' از ۱۰۰</b><p>'+lines[(m1+d1+m2+d2)%lines.length]+'</p><small>این عدد با یک فرمول سرگرمی ساخته شده و هیچ اعتبار علمی یا پیش‌بینی درباره سازگاری واقعی ندارد.</small>';
}
document.addEventListener('click',async e=>{
 const t=e.target.closest('[data-feature]');if(!t)return;
 const action=t.dataset.feature;
 if(action==='guides'){e.preventDefault();e.stopPropagation();nav?.querySelectorAll('button').forEach(b=>b.classList.remove('active'));t.classList.add('active');guidePage();return}
 if(action==='toggleDaily'){showAllDaily=!showAllDaily;dailyPicks();return}
 if(action==='backDiscover'){nav?.querySelector('[data-feature="guides"]')?.classList.remove('active');const b=nav?.querySelector('[data-page="discover"]');if(b)b.click();return}
 if(action==='prompt'){const input=document.getElementById('messageText');if(input){input.value=prompts[Math.floor(Math.random()*prompts.length)];input.focus()}return}
 if(action==='birthday'){document.getElementById('birthdayPanel')?.classList.toggle('hidden');return}
 if(action==='calcBirthday'){birthdayCalc();return}
 if(action==='newGuidePrompt'){const p=document.getElementById('guidePrompt');if(p)p.textContent='«'+prompts[Math.floor(Math.random()*prompts.length)]+'»';return}
 if(action==='savePrefs'){
  if(busy)return;busy=true;t.disabled=true;
  try{
   const seeking_gender=document.getElementById('mpGender')?.value||'',intent=document.getElementById('mpIntent')?.value||'آشنایی';
   const min_age=Number(document.getElementById('mpMinAge')?.value),max_age=Number(document.getElementById('mpMaxAge')?.value),interests=document.getElementById('mpInterests')?.value.trim()||'';
   if(!seeking_gender)throw new Error('جنسیت موردنظر برای آشنایی را انتخاب کن.');
   if(!Number.isInteger(min_age)||!Number.isInteger(max_age)||min_age<18||max_age>99||min_age>max_age)throw new Error('بازه سنی باید از ۱۸ تا ۹۹ و حداقل کمتر از حداکثر باشد.');
   const payload={seeking_gender,intent,min_age,max_age,interests};
   const s=readSession();
   if(s.demo===true||s.token==='nazdik-local-demo'){prefs=payload;localStorage.setItem(PREFS,JSON.stringify(prefs));notice('انتخاب‌ها در حالت آزمایشی همین دستگاه ذخیره شد؛ تطبیق واقعی فقط روی سرور انجام می‌شود.');return}
   const d=await request('/api/preferences',payload,'PUT');prefs=d.preferences||payload;localStorage.setItem(PREFS,JSON.stringify(prefs));
   const min=document.getElementById('minAge'),max=document.getElementById('maxAge');if(min)min.value=String(min_age);if(max)max.value=String(max_age);
   notice('ترجیحات ذخیره شد. اکنون جست‌وجوی دوطرفه انجام می‌شود.');
   document.querySelector('[data-action="searchProfiles"]')?.click();
  }catch(err){notice(err.message)}finally{busy=false;t.disabled=false}
 }
});
function dailyPicks(){
 const cards=[...app.querySelectorAll('.profile-card')].filter(c=>c.querySelector('[data-action="startChat"]'));
 if(!cards.length)return;
 const title=app.querySelector('.section-title');
 if(title&&!document.getElementById('dailyPicksIntro'))title.insertAdjacentHTML('beforebegin','<div class="daily-picks-intro" id="dailyPicksIntro"><b>✦ پیشنهادهای امروز</b><small>ابتدا افرادی نمایش داده می‌شوند که علایق مشترک و ترجیحات دوطرفه دارند.</small></div>');
 cards.forEach((card,i)=>card.classList.toggle('daily-extra',i>=5&&!showAllDaily));
 let more=document.getElementById('toggleDailyPicks');
 if(cards.length>5&&!more){cards[4].insertAdjacentHTML('afterend','<button type="button" class="daily-more" id="toggleDailyPicks" data-feature="toggleDaily">نمایش همه پیشنهادها</button>');more=document.getElementById('toggleDailyPicks');}
 if(more)more.textContent=showAllDaily?'نمایش کمتر':'نمایش همه پیشنهادها';
}
function enhance(){
 if(document.querySelector('.discover-head')){injectDiscover();dailyPicks();}
 if(document.querySelector('.chat-topbar'))chatTools();
}
if(nav)nav.addEventListener('click',e=>{if(e.target.closest('[data-page]'))nav.querySelector('[data-feature="guides"]')?.classList.remove('active')});
if(nav&&!nav.querySelector('[data-feature="guides"]')){
 const b=document.createElement('button');b.type='button';b.dataset.feature='guides';b.innerHTML='♧<small>قرار و مشاوره</small>';nav.appendChild(b);
}
if(app){new MutationObserver(enhance).observe(app,{childList:true,subtree:true});enhance()}
})();
