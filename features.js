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
 if(action==='chooseWords'){selectArcadeGame('words');return}
 if(action==='chooseMath'){selectArcadeGame('math');return}
 if(action==='chooseMeteor'){selectArcadeGame('meteor');return}
 if(action==='chooseBrick'){selectArcadeGame('brick');return}
 if(action==='brickStart'){startBrickGame();return}
 if(action==='brickShare'){shareBrickRecord();return}
 if(action==='meteorStart'){startMeteorGame();return}
 if(action==='meteorShare'){shareMeteorRecord();return}
 if(action==='mathSubmit'){submitMathAnswer();return}
 if(action==='mathRestart'){startMathGame();return}
 if(action==='shareMath'){shareMathRecord();return}
 if(action==='wordSubmit'){submitWordAnswer();return}
 if(action==='wordRetry'){startWordGame(true);return}
 if(action==='shareWords'){shareWordRecord();return}
 if(action==='chooseNeedle'){selectArcadeGame('needle');return}
 if(action==='needleThrow'){if(needleGameOver){startNeedleGame(needleLevel);return}throwNeedle();return}
 if(action==='needleRestart'){startNeedleGame(needleLevel);const b=document.querySelector('button[data-feature="needleThrow"]');if(b)b.textContent='پرتاب نقطه';return}
 if(action==='memoryPick'){pickMemoryCard(Number(t.dataset.index));return}
 if(action==='memoryRestart'){startMemoryGame(memoryLevel);return}
 
 if(action==='shareMemory'){shareGameRecord('پیدا کردن کارت','رکورد شخصی: مرحله '+memoryBest+'، مرحله فعلی: '+memoryLevel+'، تعداد حرکت این مرحله: '+memoryMoves);return}
 if(action==='shareNeedle'){shareGameRecord('AA نزدیک','رکورد شخصی: مرحله '+needleBest+'، مرحله فعلی: '+needleLevel);return}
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
 app.innerHTML='<section class="guide-hero entertainment-hero"><div class="pixel-meet" role="img" aria-label="انیمیشن پیکسلی دختر و پسر که به هم نزدیک می‌شوند و دست می‌دهند">
