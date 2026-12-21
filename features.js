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
 '<div class="field"><label for="mpInterests">علایق و موضوعات موردعلاقه</label><input id="mpInterests" maxlength="500" placeholder="مثلاً کتاب، سفر، موسیقی، کوهنوردی، بازی" value="'+esc(p.interests||'')+'"><small>چند علاقه را با ویرگول جدا کن؛ علایق واقعی در رتبه‌بندی اثر دارند.</small></div>'+
 '<div class="grid2"><div class="field"><label for="mpPersonality">سبک شخصیتی نزدیک به تو</label><select id="mpPersonality">'+selectOptions([["متعادل","متعادل"],["آرام","آرام و صبور"],["اجتماعی","اجتماعی و پرانرژی"],["ماجراجو","ماجراجو و تجربه‌گرا"],["خلاق","خلاق و هنردوست"],["تحلیل‌گر","تحلیل‌گر و اهل فکر"]],p.personality||"متعادل")+'</select></div><div class="field"><label for="mpChatStyle">سبک گفت‌وگوی دلخواه</label><select id="mpChatStyle">'+selectOptions([["متعادل","متعادل"],["صمیمی","صمیمی و خودمانی"],["عمیق","عمیق و جدی"],["شوخ","شوخ و پرانرژی"],["آرام","آرام و کم‌تنش"]],p.chat_style||"متعادل")+'</select></div></div>'+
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
 if(action==='entertainment'){e.preventDefault();e.stopPropagation();nav?.querySelectorAll('button').forEach(b=>b.classList.remove('active'));t.classList.add('active');entertainmentPage();return}
 if(action==='tarotDraw'){drawTarot();return}
 if(action==='tarotDownload'){downloadTarot();return}
 if(action==='gameStart'||action==='gameRestart'){startDinoGame();return}
 if(action==='gameJump'){jumpDino();return}
 if(action==='toggleDaily'){showAllDaily=!showAllDaily;dailyPicks();return}
 if(action==='backDiscover'){nav?.querySelector('[data-feature="guides"]')?.classList.remove('active');const b=nav?.querySelector('[data-page="discover"]');if(b)b.click();return}
 if(action==='prompt'){const input=document.getElementById('messageText');if(input){input.value=prompts[Math.floor(Math.random()*prompts.length)];input.focus()}return}
 if(action==='chatTab'){const root=document.getElementById('chatConnectionTools');if(!root)return;root.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b===t));root.querySelectorAll('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==t.dataset.tab));return}
 if(action==='chatTheme'){const box=document.getElementById('chatMessages');if(!box)return;localStorage.setItem('nazdik-chat-wallpaper',t.dataset.theme);applyChatTheme();return}
 if(action==='duoPrompt'){const q=document.getElementById('duoQuestion');if(q)q.textContent=prompts[Math.floor(Math.random()*prompts.length)];return}
 if(action==='duoSend'){const q=document.getElementById('duoQuestion'),input=document.getElementById('messageText');if(q&&input){input.value='✦ سؤال برای شناخت بیشتر: '+q.textContent;input.focus()}return}
 if(action==='birthday'){document.getElementById('birthdayPanel')?.classList.toggle('hidden');return}
 if(action==='calcBirthday'){birthdayCalc();return}
 if(action==='newGuidePrompt'){const p=document.getElementById('guidePrompt');if(p)p.textContent='«'+prompts[Math.floor(Math.random()*prompts.length)]+'»';return}
 if(action==='emoji'){const input=document.getElementById('messageText');if(input){input.value+=t.dataset.value||'';input.focus()}return}
 if(action==='toggleEmoji'){document.getElementById('emojiTray')?.classList.toggle('hidden');return}
 if(action==='savePrefs'){
  if(busy)return;busy=true;t.disabled=true;
  try{
   const seeking_gender=document.getElementById('mpGender')?.value||'',intent=document.getElementById('mpIntent')?.value||'آشنایی';
   const min_age=Number(document.getElementById('mpMinAge')?.value),max_age=Number(document.getElementById('mpMaxAge')?.value),interests=document.getElementById('mpInterests')?.value.trim()||'';
   const personality=document.getElementById('mpPersonality')?.value||'متعادل',chat_style=document.getElementById('mpChatStyle')?.value||'متعادل';
   if(!seeking_gender)throw new Error('جنسیت موردنظر برای آشنایی را انتخاب کن.');
   if(!Number.isInteger(min_age)||!Number.isInteger(max_age)||min_age<18||max_age>99||min_age>max_age)throw new Error('بازه سنی باید از ۱۸ تا ۹۹ و حداقل کمتر از حداکثر باشد.');
   const payload={seeking_gender,intent,min_age,max_age,interests,personality,chat_style};
   const s=readSession();
   if(s.demo===true||s.token==='nazdik-local-demo'){prefs=payload;localStorage.setItem(PREFS,JSON.stringify(prefs));notice('انتخاب‌ها در حالت آزمایشی همین دستگاه ذخیره شد؛ پروفایل‌های نمایشی داده واقعی کاربران نیستند.');return}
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
const tarotCards=[
 ["خورشید","انرژی، امید و شفافیت","امروز فرصت خوبی برای روشن‌کردن خواسته‌ها و لذت‌بردن از لحظه‌هاست."],
 ["ماه","احساسات و ابهام","اگر چیزی مبهم است، پیش از نتیجه‌گیری سؤال بپرس و عجله نکن."],
 ["ستاره","امید و الهام","یک قدم کوچک و پیوسته می‌تواند مسیر تازه‌ای باز کند."],
 ["عاشقان","انتخاب و هماهنگی","به ارزش‌های مشترک توجه کن؛ انتخاب خوب با گفت‌وگوی روشن شکل می‌گیرد."],
 ["قدرت","صبوری و مهربانی","قدرت واقعی گاهی در شنیدن، آرامش و کنترل واکنش‌هاست."],
 ["اعتدال","تعادل و میانه‌روی","برای ساختن ارتباط سالم، به زمان و مرزهای هر دو نفر احترام بگذار."],
 ["ارابه","حرکت و هدف","هدفت را روشن کن و برای رسیدن به آن قدم‌های مشخص بردار."],
 ["عدالت","صداقت و انصاف","در گفت‌وگوها شفاف باش و همان احترامی را بده که انتظار داری."],
 ["گوشه‌نشین","خلوت و شناخت خود","کمی مکث کن و ببین واقعاً از یک رابطه چه می‌خواهی."],
 ["چرخ سرنوشت","تغییر و فرصت","تغییرهای کوچک می‌توانند فرصت آشنایی با تجربه‌های تازه باشند."],
 ["جادوگر","خلاقیت و آغاز","برای شروع مکالمه از یک سؤال متفاوت و صادقانه استفاده کن."],
 ["کاهنه","شهود و توجه","به احساس خود توجه کن، اما آن را جایگزین شناخت و شواهد نکن."],
 ["امپراتریس","مراقبت و رشد","ارتباطی ارزشمند است که در آن توجه و مراقبت دوطرفه باشد."],
 ["امپراتور","ثبات و مسئولیت","ثبات رفتاری و مسئولیت‌پذیری پایه اعتماد هستند."],
 ["مرد آویخته","دیدگاه تازه","از زاویه طرف مقابل هم به موضوع نگاه کن."],
 ["مرگ","پایان و دگرگونی","گاهی رهاکردن یک عادت قدیمی، راه را برای شروع بهتر باز می‌کند."],
 ["برج","بازنگری","اگر چیزی درست پیش نمی‌رود، با صداقت و آرامش آن را بررسی کن."],
 ["جهان","کامل‌شدن و تجربه","به مسیر طی‌شده نگاه کن و از تجربه‌هایت برای انتخاب بهتر استفاده کن."],
 ["ابله","شروع تازه","با کنجکاوی و احتیاط، به تجربه‌های تازه فرصت بده."],
 ["کاهن اعظم","ارزش‌ها و باورها","درباره ارزش‌های مهم زندگی با احترام گفت‌وگو کن."],
 ["ارابه‌بان","تمرکز و جهت","به جای حدس‌زدن، درباره خواسته‌ها و برنامه‌ها شفاف باش."],
 ["داوری","بازنگری و آگاهی","از تجربه‌های قبلی درس بگیر، بدون اینکه آینده را قطعی فرض کنی."]
];
let currentTarot=null,gameFrame=0,gameRunning=false,gameScore=0,gameBest=Number(localStorage.getItem('nazdik-dino-best')||0),gameLast=0,gamePlayerY=0,gameVelocity=0,gameObstacles=[],gameCanvas=null,gameCtx=null;
function entertainmentPage(){
 app.innerHTML='<section class="guide-hero entertainment-hero"><span class="eyebrow">NAZDIK · PLAY & DISCOVER</span><h2>باشگاه نزدیک</h2><p>برای لحظه‌های سرگرم‌کننده بین آشنایی‌ها؛ بازی، فال نمادین و تجربه‌های کوچک.</p></section>'+
 '<section class="guide-section tarot-card"><div class="fun-head"><span>✧</span><div><h3>فال تاروت سرگرمی</h3><small>یک برداشت نمادین برای فکرکردن و گفت‌وگو؛ نه پیش‌بینی آینده.</small></div></div><div class="tarot-stage" id="tarotStage"><div class="tarot-back">✦<small>NAZDIK</small></div><div class="tarot-back">☾<small>NAZDIK</small></div><div class="tarot-back">♡<small>NAZDIK</small></div></div><div class="actions"><button type="button" data-feature="tarotDraw">گرفتن فال سه‌کارتی</button><button type="button" class="secondary" data-feature="tarotDownload" id="tarotDownload" disabled>گزارش و چاپ PDF</button></div><p class="tiny" id="tarotDisclaimer">فال صرفاً محتوای سرگرمی است و مبنای تصمیم عاطفی، مالی یا پزشکی نیست.</p></section>'+
 '<section class="guide-section game-card"><div class="fun-head"><span>🏃</span><div><h3>بازی فرار نزدیک</h3><small>از موانع بپر، رکورد بزن و رکوردت را نگه دار.</small></div></div><div class="game-scorebar"><span>امتیاز <b id="dinoScore">۰</b></span><span>رکورد <b id="dinoBest">'+gameBest.toLocaleString("fa-IR")+'</b></span></div><canvas id="dinoCanvas" width="640" height="220" aria-label="بازی پرش از موانع"></canvas><div class="actions"><button type="button" data-feature="gameStart" id="dinoStart">شروع بازی</button><button type="button" class="secondary" data-feature="gameJump">پرش</button></div><small class="tiny">برای پرش روی بازی بزن یا Space را فشار بده؛ روی موبایل هم لمس کار می‌کند.</small><p class="game-message" id="dinoMessage">آماده‌ای؟ رکورد شخصی‌ات را ثبت کن.</p></section>'+
 '<section class="guide-section leaderboard-card"><h3>🏆 رکوردهای برتر نزدیک</h3><div id="dinoLeaderboard" class="leaderboard-list"><small>برای دیدن رتبه‌بندی، وارد حساب واقعی شو.</small></div></section>'+
 '<section class="guide-section"><h3>چالش امروز</h3><div class="guide-card"><b>یک گفت‌وگوی واقعی</b><p>امروز از یک نفر درباره علاقه‌ای که در پروفایلش نوشته سؤال مشخصی بپرس؛ کنجکاوی محترمانه شروع دوستی است.</p></div></section>';
 initDinoCanvas();loadDinoLeaderboard();
}
function drawTarot(){
 const chosen=[];while(chosen.length<3){const x=tarotCards[Math.floor(Math.random()*tarotCards.length)];if(!chosen.includes(x))chosen.push(x)}
 currentTarot={date:new Date().toLocaleString('fa-IR'),cards:chosen};
 const stage=document.getElementById('tarotStage');if(!stage)return;
 stage.innerHTML=chosen.map((x,i)=>'<article class="tarot-result"><span class="tarot-number">'+['گذشته','اکنون','پیشنهاد برای آینده'][i]+'</span><div class="tarot-symbol">'+['☼','☾','✧'][i]+'</div><b>'+esc(x[0])+'</b><strong>'+esc(x[1])+'</strong><p>'+esc(x[2])+'</p></article>').join('');
 const dl=document.getElementById('tarotDownload');if(dl)dl.disabled=false;
 try{const h=JSON.parse(localStorage.getItem('nazdik-tarot-history')||'[]');h.unshift(currentTarot);localStorage.setItem('nazdik-tarot-history',JSON.stringify(h.slice(0,20)))}catch(_){}
}
function downloadTarot(){
 if(!currentTarot){notice('ابتدا یک فال سه‌کارتی بگیر.');return}
 const positions=['گذشته','اکنون','پیشنهاد برای آینده'];
 const cards=currentTarot.cards.map((x,i)=>'<article><small>'+positions[i]+'</small><h2>'+esc(x[0])+'</h2><b>'+esc(x[1])+'</b><p>'+esc(x[2])+'</p></article>').join('');
 const doc='<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>گزارش تاروت نزدیک</title><style>body{font-family:Tahoma,Arial;max-width:760px;margin:35px auto;padding:20px;color:#29243c;background:#faf8ff;line-height:2}header{text-align:center;padding:25px;border-radius:22px;background:linear-gradient(120deg,#eee4ff,#ffe8ef)}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:22px 0}article{padding:18px;border:1px solid #e6d9bc;border-radius:18px;background:#fff;break-inside:avoid}small{color:#9675a9}h2{color:#584477}footer{font-size:12px;color:#777;border-top:1px solid #ddd;padding-top:12px}@media(max-width:600px){.cards{grid-template-columns:1fr}}@media print{body{background:#fff;margin:0}.no-print{display:none}}</style><header><h1>NAZDIK · گزارش تاروت</h1><p>'+esc(currentTarot.date)+'</p></header><main class="cards">'+cards+'</main><footer>این گزارش صرفاً سرگرمی و تأمل شخصی است؛ پیش‌بینی قطعی نیست و مبنای تصمیم‌های عاطفی، مالی یا پزشکی قرار نمی‌گیرد.</footer><p class="no-print">برای ذخیره PDF از گزینه چاپ مرورگر استفاده کنید.</p></html>';
 const w=window.open('','_blank');if(!w){notice('مرورگر بازشدن پنجره گزارش را مسدود کرد. اجازه بازشدن پنجره را فعال کن.');return}
 w.document.open();w.document.write(doc);w.document.close();setTimeout(()=>w.print(),500);
}
async function loadDinoLeaderboard(){
 const box=document.getElementById('dinoLeaderboard');if(!box)return;
 const s=readSession();if(!s.token||s.demo===true||s.token==='nazdik-local-demo'){box.innerHTML='<small>رکورد شخصی روی همین دستگاه ذخیره می‌شود؛ جدول سراسری پس از ورود واقعی فعال است.</small>';return}
 try{const d=await request('/api/games/dino/leaderboard');box.innerHTML=(d.leaderboard||[]).length?d.leaderboard.map((x,i)=>'<div class="leader-row"><span>'+(i+1).toLocaleString('fa-IR')+'</span><b>'+esc(x.name)+'</b><strong>'+Number(x.high_score).toLocaleString('fa-IR')+'</strong></div>').join(''):'<small>هنوز رکوردی ثبت نشده؛ اولین نفر باش!</small>'}
 catch(e){box.innerHTML='<small>دریافت جدول رکوردها ممکن نشد.</small>'}
}
async function submitDinoScore(score){
 const s=readSession();if(!s.token||s.demo===true||s.token==='nazdik-local-demo')return;
 try{await request('/api/games/dino/score',{score},'POST');await loadDinoLeaderboard()}catch(e){console.warn('Dino score:',e.message)}
}
function initDinoCanvas(){
 gameCanvas=document.getElementById('dinoCanvas');if(!gameCanvas)return;gameCtx=gameCanvas.getContext('2d');
 gamePlayerY=0;gameObstacles=[];gameScore=0;gameRunning=false;drawDinoScene();
}
function drawDinoScene(){
 if(!gameCtx||!gameCanvas)return;
 const w=gameCanvas.width,h=gameCanvas.height;gameCtx.clearRect(0,0,w,h);
 const grad=gameCtx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#eaf6ff');grad.addColorStop(1,'#fff0f5');gameCtx.fillStyle=grad;gameCtx.fillRect(0,0,w,h);
 gameCtx.fillStyle='#b9c9d8';gameCtx.fillRect(0,180,w,3);
 gameCtx.fillStyle='#e8759b';gameCtx.beginPath();gameCtx.roundRect(75,145+gamePlayerY,34,35,9);gameCtx.fill();
 gameCtx.fillStyle='#fff';gameCtx.beginPath();gameCtx.arc(99,155+gamePlayerY,3,0,Math.PI*2);gameCtx.fill();
 for(const o of gameObstacles){gameCtx.fillStyle='#36a99c';gameCtx.fillRect(o.x,180-o.h,o.w,o.h);gameCtx.fillRect(o.x+o.w*.35,180-o.h-7,o.w*.3,9)}
 gameCtx.fillStyle='#8c9bb1';gameCtx.font='14px Tahoma';gameCtx.fillText('NAZDIK RUN',18,25);
}
function jumpDino(){if(!gameCanvas)return;if(!gameRunning){startDinoGame();return}if(gamePlayerY===0){gameVelocity=-12}}
function startDinoGame(){
 if(!gameCanvas)initDinoCanvas();if(!gameCanvas)return;
 gameRunning=true;gameScore=0;gamePlayerY=0;gameVelocity=0;gameObstacles=[];gameLast=0;
 const msg=document.getElementById('dinoMessage');if(msg)msg.textContent='بازی شروع شد؛ از موانع عبور کن!';
 const b=document.getElementById('dinoStart');if(b)b.textContent='شروع دوباره';
 cancelAnimationFrame(gameFrame);gameFrame=requestAnimationFrame(dinoLoop);
}
function dinoLoop(ts){
 if(!gameRunning||!gameCtx)return;
 const dt=Math.min(32,ts-(gameLast||ts));gameLast=ts;
 gameScore+=dt*.018;gameVelocity+=.65*(dt/16);gamePlayerY=Math.min(0,gamePlayerY+gameVelocity*(dt/16));if(gamePlayerY===0)gameVelocity=0;
 if(Math.random()<.018*(dt/16))gameObstacles.push({x:650,w:14+Math.random()*12,h:22+Math.random()*27});
 gameObstacles.forEach(o=>o.x-=5.2*(dt/16));gameObstacles=gameObstacles.filter(o=>o.x>-40);
 const player={x:75,y:145+gamePlayerY,w:34,h:35};
 const hit=gameObstacles.some(o=>player.x+player.w-5>o.x&&player.x+7<o.x+o.w&&player.y+player.h>180-o.h);
 if(hit){gameRunning=false;const score=Math.floor(gameScore);if(score>gameBest){gameBest=score;localStorage.setItem('nazdik-dino-best',String(score))}submitDinoScore(score);
 const m=document.getElementById('dinoMessage');if(m)m.textContent='پایان بازی! امتیاز '+score.toLocaleString('fa-IR')+' · رکورد '+gameBest.toLocaleString('fa-IR');const b=document.getElementById('dinoBest');if(b)b.textContent=gameBest.toLocaleString('fa-IR');const s=document.getElementById('dinoStart');if(s)s.textContent='تلاش دوباره';drawDinoScene();return;}
 drawDinoScene();const s=document.getElementById('dinoScore');if(s)s.textContent=Math.floor(gameScore).toLocaleString('fa-IR');gameFrame=requestAnimationFrame(dinoLoop);
}
function emojiPicker(){
 const composer=document.querySelector('.composer');if(!composer||document.getElementById('emojiTray'))return;
 const emojis=['😀','😃','😄','😁','😊','🥰','😍','😘','😉','🤗','🤔','😎','😂','🤣','😭','😅','🙃','😴','❤️','🧡','💛','💚','💙','💜','🖤','💕','💞','💯','✨','🌸','🌹','🌷','🌙','⭐','🔥','🎉','👏','🙏','👍','👎','🤝','🫶','☕','🎧','🎵','📚','✈️','🌍','🐱','🐶'];
 const tray=document.createElement('div');tray.id='emojiTray';tray.className='emoji-tray hidden';tray.innerHTML=emojis.map(x=>'<button type="button" data-feature="emoji" data-value="'+x+'">'+x+'</button>').join('');
 composer.insertAdjacentElement('afterend',tray);
 const b=document.createElement('button');b.type='button';b.className='emoji-toggle';b.dataset.feature='toggleEmoji';b.textContent='☺';b.title='انتخاب ایموجی';composer.insertBefore(b,composer.querySelector('#messageText'));
}
function applyChatTheme(){
 const box=document.getElementById('chatMessages');if(!box)return;
 box.dataset.wallpaper=localStorage.getItem('nazdik-chat-wallpaper')||'aurora';
}
function chatTools(){
 if(!document.querySelector('.chat-topbar')||document.getElementById('chatConnectionTools')){applyChatTheme();return}
 const box=document.querySelector('.chatbox');if(!box)return;
 box.insertAdjacentHTML('beforebegin','<section class="connection-tools" id="chatConnectionTools"><div class="chat-subtabs" role="tablist"><button type="button" class="selected" data-feature="chatTab" data-tab="talk">گفت‌وگو</button><button type="button" data-feature="chatTab" data-tab="discover">شناخت بیشتر</button><button type="button" data-feature="chatTab" data-tab="look">پس‌زمینه</button></div><div class="chat-tab-panel" data-panel="talk"><div class="connection-tools-head"><b>گفت‌وگوی بهتر</b><small>موضوع‌های تازه برای شروع طبیعی</small></div><div class="connection-actions"><button type="button" data-feature="prompt">✦ سؤال پیشنهادی</button><button type="button" data-feature="birthday">🎂 بازی ماه تولد</button></div><div id="birthdayPanel" class="birthday-panel hidden"><p>ماه و روز تولد هر دو نفر را وارد کنید؛ نتیجه فقط سرگرمی است.</p><div class="grid2"><div class="field"><label>تولد شما</label><div class="grid2"><select id="bdM1">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD1" type="number" min="1" max="31" placeholder="روز"></div></div><div class="field"><label>تولد طرف مقابل</label><div class="grid2"><select id="bdM2">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD2" type="number" min="1" max="31" placeholder="روز"></div></div></div><button type="button" data-feature="calcBirthday">دیدن نتیجه سرگرمی</button><div id="birthdayResult" class="birthday-result" aria-live="polite"></div></div></div><div class="chat-tab-panel hidden" data-panel="discover"><div class="connection-tools-head"><b>چالش شناخت دونفره</b><small>یک سؤال انتخاب کن؛ پاسخ را خودت برای طرف مقابل بفرست.</small></div><div class="duo-question" id="duoQuestion">اگر می‌توانستی یک تجربه تازه را با یک نفر انجام بدهی، چه چیزی انتخاب می‌کردی؟</div><div class="connection-actions"><button type="button" data-feature="duoPrompt">سؤال بعدی</button><button type="button" data-feature="duoSend">قرار دادن در کادر پیام</button></div></div><div class="chat-tab-panel hidden" data-panel="look"><div class="connection-tools-head"><b>ظاهر گفت‌وگو</b><small>پس‌زمینه دلخواهت را انتخاب کن؛ فقط روی همین دستگاه ذخیره می‌شود.</small></div><div class="wallpaper-options"><button type="button" data-feature="chatTheme" data-theme="aurora">شفق</button><button type="button" data-feature="chatTheme" data-theme="paper">کاغذی</button><button type="button" data-feature="chatTheme" data-theme="midnight">شب</button><button type="button" data-feature="chatTheme" data-theme="blossom">شکوفه</button></div></div></section>');
 applyChatTheme();emojiPicker();
}
function enhance(){injectDiscover();chatTools();applyChatTheme()}

function dinoKeyHandler(e){if(e.code==='Space'&&document.getElementById('dinoCanvas')){e.preventDefault();jumpDino()}if(e.key==='Enter'&&!e.shiftKey&&e.target?.id==='messageText'){e.preventDefault();document.querySelector('[data-action="sendMessage"]')?.click()}}

if(nav)nav.addEventListener('click',e=>{if(e.target.closest('[data-page]'))nav.querySelector('[data-feature="guides"]')?.classList.remove('active')});
if(nav&&!nav.querySelector('[data-feature="guides"]')){
 const b=document.createElement('button');b.type='button';b.dataset.feature='guides';b.innerHTML='♧<small>قرار و مشاوره</small>';nav.appendChild(b);
}
if(nav&&!nav.querySelector('[data-feature="entertainment"]')){
 const b=document.createElement('button');b.type='button';b.dataset.feature='entertainment';b.innerHTML='✧<small>سرگرمی</small>';nav.appendChild(b);
}
document.addEventListener('keydown',dinoKeyHandler);
if(app){new MutationObserver(()=>enhance()).observe(app,{childList:true,subtree:true});enhance()}
})();
