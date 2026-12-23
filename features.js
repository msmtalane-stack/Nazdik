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
 return '<section class="card match-preferences" id="matchPreferences"><div class="match-heading"><span class="match-icon">✦</span><div><b>تنظیم دقیق آشنایی</b></div></div>'+
 '<div class="field"><label for="mpGender">مایل به آشنایی با</label><select id="mpGender">'+selectOptions([['','انتخاب کن'],['زن','زن'],['مرد','مرد'],['دیگر','دیگر'],['همه','همه جنسیت‌ها']],p.seeking_gender||'')+'</select></div>'+
 '<div class="field"><label for="mpIntent">هدف آشنایی</label><select id="mpIntent">'+selectOptions([['دوستی','دوستی'],['ازدواج','ازدواج و رابطه جدی'],['آشنایی','آشنایی و شناخت اولیه']],p.intent||'آشنایی')+'</select></div>'+
 '<div class="grid2"><div class="field"><label for="mpMinAge">حداقل سن موردنظر</label><input id="mpMinAge" type="number" min="18" max="99" value="'+esc(p.min_age??18)+'"></div><div class="field"><label for="mpMaxAge">حداکثر سن موردنظر</label><input id="mpMaxAge" type="number" min="18" max="99" value="'+esc(p.max_age??99)+'"></div></div>'+
 '<div class="field"><label for="mpInterests">علایق و موضوعات موردعلاقه</label><input id="mpInterests" maxlength="500" placeholder="مثلاً کتاب، سفر، موسیقی، کوهنوردی، بازی" value="'+esc(p.interests||'')+'"><small>چند علاقه را با ویرگول جدا کن؛ علایق واقعی در رتبه‌بندی اثر دارند.</small></div>'+
 '<div class="grid2"><div class="field"><label for="mpPersonality">سبک شخصیتی نزدیک به تو</label><select id="mpPersonality">'+selectOptions([["متعادل","متعادل"],["آرام","آرام و صبور"],["اجتماعی","اجتماعی و پرانرژی"],["ماجراجو","ماجراجو و تجربه‌گرا"],["خلاق","خلاق و هنردوست"],["تحلیل‌گر","تحلیل‌گر و اهل فکر"]],p.personality||"متعادل")+'</select></div><div class="field"><label for="mpChatStyle">سبک گفت‌وگوی دلخواه</label><select id="mpChatStyle">'+selectOptions([["متعادل","متعادل"],["صمیمی","صمیمی و خودمانی"],["عمیق","عمیق و جدی"],["شوخ","شوخ و پرانرژی"],["آرام","آرام و کم‌تنش"]],p.chat_style||"متعادل")+'</select></div></div>'+
 '<button type="button" class="match-save" data-feature="savePrefs">ذخیره انتخاب‌ها</button>'+
 '</section>';
}
async function loadPrefs(){
 const s=readSession(); if(!s.token||s.demo===true||s.token==='nazdik-local-demo')return;
 if(loadedToken===s.token)return; loadedToken=s.token;
 try{const d=await request('/api/preferences');prefs=d.preferences||null;if(prefs)localStorage.setItem(PREFS,JSON.stringify(prefs));else localStorage.removeItem(PREFS);
 const old=document.getElementById('matchPreferences');if(old){const wrap=document.createElement('div');wrap.innerHTML=prefsCard();old.replaceWith(wrap.firstElementChild);}
 }catch(e){loadedToken='';console.warn('NAZDIK preferences:',e.message)}
}
function injectDiscover(){
 if(document.getElementById('matchPreferences'))return;
 const precision=document.getElementById('precisionPreferences');
 if(precision){precision.insertAdjacentHTML('beforeend',prefsCard());loadPrefs();return;}
 // آشنایی دقیق فقط در مرحله اختصاصی خودش نمایش داده می‌شود؛ هرگز در صفحه نتایج/جست‌وجو تکرار نشود.
 return;
}
const promptSets={
 friendship:['چه چیزی در یک دوستی برایت از همه مهم‌تر است؟','دوست داری آخر هفته را چطور بگذرانی؟','چه تجربه‌ای دوست داری امسال امتحان کنی؟','چه چیزی معمولاً سریع حالت را بهتر می‌کند؟','از نظر تو یک دوست قابل‌اعتماد چه ویژگی‌ای دارد؟'],
 marriage:['در زندگی مشترک، کدام ارزش برایت اولویت بیشتری دارد؟','وقتی اختلاف‌نظر پیش می‌آید، ترجیح می‌دهی چطور درباره‌اش صحبت کنی؟','تعادل بین کار، خانواده و زمان شخصی را چطور می‌بینی؟','چه هدفی را دوست داری در چند سال آینده دنبال کنی؟','در تصمیم‌های مهم زندگی، گفت‌وگو و توافق را چطور پیش می‌بری؟'],
 intro:['چه موضوعی هست که همیشه از صحبت درباره‌اش لذت می‌بری؟','یک روز ایده‌آل از نظر تو چه شکلی است؟','چه کتاب، فیلم یا تجربه‌ای اخیراً توجهت را جلب کرده؟','اگر فرصت یک سفر کوتاه داشته باشی، کجا را انتخاب می‌کنی؟'],
 deep:['چه چیزی باعث می‌شود در یک گفت‌وگو احساس کنی واقعاً شنیده شده‌ای؟','کدام ارزش شخصی را در تصمیم‌هایت جدی‌تر می‌گیری؟','از تجربه‌های گذشته چه چیزی درباره ارتباط بهتر یاد گرفته‌ای؟'],
 playful:['اگر یک روز کامل برای تفریح داشته باشی، چه برنامه‌ای می‌چینی؟','کدام مهارت عجیب یا بامزه را دوست داری یاد بگیری؟','اگر بتوانی همین هفته یک ماجراجویی کوچک داشته باشی، چه می‌کنی؟'],
 calm:['برای استراحت و آرام‌شدن معمولاً چه کاری انجام می‌دهی؟','چه محیطی باعث می‌شود راحت‌تر گفت‌وگو کنی؟','یک عصر آرام و دلخواه برای تو چطور می‌گذرد؟']
};
const prompts=Object.values(promptSets).flat();
function nextContextPrompt(){
 const p=prefs||{}, key=p.intent==='دوستی'?'friendship':p.intent==='ازدواج'?'marriage':p.chat_style==='عمیق'?'deep':p.chat_style==='شوخ'?'playful':p.chat_style==='آرام'?'calm':'intro';
 const pool=promptSets[key]||prompts;let recent=[];try{recent=JSON.parse(sessionStorage.getItem('nazdik-recent-prompts')||'[]')}catch(_){}
 const choices=pool.filter(x=>!recent.includes(x)),list=choices.length?choices:pool;
 const chosen=list[Math.floor(Math.random()*list.length)];
 try{sessionStorage.setItem('nazdik-recent-prompts',JSON.stringify([chosen,...recent].slice(0,5)))}catch(_){}
 return chosen;
}
function chatTools(){
 if(!document.querySelector('.chat-topbar')||document.getElementById('chatConnectionTools'))return;
 const box=document.querySelector('.chatbox');if(!box)return;
 box.insertAdjacentHTML('beforebegin','<section class="connection-tools" id="chatConnectionTools"><div class="chat-subtabs" role="tablist" aria-label="ابزارهای گفتگو"><button type="button" class="selected" data-feature="chatTab" data-tab="talk">گفت‌وگو</button><button type="button" data-feature="chatTab" data-tab="discover">شناخت بیشتر</button><button type="button" data-feature="chatTab" data-tab="look">پس‌زمینه</button></div><div class="chat-tab-panel" data-panel="talk"></div><div class="chat-tab-panel hidden" data-panel="discover"><div class="duo-question" id="duoQuestion">اگر می‌توانستی یک تجربه تازه را امتحان کنی، چه چیزی انتخاب می‌کردی؟</div><div class="connection-actions"><button type="button" data-feature="duoPrompt">سؤال بعدی</button><button type="button" data-feature="duoSend">قرار دادن در کادر پیام</button></div></div><div class="chat-tab-panel hidden" data-panel="look"><div class="wallpaper-options"><button type="button" data-feature="chatTheme" data-theme="aurora">شفق</button><button type="button" data-feature="chatTheme" data-theme="paper">کاغذی</button><button type="button" data-feature="chatTheme" data-theme="midnight">شب</button><button type="button" data-feature="chatTheme" data-theme="blossom">شکوفه</button></div></div></section>');
 applyChatTheme();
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
 if(action==='guides'){e.preventDefault();e.stopPropagation();nav?.querySelectorAll('button').forEach(b=>b.classList.remove('active'));t.classList.add('active');guidePage();window.scrollTo({top:0,left:0,behavior:'instant'});document.documentElement.scrollTop=0;document.body.scrollTop=0;app.scrollTop=0;return}
 if(action==='entertainment'){e.preventDefault();e.stopPropagation();nav?.querySelectorAll('button').forEach(b=>b.classList.remove('active'));t.classList.add('active');entertainmentPage();window.scrollTo({top:0,left:0,behavior:'instant'});document.documentElement.scrollTop=0;document.body.scrollTop=0;app.scrollTop=0;return}
 if(action==='tarotDraw'){drawTarot();return}
 if(action==='tarotDownload'){downloadTarot();return}
 if(action==='gameStart'||action==='gameRestart'){startDinoGame();return}
 if(action==='gameJump'){jumpDino();return}
 if(action==='shareDino'){shareGameRecord('دایناسور','امتیاز: '+Math.floor(gameScore)+'، رکورد شخصی: '+gameBest);return}
 if(action==='openGamePicker'){document.getElementById('gamePicker')?.classList.remove('hidden');return}
 if(action==='closeGamePicker'){document.getElementById('gamePicker')?.classList.add('hidden');return}
 if(action==='chooseRunner'){selectArcadeGame('runner');return}
 if(action==='chooseDino'){selectArcadeGame('dino');return}
 if(action==='chooseMemory'){selectArcadeGame('memory');return}
 if(action==='chooseNeedle'){selectArcadeGame('needle');return}
 if(action==='needleThrow'){if(needleGameOver){startNeedleGame();return}throwNeedle();return}
 if(action==='needleRestart'){startNeedleGame();const b=document.querySelector('[data-feature="needleThrow"]');if(b)b.textContent='پرتاب سوزن';return}
 if(action==='memoryPick'){pickMemoryCard(Number(t.dataset.index));return}
 if(action==='memoryRestart'){startMemoryGame(memoryLevel);return}
 if(action==='memoryNext'){nextMemoryLevel();return}
 if(action==='shareMemory'){shareGameRecord('پیدا کردن کارت','رکورد شخصی: مرحله '+memoryBest+'، مرحله فعلی: '+memoryLevel+'، تعداد حرکت این مرحله: '+memoryMoves);return}
 if(action==='shareNeedle'){shareGameRecord('سوزن','رکورد شخصی: مرحله '+needleBest+'، مرحله فعلی: '+needleLevel);return}
 if(action==='toggleDaily'){showAllDaily=!showAllDaily;dailyPicks();return}
 if(action==='backDiscover'){nav?.querySelector('[data-feature="guides"]')?.classList.remove('active');const b=nav?.querySelector('[data-page="discover"]');if(b)b.click();return}
 if(action==='prompt'){const input=document.getElementById('messageText');if(input){input.value=nextContextPrompt();input.focus()}return}
 if(action==='chatTab'){const root=document.getElementById('chatConnectionTools');if(!root)return;root.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b===t));root.querySelectorAll('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==t.dataset.tab));return}
 if(action==='chatTheme'){const box=document.getElementById('chatMessages');if(!box)return;localStorage.setItem('nazdik-chat-wallpaper',t.dataset.theme);applyChatTheme();return}
 if(action==='duoPrompt'){const q=document.getElementById('duoQuestion');if(q)q.textContent=nextContextPrompt();return}
 if(action==='duoSend'){const q=document.getElementById('duoQuestion'),input=document.getElementById('messageText');if(q&&input){input.value='✦ سؤال برای شناخت بیشتر: '+q.textContent;input.focus()}return}
 if(action==='birthday'){document.getElementById('birthdayPanel')?.classList.toggle('hidden');return}
 if(action==='calcBirthday'){birthdayCalc();return}
 if(action==='newGuidePrompt'){const p=document.getElementById('guidePrompt');if(p)p.textContent='«'+nextContextPrompt()+'»';return}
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
   if(s.demo===true||s.token==='nazdik-local-demo'){prefs=payload;localStorage.setItem(PREFS,JSON.stringify(prefs));notice('انتخاب‌ها در حالت آزمایشی همین دستگاه ذخیره شد. اکنون فیلترهای جست‌وجوی افراد را تنظیم کن.');window.NAZDIK_OPEN_PEOPLE_SEARCH?.();return}
   const d=await request('/api/preferences',payload,'PUT');prefs=d.preferences||payload;localStorage.setItem(PREFS,JSON.stringify(prefs));
   const min=document.getElementById('minAge'),max=document.getElementById('maxAge');if(min)min.value=String(min_age);if(max)max.value=String(max_age);
   notice('ترجیحات ذخیره شد. اکنون فیلترهای جست‌وجوی افراد را تنظیم کن.');
   window.NAZDIK_OPEN_PEOPLE_SEARCH?.();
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
let currentTarot=null,gameFrame=0,gameRunning=false,gameScore=0,gameBest=Number(localStorage.getItem('nazdik-dino-best')||0),gameLast=0,gamePlayerY=0,gameVelocity=0,gameObstacles=[],gameCanvas=null,gameCtx=null,gameCoins=[],gameShield=0,gameDistance=0,gameSpeed=5.2,gameDoubleJump=false,gameParticles=[],gameClouds=[{x:80,y:55,s:1},{x:340,y:38,s:.7},{x:560,y:70,s:1.2}],gameLastCoin=0;
function shareGameRecord(game,detail){const message='🏆 رکورد من در بازی «'+game+'» در نزدیک\n'+detail+'\nتو هم بازی کن! https://msmtalane-stack.github.io/Nazdik/';if(navigator.share){navigator.share({title:'رکورد من در نزدیک',text:message}).catch(()=>{})}else if(navigator.clipboard?.writeText){navigator.clipboard.writeText(message).then(()=>notice('متن رکورد کپی شد؛ می‌توانی آن را برای دیگران بفرستی.')).catch(()=>notice(message))}else{notice(message)}}
function entertainmentPage(){
 app.innerHTML='<section class="guide-hero entertainment-hero"><span class="eyebrow">NAZDIK · PLAY & DISCOVER</span><h2>باشگاه نزدیک</h2><p>برای لحظه‌های سرگرم‌کننده بین آشنایی‌ها؛ بازی، فال نمادین و تجربه‌های کوچک.</p></section>'+
 '<section class="guide-section tarot-card"><div class="fun-head"><span>✧</span><div><h3>فال تاروت سرگرمی</h3><small>یک برداشت نمادین برای فکرکردن و گفت‌وگو؛ نه پیش‌بینی آینده.</small></div></div><div class="tarot-stage" id="tarotStage"><div class="tarot-back">✦<small>NAZDIK</small></div><div class="tarot-back">☾<small>NAZDIK</small></div><div class="tarot-back">♡<small>NAZDIK</small></div></div><div class="actions"><button type="button" data-feature="tarotDraw">گرفتن فال سه‌کارتی</button><button type="button" class="secondary" data-feature="tarotDownload" id="tarotDownload" disabled>گزارش و چاپ PDF</button></div><p class="tiny" id="tarotDisclaimer">فال صرفاً محتوای سرگرمی است و مبنای تصمیم عاطفی، مالی یا پزشکی نیست.</p></section>'+
 '<section class="guide-section game-card"><div class="fun-head"><span>🎮</span><div><h3 id="activeGameTitle">بازی‌های نزدیک</h3><small id="activeGameHint">یک بازی را انتخاب کن.</small></div></div><button type="button" class="game-picker-trigger" data-feature="openGamePicker">◈ فهرست بازی‌ها</button><div id="runnerGamePanel" class="runner-game-panel hidden"><div class="game-scorebar"><span>امتیاز <b id="dinoScore">۰</b></span><span>رکورد <b id="dinoBest">۰</b></span><span id="dinoLevel">مرحله ۱</span></div><canvas id="dinoCanvas" width="720" height="360" aria-label="بازی دایناسور؛ برای پرش صفحه را لمس کن"></canvas><div class="dino-stats"><span>🪙 <b id="dinoCoins">۰</b></span><span id="dinoSpeed">سرعت: عادی</span><span id="dinoShield">سپر: خاموش</span></div><p id="dinoMessage" class="game-message">برای پرش، روی صفحه بازی لمس کن.</p><div class="memory-actions"><button type="button" data-feature="gameStart">شروع بازی</button><button type="button" class="secondary" data-feature="gameRestart">شروع مجدد</button><button type="button" class="secondary" data-feature="shareDino">اشتراک رکورد</button></div></div><div id="memoryGamePanel" class="memory-game-panel"><div class="game-scorebar"><span>زمان <b id="memoryTimer">۰:۶۰</b></span><span>حرکت‌ها <b id="memoryMoves">۰</b></span><span>باقی‌مانده <b id="memoryRemaining">۰</b></span></div><div class="memory-top"><span id="memoryTheme">تصاویر متنوع</span><span id="memoryProgress">جفت‌ها: ۰</span></div><div id="memoryGrid" class="memory-grid"></div><p id="memoryStatus" class="game-message">برای شروع، دو کارت را انتخاب کن.</p><div class="memory-actions"><button type="button" class="secondary" data-feature="memoryRestart">شروع مجدد</button><button type="button" data-feature="memoryNext" id="memoryNext" disabled>مرحله بعد</button><button type="button" class="secondary" data-feature="shareMemory">اشتراک رکورد</button></div></div><div id="needleGamePanel" class="needle-game-panel hidden"><div class="game-scorebar"><span>مرحله <b id="needleLevel">۱</b></span><span>رکورد <b id="needleBest">۱</b></span></div><div class="needle-arena" data-feature="needleThrow" role="button" tabindex="0" aria-label="برای پرتاب سوزن لمس کن"><div class="needle-wheel" id="needleWheel"><div class="needle-wheel-core">✦</div><div id="needlePins"></div></div><div class="needle-launch" id="needleLaunch">↑</div></div><div class="needle-count-bottom">سوزن‌های باقی‌مانده: <b id="needleCount">۵</b></div><p class="game-message" id="needleStatus">سوزن‌ها را بدون برخورد به سوزن‌های قبلی پرتاب کن.</p><button type="button" data-feature="needleThrow" class="needle-throw-btn">پرتاب سوزن</button><button type="button" class="secondary" data-feature="shareNeedle">اشتراک رکورد</button><button type="button" class="secondary" data-feature="needleRestart">شروع مجدد</button></div><div class="game-picker-overlay hidden" id="gamePicker"><div class="game-picker-glass"><button type="button" class="game-picker-close" data-feature="closeGamePicker">×</button><span class="eyebrow">NAZDIK ARCADE</span><h3>یک بازی انتخاب کن</h3><button type="button" class="game-choice" data-feature="chooseDino"><span class="game-choice-icon">🦖</span><span><b>دایناسور</b><small>بازی رکوردی؛ پرش با لمس صفحه</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseMemory"><span class="game-choice-icon">🃏</span><span><b>پیدا کردن کارت</b><small>۱۰۰۰ مرحله و تصاویر متنوع</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseNeedle"><span class="game-choice-icon">📍</span><span><b>سوزن</b><small>پرتاب دقیق سوزن به چرخ چرخان</small></span><span>‹</span></button></div></div></section>'+
 '<section class="guide-section leaderboard-card"><h3>🏆 رکوردهای برتر نزدیک</h3><div id="dinoLeaderboard" class="leaderboard-list"><small>برای دیدن رتبه‌بندی، وارد حساب واقعی شو.</small></div></section>'+
 '<section class="guide-section"><h3>چالش امروز</h3><div class="guide-card"><b>یک گفت‌وگوی واقعی</b><p>امروز از یک نفر درباره علاقه‌ای که در پروفایلش نوشته سؤال مشخصی بپرس؛ کنجکاوی محترمانه شروع دوستی است.</p></div></section>';
 startMemoryGame(1);loadDinoLeaderboard();
}
let memoryDeck=[],memoryOpen=[],memoryMatched=[],memoryMoves=0,memoryLock=false,memoryLevel=1,memoryBest=Math.max(1,Number(localStorage.getItem('nazdik-memory-best-level')||1)),memoryComplete=false,memoryFlipTimer=null,memoryTimeLeft=60,memoryTimerInterval=null;
const memoryThemes=[
 {name:'آسمان و فضا',cards:['🌙','⭐','☀️','🪐','☄️','🌍','🌈','🌟','🌌','🛰️','🚀','🌠']},
 {name:'طبیعت و گل‌ها',cards:['🌸','🌺','🌻','🌼','🌷','🍀','🌿','🌵','🌴','🍁','🍄','🌹']},
 {name:'جانوران',cards:['🦋','🐬','🦊','🐼','🦁','🐸','🐧','🦉','🐢','🦄','🐙','🦜']},
 {name:'خوراکی‌ها',cards:['🍓','🍉','🍒','🍍','🥝','🍋','🍇','🥑','🍑','🥥','🍊','🫐']},
 {name:'هنر و موسیقی',cards:['🎸','🎹','🎻','🎺','🥁','🎨','🎭','🎬','🎧','🎤','🎼','🪇']},
 {name:'سفر و شهر',cards:['🚗','🚲','🚂','✈️','🚀','⛵','🏰','🗼','🌉','🏝️','🗻','🎡']},
 {name:'اشیای رنگی',cards:['💎','🎈','🎁','🧸','🪁','🪄','🔮','🧩','🎲','🪀','🪩','🪅']},
 {name:'ورزش و بازی',cards:['⚽','🏀','🎾','🏐','🏓','🥇','🏆','🎯','🛹','🏄','🚴','⛸️']}
];
function startMemoryGame(level=memoryLevel){
 if(memoryTimerInterval){clearInterval(memoryTimerInterval);memoryTimerInterval=null}
 if(memoryFlipTimer){clearTimeout(memoryFlipTimer);memoryFlipTimer=null}
 memoryLevel=Math.max(1,Math.min(1000,Number(level)||1));
 const theme=memoryThemes[Math.floor((memoryLevel-1)/8)%memoryThemes.length];
 const pairs=Math.min(12,7+Math.floor((memoryLevel-1)/25));
 const chosen=[...theme.cards].sort(()=>Math.random()-.5).slice(0,pairs);
 memoryDeck=[...chosen,...chosen].map((v,i)=>({id:i,value:v})).sort(()=>Math.random()-.5);
 memoryOpen=[];memoryMatched=[];memoryMoves=0;memoryLock=false;memoryComplete=false;memoryTimeLeft=60;
 const next=document.getElementById('memoryNext');if(next)next.disabled=true;
 const themeEl=document.getElementById('memoryTheme');if(themeEl)themeEl.textContent=theme.name;
 const status=document.getElementById('memoryStatus');if(status)status.textContent='۶۰ ثانیه فرصت داری؛ سریع جفت‌ها را پیدا کن.';
 renderMemoryGame();updateMemoryTimer();memoryTimerInterval=setInterval(()=>{if(memoryComplete)return;memoryTimeLeft--;updateMemoryTimer();if(memoryTimeLeft<=0){clearInterval(memoryTimerInterval);memoryTimerInterval=null;memoryLock=true;memoryOpen=[];renderMemoryGame();const st=document.getElementById('memoryStatus');if(st)st.textContent='زمان تمام شد! برای تلاش دوباره، شروع مجدد را بزن.'}},1000);
}
function updateMemoryTimer(){const el=document.getElementById('memoryTimer');if(el){el.textContent='۰:'+String(Math.max(0,memoryTimeLeft)).padStart(2,'0').replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[Number(d)]);el.classList.toggle('memory-time-low',memoryTimeLeft<=10)}}
function renderMemoryGame(){
 const grid=document.getElementById('memoryGrid');if(!grid)return;
 const moves=document.getElementById('memoryMoves');if(moves)moves.textContent=memoryMoves.toLocaleString('fa-IR');
 const remaining=document.getElementById('memoryRemaining');if(remaining)remaining.textContent=Math.max(0,memoryDeck.length/2-memoryMatched.length/2).toLocaleString('fa-IR');
 const progress=document.getElementById('memoryProgress');if(progress)progress.textContent='جفت‌ها: '+(memoryMatched.length/2).toLocaleString('fa-IR')+' از '+(memoryDeck.length/2).toLocaleString('fa-IR');
 grid.innerHTML=memoryDeck.filter(c=>!memoryMatched.includes(c.id)).map(c=>'<button type="button" class="memory-tile '+(memoryOpen.includes(c.id)?'revealed':'')+'" data-feature="memoryPick" data-index="'+c.id+'" aria-label="کارت '+(memoryOpen.includes(c.id)?c.value:'پنهان')+'">'+(memoryOpen.includes(c.id)?c.value:'✦')+'</button>').join('');
}
function pickMemoryCard(i){
 if(memoryLock||memoryOpen.includes(i)||memoryMatched.includes(i)||memoryComplete||memoryTimeLeft<=0)return;
 const card=memoryDeck.find(c=>c.id===i);if(!card)return;
 memoryOpen.push(i);renderMemoryGame();
 if(memoryOpen.length===2){
  memoryMoves++;memoryLock=true;
  const [a,b]=memoryOpen.map(id=>memoryDeck.find(c=>c.id===id));
  if(a&&b&&a.value===b.value){
   memoryMatched.push(a.id,b.id);memoryOpen=[];memoryLock=false;renderMemoryGame();
   if(memoryMatched.length===memoryDeck.length){
    memoryComplete=true;if(memoryLevel>memoryBest){memoryBest=memoryLevel;localStorage.setItem('nazdik-memory-best-level',String(memoryBest))}if(memoryTimerInterval){clearInterval(memoryTimerInterval);memoryTimerInterval=null}
    const status=document.getElementById('memoryStatus');if(status)status.textContent='آفرین! همه کارت‌ها پیدا شدند؛ مرحله بعد آماده است.';
    const next=document.getElementById('memoryNext');if(next){next.disabled=false;next.textContent=memoryLevel===1000?'پایان بازی':'مرحله بعد';}
   }
  }else{
   memoryFlipTimer=setTimeout(()=>{memoryOpen=[];memoryLock=false;memoryFlipTimer=null;renderMemoryGame()},800);
  }
 }
}
function nextMemoryLevel(){
 if(!memoryComplete)return;
 if(memoryLevel>=1000){const status=document.getElementById('memoryStatus');if(status)status.textContent='تبریک! همه مراحل را کامل کردی.';const next=document.getElementById('memoryNext');if(next){next.disabled=true;next.textContent='پایان بازی';}return;}
 startMemoryGame(memoryLevel+1);
}
let needleLevel=1,needlePins=[],needleBest=1,needleBusy=false,needleGameOver=false,needleMotionTimer=null,needleDirection=1;
function selectArcadeGame(mode){
 document.getElementById('gamePicker')?.classList.add('hidden');
 const memory=document.getElementById('memoryGamePanel'),needle=document.getElementById('needleGamePanel'),runner=document.getElementById('runnerGamePanel');
 const title=document.getElementById('activeGameTitle'),hint=document.getElementById('activeGameHint');
 if(!memory||!needle||!runner)return;
 const isNeedle=mode==='needle',isDino=mode==='dino';
 memory.classList.toggle('hidden',isNeedle||isDino);needle.classList.toggle('hidden',!isNeedle);runner.classList.toggle('hidden',!isDino);
 if(title)title.textContent=isNeedle?'سوزن':isDino?'دایناسور':'پیدا کردن کارت';
 if(hint)hint.textContent=isNeedle?'مثل بازی AA؛ با لمس صفحه سوزن را به چرخ پرتاب کن.':isDino?'برای پرش صفحه بازی را لمس کن؛ رکوردت بی‌نهایت ادامه دارد.':'جفت کارت‌ها را پیدا کن و تا مرحله ۱۰۰۰ پیش برو.';
 stopNeedleMotion();
 if(isNeedle)startNeedleGame();else if(isDino)initDinoCanvas();else startMemoryGame(memoryLevel);
}
function stopNeedleMotion(){
 if(needleMotionTimer){clearTimeout(needleMotionTimer);needleMotionTimer=null}
}
function scheduleNeedleMotion(){
 stopNeedleMotion();
 if(needleGameOver)return;
 const wheel=document.getElementById('needleWheel');if(!wheel)return;
 const change=()=>{
  if(needleGameOver)return;
  needleDirection=Math.random()<.48?-needleDirection:(Math.random()<.5?-1:1);
  const base=Math.max(.62,3.6-needleLevel*.11);
  const varied=base*(.55+Math.random()*1.15);
  wheel.style.animationDuration=varied.toFixed(2)+'s';
  wheel.style.animationDirection=needleDirection<0?'reverse':'normal';
  wheel.style.animationPlayState='running';
  needleMotionTimer=setTimeout(change,1100+Math.random()*2300);
 };
 needleMotionTimer=setTimeout(change,700+Math.random()*1200);
}
function startNeedleGame(){
 stopNeedleMotion();
 needleLevel=1;needlePins=[];needleBusy=false;needleGameOver=false;needleDirection=1;
 needleBest=Math.max(1,Number(localStorage.getItem('nazdik-needle-best-level')||1));
 const best=document.getElementById('needleBest');if(best)best.textContent=needleBest.toLocaleString('fa-IR');
 const status=document.getElementById('needleStatus');if(status)status.textContent='۵ سوزن را بدون برخورد بچسبان؛ در هر مرحله تعداد سوزن‌ها بیشتر می‌شود.';
 const btn=document.querySelector('[data-feature="needleThrow"]');if(btn)btn.textContent='پرتاب سوزن';
 renderNeedleGame();
}
function renderNeedleGame(){
 const wheel=document.getElementById('needleWheel'),pins=document.getElementById('needlePins');
 if(!wheel||!pins)return;
 const base=Math.max(.62,3.6-needleLevel*.11);
 wheel.style.animationDuration=base.toFixed(2)+'s';wheel.style.animationDirection=needleDirection<0?'reverse':'normal';wheel.style.animationPlayState='running';
 pins.innerHTML=needlePins.map(a=>'<span class="needle-stuck" style="transform:translate(-50%,-100%) rotate('+a+'deg)"></span>').join('');
 const level=document.getElementById('needleLevel'),count=document.getElementById('needleCount'),best=document.getElementById('needleBest');
 if(level)level.textContent=needleLevel.toLocaleString('fa-IR');
 if(count)count.textContent=Math.max(0,needleLevel*5-needlePins.length).toLocaleString('fa-IR');
 if(best)best.textContent=needleBest.toLocaleString('fa-IR');
 scheduleNeedleMotion();
}
function currentNeedleRotation(){
 const wheel=document.getElementById('needleWheel');if(!wheel)return 0;
 const tr=getComputedStyle(wheel).transform;if(!tr||tr==='none')return 0;
 const m=tr.match(/matrix\(([^)]+)\)/);if(!m)return 0;
 const v=m[1].split(',').map(Number);return (Math.atan2(v[1],v[0])*180/Math.PI+360)%360;
}
function throwNeedle(){
 if(needleBusy||needleGameOver)return;needleBusy=true;
 const angle=(180-currentNeedleRotation()+360)%360;
 const tolerance=Math.max(5.5,18-(needleLevel-1)*0.35);
 const hit=needlePins.some(a=>{let d=Math.abs(a-angle);d=Math.min(d,360-d);return d<tolerance});
 const launch=document.getElementById('needleLaunch');if(launch){launch.classList.remove('needle-fire');void launch.offsetWidth;launch.classList.add('needle-fire')}
 setTimeout(()=>{
  if(hit){
   needleGameOver=true;stopNeedleMotion();
   const status=document.getElementById('needleStatus');if(status)status.textContent='برخورد کردی! تا مرحله '+needleLevel.toLocaleString('fa-IR')+' پیش رفتی. رکوردت ذخیره شد.';
   const wheel=document.getElementById('needleWheel');if(wheel)wheel.style.animationPlayState='paused';
   needleBusy=false;
   const btn=document.querySelector('[data-feature="needleThrow"]');if(btn)btn.textContent='تلاش دوباره';
   return;
  }
  needlePins.push(angle);needleBusy=false;
  const target=needleLevel*5;
  if(needlePins.length>=target){
   needleLevel++;needlePins=[];
   if(needleLevel>needleBest){needleBest=needleLevel;localStorage.setItem('nazdik-needle-best-level',String(needleBest))}
   const status=document.getElementById('needleStatus');if(status)status.textContent='مرحله بعد! این بار '+needleLevel*5+' سوزن داری؛ سرعت و جهت چرخ هم متغیرتر می‌شود.';
  }else{
   const status=document.getElementById('needleStatus');if(status)status.textContent='خوب بود؛ '+(target-needlePins.length)+' سوزن دیگر باقی مانده.';
  }
  renderNeedleGame();
 },180);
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
 gamePlayerY=0;gameObstacles=[];gameCoins=[];gameParticles=[];gameScore=0;gameDistance=0;gameSpeed=5.2;gameShield=0;gameDoubleJump=false;gameRunning=false;const bestNode=document.getElementById('dinoBest');if(bestNode)bestNode.textContent=gameBest.toLocaleString('fa-IR');drawDinoScene();
 const tap=()=>jumpDino();gameCanvas.onpointerdown=tap;
}
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
function drawDinoScene(){
 if(!gameCtx||!gameCanvas)return;
 const ctx=gameCtx,w=gameCanvas.width,h=gameCanvas.height,ground=330;
 ctx.clearRect(0,0,w,h);
 const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#a9ddfa');sky.addColorStop(.38,'#d7efff');sky.addColorStop(.72,'#ffe5d7');sky.addColorStop(1,'#fff0d9');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
 const glow=ctx.createRadialGradient(555,82,5,555,82,190);glow.addColorStop(0,'rgba(255,235,174,.95)');glow.addColorStop(.38,'rgba(255,190,166,.25)');glow.addColorStop(1,'rgba(255,190,170,0)');ctx.fillStyle=glow;ctx.fillRect(330,0,390,250);
 // distant stars and drifting atmospheric lights
 for(let i=0;i<48;i++){const x=(i*97+22)%w,y=(i*43+17)%160;ctx.fillStyle='rgba(255,255,255,'+(.18+(i%4)*.1)+')';ctx.beginPath();ctx.arc(x,y,i%7===0?2:1,0,Math.PI*2);ctx.fill()}
 for(let i=0;i<7;i++){const x=(i*137+35-gameDistance*.12%w+w)%w,y=55+(i*29)%110;ctx.fillStyle='rgba(255,209,196,.12)';ctx.beginPath();ctx.arc(x,y,7+(i%3)*3,0,Math.PI*2);ctx.fill()}
 gameClouds.forEach((cl,i)=>{ctx.fillStyle='rgba(255,255,255,.62)';ctx.beginPath();ctx.ellipse(cl.x,cl.y,42*cl.s,12*cl.s,0,0,Math.PI*2);ctx.ellipse(cl.x+18*cl.s,cl.y-6*cl.s,24*cl.s,15*cl.s,0,0,Math.PI*2);ctx.fill()});
 // layered skyline
 ctx.fillStyle='#a9c5dc';ctx.beginPath();ctx.moveTo(0,205);for(let x=0;x<=w;x+=80)ctx.lineTo(x,180+Math.sin(x*.018)*19);ctx.lineTo(w,ground);ctx.lineTo(0,ground);ctx.fill();
 for(let i=0;i<13;i++){const bx=i*63-(gameDistance*.18%63);ctx.fillStyle='rgba(91,126,158,.42)';ctx.fillRect(bx,150+(i%3)*13,28,95);ctx.fillStyle='rgba(255,249,220,.9)';for(let k=0;k<3;k++)ctx.fillRect(bx+6+(k%2)*10,162+(i%3)*13+k*14,4,5)}
 ctx.fillStyle='#789bb9';ctx.beginPath();ctx.moveTo(0,225);for(let x=0;x<=w;x+=65)ctx.lineTo(x,204+Math.cos(x*.023)*12);ctx.lineTo(w,ground);ctx.lineTo(0,ground);ctx.fill();
 ctx.fillStyle='#fff0dc';ctx.fillRect(0,ground,w,4);ctx.fillStyle='rgba(119,153,179,.32)';for(let x=0;x<w;x+=48)ctx.fillRect((x-gameDistance*.8%48),ground+14,23,2);
 // obstacles
 gameObstacles.forEach(o=>{ctx.shadowColor='rgba(10,20,40,.35)';ctx.shadowBlur=12;const g=ctx.createLinearGradient(o.x,0,o.x+o.w,0);g.addColorStop(0,'#dc647e');g.addColorStop(1,'#ffb17c');ctx.fillStyle=g;rounded(ctx,o.x,ground-o.h,o.w,o.h,8);ctx.shadowBlur=0;ctx.fillStyle='rgba(255,255,255,.42)';ctx.fillRect(o.x+5,ground-o.h+7,4,Math.max(8,o.h-14))});
 // collectible stars
 gameCoins.forEach(c=>{ctx.save();ctx.translate(c.x,c.y);ctx.rotate((gameDistance*.025)%6.28);ctx.shadowColor='#ffe28b';ctx.shadowBlur=17;ctx.fillStyle='#ffe08a';ctx.beginPath();for(let k=0;k<10;k++){const r=k%2?4:10,ang=-Math.PI/2+k*Math.PI/5;ctx.lineTo(Math.cos(ang)*r,Math.sin(ang)*r)}ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#fff5d5';ctx.lineWidth=1.5;ctx.stroke();ctx.restore()});
 gameParticles.forEach(p=>{ctx.globalAlpha=Math.max(0,p.life/24);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1});
 // human runner: animated legs, arms, torso and head
 const px=92,base=ground+gamePlayerY,run=gameRunning?Math.sin(gameDistance*.19):0,leg=run*11,arm=run*9;
 ctx.save();ctx.translate(px,base);ctx.shadowColor=gameShield?'#8de8e0':'rgba(15,20,40,.35)';ctx.shadowBlur=gameShield?24:10;
 // legs
 ctx.lineCap='round';ctx.lineWidth=8;ctx.strokeStyle='#293653';
 ctx.beginPath();ctx.moveTo(17,-24);ctx.lineTo(13+leg,-11);ctx.lineTo(7+leg,-2);ctx.stroke();
 ctx.beginPath();ctx.moveTo(29,-24);ctx.lineTo(34-leg,-12);ctx.lineTo(40-leg,-2);ctx.stroke();
 // shoes
 ctx.lineWidth=6;ctx.strokeStyle='#f8d7c3';ctx.beginPath();ctx.moveTo(7+leg,-2);ctx.lineTo(1+leg,-1);ctx.moveTo(40-leg,-2);ctx.lineTo(46-leg,-1);ctx.stroke();
 // back arm
 ctx.lineWidth=7;ctx.strokeStyle='#e7a58f';ctx.beginPath();ctx.moveTo(12,-54);ctx.lineTo(4-arm,-39);ctx.lineTo(12-arm,-31);ctx.stroke();
 // body jacket
 const jacket=ctx.createLinearGradient(8,-59,35,-24);jacket.addColorStop(0,'#ffd3a6');jacket.addColorStop(.55,'#ee829c');jacket.addColorStop(1,'#9b76bd');ctx.fillStyle=jacket;rounded(ctx,10,-59,25,36,9);
 ctx.shadowBlur=0;ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(22,-55);ctx.lineTo(22,-27);ctx.stroke();
 // front arm
 ctx.lineWidth=7;ctx.strokeStyle='#f0b49b';ctx.beginPath();ctx.moveTo(31,-53);ctx.lineTo(39+arm,-42);ctx.lineTo(34+arm,-33);ctx.stroke();
 // neck and head
 ctx.fillStyle='#eeb49c';rounded(ctx,18,-68,10,12,4);
 ctx.fillStyle='#f3c2a8';ctx.beginPath();ctx.arc(23,-76,13,0,Math.PI*2);ctx.fill();
 // hair
 ctx.fillStyle='#392d4d';ctx.beginPath();ctx.arc(22,-80,13,Math.PI,Math.PI*2);ctx.lineTo(35,-74);ctx.quadraticCurveTo(31,-84,26,-86);ctx.closePath();ctx.fill();
 ctx.fillStyle='#28334d';ctx.beginPath();ctx.arc(27,-76,1.5,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(27.5,-76.5,.5,0,Math.PI*2);ctx.fill();
 if(gameShield){ctx.strokeStyle='rgba(142,239,229,.9)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(23,-40,49,0,Math.PI*2);ctx.stroke()}
 ctx.restore();
 ctx.fillStyle='rgba(255,255,255,.9)';ctx.font='bold 14px Tahoma';ctx.textAlign='left';ctx.fillText('NAZDIK ARCADE',18,27);
 ctx.fillStyle='rgba(255,255,255,.68)';ctx.font='11px Tahoma';ctx.fillText('RUN • COLLECT • SURVIVE',18,45);
}
function burst(x,y,color){for(let i=0;i<9;i++)gameParticles.push({x,y,vx:(Math.random()-.5)*5,vy:(Math.random()-.7)*5,life:24,r:2+Math.random()*2,color})}
function jumpDino(){
 if(!gameCanvas)return;if(!gameRunning){startDinoGame();return}
 if(gamePlayerY===0){gameVelocity=-13.2;gameDoubleJump=true}
 else if(gameDoubleJump&&gamePlayerY<-5){gameVelocity=-10.5;gameDoubleJump=false;burst(112,gameCanvas.height-70,'#a9f4e8')}
}
function startDinoGame(){
 if(!gameCanvas)initDinoCanvas();if(!gameCanvas)return;
 gameRunning=true;gameScore=0;gameDistance=0;gameSpeed=5.2;gamePlayerY=0;gameVelocity=0;gameObstacles=[];gameCoins=[];gameParticles=[];gameShield=0;gameDoubleJump=false;gameLast=0;gameLastCoin=0;
 const msg=document.getElementById('dinoMessage');if(msg)msg.textContent='حرکت شروع شد؛ ستاره‌ها را جمع کن و از موانع بپر!';
 const b=document.getElementById('dinoStart');if(b)b.textContent='شروع دوباره';const coins=document.getElementById('dinoCoins');if(coins){coins.textContent='۰';coins.dataset.count='0'}
 cancelAnimationFrame(gameFrame);gameFrame=requestAnimationFrame(dinoLoop);
}
function dinoLoop(ts){
 if(!gameRunning||!gameCtx)return;
 const dt=Math.min(32,ts-(gameLast||ts));gameLast=ts;const step=dt/16;
 gameDistance+=gameSpeed*step;gameScore+=dt*.022;gameSpeed=Math.min(10.5,5.2+gameScore/170);
 gameVelocity+=.62*step;gamePlayerY=Math.min(0,gamePlayerY+gameVelocity*step);if(gamePlayerY===0){gameVelocity=0;gameDoubleJump=false}
 gameClouds.forEach((c,i)=>{c.x-=(.25+i*.12)*step;if(c.x<-60)c.x=gameCanvas.width+45});
 if(Math.random()<(.014+gameSpeed*.0008)*step)gameObstacles.push({x:gameCanvas.width+20,w:20+Math.random()*17,h:28+Math.random()*36});
 if(Math.random()<.018*step&&ts-gameLastCoin>650){gameCoins.push({x:gameCanvas.width+20,y:145+Math.random()*48});gameLastCoin=ts}
 gameObstacles.forEach(o=>o.x-=gameSpeed*step);gameObstacles=gameObstacles.filter(o=>o.x>-50);
 gameCoins.forEach(c=>c.x-=gameSpeed*step);gameCoins=gameCoins.filter(c=>c.x>-25);
 gameParticles.forEach(p=>{p.x+=p.vx*step;p.y+=p.vy*step;p.life-=step});gameParticles=gameParticles.filter(p=>p.life>0);
 const player={x:99,y:gameCanvas.height-83+gamePlayerY,w:28,h:80};
 gameCoins=gameCoins.filter(c=>{const got=Math.hypot(c.x-(player.x+21),c.y-(player.y+20))<31;if(got){gameScore+=18;const coinNode=document.getElementById('dinoCoins');if(coinNode){const count=Number(coinNode.dataset.count||0)+1;coinNode.dataset.count=String(count);coinNode.textContent=count.toLocaleString('fa-IR')};burst(c.x,c.y,'#ffe08a')}return !got});
 const hit=gameObstacles.find(o=>player.x+player.w-7>o.x&&player.x+7<o.x+o.w&&player.y+player.h-5>gameCanvas.height-54-o.h);
 if(hit){if(gameShield){gameShield=0;gameObstacles=gameObstacles.filter(o=>o!==hit);burst(player.x+20,player.y+20,'#9af0e4')}else{gameRunning=false;const score=Math.floor(gameScore);if(score>gameBest){gameBest=score;localStorage.setItem('nazdik-dino-best',String(score))}submitDinoScore(score);
 const m=document.getElementById('dinoMessage');if(m)m.textContent='بازی تمام شد · امتیاز '+score.toLocaleString('fa-IR')+' · رکورد '+gameBest.toLocaleString('fa-IR');const b=document.getElementById('dinoBest');if(b)b.textContent=gameBest.toLocaleString('fa-IR');const s=document.getElementById('dinoStart');if(s)s.textContent='تلاش دوباره';drawDinoScene();return}}
 if(gameScore>0&&Math.floor(gameScore)%125===0&&gameScore%125<1)gameShield=1;
 drawDinoScene();
 const scoreNode=document.getElementById('dinoScore');if(scoreNode)scoreNode.textContent=Math.floor(gameScore).toLocaleString('fa-IR');
 const level=document.getElementById('dinoLevel');if(level)level.textContent='مرحله '+(1+Math.floor(gameScore/100)).toLocaleString('fa-IR');
 const shield=document.getElementById('dinoShield');if(shield)shield.textContent='سپر: '+(gameShield?'فعال':'خاموش');
 const speed=document.getElementById('dinoSpeed');if(speed)speed.textContent='سرعت: '+(gameSpeed>8?'زیاد':gameSpeed>6?'متوسط':'عادی');
 gameFrame=requestAnimationFrame(dinoLoop);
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
 box.insertAdjacentHTML('beforebegin','<section class="connection-tools" id="chatConnectionTools"><div class="chat-subtabs" role="tablist"><button type="button" class="selected" data-feature="chatTab" data-tab="talk">گفت‌وگو</button><button type="button" data-feature="chatTab" data-tab="discover">شناخت بیشتر</button><button type="button" data-feature="chatTab" data-tab="look">پس‌زمینه</button></div><div class="chat-tab-panel" data-panel="talk"><div id="birthdayPanel" class="birthday-panel hidden"><p>ماه و روز تولد هر دو نفر را وارد کنید؛ نتیجه فقط سرگرمی است.</p><div class="grid2"><div class="field"><label>تولد شما</label><div class="grid2"><select id="bdM1">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD1" type="number" min="1" max="31" placeholder="روز"></div></div><div class="field"><label>تولد طرف مقابل</label><div class="grid2"><select id="bdM2">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD2" type="number" min="1" max="31" placeholder="روز"></div></div></div><button type="button" data-feature="calcBirthday">دیدن نتیجه سرگرمی</button><div id="birthdayResult" class="birthday-result" aria-live="polite"></div></div></div><div class="chat-tab-panel hidden" data-panel="discover"><div class="connection-tools-head"><b>چالش شناخت دونفره</b><small>یک سؤال انتخاب کن؛ پاسخ را خودت برای طرف مقابل بفرست.</small></div><div class="duo-question" id="duoQuestion">اگر می‌توانستی یک تجربه تازه را با یک نفر انجام بدهی، چه چیزی انتخاب می‌کردی؟</div><div class="connection-actions"><button type="button" data-feature="duoPrompt">سؤال بعدی</button><button type="button" data-feature="duoSend">قرار دادن در کادر پیام</button></div></div><div class="chat-tab-panel hidden" data-panel="look"><div class="connection-tools-head"><b>ظاهر گفت‌وگو</b><small>پس‌زمینه دلخواهت را انتخاب کن؛ فقط روی همین دستگاه ذخیره می‌شود.</small></div><div class="wallpaper-options"><button type="button" data-feature="chatTheme" data-theme="aurora">شفق</button><button type="button" data-feature="chatTheme" data-theme="paper">کاغذی</button><button type="button" data-feature="chatTheme" data-theme="midnight">شب</button><button type="button" data-feature="chatTheme" data-theme="blossom">شکوفه</button></div></div><div class="chat-tab-panel hidden" data-panel="discover"><div class="duo-question" id="duoQuestion">برای شروع، از تجربه‌ای بگو که دوست داری در آینده داشته باشی.</div><div class="connection-actions"><button type="button" data-feature="duoPrompt">سؤال بعدی</button><button type="button" data-feature="duoSend">قرار دادن در کادر پیام</button></div></div><div class="chat-tab-panel hidden" data-panel="look"><div class="wallpaper-options"><button type="button" data-feature="chatTheme" data-theme="aurora">شفق</button><button type="button" data-feature="chatTheme" data-theme="paper">کاغذی</button><button type="button" data-feature="chatTheme" data-theme="midnight">شب</button><button type="button" data-feature="chatTheme" data-theme="blossom">شکوفه</button></div></div></section>');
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
if(app){new MutationObserver(()=>enhance()).observe(app,{childList:true,subtree:false});enhance()}
})();