<svg class="pixel-meet-svg" viewBox="0 0 360 148" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
<defs><linearGradient id="pxSky" x2="0" y2="1"><stop stop-color="#fff0f5"/><stop offset="1" stop-color="#e6f8f4"/></linearGradient></defs>
<rect width="360" height="148" rx="18" fill="url(#pxSky)"/>
<path d="M0 119H360V148H0Z" fill="#d7eee5"/><path d="M0 119H360V123H0Z" fill="#a8d8c5"/>
<g fill="#fff" opacity=".8"><rect x="35" y="25" width="28" height="5"/><rect x="43" y="20" width="15" height="5"/><rect x="292" y="32" width="24" height="5"/><rect x="300" y="27" width="12" height="5"/></g>
<g class="pixel-sparkles" fill="#e9a84e"><rect x="170" y="24" width="5" height="5"/><rect x="185" y="39" width="4" height="4"/><rect x="158" y="48" width="4" height="4"/></g>
<g class="pixel-girl">
<rect x="17" y="37" width="28" height="26" fill="#39264e"/><rect x="12" y="44" width="8" height="20" fill="#39264e"/><rect x="42" y="44" width="8" height="18" fill="#39264e"/>
<rect x="20" y="43" width="24" height="21" fill="#ffd0b5"/><rect x="16" y="53" width="5" height="8" fill="#ffd0b5"/>
<rect x="25" y="50" width="4" height="4" fill="#3b2b3b"/><rect x="37" y="50" width="4" height="4" fill="#3b2b3b"/><rect x="30" y="59" width="8" height="3" fill="#d96b83"/>
<rect x="17" y="36" width="30" height="8" fill="#39264e"/><rect x="12" y="43" width="8" height="9" fill="#39264e"/><rect x="42" y="43" width="7" height="7" fill="#39264e"/>
<rect x="20" y="65" width="25" height="26" fill="#e86d9a"/><rect x="14" y="70" width="7" height="17" fill="#ffd0b5"/>
<rect x="43" y="70" width="7" height="17" fill="#ffd0b5"/><rect x="49" y="72" width="13" height="6" fill="#ffd0b5"/>
<rect x="22" y="91" width="8" height="20" fill="#5c477a"/><rect x="36" y="91" width="8" height="20" fill="#5c477a"/><rect x="18" y="108" width="13" height="6" fill="#513c6d"/><rect x="34" y="108" width="14" height="6" fill="#513c6d"/>
<g class="pixel-run-legs"><rect x="22" y="91" width="8" height="20" fill="#5c477a"/><rect x="36" y="91" width="8" height="20" fill="#5c477a"/></g>
</g>
<g class="pixel-boy">
<rect x="20" y="37" width="29" height="27" fill="#273c60"/><rect x="16" y="43" width="8" height="13" fill="#273c60"/>
<rect x="23" y="43" width="24" height="21" fill="#eebf9e"/><rect x="19" y="36" width="30" height="8" fill="#273c60"/><rect x="43" y="42" width="7" height="8" fill="#273c60"/>
<rect x="27" y="51" width="4" height="4" fill="#28354a"/><rect x="39" y="51" width="4" height="4" fill="#28354a"/><rect x="31" y="59" width="8" height="3" fill="#a95c62"/>
<rect x="21" y="65" width="27" height="27" fill="#4e9bc0"/><rect x="14" y="69" width="8" height="17" fill="#eebf9e"/>
<rect x="3" y="72" width="14" height="6" fill="#eebf9e"/><rect x="45" y="70" width="7" height="16" fill="#eebf9e"/>
<rect x="24" y="92" width="8" height="19" fill="#334b68"/><rect x="38" y="92" width="8" height="19" fill="#334b68"/><rect x="20" y="108" width="14" height="6" fill="#263a56"/><rect x="36" y="108" width="14" height="6" fill="#263a56"/>
</g>
<g class="pixel-handshake"><rect x="139" y="76" width="13" height="7" fill="#ffd0b5"/><rect x="149" y="72" width="12" height="9" fill="#eebf9e"/><rect x="145" y="68" width="9" height="6" fill="#fff0c7"/><rect x="153" y="68" width="7" height="5" fill="#fff0c7"/><rect x="145" y="83" width="14" height="4" fill="#dca56f"/></g>
<g class="pixel-heart" fill="#e96d9a"><rect x="174" y="52" width="6" height="6"/><rect x="186" y="52" width="6" height="6"/><rect x="168" y="58" width="24" height="6"/><rect x="174" y="64" width="12" height="6"/><rect x="180" y="70" width="6" height="5"/></g>
<text x="180" y="139" text-anchor="middle" font-size="9" font-weight="700" fill="#597d78">هر آشنایی، از یک قدم شروع می‌شود</text>
</svg></div><span class="eyebrow">NAZDIK · PLAY & DISCOVER</span><h2>باشگاه نزدیک</h2><p>برای لحظه‌های سرگرم‌کننده بین آشنایی‌ها؛ بازی، فال نمادین و تجربه‌های کوچک.</p></section>'+
 '<section class="guide-section tarot-card"><div class="fun-head"><span>✧</span><div><h3>فال تاروت سرگرمی</h3><small>یک برداشت نمادین برای فکرکردن و گفت‌وگو؛ نه پیش‌بینی آینده.</small></div></div><div class="tarot-stage" id="tarotStage"><div class="tarot-back">✦<small>NAZDIK</small></div><div class="tarot-back">☾<small>NAZDIK</small></div><div class="tarot-back">♡<small>NAZDIK</small></div></div><div class="actions"><button type="button" data-feature="tarotDraw">گرفتن فال سه‌کارتی</button><button type="button" class="secondary" data-feature="tarotDownload" id="tarotDownload" disabled>گزارش و چاپ PDF</button></div><p class="tiny" id="tarotDisclaimer">فال صرفاً محتوای سرگرمی است و مبنای تصمیم عاطفی، مالی یا پزشکی نیست.</p></section>'+
 '<section class="guide-section game-card"><div class="fun-head"><span>🎮</span><div><h3 id="activeGameTitle">بازی‌های نزدیک</h3><small id="activeGameHint">یک بازی را انتخاب کن.</small></div></div><button type="button" class="game-picker-trigger" data-feature="openGamePicker">◈ فهرست بازی‌ها</button><div id="runnerGamePanel" class="runner-game-panel hidden"><div class="game-scorebar"><span>امتیاز <b id="dinoScore">۰</b></span><span>رکورد <b id="dinoBest">۰</b></span><span id="dinoLevel">مرحله ۱</span></div><canvas id="dinoCanvas" width="720" height="360" aria-label="بازی دایناسور؛ برای پرش صفحه را لمس کن"></canvas><div class="dino-stats"><span>🪙 <b id="dinoCoins">۰</b></span><span id="dinoSpeed">سرعت: عادی</span><span id="dinoShield">سپر: خاموش</span></div><p id="dinoMessage" class="game-message">برای پرش، روی صفحه بازی لمس کن.</p><div class="memory-actions"><button type="button" data-feature="gameStart">شروع بازی</button><button type="button" class="secondary" data-feature="gameRestart">شروع مجدد</button><button type="button" class="secondary" data-feature="shareDino">اشتراک رکورد</button></div></div><div id="mathGamePanel" class="math-game-panel hidden"><div class="math-game-head"><span>مرحله <b id="mathLevel">۱</b></span><span>ضرب · تقسیم · منها</span></div><div class="math-question" id="mathQuestion">۸ × ۷ = ؟</div><form id="mathForm" class="math-answer-form"><input id="mathAnswer" type="number" inputmode="numeric" placeholder="جواب" aria-label="جواب مسئله"><button id="mathSubmit" type="submit">بررسی جواب</button></form><p id="mathStatus" class="game-message">جواب درست را وارد کن تا به مرحله بعد بروی.</p><div class="memory-actions"><button type="button" class="secondary" data-feature="mathRestart">سؤال تازه</button><button type="button" class="secondary" data-feature="shareMath">اشتراک رکورد</button></div></div><div id="wordGamePanel" class="word-game-panel hidden"><div class="word-game-head"><span id="wordTopic">موضوع: تصادفی</span><b id="wordTimer">۳۰ ثانیه</b></div><div class="word-cubes" id="wordCubes" aria-label="حروف کلمه"></div><form id="wordForm" class="word-answer-form"><input id="wordAnswer" type="text" inputmode="text" autocomplete="off" placeholder="کلمه را حدس بزن..." aria-label="پاسخ"><button id="wordSubmit" type="submit">تأیید جواب</button></form><p id="wordStatus" class="game-message">حروف پنهان را حدس بزن.</p><div class="memory-actions"><button type="button" class="secondary" data-feature="shareWords">اشتراک رکورد</button><button type="button" class="secondary" data-feature="wordRetry">تلاش دوباره</button></div></div><div id="memoryGamePanel" class="memory-game-panel"><div class="game-scorebar memory-scorebar"><span>مرحله <b id="memoryLevelLabel">۱</b></span><span>زمان <b id="memoryTimer">۰:۶۰</b></span><span>حرکت‌ها <b id="memoryMoves">۰</b></span><span>باقی‌مانده <b id="memoryRemaining">۰</b></span></div><div class="memory-top"><span id="memoryTheme">تصاویر متنوع</span><span id="memoryProgress">جفت‌ها: ۰</span></div><div id="memoryGrid" class="memory-grid"></div><p id="memoryStatus" class="game-message">برای شروع، دو کارت را انتخاب کن.</p><div class="memory-actions"><button type="button" class="secondary" data-feature="memoryRestart">شروع مجدد</button><button type="button" class="secondary" data-feature="shareMemory">اشتراک رکورد</button></div></div><div id="brickGamePanel" class="brick-game-panel hidden"><div class="brick-scorebar"><span>امتیاز <b id="brickScore">۰</b></span><span>رکورد <b id="brickBest">۰</b></span><span>جان <b id="brickLives">❤️❤️❤️</b></span><span>توپ <b id="brickBallCount">۱</b></span><span id="brickAmmo">مسلسل: خاموش</span></div><canvas id="brickCanvas" width="720" height="540" aria-label="صفحه را با انگشت به چپ و راست حرکت بده تا توپ به اهداف دشمن برخورد کند"></canvas><div class="brick-power-hint">قدرت‌ها: توپ چندتایی · صفحه بزرگ‌تر · توپ آهسته · مهمات ۵۰تایی · مسلسل خودکار</div><p id="brickStatus" class="game-message">برای شروع، دکمه شروع را بزن و صفحه پایین را حرکت بده.</p><div class="memory-actions"><button type="button" data-feature="brickStart">شروع بازی</button><button type="button" class="secondary" data-feature="brickShare">اشتراک رکورد</button></div></div><div id="meteorGamePanel" class="meteor-game-panel hidden"><div class="meteor-scorebar"><span>امتیاز <b id="meteorScore">۰</b></span><span>رکورد <b id="meteorBest">۰</b></span><span id="meteorSpeed">سرعت: آرام</span></div><canvas id="meteorCanvas" width="720" height="420" aria-label="سفینه را با لمس چپ و راست جابه‌جا کن"></canvas><p id="meteorStatus" class="game-message">با شروع بازی، از شهاب‌سنگ‌ها جاخالی بده.</p><div class="memory-actions"><button type="button" data-feature="meteorStart">شروع بازی</button><button type="button" class="secondary" data-feature="meteorShare">اشتراک رکورد</button></div></div><div id="needleGamePanel" class="needle-game-panel hidden"></div><div class="game-picker-overlay hidden" id="gamePicker"><div class="game-picker-glass"><button type="button" class="game-picker-close" data-feature="closeGamePicker">×</button><span class="eyebrow">NAZDIK ARCADE</span><h3>یک بازی انتخاب کن</h3><button type="button" class="game-choice" data-feature="chooseDino"><span class="game-choice-icon">🦖</span><span><b>دایناسور</b><small>بازی رکوردی؛ پرش با لمس صفحه</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseBrick"><span class="game-choice-icon">🧱</span><span><b>شکننده مکعب‌ها</b><small>توپ، صفحه متحرک و قدرت‌های ویژه</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseMeteor"><span class="game-choice-icon">🚀</span><span><b>فرار از شهاب‌سنگ</b><small>سفینه را هدایت کن و رکورد بزن</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseMath"><span class="game-choice-icon">➗</span><span><b>چالش ریاضی</b><small>ضرب، تقسیم و منها؛ مرحله‌ای و رکوردی</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseWords"><span class="game-choice-icon">🔤</span><span><b>حدس کلمه</b><small>مکعب‌های حروف؛ ۲۰ ثانیه فرصت</small></span><span>‹</span></button><button type="button" class="game-choice" data-feature="chooseMemory"><span class="game-choice-icon">🃏</span><span><b>پیدا کردن کارت</b><small>مراحل بی‌پایان و تصاویر متنوع</small></span><span>‹</span></button></div></div></section>'+
 '<section class="guide-section leaderboard-card"><h3>🏆 رکوردهای برتر نزدیک</h3><div id="dinoLeaderboard" class="leaderboard-list"><small>برای دیدن رتبه‌بندی، وارد حساب واقعی شو.</small></div></section>'+
 '<section class="guide-section"><h3>چالش امروز</h3><div class="guide-card"><b>یک گفت‌وگوی واقعی</b><p>امروز از یک نفر درباره علاقه‌ای که در پروفایلش نوشته سؤال مشخصی بپرس؛ کنجکاوی محترمانه شروع دوستی است.</p></div></section>';
 startMemoryGame(1);loadDinoLeaderboard();
}
let memoryDeck=[],memoryOpen=[],memoryMatched=[],memoryMoves=0,memoryLock=false,memoryPreviewing=false,memoryLevel=1,memoryBest=Math.max(1,Number(localStorage.getItem('nazdik-memory-best-level')||1)),memoryComplete=false,memoryFlipTimer=null,memoryTimeLeft=60,memoryTimerInterval=null;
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
 memoryLevel=Math.max(1,Number(level)||1);
 const theme=memoryThemes[Math.floor((memoryLevel-1)/8)%memoryThemes.length];
 const pairs=Math.min(12,8+Math.floor((memoryLevel-1)/25));
 const chosen=[...theme.cards].sort(()=>Math.random()-.5).slice(0,pairs);
 memoryDeck=[...chosen,...chosen].map((v,i)=>({id:i,value:v})).sort(()=>Math.random()-.5);
 memoryOpen=[];memoryMatched=[];memoryMoves=0;memoryLock=true;memoryPreviewing=true;memoryComplete=false;memoryTimeLeft=60;
 
 const themeEl=document.getElementById('memoryTheme');if(themeEl)themeEl.textContent=theme.name;
 const status=document.getElementById('memoryStatus');if(status)status.textContent='همه کارت‌ها را به خاطر بسپار؛ شروع بازی تا لحظاتی دیگر...';
 renderMemoryGame();updateMemoryTimer();
 memoryFlipTimer=setTimeout(()=>{
  memoryFlipTimer=null;memoryPreviewing=false;memoryLock=false;
  const st=document.getElementById('memoryStatus');if(st)st.textContent='حالا جفت‌ها را پیدا کن؛ ۶۰ ثانیه فرصت داری!';
  renderMemoryGame();
  memoryTimerInterval=setInterval(()=>{if(memoryComplete)return;memoryTimeLeft--;updateMemoryTimer();if(memoryTimeLeft<=0){clearInterval(memoryTimerInterval);memoryTimerInterval=null;memoryLock=true;memoryOpen=[];renderMemoryGame();const end=document.getElementById('memoryStatus');if(end)end.textContent='زمان تمام شد! برای تلاش دوباره، شروع مجدد را بزن.'}},1000);
 },1500);
}
function updateMemoryTimer(){const el=document.getElementById('memoryTimer');if(el){el.textContent='۰:'+String(Math.max(0,memoryTimeLeft)).padStart(2,'0').replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[Number(d)]);el.classList.toggle('memory-time-low',memoryTimeLeft<=10)}}
function renderMemoryGame(){
 const grid=document.getElementById('memoryGrid');if(!grid)return;
 const moves=document.getElementById('memoryMoves');if(moves)moves.textContent=memoryMoves.toLocaleString('fa-IR');
 const remaining=document.getElementById('memoryRemaining');if(remaining)remaining.textContent=Math.max(0,memoryDeck.length/2-memoryMatched.length/2).toLocaleString('fa-IR');
 const progress=document.getElementById('memoryProgress');if(progress)progress.textContent='جفت‌ها: '+(memoryMatched.length/2).toLocaleString('fa-IR')+' از '+(memoryDeck.length/2).toLocaleString('fa-IR');const level=document.getElementById('memoryLevelLabel');if(level)level.textContent='مرحله '+memoryLevel.toLocaleString('fa-IR');
 grid.innerHTML=memoryDeck.map(c=>memoryMatched.includes(c.id)?'<span class="memory-tile memory-empty" aria-hidden="true"></span>':'<button type="button" class="memory-tile '+(memoryPreviewing||memoryOpen.includes(c.id)?'revealed':'')+'" data-feature="memoryPick" data-index="'+c.id+'" aria-label="کارت '+(memoryPreviewing||memoryOpen.includes(c.id)?c.value:'پنهان')+'">'+(memoryPreviewing||memoryOpen.includes(c.id)?c.value:'✦')+'</button>').join('');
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
    const status=document.getElementById('memoryStatus');if(status)status.textContent='عالی بود! مرحله بعدی در حال آماده‌سازی است…';
    memoryFlipTimer=setTimeout(()=>{memoryFlipTimer=null;startMemoryGame(memoryLevel+1)},900);
   }
  }else{
   memoryFlipTimer=setTimeout(()=>{memoryOpen=[];memoryLock=false;memoryFlipTimer=null;renderMemoryGame()},800);
  }
 }
}
function nextMemoryLevel(){
 if(!memoryComplete)return;
 
 startMemoryGame(memoryLevel+1);
}

