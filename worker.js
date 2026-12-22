/**
 * NAZDIK API - aligned to the LIVE n azdik-main D1 schema.
 * Auth: email/phone + password, Bearer token.
 * D1 binding: DB. Secret: SESSION_SECRET.
 */
const ALLOWED_ORIGINS = new Set(['https://msmtalane-stack.github.io']);
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
});
const enc = s => new TextEncoder().encode(String(s));
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc(data)));
}
async function hashPassword(password, salt, rounds = 100000) {
  const key = await crypto.subtle.importKey('raw', enc(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc(salt), iterations: rounds, hash: 'SHA-256' }, key, 256);
  return b64u(bits);
}
async function makePasswordHash(password) {
  const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const digest = await hashPassword(password, salt, 100000);
  return 'pbkdf2$100000$' + salt + '$' + digest;
}
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  const kind = parts[0], rounds = Number(parts[1]), salt = parts[2], expected = parts[3];
  if (kind !== 'pbkdf2' || !Number.isInteger(rounds) || rounds < 10000 || rounds > 100000 || !salt || !expected) return false;
  const actual = await hashPassword(password, salt, rounds);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
async function sha256(value) { return b64u(await crypto.subtle.digest('SHA-256', enc(value))); }
async function issueToken(env, user) {
  const payload = b64u(enc(JSON.stringify({ sub: user.id, exp: Date.now() + 7 * 864e5, nonce: uid() })));
  const token = payload + '.' + await hmac(env.SESSION_SECRET, payload);
  await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)').bind(await sha256(token), user.id, new Date(Date.now() + 7 * 864e5).toISOString(), now()).run();
  return token;
}
async function currentUser(request, env) {
  const header = request.headers.get('Authorization') || '';
  const raw = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!raw) return null;
  const [payload, signature] = raw.split('.');
  if (!payload || !signature) return null;
  const expected = await hmac(env.SESSION_SECRET, payload);
  if (signature.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < signature.length; i++) diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  let data;
  try { data = JSON.parse(new TextDecoder().decode(unb64u(payload))); } catch { return null; }
  if (!data.sub || !Number.isFinite(data.exp) || data.exp < Date.now()) return null;
  const session = await env.DB.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?').bind(await sha256(raw), now()).first();
  if (!session || session.user_id !== data.sub) return null;
  return await env.DB.prepare(`SELECT id, identifier, identifier_type, display_name, gender, city, age, height_cm, bio, role, status
    FROM users WHERE id = ? AND status = 'active'`).bind(data.sub).first();
}
async function readBody(request) { try { return await request.json(); } catch { return {}; } }
const asGender = value => value === 'دیگر' ? 'other' : value;
function responseHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function userDto(u) {
  return { id: u.id, identifier: u.identifier, identifier_type: u.identifier_type, name: u.display_name,
    display_name: u.display_name, age: u.age, gender: u.gender, city: u.city, role: u.role, bio: u.bio || '' };
}

async function readAppSettings(env) {
  const { results = [] } = await env.DB.prepare('SELECT key,value FROM app_settings').all();
  const values = Object.fromEntries(results.map(x => [x.key, x.value]));
  return {
    subscription_price: Math.max(0, Number(values.subscription_price ?? 100000) || 0),
    subscription_duration_days: Math.min(3650, Math.max(1, Number(values.subscription_duration_days ?? 30) || 30)),
    free_chat_limit: Math.min(1000, Math.max(-1, Number(values.free_chat_limit ?? 3))),
    female_unlimited: values.female_unlimited !== 'false'
  };
}
async function chatQuota(env, user) {
  const settings = await readAppSettings(env);
  if (settings.female_unlimited && user.gender === 'زن') return { unlimited: true, remaining: 0, used: 0 };
  const active = await env.DB.prepare(`SELECT id FROM subscriptions
    WHERE user_id=? AND status='active' AND (ends_at IS NULL OR ends_at > ?) LIMIT 1`).bind(user.id, now()).first();
  if (active) return { unlimited: true, remaining: 0, used: 0 };
  const row = await env.DB.prepare('SELECT COUNT(*) AS used FROM conversation_starts WHERE user_id=?').bind(user.id).first();
  const used = Number(row?.used || 0), limit = settings.free_chat_limit;
  return { unlimited: limit === -1, remaining: limit === -1 ? 0 : Math.max(0, limit - used), used, limit };
}