/* Original NAZDIK game: Meteor Escape */
let meteorFrame=0,meteorLast=0,meteorSpawn=0,meteorScore=0,meteorLane=1,meteorItems=[],meteorOver=true,meteorBest=Math.max(0,Number(localStorage.getItem('nazdik-meteor-best')||0));
function meteorDraw(){
 const c=document.getElementById('meteorCanvas');if(!c)return;
 const x=c.getContext('2d'),w=c.width,h=c.height;
 x.clearRect(0,0,w,h);
 const bg=x.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#101b3b');bg.addColorStop(1,'#263b68');x.fillStyle=bg;x.fillRect(0,0,w,h);
 for(let i=0;i<42;i++){const sx=(i*173+37)%w,sy=(i*97+19)%h;x.fillStyle='rgba(255,255,255,.55)';x.fillRect(sx,sy,2,2)}
 x.strokeStyle='rgba(255,255,255,.14)';x.lineWidth=2;
 [120,360,600].forEach(l=>{x.beginPath();x.moveTo(l,0);x.lineTo(l,h);x.stroke()});
 meteorItems.forEach(m=>{x.save();x.translate([120,360,600][m.lane],m.y);x.rotate(m.spin);x.fillStyle='#ff9868';x.strokeStyle='#ffe0a6';x.lineWidth=3;x.beginPath();x.moveTo(0,-19);x.lineTo(15,-7);x.lineTo(12,13);x.lineTo(-8,18);x.lineTo(-17,2);x.closePath();x.fill();x.stroke();x.restore()});
 const sx=[120,360,600][meteorLane],sy=326;
 x.save();x.translate(sx,sy);x.fillStyle='#79e5ff';x.shadowColor='#65dfff';x.shadowBlur=18;x.beginPath();x.moveTo(0,-24);x.lineTo(20,17);x.lineTo(0,10);x.lineTo(-20,17);x.closePath();x.fill();x.shadowBlur=0;x.fillStyle='#fff';x.beginPath();x.arc(0,-3,5,0,Math.PI*2);x.fill();x.restore();
 if(meteorOver){x.fillStyle='rgba(5,10,28,.48)';x.fillRect(0,0,w,h);x.fillStyle='#fff';x.textAlign='center';x.font='bold 30px sans-serif';x.fillText(meteorScore?'پایان پرواز':'آماده پرواز',w/2,h/2)}
}
function startMeteorGame(){
 if(meteorFrame)cancelAnimationFrame(meteorFrame);meteorFrame=0;meteorLast=0;meteorSpawn=0;meteorScore=0;meteorLane=1;meteorItems=[];meteorOver=false;
 const best=document.getElementById('meteorBest');if(best)best.textContent=meteorBest.toLocaleString('fa-IR');
 const status=document.getElementById('meteorStatus');if(status)status.textContent='با لمس نیمه چپ یا راست صفحه، مسیر سفینه را عوض کن.';
 const tick=(now)=>{
  if(meteorOver)return;
  const dt=Math.min(40,now-(meteorLast||now));meteorLast=now;meteorSpawn+=dt;
  const speed=2.6+Math.min(5,meteorScore/160);
  if(meteorSpawn>Math.max(330,850-meteorScore*1.7)){meteorSpawn=0;meteorItems.push({lane:Math.floor(Math.random()*3),y:-24,spin:Math.random()})}
  meteorItems.forEach(m=>{m.y+=speed*dt/16.67;m.spin+=.025});
  meteorItems=meteorItems.filter(m=>m.y<450);
  meteorScore+=dt/100;
  const hit=meteorItems.some(m=>m.lane===meteorLane&&m.y>286&&m.y<355);
  if(hit){meteorOver=true;meteorScore=Math.floor(meteorScore);if(meteorScore>meteorBest){meteorBest=meteorScore;localStorage.setItem('nazdik-meteor-best',String(meteorBest))}
   const st=document.getElementById('meteorStatus');if(st)st.textContent='برخورد کردی! امتیاز: '+meteorScore.toLocaleString('fa-IR')+'؛ برای تلاش دوباره شروع بازی را بزن.';
   const b=document.getElementById('meteorBest');if(b)b.textContent=meteorBest.toLocaleString('fa-IR');
  }
  const score=document.getElementById('meteorScore');if(score)score.textContent=Math.floor(meteorScore).toLocaleString('fa-IR');
  const speedLabel=document.getElementById('meteorSpeed');if(speedLabel)speedLabel.textContent='سرعت: '+(meteorScore<100?'آرام':meteorScore<250?'متوسط':'زیاد');
  meteorDraw();if(!meteorOver)meteorFrame=requestAnimationFrame(tick);
 };
 meteorDraw();meteorFrame=requestAnimationFrame(tick);
}
function shareMeteorRecord(){shareGameRecord('فرار از شهاب‌سنگ','امتیاز این پرواز: '+Math.floor(meteorScore)+'؛ رکورد شخصی: '+meteorBest)}
document.addEventListener('pointerdown',e=>{
 const c=e.target.closest('#meteorCanvas');if(!c||meteorOver)return;
 const r=c.getBoundingClientRect(),x=e.clientX-r.left;
 meteorLane=x<r.width/3?0:x>r.width*2/3?2:1;
 meteorDraw();e.preventDefault();
},{passive:false});


/* Classic brick breaker with touch paddle and falling power-ups */
let brickRAF=0,brickLast=0,brickScore=0,brickLives=3,brickBest=Math.max(0,Number(localStorage.getItem('nazdik-brick-best')||0)),brickPaddle={x:360,w:118},brickBalls=[],brickBlocks=[],brickDrops=[],brickActive=false,brickLevel=1,brickWideUntil=0,brickSlowUntil=0,brickAmmo=0,brickTurretUntil=0,brickBullets=[],brickLastShot=0,brickShake=0,brickPaddleHits=0;
function brickResetBall(){const speed=Math.min(9.8,5.1+brickLevel*.16);brickBalls=[{x:360,y:470,vx:(Math.random()<.5?-1:1)*speed*.58,vy:-speed,r:8}]}
function brickBuildLevel(){
 brickBlocks=[];const cols=10,rows=Math.min(4+Math.floor(brickLevel/2),8),gap=7,left=25,top=48,bw=(720-left*2-gap*(cols-1))/cols,bh=23;
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  if(brickLevel>3&&Math.random()<.08)continue;
  brickBlocks.push({x:left+c*(bw+gap),y:top+r*(bh+gap),w:bw,h:bh,hp:1+(r>1&&brickLevel>2?1:0)+(brickLevel>7&&Math.random()<.18?1:0),max:1+(r>1&&brickLevel>2?1:0),color:['#e45b52','#e88b42','#d8b64e','#4da99a','#438bc1','#7865b5'][r%6]});
 }
}
function brickAddFrontRow(){
 const cols=10,gap=7,left=25,top=48,bw=(720-left*2-gap*(cols-1))/cols,bh=23;
 brickBlocks.forEach(b=>b.y+=bh+gap);
 const colors=['#ff6b5f','#ffad55','#f2d35e','#54d6b0','#5bb7ff','#aa8cff'];
 const row=brickPaddleHits%6;
 for(let c=0;c<cols;c++){
  if(Math.random()<.12&&brickLevel>2)continue;
  const hp=1+Math.floor(brickPaddleHits/8)+(brickLevel>5&&Math.random()<.35?1:0);
  brickBlocks.push({x:left+c*(bw+gap),y:top,w:bw,h:bh,hp,max:hp,color:colors[row]});
 }
 const breach=brickBlocks.some(b=>b.y+b.h>=455);
 if(breach){brickLives--;brickBlocks=brickBlocks.filter(b=>b.y<455);if(brickLives<=0){brickActive=false;const st=document.getElementById('brickStatus');if(st)st.textContent='خط دفاعی شکست؛ مأموریت پایان یافت. امتیاز: '+brickScore.toLocaleString('fa-IR')}else{const st=document.getElementById('brickStatus');if(st)st.textContent='هشدار: دشمن از خط دفاع عبور کرد؛ یک جان کم شد.'}}
}
function brickAddBall(source){
 if(brickBalls.length>=30)return;
 const speed=Math.hypot(source.vx,source.vy),angle=(Math.random()*.5-.25);
 const vx=source.vx*Math.cos(angle)-source.vy*Math.sin(angle),vy=source.vx*Math.sin(angle)+source.vy*Math.cos(angle);
 brickBalls.push({x:source.x,y:source.y,vx,vy,r:source.r});
}
function brickDraw(){
 const c=document.getElementById('brickCanvas');if(!c)return;const x=c.getContext('2d');x.clearRect(0,0,720,540);
 const bg=x.createLinearGradient(0,0,0,540);bg.addColorStop(0,'#101827');bg.addColorStop(.58,'#1c2b43');bg.addColorStop(1,'#080e19');x.fillStyle=bg;x.fillRect(0,0,720,540);
 x.strokeStyle='rgba(113,169,207,.12)';x.lineWidth=1;for(let i=0;i<10;i++){x.beginPath();x.moveTo(i*80,0);x.lineTo(i*80,540);x.stroke()}for(let i=0;i<8;i++){x.beginPath();x.moveTo(0,i*70);x.lineTo(720,i*70);x.stroke()}
 x.fillStyle='rgba(255,255,255,.4)';for(let i=0;i<42;i++){const px=(i*131+brickLevel*17)%720,py=(i*79)%540;x.fillRect(px,py,2,2)}
 brickBlocks.forEach(b=>{x.fillStyle=b.color;x.shadowColor=b.color;x.shadowBlur=8;x.beginPath();x.roundRect(b.x,b.y,b.w,b.h,4);x.fill();x.shadowBlur=0;x.fillStyle='rgba(12,20,31,.38)';x.fillRect(b.x+3,b.y+4,b.w-6,b.h-8);x.strokeStyle='rgba(255,255,255,.48)';x.strokeRect(b.x+3,b.y+3,b.w-6,b.h-6);x.fillStyle='#fff';x.font='bold 11px sans-serif';x.textAlign='center';if(b.hp>1)x.fillText('◆ '+b.hp,b.x+b.w/2,b.y+16);else{x.fillText('▰',b.x+b.w/2,b.y+16)}});
 brickDrops.forEach(d=>{const colors={triple:'#ffda58',wide:'#66e2c1',slow:'#9fc9ff',ammo:'#ff9d59',turret:'#f17dce'};x.fillStyle=colors[d.type]||'#fff';x.shadowColor=x.fillStyle;x.shadowBlur=13;x.beginPath();x.arc(d.x,d.y,12,0,Math.PI*2);x.fill();x.shadowBlur=0;x.fillStyle='#101827';x.font='bold 12px sans-serif';x.textAlign='center';x.fillText(({triple:'3×',wide:'↔',slow:'❄',ammo:'50',turret:'✹'})[d.type]||'★',d.x,d.y+4)});
 brickBullets.forEach(q=>{x.fillStyle='#ffe18a';x.shadowColor='#ff9d45';x.shadowBlur=12;x.fillRect(q.x-2,q.y-8,4,13)});x.shadowBlur=0;
 const py=496;x.fillStyle='#9fb7cc';x.shadowColor='#6ed8ff';x.shadowBlur=15;x.beginPath();x.roundRect(brickPaddle.x-brickPaddle.w/2,py,brickPaddle.w,13,6);x.fill();x.shadowBlur=0;
 if(brickTurretUntil>Date.now()){x.fillStyle='#ef8bc8';x.fillRect(brickPaddle.x-7,py-16,14,18);x.fillRect(brickPaddle.x-3,py-28,6,16);x.fillStyle='#ffd9f1';x.fillRect(brickPaddle.x-2,py-29,4,7)}
 brickBalls.forEach(b=>{x.fillStyle='#f8fdff';x.shadowColor='#78ddff';x.shadowBlur=17;x.beginPath();x.arc(b.x,b.y,b.r,0,Math.PI*2);x.fill()});x.shadowBlur=0;
 if(brickShake>0){x.fillStyle='rgba(255,70,50,.12)';x.fillRect(0,0,720,540);brickShake--}
 if(!brickActive){x.fillStyle='rgba(3,8,16,.58)';x.fillRect(0,0,720,540);x.fillStyle='#fff';x.textAlign='center';x.font='bold 29px sans-serif';x.fillText(brickLives<=0?'ماموریت پایان یافت':'آماده نبردی؟',360,278)}
}
function startBrickGame(){
 if(brickRAF)cancelAnimationFrame(brickRAF);brickRAF=0;brickLast=0;brickScore=0;brickLives=3;brickLevel=1;brickPaddleHits=0;brickPaddle={x:360,w:118};brickDrops=[];brickBullets=[];brickAmmo=0;brickTurretUntil=0;brickWideUntil=0;brickSlowUntil=0;brickLastShot=0;brickBuildLevel();brickResetBall();brickActive=true;
 const status=document.getElementById('brickStatus');if(status)status.textContent='هر برخورد با صفحه پایین، یک توپ تازه و یک ردیف دشمن اضافه می‌کند؛ خط دفاع را حفظ کن.';
 brickUpdateHud();brickDraw();brickRAF=requestAnimationFrame(brickTick);
}
function brickUpdateHud(){const s=document.getElementById('brickScore'),b=document.getElementById('brickBest'),l=document.getElementById('brickLives'),bc=document.getElementById('brickBallCount');if(s)s.textContent=brickScore.toLocaleString('fa-IR');if(b)b.textContent=brickBest.toLocaleString('fa-IR');if(l)l.textContent='❤️'.repeat(Math.max(0,brickLives))||'۰';if(bc)bc.textContent=brickBalls.length.toLocaleString('fa-IR');const ammo=document.getElementById('brickAmmo');if(ammo)ammo.textContent=brickAmmo>0?'مهمات: '+brickAmmo.toLocaleString('fa-IR'):'مسلسل: '+(brickTurretUntil>Date.now()?'فعال':'خاموش')}
function brickHitBlock(i){const b=brickBlocks[i];if(!b)return;b.hp--;brickScore+=10;brickShake=2;if(b.hp<=0){if(Math.random()<.23)brickDrops.push({x:b.x+b.w/2,y:b.y,type:['triple','wide','slow','ammo','turret'][Math.floor(Math.random()*5)]});brickBlocks.splice(i,1)}}
function brickTick(now){
 if(!brickActive)return;const dt=Math.min(32,now-(brickLast||now));brickLast=now;const factor=dt/16.67,slow=now<brickSlowUntil?.68:1;
 brickBalls.forEach(ball=>{
  ball.x+=ball.vx*factor*slow;ball.y+=ball.vy*factor*slow;
  if(ball.x<ball.r){ball.x=ball.r;ball.vx=Math.abs(ball.vx)}if(ball.x>720-ball.r){ball.x=720-ball.r;ball.vx=-Math.abs(ball.vx)}if(ball.y<ball.r){ball.y=ball.r;ball.vy=Math.abs(ball.vy)}
  if(ball.vy>0&&ball.y+ball.r>=496&&ball.y<516&&ball.x>brickPaddle.x-brickPaddle.w/2&&ball.x<brickPaddle.x+brickPaddle.w/2){const hit=(ball.x-brickPaddle.x)/(brickPaddle.w/2);const speed=Math.min(12.5,Math.hypot(ball.vx,ball.vy)+.035);ball.vx=hit*speed*.88;ball.vy=-Math.sqrt(Math.max(12,speed*speed-ball.vx*ball.vx));brickPaddleHits++;brickAddBall(ball);brickAddFrontRow()}
  for(let i=brickBlocks.length-1;i>=0;i--){const block=brickBlocks[i];if(ball.x+ball.r>block.x&&ball.x-ball.r<block.x+block.w&&ball.y+ball.r>block.y&&ball.y-ball.r<block.y+block.h){brickHitBlock(i);ball.vy*=-1;break}}
 });
 brickBalls=brickBalls.filter(b=>b.y<555);
 if(!brickBalls.length){brickLives--;if(brickLives>0)brickResetBall();else{brickActive=false;const st=document.getElementById('brickStatus');if(st)st.textContent='هر سه جان تمام شد! امتیاز نهایی: '+brickScore.toLocaleString('fa-IR')+'؛ برای نبرد دوباره شروع را بزن.'}}
 brickDrops.forEach(d=>d.y+=3.1*factor);
 brickDrops=brickDrops.filter(d=>{if(d.y>485&&d.x>brickPaddle.x-brickPaddle.w/2&&d.x<brickPaddle.x+brickPaddle.w/2){if(d.type==='triple'){const base=brickBalls[0];if(base)brickBalls.push({x:base.x,y:base.y,vx:-base.vx,vy:base.vy,r:base.r},{x:base.x,y:base.y,vx:base.vx*.6,vy:base.vy,r:base.r})}if(d.type==='wide'){brickPaddle.w=190;brickWideUntil=now+10000}if(d.type==='slow')brickSlowUntil=now+7000;if(d.type==='ammo')brickAmmo=Math.min(150,brickAmmo+50);if(d.type==='turret')brickTurretUntil=now+14000;return false}return d.y<550});
 if(brickAmmo>0&&now-brickLastShot>115){brickBullets.push({x:brickPaddle.x-23,y:480},{x:brickPaddle.x+23,y:480});brickAmmo=Math.max(0,brickAmmo-2);brickLastShot=now}
 if(now<brickTurretUntil&&now-brickLastShot>210){brickBullets.push({x:brickPaddle.x,y:468});brickLastShot=now}
 brickBullets.forEach(q=>q.y-=9*factor);
 brickBullets=brickBullets.filter(q=>{let hit=false;for(let i=brickBlocks.length-1;i>=0;i--){const b=brickBlocks[i];if(q.x>=b.x&&q.x<=b.x+b.w&&q.y>=b.y&&q.y<=b.y+b.h){brickHitBlock(i);hit=true;break}}return !hit&&q.y>-10});
 if(now>brickWideUntil)brickPaddle.w=118;
 if(!brickBlocks.length&&brickActive){brickLevel++;brickBuildLevel();const speed=Math.min(10.2,5.1+brickLevel*.16);brickBalls.forEach(b=>{const v=Math.hypot(b.vx,b.vy),k=speed/v;b.vx*=k;b.vy*=k});const st=document.getElementById('brickStatus');if(st)st.textContent='موج '+brickLevel.toLocaleString('fa-IR')+' شروع شد؛ دشمن‌ها سریع‌تر و مقاوم‌تر شده‌اند.'}
 if(brickScore>brickBest){brickBest=brickScore;localStorage.setItem('nazdik-brick-best',String(brickBest))}
 brickUpdateHud();brickDraw();if(brickActive)brickRAF=requestAnimationFrame(brickTick);
}
function brickMoveFromPointer(e){const c=document.getElementById('brickCanvas');if(!c||!brickActive)return;const r=c.getBoundingClientRect();brickPaddle.x=Math.max(brickPaddle.w/2,Math.min(720-brickPaddle.w/2,(e.clientX-r.left)*720/r.width));brickDraw()}
document.addEventListener('pointermove',e=>{if(e.target.closest('#brickCanvas'))brickMoveFromPointer(e)});
document.addEventListener('pointerdown',e=>{if(e.target.closest('#brickCanvas')){brickMoveFromPointer(e);e.preventDefault()}},{passive:false});
function shareBrickRecord(){shareGameRecord('نبرد بی‌پایان','امتیاز: '+brickScore+'؛ موج: '+brickLevel+'؛ رکورد شخصی: '+brickBest)}