async function route(request, env, url) {
  const origin = request.headers.get('Origin') || '';
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ ok: false, error: 'مبدأ درخواست مجاز نیست.' }, 403);
  const H = responseHeaders(origin || 'https://msmtalane-stack.github.io');
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  if (url.pathname === '/api/health') return json({ ok: true, service: 'nazdik-api', database: !!env.DB, auth: !!env.SESSION_SECRET }, 200, H);
  if (!env.DB) return json({ ok: false, error: 'اتصال پایگاه داده تنظیم نشده است.' }, 503, H);
  if (!env.SESSION_SECRET || String(env.SESSION_SECRET).length < 32) return json({ ok: false, error: 'کلید امن نشست در Worker تنظیم نشده است.' }, 503, H);

  // Email OTP endpoints used by the current NAZDIK frontend.
  if (url.pathname === '/api/auth/email/send' && request.method === 'POST') {
    const x = await readBody(request);
    const email = String(x.email || '').trim().toLowerCase();
    const purpose = String(x.purpose || '');
    if (!/^\S+@\S+\.\S+$/.test(email) || !['register','login'].includes(purpose)) {
      return json({ ok: false, error: 'ایمیل یا درخواست معتبر نیست.' }, 400, H);
    }
    const existing = await env.DB.prepare('SELECT id FROM users WHERE identifier=? AND identifier_type=\'email\'').bind(email).first();
    // Keep responses generic to avoid revealing whether an email has an account.
    if ((purpose === 'register' && existing) || (purpose === 'login' && !existing)) {
      return json({ ok: true, message: 'اگر ایمیل و درخواست معتبر باشد، کد ارسال می‌شود.' }, 200, H);
    }
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const sent = await env.DB.prepare('SELECT COUNT(*) AS n FROM email_otp_challenges WHERE identifier=? AND created_at>?').bind(email, cutoff).first();
    if (Number(sent?.n || 0) >= 5) return json({ ok: false, error: 'تعداد درخواست‌ها زیاد است؛ ۱۵ دقیقه دیگر دوباره تلاش کن.' }, 429, H);
    if (!env.RESEND_API_KEY || !env.RESEND_FROM) {
      return json({ ok: false, error: 'سرویس ارسال ایمیل در Worker کامل پیکربندی نشده است.' }, 503, H);
    }
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const challengeId = uid(), stamp = now();
    await env.DB.prepare('DELETE FROM email_otp_challenges WHERE identifier=? AND purpose=? AND used_at IS NULL').bind(email, purpose).run();
    await env.DB.prepare('INSERT INTO email_otp_challenges(id,identifier,code_hash,expires_at,attempts,created_at,purpose) VALUES(?,?,?,?,0,?,?)')
      .bind(challengeId, email, await hmac(env.SESSION_SECRET, email + '|' + purpose + '|' + code), new Date(Date.now() + 10 * 60 * 1000).toISOString(), stamp, purpose).run();
    const subject = purpose === 'register' ? 'کد تأیید ثبت‌نام نزدیک' : 'کد ورود به نزدیک';
    const html = '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:2"><h2>نزدیک</h2><p>کد یک‌بارمصرف شما:</p><div style="font-size:30px;font-weight:bold;letter-spacing:8px">' + code + '</div><p>این کد تا ۱۰ دقیقه معتبر است. آن را در اختیار دیگران قرار ندهید.</p></div>';
    try {
      const mail = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.RESEND_FROM, to: [email], subject, html })
      });
      if (!mail.ok) throw new Error('Email provider rejected the request');
    } catch (_) {
      await env.DB.prepare('DELETE FROM email_otp_challenges WHERE id=?').bind(challengeId).run();
      return json({ ok: false, error: 'ارسال ایمیل انجام نشد؛ تنظیمات سرویس ایمیل را بررسی کن.' }, 503, H);
    }
    return json({ ok: true, message: 'اگر ایمیل و درخواست معتبر باشد، کد ارسال می‌شود.' }, 200, H);
  }

  if (url.pathname === '/api/auth/email/verify' && request.method === 'POST') {
    const x = await readBody(request);
    const email = String(x.email || '').trim().toLowerCase();
    const code = String(x.code || '').trim();
    const purpose = String(x.purpose || '');
    if (!/^\S+@\S+\.\S+$/.test(email) || !/^\d{6}$/.test(code) || !['register','login'].includes(purpose)) {
      return json({ ok: false, error: 'ایمیل یا کد شش‌رقمی معتبر نیست.' }, 400, H);
    }
    let registration = null;
    if (purpose === 'register') {
      const name = String(x.name || '').trim().slice(0, 40);
      const age = Number(x.age);
      const gender = asGender(String(x.gender || ''));
      const city = String(x.city || '').trim().slice(0, 60);
      if (x.adultAccepted !== true || !name || !Number.isInteger(age) || age < 18 || age > 99 || !['زن','مرد','other'].includes(gender) || !city) {
        return json({ ok: false, error: 'اطلاعات ثبت‌نام معتبر نیست؛ فقط افراد ۱۸ سال به بالا مجازند.' }, 400, H);
      }
      const exists = await env.DB.prepare('SELECT id FROM users WHERE identifier=?').bind(email).first();
      if (exists) return json({ ok: false, error: 'این ایمیل قبلاً ثبت شده است؛ از بخش ورود استفاده کن.' }, 409, H);
      registration = { name, age, gender, city };
    }
    const challenge = await env.DB.prepare('SELECT id,code_hash,expires_at,attempts FROM email_otp_challenges WHERE identifier=? AND purpose=? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1').bind(email, purpose).first();
    if (!challenge || challenge.expires_at <= now() || Number(challenge.attempts) >= 5) {
      return json({ ok: false, error: 'کد معتبر نیست یا منقضی شده؛ کد تازه بگیر.' }, 401, H);
    }
    const digest = await hmac(env.SESSION_SECRET, email + '|' + purpose + '|' + code);
    if (digest !== challenge.code_hash) {
      await env.DB.prepare('UPDATE email_otp_challenges SET attempts=attempts+1 WHERE id=?').bind(challenge.id).run();
      return json({ ok: false, error: 'کد واردشده اشتباه است.' }, 401, H);
    }
    await env.DB.prepare('UPDATE email_otp_challenges SET used_at=? WHERE id=? AND used_at IS NULL').bind(now(), challenge.id).run();
    let user;
    if (purpose === 'register') {
      const id = uid(), stamp = now();
      const randomPassword = b64u(crypto.getRandomValues(new Uint8Array(32)));
      const passwordHash = await makePasswordHash(randomPassword);
      await env.DB.prepare(`INSERT INTO users(id,identifier,identifier_type,password_hash,display_name,gender,city,age,bio,role,status,created_at,updated_at)
        VALUES(?,?,'email',?,?,?,?,?,'','user','active',?,?)`)
        .bind(id, email, passwordHash, registration.name, registration.gender, registration.city, registration.age, stamp, stamp).run();
      await env.DB.prepare("INSERT INTO profiles(user_id,age,gender,city,bio,visibility,updated_at) VALUES(?,?,?,?,?,'public',?)")
        .bind(id, registration.age, registration.gender === 'other' ? 'دیگر' : registration.gender, registration.city, '', stamp).run();
      user = await env.DB.prepare('SELECT id,identifier,identifier_type,display_name,gender,city,age,role,bio FROM users WHERE id=?').bind(id).first();
    } else {
      user = await env.DB.prepare("SELECT id,identifier,identifier_type,display_name,gender,city,age,role,bio FROM users WHERE identifier=? AND identifier_type='email' AND status='active'").bind(email).first();
      if (!user) return json({ ok: false, error: 'حساب فعالی با این ایمیل پیدا نشد.' }, 404, H);
    }
    return json({ ok: true, token: await issueToken(env, user), user: userDto(user) }, 200, H);
  }

  if (url.pathname === '/api/auth/register' && request.method === 'POST') {
    return json({ ok:false, error:'این روش ثبت‌نام غیرفعال است؛ فقط ثبت‌نام با کد یک‌بارمصرف و تأیید شرط ۱۸ سال مجاز است.' },410,H);
  }

  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const x = await readBody(request), identifier = String(x.identifier || '').trim().toLowerCase();
    const user = await env.DB.prepare('SELECT * FROM users WHERE identifier=? AND status=\'active\'').bind(identifier).first();
    if (!user || !(await verifyPassword(String(x.password || ''), user.password_hash))) return json({ ok: false, error: 'شناسه یا رمز عبور اشتباه است.' }, 401, H);
    return json({ ok: true, token: await issueToken(env, user), user: userDto(user) }, 200, H);
  }
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    const header = request.headers.get('Authorization') || '';
    const raw = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (raw) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(raw)).run();
    return json({ ok: true }, 200, H);
  }

  const user = await currentUser(request, env);
  if (!user) return json({ ok: false, error: 'نشست معتبر نیست؛ دوباره وارد حساب شو.' }, 401, H);

  if (url.pathname === '/api/presence' && request.method === 'GET') {
    const row=await env.DB.prepare('SELECT presence_mode FROM profiles WHERE user_id=?').bind(user.id).first();
    return json({ok:true,presence_mode:row?.presence_mode==='offline'?'offline':'online'},200,H);
  }
  if (url.pathname === '/api/presence' && request.method === 'PUT') {
    const x=await readBody(request), mode=String(x.mode||'');
    if(!['online','offline'].includes(mode)) return json({ok:false,error:'وضعیت حضور معتبر نیست.'},400,H);
    const stamp=now();
    await env.DB.prepare('INSERT INTO profiles(user_id,age,gender,city,bio,visibility,presence_mode,updated_at) VALUES(?,?,?,?,?,\'public\',?,?) ON CONFLICT(user_id) DO UPDATE SET presence_mode=excluded.presence_mode,updated_at=excluded.updated_at').bind(user.id,user.age,user.gender==='other'?'دیگر':user.gender,user.city||'',user.bio||'',mode,stamp).run();
    return json({ok:true,presence_mode:mode},200,H);
  }
  if (url.pathname === '/api/games/dino/leaderboard' && request.method === 'GET') {
    const {results}=await env.DB.prepare(`SELECT u.display_name AS name,g.high_score,g.updated_at
      FROM game_scores g JOIN users u ON u.id=g.user_id
      WHERE g.game_key='dino' AND u.status='active'
      ORDER BY g.high_score DESC,g.updated_at ASC LIMIT 10`).all();
    return json({ok:true,leaderboard:results},200,H);
  }
  if (url.pathname === '/api/games/dino/score' && request.method === 'POST') {
    const x=await readBody(request), score=Number(x.score);
    if(!Number.isSafeInteger(score)||score<0||score>10000000) return json({ok:false,error:'امتیاز معتبر نیست.'},400,H);
    const stamp=now();
    await env.DB.prepare(`INSERT INTO game_scores(user_id,game_key,high_score,updated_at) VALUES(?,'dino',?,?)
      ON CONFLICT(user_id) DO UPDATE SET high_score=MAX(game_scores.high_score,excluded.high_score),updated_at=excluded.updated_at`)
      .bind(user.id,score,stamp).run();
    const best=await env.DB.prepare("SELECT high_score FROM game_scores WHERE user_id=? AND game_key='dino'").bind(user.id).first();
    return json({ok:true,high_score:best?.high_score||0},200,H);
  }

  if (url.pathname === '/api/account' && request.method === 'DELETE') {
    const confirmation = String(request.headers.get('X-Account-Delete-Confirm') || '');
    if (confirmation !== 'DELETE-MY-NAZDIK-ACCOUNT') return json({ok:false,error:'تأیید حذف حساب معتبر نیست.'},400,H);
    await env.DB.prepare('UPDATE audit_logs SET actor_id=NULL WHERE actor_id=?').bind(user.id).run();
    await env.DB.prepare('DELETE FROM users WHERE id=?').bind(user.id).run();
    return json({ok:true,deleted:true},200,H);
  }

  if (url.pathname === '/api/me' && request.method === 'GET') {
    const profile = await env.DB.prepare('SELECT age,gender,city,height_cm,bio,visibility,presence_mode FROM profiles WHERE user_id=?').bind(user.id).first();
    const p = profile || { age: user.age, gender: user.gender, city: user.city, height_cm: user.height_cm, bio: user.bio, visibility:'public', presence_mode:'online' };
    const sub = await env.DB.prepare(`SELECT s.id,s.status,s.starts_at,s.ends_at,p.title AS plan_title FROM subscriptions s
      LEFT JOIN plans p ON p.id=s.plan_code WHERE s.user_id=? AND s.status='active' AND (s.ends_at IS NULL OR s.ends_at > ?) ORDER BY s.created_at DESC LIMIT 1`).bind(user.id, now()).first();
    return json({ ok: true, user: userDto(user), profile: p, subscription: sub || null, freeChats: await chatQuota(env, user) }, 200, H);
  }

  if (url.pathname === '/api/profile' && (request.method === 'PUT' || request.method === 'POST')) {
    const x = await readBody(request), age = Number(x.age), gender = asGender(String(x.gender || ''));
    const city = String(x.city || '').trim().slice(0, 60), bio = String(x.bio || '').trim().slice(0, 500);
    const height = x.height_cm === null || x.height_cm === '' || x.height_cm === undefined ? null : Number(x.height_cm);
    const visibility=String(x.visibility||'public');
    if (!Number.isInteger(age) || age < 18 || age > 99 || !['زن', 'مرد', 'other'].includes(gender) || !['public','hidden'].includes(visibility) || (height !== null && (!Number.isInteger(height) || height < 100 || height > 230))) {
      return json({ ok: false, error: 'اطلاعات پروفایل معتبر نیست.' }, 400, H);
    }
    const gProfile = gender === 'other' ? 'دیگر' : gender, stamp = now();
    await env.DB.prepare('UPDATE users SET age=?,gender=?,city=?,height_cm=?,bio=?,updated_at=? WHERE id=?').bind(age, gender, city, height, bio, stamp, user.id).run();
    await env.DB.prepare(`INSERT INTO profiles(user_id,age,gender,city,height_cm,bio,visibility,updated_at) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET age=excluded.age,gender=excluded.gender,city=excluded.city,height_cm=excluded.height_cm,bio=excluded.bio,visibility=excluded.visibility,updated_at=excluded.updated_at`)
      .bind(user.id, age, gProfile, city, height, bio, visibility, stamp).run();
    return json({ ok: true }, 200, H);
  }

  if (url.pathname === '/api/location' && request.method === 'POST') {
    const x = await readBody(request);
    if (x.enabled === false) {
      await env.DB.prepare('UPDATE profiles SET latitude=NULL,longitude=NULL,updated_at=? WHERE user_id=?').bind(now(),user.id).run();
      return json({ok:true,enabled:false},200,H);
    }
    const lat=Number(x.latitude), lon=Number(x.longitude);
    if (!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -90||lat > 90||lon < -180||lon > 180) return json({ok:false,error:'موقعیت معتبر نیست.'},400,H);
    const stamp=now();
    await env.DB.prepare(`INSERT INTO profiles(user_id,age,gender,city,bio,visibility,latitude,longitude,updated_at)
      VALUES(?,?,?,?,?,'public',?,?,?) ON CONFLICT(user_id) DO UPDATE SET latitude=excluded.latitude,longitude=excluded.longitude,updated_at=excluded.updated_at`)
      .bind(user.id,user.age,user.gender==='other'?'دیگر':user.gender,user.city,user.bio||'',Math.round(lat*1000)/1000,Math.round(lon*1000)/1000,stamp).run();
    return json({ok:true,enabled:true},200,H);
  }

  if (url.pathname === '/api/preferences' && request.method === 'GET') {
    const preferences = await env.DB.prepare('SELECT seeking_gender,intent,min_age,max_age,interests,personality,chat_style,updated_at FROM matching_preferences WHERE user_id=?').bind(user.id).first();
    return json({ok:true,preferences:preferences||null},200,H);
  }
  if (url.pathname === '/api/preferences' && request.method === 'PUT') {
    const x=await readBody(request), seeking=String(x.seeking_gender||''), intent=String(x.intent||'آشنایی');
    const minAge=Number(x.min_age), maxAge=Number(x.max_age), interests=String(x.interests||'').trim().slice(0,500);
    const personality=String(x.personality||'متعادل'), chatStyle=String(x.chat_style||'متعادل');
    if(!['زن','مرد','دیگر','همه'].includes(seeking)||!['دوستی','ازدواج','آشنایی'].includes(intent)||
      !['آرام','اجتماعی','ماجراجو','خلاق','تحلیل‌گر','متعادل'].includes(personality)||
      !['صمیمی','عمیق','شوخ','آرام','متعادل'].includes(chatStyle)||
      !Number.isInteger(minAge)||!Number.isInteger(maxAge)||minAge<18||maxAge>99||minAge>maxAge) {
      return json({ok:false,error:'ترجیحات جنسیت، شخصیت، سبک گفت‌وگو، هدف آشنایی یا بازه سنی معتبر نیست.'},400,H);
    }
    const stamp=now();
    await env.DB.prepare(`INSERT INTO matching_preferences(user_id,seeking_gender,intent,min_age,max_age,interests,personality,chat_style,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET seeking_gender=excluded.seeking_gender,intent=excluded.intent,
      min_age=excluded.min_age,max_age=excluded.max_age,interests=excluded.interests,personality=excluded.personality,
      chat_style=excluded.chat_style,updated_at=excluded.updated_at`)
      .bind(user.id,seeking,intent,minAge,maxAge,interests,personality,chatStyle,stamp).run();
    return json({ok:true,preferences:{seeking_gender:seeking,intent,min_age:minAge,max_age:maxAge,interests,personality,chat_style:chatStyle,updated_at:stamp}},200,H);
  }

  if (url.pathname === '/api/discover' && request.method === 'GET') {
    const city = String(url.searchParams.get('city') || 'همه شهرها');
    const gender = String(url.searchParams.get('gender') || 'همه جنسیت‌ها');
    const requestedMinAge = Math.max(18, Number(url.searchParams.get('minAge')) || 18);
    const requestedMaxAge = Math.min(99, Number(url.searchParams.get('maxAge')) || 99);
    const minHeight = Math.max(0, Number(url.searchParams.get('minHeight')) || 0);
    const maxHeight = Math.max(0, Number(url.searchParams.get('maxHeight')) || 0);
    const interestQuery = String(url.searchParams.get('interest') || '').trim().slice(0,180);
    const near = url.searchParams.get('near') === '1';
    const radiusKm = Math.min(100, Math.max(1, Number(url.searchParams.get('radiusKm')) || 25));
    const myPref = await env.DB.prepare('SELECT seeking_gender,intent,min_age,max_age,interests,personality,chat_style FROM matching_preferences WHERE user_id=?').bind(user.id).first();
    if (!myPref) return json({ok:true,people:[],preferencesRequired:true},200,H);
    const minAge=Math.max(requestedMinAge,Number(myPref.min_age));
    const maxAge=Math.min(requestedMaxAge,Number(myPref.max_age));
    if(requestedMinAge>requestedMaxAge || minAge>maxAge || (minHeight&&maxHeight&&minHeight>maxHeight))
      return json({ok:false,error:'بازه سن یا قد معتبر نیست.'},400,H);
    const ownGender=user.gender==='other'?'دیگر':user.gender;
    const ownLocation = near ? await env.DB.prepare('SELECT latitude,longitude FROM profiles WHERE user_id=?').bind(user.id).first() : null;
    if (near && (!Number.isFinite(ownLocation?.latitude) || !Number.isFinite(ownLocation?.longitude)))
      return json({ok:false,error:'برای جست‌وجوی نزدیک، ابتدا موقعیت خودت را با اجازه مرورگر فعال کن.'},400,H);
    let sql = `SELECT u.id,u.display_name AS name,u.age,u.gender,u.city,u.bio,
      COALESCE(p.height_cm,u.height_cm) AS height_cm,p.latitude,p.longitude,p.presence_mode,
      mp.interests,mp.intent AS seeking_intent,mp.personality,mp.chat_style,u.created_at
      FROM users u LEFT JOIN profiles p ON p.user_id=u.id
      JOIN matching_preferences mp ON mp.user_id=u.id
      WHERE u.id<>? AND u.status='active' AND u.age BETWEEN ? AND ?
      AND (p.visibility IS NULL OR p.visibility='public')
      AND (mp.seeking_gender='همه' OR mp.seeking_gender=?)
      AND ( ?='همه' OR u.gender=CASE WHEN ?='دیگر' THEN 'other' ELSE ? END )
      AND ? BETWEEN mp.min_age AND mp.max_age
      AND (mp.intent='آشنایی' OR ?='آشنایی' OR mp.intent=?)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=? AND b.target_user_id=u.id) OR (b.user_id=u.id AND b.target_user_id=?))`;
    const args = [user.id,minAge,maxAge,ownGender,myPref.seeking_gender,myPref.seeking_gender,myPref.seeking_gender,user.age,myPref.intent,myPref.intent,user.id,user.id];
    if (city !== 'همه شهرها') { sql += ' AND u.city=?'; args.push(city); }
    if (gender !== 'همه جنسیت‌ها' && gender !== '') { sql += ' AND u.gender=?'; args.push(asGender(gender)); }
    if (minHeight) { sql += ' AND COALESCE(p.height_cm,u.height_cm)>=?'; args.push(minHeight); }
    if (maxHeight) { sql += ' AND COALESCE(p.height_cm,u.height_cm)<=?'; args.push(maxHeight); }
    const interestTerms=interestQuery.split(/[،,؛;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean).slice(0,5);
    if(interestTerms.length){sql+=' AND ('+interestTerms.map(()=> 'LOWER(mp.interests) LIKE ?').join(' OR ')+')';for(const term of interestTerms)args.push('%'+term+'%');}
    sql += ' ORDER BY u.created_at DESC LIMIT 100';
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    const norm=s=>String(s||'').toLocaleLowerCase('fa').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u0640\u200c\s]+/g,' ').trim();
    const terms=s=>[...new Set(String(s||'').split(/[،,؛;|/]+/).map(norm).filter(Boolean))];
    const ownTerms=terms(myPref.interests);
    const people = results.map(p => {
      const out={...p}, theirs=terms(p.interests), reasons=[];
      // Explainable, reciprocal compatibility: the SQL filters above already enforce
      // both users' gender/age/intent preferences before any score is assigned.
      const pairs=[];
      for(const mine of ownTerms){
        const hit=theirs.find(their=>their===mine ||
          (Math.min(mine.length,their.length)>=4 && (mine.includes(their)||their.includes(mine))));
        if(hit && !pairs.some(x=>x.mine===mine)) pairs.push({mine,hit});
      }
      out.shared_interests=pairs.map(x=>x.mine===x.hit?x.mine:x.mine+' / '+x.hit);
      const precision=ownTerms.length?pairs.length/ownTerms.length:0;
      const recall=theirs.length?pairs.length/theirs.length:0;
      const interestFit=(precision+recall)>0?2*precision*recall/(precision+recall):0;
      let score=Math.round(interestFit*40);
      if(pairs.length) reasons.push('علایق مشترک یا نزدیک');
      if(myPref.personality && p.personality && myPref.personality===p.personality){score+=15;reasons.push('شخصیت مشابه');}
      if(myPref.chat_style && p.chat_style && myPref.chat_style===p.chat_style){score+=15;reasons.push('سبک گفت‌وگوی مشابه');}
      if(myPref.intent===p.seeking_intent){score+=15;reasons.push('هدف آشنایی سازگار');}
      if(user.city&&p.city&&norm(user.city)===norm(p.city)){score+=5;reasons.push('هم‌شهری');}
      if(near&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)){
        const rad=n=>n*Math.PI/180,dLat=rad(p.latitude-ownLocation.latitude),dLon=rad(p.longitude-ownLocation.longitude);
        const h=Math.sin(dLat/2)**2+Math.cos(rad(ownLocation.latitude))*Math.cos(rad(p.latitude))*Math.sin(dLon/2)**2;
        out.distance_km=Math.round(6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h))*10)/10;
        const proximity=Math.max(0,5-Math.min(5,Math.floor(out.distance_km/20)));
        score+=proximity;
        if(out.distance_km<=10) reasons.push('نزدیکی مکانی');
      }
      out.match_reasons=reasons;
      out.match_score=Math.max(0,Math.min(100,score));
      delete out.latitude;delete out.longitude;delete out.created_at;return out;
    }).filter(p=>!near||(Number.isFinite(p.distance_km)&&p.distance_km<=radiusKm))
      .sort((a,b)=>b.match_score-a.match_score || b.shared_interests.length-a.shared_interests.length || (near?(a.distance_km??9999)-(b.distance_km??9999):0));
    return json({ok:true,people,preferencesRequired:false},200,H);
  }

  if (url.pathname === '/api/chats' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT c.id,other.user_id AS other_id,u.display_name AS name,
      (SELECT body FROM messages m WHERE m.conversation_id=c.id AND ((m.sender_id=mine.user_id AND m.hidden_for_sender=0) OR (m.sender_id<>mine.user_id AND m.hidden_for_recipient=0)) ORDER BY m.created_at DESC LIMIT 1) AS last_message,
      (SELECT COUNT(*) FROM messages unread WHERE unread.conversation_id=c.id AND unread.sender_id=other.user_id AND unread.read_at IS NULL AND unread.hidden_for_recipient=0 AND unread.deleted_for_everyone=0) AS unread_count
      FROM conversation_members mine JOIN conversations c ON c.id=mine.conversation_id
      JOIN conversation_members other ON other.conversation_id=c.id AND other.user_id<>mine.user_id
      JOIN users u ON u.id=other.user_id WHERE mine.user_id=?
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=mine.user_id AND b.target_user_id=other.user_id) OR (b.user_id=other.user_id AND b.target_user_id=mine.user_id))
      ORDER BY c.updated_at DESC LIMIT 100`).bind(user.id).all();
    return json({ ok: true, chats: results, freeChats: await chatQuota(env, user) }, 200, H);
  }

  if (url.pathname === '/api/chats' && request.method === 'POST') {
    const x = await readBody(request), otherId = String(x.userId || '');
    if (!otherId || otherId === user.id) return json({ ok: false, error: 'کاربر مقصد معتبر نیست.' }, 400, H);
    const blocked = await env.DB.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)').bind(user.id, otherId, otherId, user.id).first();
    if (blocked) return json({ ok: false, error: 'امکان شروع گفت‌وگو با این کاربر وجود ندارد.' }, 403, H);
    const person = await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(otherId).first();
    if (!person) return json({ ok: false, error: 'کاربر پیدا نشد.' }, 404, H);
    let conversation = await env.DB.prepare(`SELECT c.id FROM conversations c
      WHERE EXISTS(SELECT 1 FROM conversation_members m WHERE m.conversation_id=c.id AND m.user_id=?)
      AND EXISTS(SELECT 1 FROM conversation_members m WHERE m.conversation_id=c.id AND m.user_id=?) LIMIT 1`).bind(user.id, otherId).first();
    if (!conversation) {
      const quota = await chatQuota(env, user);
      if (!quota.unlimited && quota.remaining <= 0) {
        return json({ ok: false, error: 'سهمیه ' + (quota.limit === -1 ? 'نامحدود' : Number(quota.limit).toLocaleString('fa-IR')) + ' گفت‌وگوی رایگان تمام شده است. برای ادامه، اشتراک تهیه کن.' }, 402, H);
      }
      const cid = uid(), stamp = now();
      await env.DB.prepare('INSERT INTO conversations(id,created_at,updated_at) VALUES(?,?,?)').bind(cid, stamp, stamp).run();
      await env.DB.prepare('INSERT INTO conversation_members(conversation_id,user_id) VALUES(?,?),(?,?)').bind(cid, user.id, cid, otherId).run();
      await env.DB.prepare('INSERT INTO conversation_starts(conversation_id,user_id,created_at) VALUES(?,?,?)').bind(cid, user.id, stamp).run();
      conversation = { id: cid };
    }
    return json({ ok: true, conversationId: conversation.id, freeChats: await chatQuota(env, user) }, 200, H);
  }

  const openViewOnceRoute = url.pathname.match(/^\/api\/chats\/([^/]+)\/messages\/([^/]+)\/open$/);
  if (openViewOnceRoute && request.method === 'POST') {
    const conversationId=decodeURIComponent(openViewOnceRoute[1]), messageId=decodeURIComponent(openViewOnceRoute[2]);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    const peer=await env.DB.prepare('SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>? LIMIT 1').bind(conversationId,user.id).first();
    if(!peer) return json({ok:false,error:'طرف گفت‌وگو پیدا نشد.'},404,H);
    const blocked=await env.DB.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)').bind(user.id,peer.user_id,peer.user_id,user.id).first();
    if(blocked) return json({ok:false,error:'به دلیل مسدودسازی، مشاهده این عکس امکان‌پذیر نیست.'},403,H);
    const message=await env.DB.prepare('SELECT id,sender_id,view_once,opened_at,expires_at,media_data,hidden_for_recipient FROM messages WHERE id=? AND conversation_id=?').bind(messageId,conversationId).first();
    if(!message || Number(message.view_once)!==1 || message.sender_id===user.id || Number(message.hidden_for_recipient)===1) return json({ok:false,error:'این عکس زمان‌دار برای مشاهده در دسترس نیست.'},404,H);
    const stamp=now();
    if(message.expires_at && message.expires_at<=stamp) {
      await env.DB.prepare('UPDATE messages SET media_data=NULL WHERE id=? AND conversation_id=?').bind(messageId,conversationId).run();
      return json({ok:false,error:'مهلت مشاهده این عکس تمام شده است.'},410,H);
    }
    if(!message.opened_at) {
      const expiry=new Date(Date.now()+10000).toISOString();
      await env.DB.prepare('UPDATE messages SET opened_at=?,expires_at=? WHERE id=? AND conversation_id=? AND opened_at IS NULL')
        .bind(stamp,expiry,messageId,conversationId).run();
    }
    const opened=await env.DB.prepare('SELECT media_data,expires_at FROM messages WHERE id=? AND conversation_id=?').bind(messageId,conversationId).first();
    if(!opened?.media_data) return json({ok:false,error:'مهلت مشاهده این عکس تمام شده است.'},410,H);
    return json({ok:true,mediaData:opened.media_data,expires_at:opened.expires_at,opened_at:stamp},200,H);
  }

  const deleteMessageRoute = url.pathname.match(/^\/api\/chats\/([^/]+)\/messages\/([^/]+)\/delete$/);
  if (deleteMessageRoute && request.method === 'POST') {
    const conversationId=decodeURIComponent(deleteMessageRoute[1]), messageId=decodeURIComponent(deleteMessageRoute[2]);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    const message=await env.DB.prepare('SELECT id,sender_id FROM messages WHERE id=? AND conversation_id=?').bind(messageId,conversationId).first();
    if(!message) return json({ok:false,error:'پیام پیدا نشد.'},404,H);
    const x=await readBody(request), mode=String(x.mode||'me');
    if(mode==='everyone') {
      if(message.sender_id!==user.id) return json({ok:false,error:'فقط فرستنده پیام می‌تواند آن را برای همه حذف کند.'},403,H);
      await env.DB.prepare("UPDATE messages SET deleted_for_everyone=1,body='این پیام برای همه حذف شد',media_data=NULL,media_mime=NULL,media_name=NULL WHERE id=? AND conversation_id=?").bind(messageId,conversationId).run();
    } else if(mode==='me') {
      const column=message.sender_id===user.id?'hidden_for_sender':'hidden_for_recipient';
      await env.DB.prepare('UPDATE messages SET '+column+'=1 WHERE id=? AND conversation_id=?').bind(messageId,conversationId).run();
    } else return json({ok:false,error:'نوع حذف معتبر نیست.'},400,H);
    return json({ok:true,mode},200,H);
  }

  const messageRoute = url.pathname.match(/^\/api\/chats\/([^/]+)\/messages$/);
  if (messageRoute) {
    const conversationId = decodeURIComponent(messageRoute[1]);
    const member = await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId, user.id).first();
    if (!member) return json({ ok: false, error: 'گفت‌وگو پیدا نشد.' }, 404, H);
    const partner = await env.DB.prepare('SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>? LIMIT 1').bind(conversationId, user.id).first();
    if (partner) {
      const blocked = await env.DB.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)').bind(user.id, partner.user_id, partner.user_id, user.id).first();
      if (blocked) return json({ ok: false, error: 'این گفت‌وگو به دلیل مسدودسازی در دسترس نیست.' }, 403, H);
    }
    if (request.method === 'GET') {
      const stamp=now();
      await env.DB.prepare('UPDATE messages SET media_data=NULL WHERE conversation_id=? AND view_once=1 AND expires_at IS NOT NULL AND expires_at<=?')
        .bind(conversationId,stamp).run();
      await env.DB.prepare('UPDATE messages SET read_at=? WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL').bind(stamp, conversationId, user.id).run();
      const { results } = await env.DB.prepare('SELECT id,conversation_id,sender_id,body,kind,CASE WHEN view_once=1 AND (sender_id=? OR opened_at IS NULL OR (expires_at IS NOT NULL AND expires_at<=?)) THEN NULL ELSE media_data END AS media_data,media_mime,media_name,created_at,read_at,deleted_for_everyone,view_once,opened_at,expires_at FROM (SELECT id,conversation_id,sender_id,body,kind,media_data,media_mime,media_name,created_at,read_at,deleted_for_everyone,view_once,opened_at,expires_at FROM messages WHERE conversation_id=? AND ((sender_id=? AND hidden_for_sender=0) OR (sender_id<>? AND hidden_for_recipient=0)) AND (? IS NULL OR created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC LIMIT 50) ORDER BY created_at ASC')
        .bind(user.id,stamp,conversationId,user.id,user.id,(url.searchParams.get('before')||null),String(url.searchParams.get('before')||''),String(url.searchParams.get('before')||''),String(url.searchParams.get('beforeId')||'')).all();
      return json({ ok: true, messages: results, hasMore: results.length===50 }, 200, H);
    }
    if (request.method === 'POST') {
      const cutoff=new Date(Date.now()-60000).toISOString();
      const recent=await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE sender_id=? AND created_at>=?').bind(user.id,cutoff).first();
      if(Number(recent?.n||0)>=30) return json({ok:false,error:'برای جلوگیری از ارسال انبوه، کمی بعد دوباره پیام بفرست.'},429,H);
      const x = await readBody(request);
      const kind = String(x.kind || 'text');
      const text = String(x.text || '').trim();
      const mediaData = String(x.mediaData || '');
      const mediaMime = String(x.mediaMime || '');
      const mediaName = String(x.mediaName || '').slice(0,120);
      const viewOnce = x.viewOnce === true && kind === 'image';
      if (x.viewOnce === true && kind !== 'image') return json({ ok: false, error: 'عکس زمان‌دار فقط برای تصویر قابل استفاده است.' }, 400, H);
      if (kind === 'text' && (!text || text.length > 4000)) return json({ ok: false, error: 'متن پیام معتبر نیست.' }, 400, H);
      if (kind !== 'text' && !['image','audio'].includes(kind)) return json({ ok: false, error: 'نوع فایل پشتیبانی نمی‌شود.' }, 400, H);
      if (kind !== 'text' && (!mediaData.startsWith('data:') || mediaData.length > 520000 ||
          (kind === 'image' && !/^data:image\/(jpeg|png|webp);base64,/.test(mediaData)) ||
          (kind === 'audio' && !/^data:audio\/(webm|ogg|mp4|mpeg)(?:;codecs=opus)?;base64,/.test(mediaData)))) {
        return json({ ok: false, error: 'فایل نامعتبر یا بزرگ است؛ تصویر را تا ۴۰۰ کیلوبایت و ویس را کوتاه نگه دار.' }, 413, H);
      }
      const stamp = now(), id = uid(), body = kind === 'text' ? text : (kind === 'image' ? '[تصویر]' : '[پیام صوتی]');
      await env.DB.prepare('INSERT INTO messages(id,conversation_id,sender_id,body,kind,media_data,media_mime,media_name,created_at,view_once) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .bind(id, conversationId, user.id, body, kind, kind === 'text' ? null : mediaData, kind === 'text' ? null : mediaMime, kind === 'text' ? null : mediaName, stamp, viewOnce ? 1 : 0).run();
      await env.DB.prepare('UPDATE conversations SET updated_at=? WHERE id=?').bind(stamp, conversationId).run();
      return json({ ok: true, id }, 200, H);
    }
  }

  if (url.pathname === '/api/calls' && request.method === 'POST') {
    const x=await readBody(request), conversationId=String(x.conversationId||''), kind=String(x.kind||'audio');
    if(!conversationId||!['audio','video'].includes(kind)) return json({ok:false,error:'درخواست تماس معتبر نیست.'},400,H);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    const peer=await env.DB.prepare('SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>? LIMIT 1').bind(conversationId,user.id).first();
    if(!peer) return json({ok:false,error:'طرف تماس پیدا نشد.'},404,H);
    const blocked=await env.DB.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)').bind(user.id,peer.user_id,peer.user_id,user.id).first();
    if(blocked) return json({ok:false,error:'تماس با این کاربر مجاز نیست.'},403,H);
    const active=await env.DB.prepare("SELECT id FROM call_sessions WHERE conversation_id=? AND status IN ('ringing','accepted')").bind(conversationId).first();
    if(active) return json({ok:false,error:'یک تماس در این گفت‌وگو در حال اجراست.'},409,H);
    const id=uid(),stamp=now();
    await env.DB.prepare("INSERT INTO call_sessions(id,conversation_id,caller_id,callee_id,kind,status,created_at,updated_at) VALUES(?,?,?,?,?,'ringing',?,?)").bind(id,conversationId,user.id,peer.user_id,kind,stamp,stamp).run();
    return json({ok:true,call:{id,kind,status:'ringing',callee_id:peer.user_id}},200,H);
  }
  if (url.pathname === '/api/calls/incoming' && request.method === 'GET') {
    const {results}=await env.DB.prepare(`SELECT c.id,c.conversation_id,c.caller_id,c.kind,c.status,c.created_at,u.display_name AS caller_name FROM call_sessions c JOIN users u ON u.id=c.caller_id WHERE c.callee_id=? AND c.status='ringing' AND c.created_at>?
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=c.caller_id AND b.target_user_id=c.callee_id) OR (b.user_id=c.callee_id AND b.target_user_id=c.caller_id))
      ORDER BY c.created_at DESC LIMIT 5`).bind(user.id,new Date(Date.now()-60000).toISOString()).all();
    return json({ok:true,calls:results},200,H);
  }
  const callRoute=url.pathname.match(/^\/api\/calls\/([^/]+)(?:\/(signals|accept|reject|end))?$/);
  if(callRoute) {
    const callId=decodeURIComponent(callRoute[1]), action=callRoute[2]||'';
    const call=await env.DB.prepare('SELECT * FROM call_sessions WHERE id=? AND (caller_id=? OR callee_id=?)').bind(callId,user.id,user.id).first();
    if(!call) return json({ok:false,error:'تماس پیدا نشد.'},404,H);
    const callPeer = call.caller_id === user.id ? call.callee_id : call.caller_id;
    const callBlocked = await env.DB.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)').bind(user.id,callPeer,callPeer,user.id).first();
    if(callBlocked) {
      if(['ringing','accepted'].includes(call.status)) await env.DB.prepare("UPDATE call_sessions SET status='ended',updated_at=?,ended_at=? WHERE id=?").bind(now(),now(),callId).run();
      return json({ok:false,error:'به دلیل مسدودسازی، تماس و ارتباط با این کاربر امکان‌پذیر نیست.'},403,H);
    }
    if(request.method==='GET' && action==='signals') {
      const after=Math.max(0,Number(url.searchParams.get('after'))||0);
      const {results}=await env.DB.prepare('SELECT rowid AS seq,sender_id,signal_type,payload,created_at FROM call_signals WHERE call_id=? AND rowid>? AND sender_id<>? ORDER BY rowid ASC LIMIT 100').bind(callId,after,user.id).all();
      return json({ok:true,signals:results,call:{id:call.id,kind:call.kind,status:call.status}},200,H);
    }
    if(request.method==='POST' && action==='signals') {
      if(!['ringing','accepted'].includes(call.status)) return json({ok:false,error:'تماس پایان یافته است.'},409,H);
      const x=await readBody(request), type=String(x.type||''), payload=JSON.stringify(x.payload??{});
      if(!['offer','answer','candidate','ready'].includes(type)||payload.length>30000) return json({ok:false,error:'داده سیگنال معتبر نیست.'},400,H);
      const result=await env.DB.prepare('INSERT INTO call_signals(id,call_id,sender_id,signal_type,payload,created_at) VALUES(?,?,?,?,?,?)').bind(uid(),callId,user.id,type,payload,now()).run();
      return json({ok:true,seq:result.meta?.last_row_id||0},200,H);
    }
    if(request.method==='POST' && ['accept','reject','end'].includes(action)) {
      if(action==='accept' && call.callee_id!==user.id) return json({ok:false,error:'فقط دریافت‌کننده تماس می‌تواند پاسخ دهد.'},403,H);
      const next=action==='accept'?'accepted':action==='reject'?'rejected':'ended';
      await env.DB.prepare('UPDATE call_sessions SET status=?,updated_at=?,ended_at=? WHERE id=?').bind(next,now(),next==='ended'||next==='rejected'?now():null,callId).run();
      return json({ok:true,status:next},200,H);
    }
    if(request.method==='GET' && !action) return json({ok:true,call:{id:call.id,kind:call.kind,status:call.status,caller_id:call.caller_id,callee_id:call.callee_id}},200,H);
  }

  if (url.pathname === '/api/favorites' && request.method === 'POST') {
    const x = await readBody(request), target = String(x.userId || '');
    if (!target || target === user.id) return json({ ok: false, error: 'کاربر مقصد معتبر نیست.' }, 400, H);
    const exists = await env.DB.prepare('SELECT id FROM users WHERE id=?').bind(target).first();
    if (!exists) return json({ ok: false, error: 'کاربر پیدا نشد.' }, 404, H);
    await env.DB.prepare('INSERT OR IGNORE INTO favorites(user_id,target_user_id,created_at) VALUES(?,?,?)').bind(user.id, target, now()).run();
    return json({ ok: true }, 200, H);
  }

  if (url.pathname === '/api/reports' && request.method === 'POST') {
    const x = await readBody(request), target = String(x.userId || ''), reason = String(x.reason || '').trim(), details=String(x.details||'').trim().slice(0,1000);
    if (!target || target === user.id || !reason || reason.length>250) return json({ ok: false, error: 'دلیل گزارش و کاربر معتبر الزامی است.' }, 400, H);
    const reportWindow=new Date(Date.now()-86400000).toISOString();
    const reportCount=await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE reporter_id=? AND created_at>=?').bind(user.id,reportWindow).first();
    if(Number(reportCount?.n||0)>=20) return json({ok:false,error:'سقف گزارش روزانه تکمیل شده است؛ در صورت خطر فوری از مسیرهای رسمی کمک بگیر.'},429,H);
    const targetUser = await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(target).first();
    if (!targetUser) return json({ ok: false, error: 'کاربر مورد گزارش پیدا نشد.' }, 404, H);
    await env.DB.prepare('INSERT INTO reports(id,reporter_id,target_user_id,reason,details,status,created_at) VALUES(?,?,?,?,? ,\'open\',?)')
      .bind(uid(), user.id, target, reason, details, now()).run();
    return json({ ok: true }, 200, H);
  }

  if (url.pathname === '/api/blocks' && request.method === 'POST') {
    const x = await readBody(request), target = String(x.userId || '');
    if (!target || target === user.id) return json({ ok: false, error: 'کاربر مقصد معتبر نیست.' }, 400, H);
    const targetUser = await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(target).first();
    if (!targetUser) return json({ ok: false, error: 'کاربر مقصد پیدا نشد.' }, 404, H);
    await env.DB.prepare('INSERT OR IGNORE INTO blocks(user_id,target_user_id,created_at) VALUES(?,?,?)').bind(user.id, target, now()).run();
    return json({ ok: true }, 200, H);
  }

  if (url.pathname === '/api/plans' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id,title,duration_days,price_irr FROM plans WHERE active=1 ORDER BY duration_days').all();
    return json({ ok: true, plans: results }, 200, H);
  }

  if (url.pathname === '/api/payments/zarinpal/request' && request.method === 'POST') {
    return json({ ok: false, error: 'درگاه زرین‌پال هنوز با Merchant ID و نشانی بازگشت امن پیکربندی نشده است.' }, 503, H);
  }

  const ownerEmail=String(env.OWNER_EMAIL||'').trim().toLowerCase();
  const ownerPhone=String(env.OWNER_PHONE||'').replace(/\\D/g,'');
  const accountIdentifier=String(user.identifier||'').trim();
  const isOwner = user.role === 'owner' && (
    (user.identifier_type === 'email' && !!ownerEmail && accountIdentifier.toLowerCase() === ownerEmail) ||
    (user.identifier_type === 'phone' && !!ownerPhone && accountIdentifier.replace(/\\D/g,'') === ownerPhone)
  );
  if (url.pathname.startsWith('/api/admin/') && !isOwner) return json({ ok: false, error: 'دسترسی غیرمجاز.' }, 403, H);
  if (url.pathname === '/api/admin/payments' && request.method === 'GET') {
    const {results}=await env.DB.prepare('SELECT p.id,p.amount_irr,p.status,p.ref_id,p.created_at,u.display_name AS user_name FROM payments p JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 50').all();
    return json({ok:true,payments:results},200,H);
  }
  if (url.pathname === '/api/admin/users/action' && request.method === 'POST') {
    const x=await readBody(request), target=String(x.userId||''), action=String(x.action||'');
    if(!target||target===user.id||!['suspend','restore'].includes(action)) return json({ok:false,error:'درخواست مدیریت حساب معتبر نیست.'},400,H);
    const targetUser=await env.DB.prepare('SELECT id,role,status FROM users WHERE id=?').bind(target).first();
    if(!targetUser||targetUser.role==='owner') return json({ok:false,error:'این حساب قابل تغییر نیست.'},403,H);
    const next=action==='suspend'?'suspended':'active',stamp=now();
    await env.DB.prepare('UPDATE users SET status=?,updated_at=? WHERE id=?').bind(next,stamp,target).run();
    if(action==='suspend') await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(target).run();
    await env.DB.prepare('INSERT INTO audit_logs(id,actor_id,action,target_id,metadata,created_at) VALUES(?,?,?,?,?,?)').bind(uid(),user.id,'user_'+action,target,JSON.stringify({previous_status:targetUser.status,next_status:next}),stamp).run();
    return json({ok:true,status:next},200,H);
  }
  if (url.pathname === '/api/admin/settings' && request.method === 'GET') {
    return json({ ok: true, settings: await readAppSettings(env) }, 200, H);
  }
  if (url.pathname === '/api/admin/settings' && request.method === 'PUT') {
    const x = await readBody(request);
    const price = Number(x.subscription_price), duration = Number(x.subscription_duration_days), freeChats = Number(x.free_chat_limit);
    if (!Number.isSafeInteger(price) || price < 0 || price > 100000000 ||
        !Number.isInteger(duration) || duration < 1 || duration > 3650 ||
        !Number.isInteger(freeChats) || freeChats < -1 || freeChats > 1000 ||
        typeof x.female_unlimited !== 'boolean') {
      return json({ ok: false, error: 'مقادیر تنظیمات اشتراک معتبر نیستند.' }, 400, H);
    }
    const stamp = now(), settings = {
      subscription_price: String(price),
      subscription_duration_days: String(duration),
      free_chat_limit: String(freeChats),
      female_unlimited: String(x.female_unlimited)
    };
    for (const [key, value] of Object.entries(settings)) {
      await env.DB.prepare(`INSERT INTO app_settings(key,value,updated_by,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
        .bind(key, value, user.id, stamp).run();
    }
    const planPriceRial = price * 10;
    await env.DB.prepare(`INSERT INTO plans(id,title,price_irr,duration_days,active,updated_at) VALUES('premium-30','اشتراک نزدیک',?,?,1,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,price_irr=excluded.price_irr,duration_days=excluded.duration_days,active=1,updated_at=excluded.updated_at`)
      .bind(planPriceRial, duration, stamp).run();
    await env.DB.prepare(`UPDATE plans SET active=0,updated_at=? WHERE id<>'premium-30'`).bind(stamp).run();
    return json({ ok: true, settings: await readAppSettings(env) }, 200, H);
  }
  if (url.pathname === '/api/admin/summary' && request.method === 'GET') {
    const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    const [day,week,month,paid,reports] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at>=?').bind(new Date(Date.now()-86400000).toISOString()).first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at>=?').bind(new Date(Date.now()-7*86400000).toISOString()).first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at>=?').bind(new Date(Date.now()-30*86400000).toISOString()).first(),
      env.DB.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(amount_irr),0) AS total FROM payments WHERE status='paid'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE status='open'").first()
    ]);
    return json({ ok: true, users: users.n, new_users_day:day.n, new_users_week:week.n, new_users_month:month.n, open_reports:reports.n, paid_transactions: paid.n, revenue_irr: paid.total }, 200, H);
  }
  if (url.pathname === '/api/admin/reports' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT r.id,r.reason,r.details,r.status,r.created_at,reporter.display_name AS reporter_name,target.display_name AS target_name,target.id AS target_id,target.status AS target_status FROM reports r JOIN users reporter ON reporter.id=r.reporter_id JOIN users target ON target.id=r.target_user_id ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 100`).all();
    return json({ ok: true, reports: results }, 200, H);
  }
  if (url.pathname === '/api/admin/reports/action' && request.method === 'POST') {
    const x = await readBody(request), id = String(x.reportId || ''), next = String(x.status || '');
    if (!id || !['reviewed','dismissed','actioned'].includes(next)) return json({ ok: false, error: 'وضعیت گزارش معتبر نیست.' }, 400, H);
    const result = await env.DB.prepare('UPDATE reports SET status=? WHERE id=?').bind(next,id).run();
    if (!result.meta?.changes) return json({ ok: false, error: 'گزارش پیدا نشد.' }, 404, H);
    return json({ ok: true }, 200, H);
  }
  return json({ ok: false, error: 'مسیر پیدا نشد.' }, 404, H);
}

export default {
  async fetch(request, env) {
    try { return await route(request, env, new URL(request.url)); }
    catch (error) {
      // Keep internal SQL and credential details out of public responses.
      const origin = request.headers.get('Origin') || '';
      const H = origin === 'https://msmtalane-stack.github.io' ? responseHeaders(origin) : {};
      return json({ ok: false, error: 'خطای داخلی سرور؛ لطفاً دوباره تلاش کن.' }, 500, H);
    }
  }
};