let needleLevel=1,needlePins=[],needleBest=1,needleBusy=false,needleGameOver=false,needleMotionTimer=null,needleDirection=1;
function selectArcadeGame(mode){
 document.getElementById('gamePicker')?.classList.add('hidden');
 const memory=document.getElementById('memoryGamePanel'),words=document.getElementById('wordGamePanel'),math=document.getElementById('mathGamePanel'),needle=document.getElementById('needleGamePanel'),runner=document.getElementById('runnerGamePanel'),meteor=document.getElementById('meteorGamePanel'),brick=document.getElementById('brickGamePanel');
 const title=document.getElementById('activeGameTitle'),hint=document.getElementById('activeGameHint');
 if(!memory||!words||!math||!needle||!runner||!meteor||!brick)return;
 const isNeedle=mode==='needle',isDino=mode==='dino',isWords=mode==='words',isMath=mode==='math',isMeteor=mode==='meteor',isBrick=mode==='brick';
 memory.classList.toggle('hidden',isNeedle||isDino||isWords||isMath||isMeteor||isBrick);words.classList.toggle('hidden',!isWords);math.classList.toggle('hidden',!isMath);needle.classList.toggle('hidden',!isNeedle);runner.classList.toggle('hidden',!isDino);meteor.classList.toggle('hidden',!isMeteor);brick.classList.toggle('hidden',!isBrick);
 if(title)title.textContent=isNeedle?'سوزن':isDino?'دایناسور':isWords?'حدس کلمه':isMath?'چالش ریاضی':isMeteor?'فرار از شهاب‌سنگ':isBrick?'شکننده مکعب‌ها':'پیدا کردن کارت';
 if(hint)hint.textContent=isNeedle?'مثل بازی AA؛ با لمس صفحه سوزن را به چرخ پرتاب کن.':isDino?'برای پرش صفحه بازی را لمس کن؛ رکوردت بی‌نهایت ادامه دارد.':isWords?'حروف ناقص را در ۲۰ ثانیه کامل کن؛ موضوع هر بار تصادفی است.':isMath?'مسئله‌های ضرب، تقسیم و منها را حل کن؛ سختی مرحله‌ای بیشتر می‌شود.':isMeteor?'با لمس نیمه چپ یا راست، سفینه را جابه‌جا کن و از برخورد فرار کن.':isBrick?'صفحه پایین را با انگشت حرکت بده؛ توپ را نگه دار و مکعب‌ها را بشکن.':'جفت کارت‌ها را پیدا کن؛ مراحل به‌صورت خودکار و بی‌نهایت ادامه دارند.';
 stopNeedleMotion();
 if(isNeedle)startNeedleGame();else if(isDino)initDinoCanvas();else if(isWords)startWordGame(false);else if(isMath)startMathGame();else if(isMeteor)startMeteorGame();else if(isBrick)startBrickGame();else startMemoryGame(memoryLevel);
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
  if(Math.random()<.32)needleDirection*=-1;
  const base=Math.max(.68,3.7-needleLevel*.075);
  wheel.style.animationDuration=base.toFixed(2)+'s';
  wheel.style.animationDirection=needleDirection<0?'reverse':'normal';
  wheel.style.animationPlayState='running';
  needleMotionTimer=setTimeout(change,1800+Math.random()*1800);
 };
 needleMotionTimer=setTimeout(change,1600+Math.random()*1200);
}
function needlePinsNeeded(){return Math.min(5+Math.floor((needleLevel-1)*.55),35)}
function needleStartingPins(){
 const count=Math.min(1+Math.floor((needleLevel-1)/3),12),arr=[];
 for(let i=0;i<count;i++)arr.push((i*360/count+((needleLevel*17)%23)+360)%360);
 return arr;
}
function startNeedleGame(level){
 stopNeedleMotion();
 needleLevel=Math.max(1,Number(level)||1);
 needlePins=needleStartingPins();needleBusy=false;needleGameOver=false;needleDirection=1;
 needleBest=Math.max(1,Number(localStorage.getItem('nazdik-needle-best-level')||1));
 const best=document.getElementById('needleBest');if(best)best.textContent=needleBest.toLocaleString('fa-IR');
 const status=document.getElementById('needleStatus');if(status)status.textContent='نقطه‌ها را یکی‌یکی به دایره اضافه کن؛ برخورد دو نقطه بازی را تمام می‌کند.';
 const launch=document.getElementById('needleLaunch');if(launch)launch.classList.remove('needle-fire','needle-hit');
 const btn=document.querySelector('button[data-feature="needleThrow"]');if(btn)btn.textContent='پرتاب نقطه';
 renderNeedleGame();
}
function renderNeedleGame(){
 const wheel=document.getElementById('needleWheel'),pins=document.getElementById('needlePins');
 if(!wheel||!pins)return;
 const base=Math.max(.68,3.7-needleLevel*.075);
 wheel.style.animationDuration=base.toFixed(2)+'s';wheel.style.animationDirection=needleDirection<0?'reverse':'normal';wheel.style.animationPlayState=needleGameOver?'paused':'running';
 pins.innerHTML=needlePins.map(a=>'<span class="aa-pin" style="transform:rotate('+a+'deg)"><i></i></span>').join('');
 const level=document.getElementById('needleLevel'),count=document.getElementById('needleCenterCount'),best=document.getElementById('needleBest');
 if(level)level.textContent=needleLevel.toLocaleString('fa-IR');
 if(count)count.textContent=Math.max(0,needlePinsNeeded()-(needlePins.length-needleStartingPins().length)).toLocaleString('fa-IR');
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
 if(needleBusy||needleGameOver)return;
 needleBusy=true;
 const launch=document.getElementById('needleLaunch');
 if(launch){launch.classList.remove('needle-fire','needle-hit');void launch.offsetWidth;launch.classList.add('needle-fire')}
 setTimeout(()=>{
  const angle=(90-currentNeedleRotation()+360)%360;
  const tolerance=Math.max(8,10.5-(needleLevel-1)*.035);
  const hit=needlePins.some(a=>{let d=Math.abs(a-angle);d=Math.min(d,360-d);return d<tolerance});
  if(launch)launch.classList.remove('needle-fire');
  if(hit){
   needleGameOver=true;needleBusy=false;stopNeedleMotion();
   if(launch)launch.classList.add('needle-hit');
   const wheel=document.getElementById('needleWheel');if(wheel)wheel.style.animationPlayState='paused';
   const status=document.getElementById('needleStatus');if(status)status.textContent='برخورد کردی! این مرحله را دوباره امتحان کن.';
   const btn=document.querySelector('button[data-feature="needleThrow"]');if(btn)btn.textContent='تلاش دوباره';
   return;
  }
  needlePins.push(angle);needleBusy=false;
  const placed=needlePins.length-needleStartingPins().length;
  if(placed>=needlePinsNeeded()){
   needleBest=Math.max(needleBest,needleLevel);
   localStorage.setItem('nazdik-needle-best-level',String(needleBest));
   const completed=needleLevel;
   startNeedleGame(completed+1);
   const status=document.getElementById('needleStatus');if(status)status.textContent='مرحله '+completed.toLocaleString('fa-IR')+' کامل شد؛ مرحله بعد شروع شد.';
  }else{
   renderNeedleGame();
   const status=document.getElementById('needleStatus');if(status)status.textContent='خوب بود؛ '+Math.max(0,needlePinsNeeded()-placed).toLocaleString('fa-IR')+' نقطه دیگر باقی مانده.';
  }
 },260);
}

/* NAZDIK word cubes: 500 saved rounds per topic, randomized prompts. */
const wordTopics=[
 {name:'اسم پسر',words:['آراد','آرین','امیرعلی','پارسا','پویا','پرهام','پیمان','پوریا','سامان','سام','سینا','سهند','شایان','طاها','عرفان','علی','ماهان','مانی','محمد','مهراد','مهدی','نیما','نوید','هومن','یاسین','یوسف','بردیا','بهنام','بنیامین','رامین','رادین','رهام','سپهر','سروش','شروین','کیان','کیارش','کسری','کامیار','فرزاد','فربد','اشکان','ابوالفضل','احسان','ایلیا','دانیال','داریوش','حامد','حسین','رضا']},
 {name:'ماشین',words:['پژو۲۰۶','پژو۲۰۷','پژو۴۰۵','پارس','سمند','دنا','تارا','رانا','شاهین','تیبا','ساینا','کوییک','پراید','ری‌را','آریزو','چری','جک','لیفان','هایما','ال۹۰','ساندرو','مگان','ماکسیما','پاترول','پرادو','کمری','کرولا','سوناتا','النترا','سراتو','اپتیما','اسپورتیج','توسان','اکسنت','مزدا۳','مزدا۲','بی‌ام‌و','بنز','پورشه','لامبورگینی','فراری','ولوو','نیسان','رنو','فولکس','دوج','جیپ','هوندا','تویوتا','هیوندای']},
 {name:'وسایل خانه',words:['یخچال','تلویزیون','جاروبرقی','ماشین لباسشویی','ماشین ظرفشویی','مایکروویو','اجاق گاز','پنکه','بخاری','کولر','مبل','میز','صندلی','تختخواب','کمد','آینه','فرش','پرده','چراغ','لوستر','کتری','قوری','قابلمه','ماهی‌تابه','بشقاب','لیوان','قاشق','چنگال','چاقو','ساعت','رادیو','تلفن','اتو','سشوار','مخلوط‌کن','آبمیوه‌گیری','توستر','جارو','بالش','پتو','ملحفه','کتابخانه','جاکفشی','میزتلویزیون','آباژور','ظرف','سبد','ترازو','دستگاه تصفیه']},
 {name:'خوراکی',words:['سیب','موز','پرتقال','انار','هندوانه','خربزه','طالبی','انگور','گیلاس','آلبالو','توت‌فرنگی','هلو','شلیل','گلابی','کیوی','آناناس','نارگیل','خرما','کشمش','گردو','بادام','پسته','فندق','نان','پنیر','ماست','کره','عسل','برنج','ماکارونی','کباب','قرمه‌سبزی','قیمه','آش','سوپ','پیتزا','همبرگر','ساندویچ','بستنی','شکلات','کیک','باقلوا','بامیه','زولبیا','املت','کوکو','فلافل','سمبوسه','سالاد','عدسی']},
 {name:'حیوانات',words:['گربه','سگ','اسب','گاو','گوسفند','بز','شتر','خرگوش','روباه','گرگ','شیر','ببر','پلنگ','فیل','زرافه','گورخر','میمون','خرس','آهو','گوزن','سنجاب','موش','لاک‌پشت','تمساح','مار','قورباغه','ماهی','دلفین','نهنگ','کوسه','اختاپوس','عقاب','شاهین','طاووس','کبوتر','گنجشک','طوطی','جغد','کلاغ','مرغ','خروس','اردک','غاز','پنگوئن','فلامینگو','شترمرغ','پروانه','زنبور','مورچه','عنکبوت']}
];
let wordTopicProgress={};try{wordTopicProgress=JSON.parse(localStorage.getItem('nazdik-word-progress-v1')||'{}')}catch(_){}
let wordCurrent=null,wordTimer=null,wordTimeLeft=30,wordBusy=false,wordCompleted=0;
function normalizeWord(v){return String(v||'').toLocaleLowerCase('fa').replace(/[\u064A\u0643]/g,c=>c==='ي'?'ی':'ک').replace(/[\s‌ـ\-0-9۰-۹]/g,'').trim()}
function wordLetters(v){return Array.from(normalizeWord(v))}
function chooseWordTopic(){
 const available=wordTopics.filter(t=>(Number(wordTopicProgress[t.name])||0)<500);
 const pool=available.length?available:wordTopics;
 return pool[Math.floor(Math.random()*pool.length)];
}
function startWordGame(retry=false){
 if(wordTimer){clearInterval(wordTimer);wordTimer=null}
 wordBusy=false;
 if(!retry||!wordCurrent){
  const topic=chooseWordTopic(),words=topic.words;
  let word=words[Math.floor(Math.random()*words.length)];
  let tries=0;while(wordCurrent&&normalizeWord(word)===normalizeWord(wordCurrent.word)&&tries++<12)word=words[Math.floor(Math.random()*words.length)];
  const letters=wordLetters(word),count=letters.length;
  const revealCount=count<=4?1:(Math.random()<.5?1:2),indices=[];
  while(indices.length<Math.min(revealCount,count-1)){const n=Math.floor(Math.random()*count);if(!indices.includes(n))indices.push(n)}
  wordCurrent={topic:topic.name,word,letters,shown:indices,answer:normalizeWord(word)};
 }
 wordTimeLeft=30;renderWordGame();
 const status=document.getElementById('wordStatus');if(status)status.textContent='حروف پنهان را حدس بزن و جواب را وارد کن.';
 wordTimer=setInterval(()=>{wordTimeLeft--;const t=document.getElementById('wordTimer');if(t)t.textContent=wordTimeLeft.toLocaleString('fa-IR')+' ثانیه';if(wordTimeLeft<=0){clearInterval(wordTimer);wordTimer=null;wordBusy=true;const st=document.getElementById('wordStatus');if(st)st.textContent='زمان تمام شد. جواب: '+wordCurrent.word+'؛ دوباره تلاش کن.';const b=document.getElementById('wordSubmit');if(b)b.textContent='تلاش دوباره';}},1000);
}
function renderWordGame(){
 const topic=document.getElementById('wordTopic');if(topic)topic.textContent='موضوع: '+wordCurrent.topic;
 const timer=document.getElementById('wordTimer');if(timer)timer.textContent=wordTimeLeft.toLocaleString('fa-IR')+' ثانیه';
 const cubes=document.getElementById('wordCubes');if(cubes)cubes.innerHTML=wordCurrent.letters.map((ch,i)=>'<span class="word-cube '+(wordCurrent.shown.includes(i)?'is-shown':'is-hidden')+'">'+(wordCurrent.shown.includes(i)?esc(ch):'؟')+'</span>').join('');
 const input=document.getElementById('wordAnswer');if(input){input.value='';input.maxLength=Math.max(12,wordCurrent.letters.length+3)}
 const btn=document.getElementById('wordSubmit');if(btn)btn.textContent='تأیید جواب';
}
function submitWordAnswer(){
 if(!wordCurrent||wordBusy)return;
 const input=document.getElementById('wordAnswer'),guess=normalizeWord(input?.value);
 if(!guess){if(input)input.focus();return}
 if(guess===wordCurrent.answer){
  wordBusy=true;if(wordTimer){clearInterval(wordTimer);wordTimer=null}
  wordTopicProgress[wordCurrent.topic]=Math.min(500,(Number(wordTopicProgress[wordCurrent.topic])||0)+1);
  localStorage.setItem('nazdik-word-progress-v1',JSON.stringify(wordTopicProgress));
  wordCompleted++;const st=document.getElementById('wordStatus');if(st)st.textContent='آفرین! جواب درست بود؛ مرحله بعدی آماده می‌شود.';
  const b=document.getElementById('wordSubmit');if(b)b.disabled=true;
  setTimeout(()=>{if(document.getElementById('wordGamePanel')){const btn=document.getElementById('wordSubmit');if(btn)btn.disabled=false;startWordGame(false)}},950);
 }else{
  const st=document.getElementById('wordStatus');if(st)st.textContent='این جواب درست نیست؛ دوباره حدس بزن.';
  if(input){input.select();input.focus()}
 }
}
function shareWordRecord(){shareGameRecord('حدس کلمه','تعداد پاسخ‌های درست در این نوبت: '+wordCompleted)}


/* NAZDIK arithmetic challenge */
let mathLevel=Math.max(1,Number(localStorage.getItem('nazdik-math-level-v1')||1)),mathQuestion=null,mathLocked=false,mathSolved=0;
function makeMathQuestion(){
 const ops=['×','÷','−'],op=ops[Math.floor(Math.random()*ops.length)],d=Math.min(3+Math.floor((mathLevel-1)/5),99);
 let a,b,answer;
 if(op==='×'){a=randInt(2,d+2);b=randInt(2,Math.min(12,3+Math.floor(mathLevel/4)));answer=a*b}
 else if(op==='÷'){b=randInt(2,Math.min(12,3+Math.floor(mathLevel/5)));answer=randInt(2,d+2);a=b*answer}
 else {a=randInt(5,d*5+10);b=randInt(1,a);answer=a-b}
 mathQuestion={a,b,op,answer};
}
function randInt(min,max){return Math.floor(Math.random()*(max-min+1))+min}
function startMathGame(){
 mathLocked=false;makeMathQuestion();
 const level=document.getElementById('mathLevel');if(level)level.textContent=mathLevel.toLocaleString('fa-IR');
 const q=document.getElementById('mathQuestion');if(q)q.textContent=mathQuestion.a.toLocaleString('fa-IR')+' '+mathQuestion.op+' '+mathQuestion.b.toLocaleString('fa-IR')+' = ؟';
 const input=document.getElementById('mathAnswer');if(input){input.value='';input.focus()}
 const status=document.getElementById('mathStatus');if(status)status.textContent='جواب درست را وارد کن تا به مرحله بعد بروی.';
 const btn=document.getElementById('mathSubmit');if(btn){btn.disabled=false;btn.textContent='بررسی جواب'}
}
function submitMathAnswer(){
 if(mathLocked||!mathQuestion)return;
 const input=document.getElementById('mathAnswer'),raw=String(input?.value||'').trim().replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
 if(!raw||! /^-?\d+$/.test(raw)){if(input)input.focus();return}
 if(Number(raw)===mathQuestion.answer){
  mathLocked=true;mathLevel++;mathSolved++;localStorage.setItem('nazdik-math-level-v1',String(mathLevel-1));
  const status=document.getElementById('mathStatus');if(status)status.textContent='درست است! مرحله بعدی آماده می‌شود.';
  const btn=document.getElementById('mathSubmit');if(btn){btn.disabled=true;btn.textContent='آفرین!'}
  setTimeout(()=>{if(document.getElementById('mathGamePanel'))startMathGame()},800);
 }else{
  const status=document.getElementById('mathStatus');if(status)status.textContent='جواب اشتباه است؛ دوباره حساب کن.';
  if(input){input.select();input.focus()}
 }
}
function shareMathRecord(){shareGameRecord('چالش ریاضی','مرحله فعلی: '+(mathLevel-1)+'؛ پاسخ درست این نوبت: '+mathSolved)}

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
 if(!composer.querySelector('[data-feature="toggleEmoji"],.emoji-toggle')){const b=document.createElement('button');b.type='button';b.className='emoji-toggle';b.dataset.feature='toggleEmoji';b.textContent='☺';b.title='انتخاب ایموجی';composer.insertBefore(b,composer.querySelector('#messageText'));}
}
function applyChatTheme(){
 const box=document.getElementById('chatMessages');if(!box)return;
 box.dataset.wallpaper=localStorage.getItem('nazdik-chat-wallpaper')||'aurora';
}
function chatTools(){
 if(!document.querySelector('.chat-topbar')||document.getElementById('chatConnectionTools')){applyChatTheme();return}
 const box=document.querySelector('.chatbox');if(!box)return;
 box.insertAdjacentHTML('beforebegin','<section class="connection-tools" id="chatConnectionTools"><div class="chat-subtabs" role="tablist"><button type="button" class="selected" data-feature="chatTab" data-tab="talk">گفت‌وگو</button><button type="button" data-feature="chatTab" data-tab="discover">شناخت بیشتر</button><button type="button" data-feature="chatTab" data-tab="look">پس‌زمینه</button></div><div class="chat-tab-panel" data-panel="talk"><div id="birthdayPanel" class="birthday-panel hidden"><p>ماه و روز تولد هر دو نفر را وارد کنید؛ نتیجه فقط سرگرمی است.</p><div class="grid2"><div class="field"><label>تولد شما</label><div class="grid2"><select id="bdM1">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD1" type="number" min="1" max="31" placeholder="روز"></div></div><div class="field"><label>تولد طرف مقابل</label><div class="grid2"><select id="bdM2">'+selectOptions(Array.from({length:12},(_,i)=>[String(i+1),['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][i]]),'1')+'</select><input id="bdD2" type="number" min="1" max="31" placeholder="روز"></div></div></div><button type="button" data-feature="calcBirthday">دیدن نتیجه سرگرمی</button><div id="birthdayResult" class="birthday-result" aria-live="polite"></div></div></div><div class="chat-tab-panel hidden" data-panel="discover"><div class="connection-tools-head"><b>چالش شناخت دونفره</b><small>یک سؤال انتخاب کن؛ پاسخ را خودت برای طرف مقابل بفرست.</small></div><div class="duo-question" id="duoQuestion">اگر می‌توانستی یک تجربه تازه را با یک نفر انجام بدهی، چه چیزی انتخاب می‌کردی؟</div><div class="connection-actions"><button type="button" data-feature="duoPrompt">سؤال بعدی</button><button type="button" data-feature="duoSend">قرار دادن در کادر پیام</button></div></div><div class="chat-tab-panel hidden" data-panel="look"><div class="connection-tools-head"><b>ظاهر گفت‌وگو</b><small>پس‌زمینه دلخواهت را انتخاب کن؛ فقط روی همین دستگاه ذخیره می‌شود.</small></div><div class="wallpaper-options"><button type="button" data-feature="chatTheme" data-theme="aurora">شفق</button><button type="button" data-feature="chatTheme" data-theme="paper">کاغذی</button><button type="button" data-feature="chatTheme" data-theme="midnight">شب</button><button type="button" data-feature="chatTheme" data-theme="blossom">شکوفه</button></div></div></section>');
 applyChatTheme();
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
document.addEventListener('submit',e=>{if(e.target?.id==='wordForm'){e.preventDefault();submitWordAnswer()}});
document.addEventListener('submit',e=>{if(e.target?.id==='mathForm'){e.preventDefault();submitMathAnswer()}});
document.addEventListener('keydown',dinoKeyHandler);
if(app){new MutationObserver(()=>enhance()).observe(app,{childList:true,subtree:false});enhance()}
})();
