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
  return await env.DB.prepare(`SELECT id, identifier, identifier_type, display_name, gender, city, age, height_cm, bio, role, status, suspended_until, moderation_review_required, moderation_notice
    FROM users WHERE id = ? AND status IN ('active','suspended')`).bind(data.sub).first();
}
async function readBody(request) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > 700000) throw new Error('Request body too large');
  try { return await request.json(); } catch { return {}; }
}
async function enforceRateLimit(request, env, url) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const method = request.method.toUpperCase();
  let group = method === 'GET' ? 'read' : 'write';
  let limit = method === 'GET' ? 180 : 90;
  let windowSeconds = 60;
  const path = url.pathname;
  if (path === '/api/auth/email/send') { group = 'otp-send'; limit = 4; windowSeconds = 900; }
  else if (path === '/api/auth/email/verify') { group = 'otp-verify'; limit = 12; windowSeconds = 900; }
  else if (path === '/api/auth/login') { group = 'login'; limit = 8; windowSeconds = 600; }
  else if (method === 'POST' && /^\/api\/chats\/[^/]+\/messages$/.test(path)) { group = 'message-send'; limit = 35; }
  else if (method === 'POST' && /^\/api\/calls\/[^/]+\/signals$/.test(path)) { group = 'call-signals'; limit = 120; }
  const bucketKey = await hmac(env.SESSION_SECRET, 'rl|' + ip + '|' + group);
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const row = await env.DB.prepare(`INSERT INTO api_rate_limits(bucket_key,window_start,request_count)
    VALUES(?,?,1)
    ON CONFLICT(bucket_key) DO UPDATE SET
      request_count=CASE WHEN api_rate_limits.window_start=excluded.window_start THEN api_rate_limits.request_count+1 ELSE 1 END,
      window_start=excluded.window_start
    RETURNING request_count`).bind(bucketKey, windowStart).first();
  const count = Number(row?.request_count || 0);
  if (count > limit) return json({ ok:false, error:'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کن.' },429,{
    'Retry-After': String(Math.max(1, windowSeconds - (Math.floor(Date.now()/1000) - windowStart)))
  });
  if (windowStart % 600 === 0) {
    await env.DB.prepare('DELETE FROM api_rate_limits WHERE window_start < ?').bind(Math.floor(Date.now()/1000)-86400).run();
  }
  return null;
}
const asGender = value => value === 'دیگر' ? 'other' : value;
function responseHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self)',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
  };
}
function userDto(u) {
  return { id: u.id, identifier: u.identifier, identifier_type: u.identifier_type, name: u.display_name,
    display_name: u.display_name, age: u.age, gender: u.gender, city: u.city, role: u.role, bio: u.bio || '',
    status: u.status || 'active', suspended_until: u.suspended_until || null,
    moderation_review_required: Number(u.moderation_review_required || 0), moderation_notice: u.moderation_notice || '' };
}

function normalizeModerationText(value) {
  return String(value || '').toLocaleLowerCase('fa')
    .replace(/[يى]/g,'ی').replace(/ك/g,'ک')
    .replace(/[\u0640\u200c\s]+/g,' ').trim();
}
function assessThreatLanguage(value) {
  const t = normalizeModerationText(value);
  const patterns = [
    /می ?کشمت|خواهم کشت|به قتل می ?رسانم|جونت رو می ?گیرم|جان[تتو]* را می ?گیرم/,
    /می ?زنمت|لهت می ?کنم|آسیب می ?زنم|صدمه می ?زنم|حسابت را می ?رسم/,
    /آدرس(ت)? رو پیدا می ?کنم|میام سراغت|دنبالت میام|تعقیبت می ?کنم/,
    /اخاذی|باج ?گیری|پول بده.*وگرنه|تهدیدت می ?کنم/,
    /تهدید به قتل|تهدید به آسیب|تهدید کرده|تهدیدم کرده|تهدیدم کرد/
  ];
  return patterns.some(re => re.test(t));
}
function extractQuotedEvidence(value) {
  const source = String(value || '');
  const matches = [...source.matchAll(/[«“"]([^»”"]{8,240})[»”"]/g)];
  return matches.map(m => normalizeModerationText(m[1])).filter(Boolean).slice(0,3);
}
async function findThreatEvidence(env, reporterId, targetId, details) {
  const quotes = extractQuotedEvidence(details);
  if (!quotes.length) return false;
  const {results=[]} = await env.DB.prepare(`SELECT m.body FROM messages m
    JOIN conversation_members a ON a.conversation_id=m.conversation_id AND a.user_id=?
    JOIN conversation_members b ON b.conversation_id=m.conversation_id AND b.user_id=?
    WHERE m.sender_id=? AND m.deleted_for_everyone=0 AND m.kind='text'
    ORDER BY m.created_at DESC LIMIT 100`).bind(reporterId,targetId,targetId).all();
  const bodies = results.map(r=>normalizeModerationText(r.body));
  return quotes.some(q => q.length>=8 && bodies.some(body=>body.includes(q)));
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
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > 700000) return json({ok:false,error:'حجم درخواست بیش از حد مجاز است.'},413,H);
  if (url.pathname !== '/api/health') {
    const limited = await enforceRateLimit(request, env, url);
    if (limited) return new Response(limited.body, { status: limited.status, headers: { ...Object.fromEntries(limited.headers), ...H, 'Retry-After': limited.headers.get('Retry-After') || '60' } });
  }
  const moderationResetTime=now();
  await env.DB.prepare("UPDATE reports SET status='dismissed' WHERE severity='low' AND status<>'dismissed' AND target_user_id IN (SELECT id FROM users WHERE moderation_reset_at IS NOT NULL AND moderation_reset_at<=?)").bind(moderationResetTime).run();
  await env.DB.prepare("UPDATE users SET status='active',suspended_until=NULL WHERE status='suspended' AND suspended_until IS NOT NULL AND suspended_until<=?").bind(moderationResetTime).run();
  await env.DB.prepare("UPDATE users SET moderation_warning_count=0,moderation_reset_at=NULL,moderation_notice='' WHERE moderation_reset_at IS NOT NULL AND moderation_reset_at<=?").bind(moderationResetTime).run();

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
      user = await env.DB.prepare("SELECT id,identifier,identifier_type,display_name,gender,city,age,role,bio,status,suspended_until,moderation_review_required,moderation_notice FROM users WHERE identifier=? AND identifier_type='email' AND status IN ('active','suspended')").bind(email).first();
      if (!user) return json({ ok: false, error: 'حساب فعالی با این ایمیل پیدا نشد.' }, 404, H);
    }
    return json({ ok: true, token: await issueToken(env, user), user: userDto(user) }, 200, H);
  }

  if (url.pathname === '/api/auth/register' && request.method === 'POST') {
    return json({ ok:false, error:'این روش ثبت‌نام غیرفعال است؛ فقط ثبت‌نام با کد یک‌بارمصرف و تأیید شرط ۱۸ سال مجاز است.' },410,H);
  }

  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const x = await readBody(request), identifier = String(x.identifier || '').trim().toLowerCase();
    const user = await env.DB.prepare('SELECT * FROM users WHERE identifier=?').bind(identifier).first();
    if (!user || !(await verifyPassword(String(x.password || ''), user.password_hash))) return json({ ok: false, error: 'شناسه یا رمز عبور اشتباه است.' }, 401, H);
    if(!['active','suspended'].includes(user.status)) return json({ok:false,error:'این حساب فعال نیست.'},403,H);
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

  const communicationRestricted = user.status === 'suspended';
  const communicationWrite = request.method === 'POST' && (
    url.pathname === '/api/chats' ||
    /^\/api\/chats\/[^/]+\/messages$/.test(url.pathname) ||
    /^\/api\/calls(?:\/|$)/.test(url.pathname)
  );
  if (communicationRestricted && (url.pathname === '/api/discover' || communicationWrite)) {
    const until = user.suspended_until ? new Date(user.suspended_until).toLocaleString('fa-IR') : '';
    return json({ok:false,restricted:true,error:(user.moderation_notice || 'امکان جست‌وجوی افراد و ارسال پیام تا بررسی حساب محدود شده است.') + (until ? ' پایان محدودیت: '+until : ' برای پیگیری با پشتیبانی تماس بگیر.')},403,H);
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
    const profile = await env.DB.prepare('SELECT age,gender,city,height_cm,bio FROM profiles WHERE user_id=?').bind(user.id).first();
    const p = profile || { age: user.age, gender: user.gender, city: user.city, height_cm: user.height_cm, bio: user.bio };
    const sub = await env.DB.prepare(`SELECT s.id,s.status,s.starts_at,s.ends_at,p.title AS plan_title FROM subscriptions s
      LEFT JOIN plans p ON p.id=s.plan_code WHERE s.user_id=? AND s.status='active' AND (s.ends_at IS NULL OR s.ends_at > ?) ORDER BY s.created_at DESC LIMIT 1`).bind(user.id, now()).first();
    return json({ ok: true, user: userDto(user), profile: p, subscription: sub || null, freeChats: await chatQuota(env, user) }, 200, H);
  }

  if (url.pathname === '/api/profile' && (request.method === 'PUT' || request.method === 'POST')) {
    const x = await readBody(request), age = Number(x.age), gender = asGender(String(x.gender || ''));
    const city = String(x.city || '').trim().slice(0, 60), bio = String(x.bio || '').trim().slice(0, 500);
    const height = x.height_cm === null || x.height_cm === '' || x.height_cm === undefined ? null : Number(x.height_cm);
    if (!Number.isInteger(age) || age < 18 || age > 99 || !['زن', 'مرد', 'other'].includes(gender) || (height !== null && (!Number.isInteger(height) || height < 100 || height > 230))) {
      return json({ ok: false, error: 'اطلاعات پروفایل معتبر نیست.' }, 400, H);
    }
    const gProfile = gender === 'other' ? 'دیگر' : gender, stamp = now();
    await env.DB.prepare('UPDATE users SET age=?,gender=?,city=?,height_cm=?,bio=?,updated_at=? WHERE id=?').bind(age, gender, city, height, bio, stamp, user.id).run();
    await env.DB.prepare(`INSERT INTO profiles(user_id,age,gender,city,height_cm,bio,visibility,updated_at) VALUES(?,?,?,?,?,?, 'public',?)
      ON CONFLICT(user_id) DO UPDATE SET age=excluded.age,gender=excluded.gender,city=excluded.city,height_cm=excluded.height_cm,bio=excluded.bio,updated_at=excluded.updated_at`)
      .bind(user.id, age, gProfile, city, height, bio, stamp).run();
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
      COALESCE(p.height_cm,u.height_cm) AS height_cm,p.latitude,p.longitude,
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
    const ownTerms=String(myPref.interests||'').toLowerCase().split(/[،,؛;]+/).map(x=>x.trim()).filter(Boolean);
    const norm=s=>String(s||'').toLocaleLowerCase('fa').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u0640\u200c\s]+/g,' ').trim();
    const terms=s=>[...new Set(String(s||'').split(/[،,؛;|/]+/).map(norm).filter(Boolean))];
    const mineTerms=terms(ownTerms.join('،'));
    const people = results.map(p => {
      const out={...p}, theirs=terms(p.interests), reasons=[];
      // SQL filtering above already checks reciprocal gender, age and intent preferences.
      const pairs=[];
      for(const mine of mineTerms){
        const hit=theirs.find(their=>their===mine || (Math.min(mine.length,their.length)>=4 && (mine.includes(their)||their.includes(mine))));
        if(hit && !pairs.some(x=>x.mine===mine)) pairs.push({mine,hit});
      }
      out.shared_interests=pairs.map(x=>x.mine===x.hit?x.mine:x.mine+' / '+x.hit);
      const precision=mineTerms.length?pairs.length/mineTerms.length:0;
      const recall=theirs.length?pairs.length/theirs.length:0;
      const interestFit=(precision+recall)>0?2*precision*recall/(precision+recall):0;
      let score=Math.round(interestFit*40);
      if(pairs.length) reasons.push('علایق مشترک یا نزدیک');
      const personalityPairs={'آرام':['تحلیل‌گر','متعادل'],'اجتماعی':['خلاق','متعادل'],'ماجراجو':['خلاق','اجتماعی'],'خلاق':['ماجراجو','اجتماعی'],'تحلیل‌گر':['آرام','متعادل'],'متعادل':['آرام','اجتماعی','تحلیل‌گر']};
      if(myPref.personality&&p.personality){
        if(myPref.personality===p.personality){score+=15;reasons.push('شخصیت مشابه');}
        else if((personalityPairs[myPref.personality]||[]).includes(p.personality)){score+=10;reasons.push('شخصیت‌های مکمل');}
      }
      if(myPref.chat_style&&p.chat_style){
        if(myPref.chat_style===p.chat_style){score+=15;reasons.push('سبک گفت‌وگوی مشابه');}
        else if((myPref.chat_style==='عمیق'&&p.chat_style==='آرام')||(myPref.chat_style==='آرام'&&p.chat_style==='عمیق')){score+=8;reasons.push('سبک گفت‌وگوی سازگار');}
      }
      if(myPref.intent===p.seeking_intent){score+=15;reasons.push('هدف آشنایی سازگار');}
      if(user.city&&p.city&&norm(user.city)===norm(p.city)){score+=5;reasons.push('هم‌شهری');}
      if(near&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)){
        const rad=n=>n*Math.PI/180,dLat=rad(p.latitude-ownLocation.latitude),dLon=rad(p.longitude-ownLocation.longitude);
        const h=Math.sin(dLat/2)**2+Math.cos(rad(ownLocation.latitude))*Math.cos(rad(p.latitude))*Math.sin(dLon/2)**2;
        out.distance_km=Math.round(6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h))*10)/10;
        const proximity=Math.max(0,5-Math.min(5,Math.floor(out.distance_km/20)));
        score+=proximity;if(out.distance_km<=10) reasons.push('نزدیکی مکانی');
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
      (SELECT id FROM messages m WHERE m.conversation_id=c.id AND ((m.sender_id=mine.user_id AND m.hidden_for_sender=0) OR (m.sender_id<>mine.user_id AND m.hidden_for_recipient=0)) ORDER BY m.created_at DESC LIMIT 1) AS last_message_id,
      (SELECT sender_id FROM messages m WHERE m.conversation_id=c.id AND ((m.sender_id=mine.user_id AND m.hidden_for_sender=0) OR (m.sender_id<>mine.user_id AND m.hidden_for_recipient=0)) ORDER BY m.created_at DESC LIMIT 1) AS last_sender_id,
      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.sender_id<>mine.user_id AND m.hidden_for_recipient=0 AND m.read_at IS NULL) AS unread_count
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
    const message=await env.DB.prepare('SELECT id,sender_id,kind,view_once,view_once_duration,opened_at,expires_at,media_data FROM messages WHERE id=? AND conversation_id=?').bind(messageId,conversationId).first();
    if(!message||Number(message.view_once)!==1||message.kind!=='image') return json({ok:false,error:'عکس زمان‌دار پیدا نشد.'},404,H);
    if(message.sender_id===user.id) return json({ok:false,error:'فرستنده نمی‌تواند عکس زمان‌دار خودش را باز کند.'},403,H);
    if(message.opened_at) {
      if(message.expires_at && message.expires_at<=now()) await env.DB.prepare('UPDATE messages SET media_data=NULL,media_mime=NULL,media_name=NULL WHERE id=? AND conversation_id=?').bind(messageId,conversationId).run();
      return json({ok:false,error:'این عکس قبلاً باز شده یا مهلتش تمام شده است.'},410,H);
    }
    if(!message.media_data) return json({ok:false,error:'فایل عکس دیگر در دسترس نیست.'},410,H);
    const seconds=[3,10,30].includes(Number(message.view_once_duration))?Number(message.view_once_duration):10;
    const openedAt=now(), expiresAt=new Date(Date.parse(openedAt)+seconds*1000).toISOString();
    const update=await env.DB.prepare('UPDATE messages SET opened_at=?,expires_at=? WHERE id=? AND conversation_id=? AND opened_at IS NULL AND media_data IS NOT NULL').bind(openedAt,expiresAt,messageId,conversationId).run();
    if(!update.meta?.changes) return json({ok:false,error:'این عکس قبلاً باز شده است.'},410,H);
    return json({ok:true,mediaData:message.media_data,opened_at:openedAt,expires_at:expiresAt,view_once_duration:seconds},200,H);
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
      await env.DB.prepare('UPDATE messages SET media_data=NULL,media_mime=NULL,media_name=NULL WHERE conversation_id=? AND view_once=1 AND expires_at IS NOT NULL AND expires_at<=?').bind(conversationId,now()).run();
      await env.DB.prepare('UPDATE messages SET read_at=? WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL').bind(now(), conversationId, user.id).run();
      const { results } = await env.DB.prepare('SELECT id,conversation_id,sender_id,body,kind,CASE WHEN view_once=1 THEN NULL ELSE media_data END AS media_data,media_mime,media_name,created_at,read_at,deleted_for_everyone,view_once,opened_at,expires_at,view_once_duration FROM (SELECT id,conversation_id,sender_id,body,kind,media_data,media_mime,media_name,created_at,read_at,deleted_for_everyone,view_once,opened_at,expires_at,view_once_duration FROM messages WHERE conversation_id=? AND ((sender_id=? AND hidden_for_sender=0) OR (sender_id<>? AND hidden_for_recipient=0)) ORDER BY created_at DESC LIMIT 50) ORDER BY created_at ASC').bind(conversationId,user.id,user.id).all();
      return json({ ok: true, messages: results }, 200, H);
    }
    if (request.method === 'POST') {
      const x = await readBody(request);
      const kind = String(x.kind || 'text');
      const text = String(x.text || '').trim();
      const mediaData = String(x.mediaData || '');
      const mediaMime = String(x.mediaMime || '');
      const mediaName = String(x.mediaName || '').slice(0,120);
      if (kind === 'text' && (!text || text.length > 4000)) return json({ ok: false, error: 'متن پیام معتبر نیست.' }, 400, H);
      if (kind !== 'text' && !['image','audio','gif'].includes(kind)) return json({ ok: false, error: 'نوع فایل پشتیبانی نمی‌شود.' }, 400, H);
      if (kind !== 'text' && (!mediaData.startsWith('data:') || mediaData.length > 520000 ||
          (kind === 'image' && !/^data:image\/(jpeg|png|webp);base64,/.test(mediaData)) ||
          (kind === 'gif' && !/^data:image\/gif;base64,/.test(mediaData)) ||
          (kind === 'audio' && !/^data:audio\/(webm|ogg|mp4|mpeg)(?:;codecs=opus)?;base64,/.test(mediaData)))) {
        return json({ ok: false, error: 'فایل نامعتبر یا بزرگ است؛ تصویر را تا ۴۰۰ کیلوبایت و ویس را کوتاه نگه دار.' }, 413, H);
      }
      const stamp = now(), id = uid(), body = kind === 'text' ? text : (kind === 'image' ? '[تصویر]' : kind === 'gif' ? '[گیف متحرک]' : '[پیام صوتی]');
      const viewOnce = kind === 'image' && x.viewOnce === true;
      const viewOnceDuration = viewOnce && [3,10,30].includes(Number(x.viewOnceDuration)) ? Number(x.viewOnceDuration) : 10;
      await env.DB.prepare('INSERT INTO messages(id,conversation_id,sender_id,body,kind,media_data,media_mime,media_name,created_at,view_once,view_once_duration) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id, conversationId, user.id, body, kind, kind === 'text' ? null : mediaData, kind === 'text' ? null : mediaMime, kind === 'text' ? null : mediaName, stamp, viewOnce ? 1 : 0, viewOnce ? viewOnceDuration : 10).run();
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
    const x = await readBody(request), target = String(x.userId || ''), category = String(x.category || '').trim();
    const categories = {
      sexual_content:{label:'ارسال محتوای جنسی یا پورنوگرافی',severity:'high'},
      impersonation:{label:'جعل هویت یا جا زدن خود به‌جای شخص دیگر',severity:'high'},
      underage:{label:'احتمال زیر ۱۸ سال بودن',severity:'critical'},
      harassment:{label:'مزاحمت، تهدید یا آزار',severity:'high'},
      abuse:{label:'توهین و فحاشی',severity:'high'},
      inappropriate:{label:'محتوای نامناسب دیگر',severity:'normal'},
      dislike:{label:'خوشم نیامد',severity:'low'},
      no_interest:{label:'علاقه‌ای نداشتم',severity:'low'}
    };
    if (!target || target === user.id || !categories[category]) return json({ok:false,error:'دلیل گزارش و کاربر معتبر را انتخاب کن.'},400,H);
    const targetUser=await env.DB.prepare("SELECT id,status FROM users WHERE id=? AND status<>'deleted'").bind(target).first();
    if(!targetUser)return json({ok:false,error:'کاربر مورد گزارش پیدا نشد.'},404,H);
    const cutoff=new Date(Date.now()-30*864e5).toISOString(),stamp=now(),details=String(x.details||'').trim().slice(0,500);
    if(category==='harassment' && details.length<12) return json({ok:false,error:'برای گزارش تهدید یا آزار، جزئیات دقیق‌تر و شرح اتفاق را بنویس.'},400,H);
    const duplicate=await env.DB.prepare("SELECT id FROM reports WHERE reporter_id=? AND target_user_id=? AND created_at>=? AND status<>'dismissed' LIMIT 1").bind(user.id,target,cutoff).first();
    if(duplicate)return json({ok:false,error:'برای این کاربر در ۳۰ روز گذشته گزارش ثبت کرده‌ای.'},409,H);
    const meta=categories[category],reportId=uid();
    await env.DB.prepare("INSERT INTO reports(id,reporter_id,target_user_id,reason,details,status,created_at,category,severity,automation_action) VALUES(?,?,?,?,?,'open',?,?,?,?)")
      .bind(reportId,user.id,target,meta.label,details,stamp,category,meta.severity,'queued').run();
    let action='queued',message='گزارش ثبت شد و برای بررسی نگهداری می‌شود.',reportCount=0,lowCount=0;
    if(category==='underage'){
      const underageCount=await env.DB.prepare("SELECT COUNT(DISTINCT reporter_id) AS n FROM reports WHERE target_user_id=? AND category='underage' AND status<>'dismissed' AND created_at>=?").bind(target,cutoff).first();
      reportCount=Number(underageCount?.n||0);
      if(reportCount>=5){
        await env.DB.prepare("UPDATE users SET status='suspended',suspended_until=NULL,moderation_review_required=1,moderation_notice='به دلیل ۵ گزارش مستقل درباره احتمال زیر ۱۸ سال بودن، حساب تا بررسی پشتیبانی محدود شده است.',updated_at=? WHERE id=?").bind(stamp,target).run();
        action='underage_blocked_review';message='۵ گزارش مستقل زیر ۱۸ سال ثبت شد؛ حساب تا بررسی پشتیبانی محدود شد.';
      }else{
        await env.DB.prepare("UPDATE users SET moderation_review_required=1,moderation_notice=? WHERE id=?").bind('گزارش احتمال زیر ۱۸ سال بودن ثبت شده است ('+reportCount+' از ۵ گزارش مستقل لازم). تا رسیدن به حد نصاب، حساب محدود نمی‌شود.',target).run();
        action='underage_review_pending';message='گزارش ثبت شد؛ برای محدودیت تا بررسی پشتیبانی، ۵ گزارش مستقل لازم است.';
      }
    } else {
      const count=await env.DB.prepare("SELECT COUNT(DISTINCT reporter_id) AS n FROM reports WHERE target_user_id=? AND severity<>'low' AND status<>'dismissed' AND created_at>=?").bind(target,cutoff).first();
      reportCount=Number(count?.n||0);
      const threatReports=category==='harassment'
        ? await env.DB.prepare("SELECT details FROM reports WHERE target_user_id=? AND category='harassment' AND status<>'dismissed' AND created_at>=? ORDER BY created_at DESC LIMIT 30").bind(target,cutoff).all()
        : {results:[]};
      const detailedThreatReports=(threatReports.results||[]).filter(r=>assessThreatLanguage(r.details));
      const threatLanguage=category==='harassment' && assessThreatLanguage(details);
      const messageEvidence=threatLanguage ? await findThreatEvidence(env,user.id,target,details) : false;
      if(category==='harassment' && messageEvidence){
        const until=new Date(Date.now()+24*60*60*1000).toISOString();
        await env.DB.prepare("UPDATE users SET status='suspended',suspended_until=?,moderation_review_required=1,moderation_notice='به دلیل گزارش تهدید همراه با تطبیق متن گزارش با پیام ثبت‌شده، ارتباط و جست‌وجوی افراد به مدت ۲۴ ساعت و تا بررسی مالک محدود شده است.',updated_at=? WHERE id=? AND role<>'owner'").bind(until,stamp,target).run();
        action='threat_evidence_temporary_restriction';message='متن تهدید با پیام ثبت‌شده تطبیق داده شد؛ ارتباط و جست‌وجوی حساب برای ۲۴ ساعت محدود و پرونده برای بررسی مالک ارسال شد.';
      } else if(category==='harassment' && detailedThreatReports.length>=3 && reportCount>=3){
        const until=new Date(Date.now()+24*60*60*1000).toISOString();
        await env.DB.prepare("UPDATE users SET status='suspended',suspended_until=?,moderation_review_required=1,moderation_notice='به دلیل ۳ گزارش مستقل و هم‌خوان درباره تهدید، ارتباط و جست‌وجوی افراد به مدت ۲۴ ساعت و تا بررسی مالک محدود شده است.',updated_at=? WHERE id=? AND role<>'owner'").bind(until,stamp,target).run();
        action='multiple_threat_reports_temporary_restriction';message='۳ گزارش مستقل و هم‌خوان درباره تهدید ثبت شد؛ محدودیت ۲۴ ساعته تا بررسی مالک اعمال شد.';
      } else if(meta.severity==='high'){
        await env.DB.prepare("UPDATE users SET moderation_review_required=1,moderation_notice='گزارش مهمی درباره حساب ثبت شده و در صف بررسی مالک است.' WHERE id=?").bind(target).run();
        action=category==='harassment'?'threat_review_pending':'priority_review';
        message=category==='harassment'?'گزارش تهدید ثبت شد؛ برای مسدودی خودکار، شواهد پیام یا گزارش‌های مستقل هم‌خوان لازم است.':'گزارش مهم ثبت شد و برای بررسی مالک اولویت گرفت.';
      }
      if(reportCount===10){
        const warningText='هشدار نهایی: ۱۰ گزارش مستقل درباره حساب تو ثبت شده است. اگر تعداد گزارش‌ها به ۲۰ برسد، حساب محدود می‌شود و برای رفع محدودیت باید موضوع را با پشتیبانی پیگیری کنی.';
        await env.DB.prepare("UPDATE users SET moderation_warning_count=10,moderation_notice=? WHERE id=?").bind(warningText,target).run();
        if(action==='queued')action='threshold_warning';
      }
      if(reportCount>=20){
        await env.DB.prepare("UPDATE users SET status='suspended',suspended_until=NULL,moderation_review_required=1,moderation_notice='حساب به دلیل ۲۰ گزارش مستقل تا بررسی پشتیبانی محدود شده است.',updated_at=? WHERE id=? AND role<>'owner'").bind(stamp,target).run();
        action='blocked_review';message='۲۰ گزارش مستقل ثبت شد؛ حساب تا بررسی پشتیبانی محدود شد.';
      }
      if(meta.severity==='low'){
        const countLow=await env.DB.prepare("SELECT COUNT(DISTINCT reporter_id) AS n FROM reports WHERE target_user_id=? AND severity='low' AND status<>'dismissed' AND created_at>=?").bind(target,cutoff).first();
        lowCount=Number(countLow?.n||0);
        if(lowCount>=10){
          const until=new Date(Date.now()+60*60*1000).toISOString(),resetAt=new Date(Date.now()+3*60*60*1000).toISOString();
          await env.DB.prepare("UPDATE users SET status='suspended',suspended_until=?,moderation_reset_at=?,moderation_notice='به دلیل گزارش‌های متعدد عدم سازگاری، محدودیت ارتباطی یک‌ساعته اعمال شد.' WHERE id=? AND status='active' AND role<>'owner'").bind(until,resetAt,target).run();
          action='temporary_restriction';message='بازخورد ثبت شد؛ محدودیت ارتباطی کوتاه‌مدت اعمال شد.';
        }
      }
    }
    await env.DB.prepare("UPDATE reports SET automation_action=? WHERE id=?").bind(action,reportId).run();
    const total=category==='dislike'||category==='no_interest'?lowCount:reportCount;
    return json({ok:true,action,reportCount:total,message},200,H);
  }

  if (url.pathname === '/api/blocks' && request.method === 'POST') {
    const x = await readBody(request), target = String(x.userId || '');
    if (!target || target === user.id) return json({ ok: false, error: 'کاربر مقصد معتبر نیست.' }, 400, H);
    const targetUser = await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(target).first();
    if (!targetUser) return json({ ok: false, error: 'کاربر مقصد پیدا نشد.' }, 404, H);
    await env.DB.prepare('INSERT OR IGNORE INTO blocks(user_id,target_user_id,created_at) VALUES(?,?,?)').bind(user.id, target, now()).run();
    return json({ ok: true }, 200, H);
  }


  // Private profile verification workflow. A badge is never self-awarded.
  if (url.pathname === '/api/verification' && request.method === 'GET') {
    const row = await env.DB.prepare("SELECT status,method,created_at,reviewed_at FROM verification_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
    return json({ok:true,verification:row||{status:'unverified'}},200,H);
  }
  if (url.pathname === '/api/verification' && request.method === 'POST') {
    const x=await readBody(request), note=String(x.note||'').trim().slice(0,300);
    const pending=await env.DB.prepare("SELECT id FROM verification_requests WHERE user_id=? AND status='pending' LIMIT 1").bind(user.id).first();
    if(pending) return json({ok:true,status:'pending',message:'درخواست قبلی در حال بررسی است.'},200,H);
    const id=uid(),stamp=now();
    await env.DB.prepare("INSERT INTO verification_requests(id,user_id,method,reference_note,status,created_at) VALUES(?,?,'manual',?,'pending',?)").bind(id,user.id,note,stamp).run();
    return json({ok:true,status:'pending',message:'درخواست بررسی ثبت شد؛ نشان تأیید پس از بررسی مالک فعال می‌شود.'},201,H);
  }

  // Safe-date planning is restricted to members of the existing conversation.
  if (url.pathname === '/api/date-plans' && request.method === 'GET') {
    const conversationId=String(url.searchParams.get('conversationId')||'');
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    const {results}=await env.DB.prepare("SELECT id,created_by,place_name,city,scheduled_at,notes,status,public_place,created_at FROM date_plans WHERE conversation_id=? ORDER BY created_at DESC LIMIT 10").bind(conversationId).all();
    return json({ok:true,plans:results},200,H);
  }
  if (url.pathname === '/api/date-plans' && request.method === 'POST') {
    const x=await readBody(request),conversationId=String(x.conversationId||''),place=String(x.place_name||'').trim().slice(0,120),city=String(x.city||'').trim().slice(0,60),scheduled=String(x.scheduled_at||''),notes=String(x.notes||'').trim().slice(0,500);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    const blocked=await env.DB.prepare('SELECT 1 FROM conversation_members other JOIN blocks b ON (b.user_id=? AND b.target_user_id=other.user_id) OR (b.user_id=other.user_id AND b.target_user_id=?) WHERE other.conversation_id=? AND other.user_id<>?').bind(user.id,user.id,conversationId,user.id).first();
    if(blocked) return json({ok:false,error:'برای این گفت‌وگو امکان برنامه‌ریزی وجود ندارد.'},403,H);
    const time=Date.parse(scheduled);
    if(!place||!city||x.public_place!==true||!Number.isFinite(time)||time<Date.now()+30*60*1000||time>Date.now()+90*864e5)
      return json({ok:false,error:'مکان عمومی، شهر و زمان معتبر (۳۰ دقیقه تا ۹۰ روز آینده) الزامی است.'},400,H);
    const id=uid(),stamp=now();
    await env.DB.prepare("INSERT INTO date_plans(id,conversation_id,created_by,place_name,city,scheduled_at,notes,status,created_at,updated_at,public_place) VALUES(?,?,?,?,?,?,?,'proposed',?,?,1)")
      .bind(id,conversationId,user.id,place,city,new Date(time).toISOString(),notes,stamp,stamp).run();
    return json({ok:true,plan:{id,place_name:place,city,scheduled_at:new Date(time).toISOString(),status:'proposed',public_place:true}},201,H);
  }
  const dateResponse=url.pathname.match(/^\/api\/date-plans\/([^/]+)\/respond$/);
  if(dateResponse&&request.method==='POST'){
    const id=decodeURIComponent(dateResponse[1]),x=await readBody(request),status=String(x.status||'');
    if(!['accepted','declined'].includes(status)) return json({ok:false,error:'پاسخ معتبر نیست.'},400,H);
    const plan=await env.DB.prepare('SELECT conversation_id,created_by,status FROM date_plans WHERE id=?').bind(id).first();
    if(!plan) return json({ok:false,error:'پیشنهاد قرار پیدا نشد.'},404,H);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(plan.conversation_id,user.id).first();
    if(!member) return json({ok:false,error:'دسترسی غیرمجاز.'},403,H);
    if(plan.created_by===user.id) return json({ok:false,error:'سازنده پیشنهاد نمی‌تواند پیشنهاد خودش را تأیید کند.'},403,H);
    await env.DB.prepare("UPDATE date_plans SET status=?,updated_at=? WHERE id=? AND status='proposed'").bind(status,now(),id).run();
    return json({ok:true,status},200,H);
  }

  // Persistent two-person room; one answer per participant, editable until room closes.
  if (url.pathname === '/api/duo-rooms' && request.method === 'POST') {
    const x=await readBody(request),conversationId=String(x.conversationId||''),questionIndex=Number(x.question_index);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    if(!Number.isInteger(questionIndex)||questionIndex<0||questionIndex>30) return json({ok:false,error:'پرسش انتخابی معتبر نیست.'},400,H);
    let room=await env.DB.prepare("SELECT id,question_index,status,created_at FROM duo_rooms WHERE conversation_id=? AND status='active' ORDER BY created_at DESC LIMIT 1").bind(conversationId).first();
    if(!room){const id=uid(),stamp=now();await env.DB.prepare("INSERT INTO duo_rooms(id,conversation_id,created_by,question_index,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)").bind(id,conversationId,user.id,questionIndex,stamp,stamp).run();room={id,question_index:questionIndex,status:'active',created_at:stamp};}
    const {results:answers}=await env.DB.prepare('SELECT user_id,answer,created_at FROM duo_room_answers WHERE room_id=? ORDER BY created_at').bind(room.id).all();
    return json({ok:true,room,answers},200,H);
  }
  if (url.pathname === '/api/duo-rooms' && request.method === 'GET') {
    const conversationId=String(url.searchParams.get('conversationId')||'');
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(conversationId,user.id).first();
    if(!member) return json({ok:false,error:'گفت‌وگو پیدا نشد.'},404,H);
    const room=await env.DB.prepare("SELECT id,question_index,status,created_at FROM duo_rooms WHERE conversation_id=? AND status='active' ORDER BY created_at DESC LIMIT 1").bind(conversationId).first();
    if(!room) return json({ok:true,room:null,answers:[]},200,H);
    const {results:answers}=await env.DB.prepare('SELECT user_id,answer,created_at FROM duo_room_answers WHERE room_id=? ORDER BY created_at').bind(room.id).all();
    return json({ok:true,room,answers},200,H);
  }
  const duoAnswer=url.pathname.match(/^\/api\/duo-rooms\/([^/]+)\/answer$/);
  if(duoAnswer&&request.method==='POST'){
    const id=decodeURIComponent(duoAnswer[1]),x=await readBody(request),answer=String(x.answer||'').trim().slice(0,1000);
    if(!answer) return json({ok:false,error:'پاسخ خالی است.'},400,H);
    const room=await env.DB.prepare("SELECT conversation_id FROM duo_rooms WHERE id=? AND status='active'").bind(id).first();
    if(!room) return json({ok:false,error:'اتاق دونفره فعال پیدا نشد.'},404,H);
    const member=await env.DB.prepare('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?').bind(room.conversation_id,user.id).first();
    if(!member) return json({ok:false,error:'دسترسی غیرمجاز.'},403,H);
    await env.DB.prepare("INSERT INTO duo_room_answers(id,room_id,user_id,answer,created_at) VALUES(?,?,?,?,?) ON CONFLICT(room_id,user_id) DO UPDATE SET answer=excluded.answer,created_at=excluded.created_at").bind(uid(),id,user.id,answer,now()).run();
    const {results:answers}=await env.DB.prepare('SELECT user_id,answer,created_at FROM duo_room_answers WHERE room_id=? ORDER BY created_at').bind(id).all();
    return json({ok:true,answers},200,H);
  }

  if (url.pathname === '/api/plans' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id,title,duration_days,price_irr FROM plans WHERE active=1 ORDER BY duration_days').all();
    return json({ ok: true, plans: results }, 200, H);
  }

  if (url.pathname === '/api/payments/zarinpal/request' && request.method === 'POST') {
    return json({ ok: false, error: 'درگاه زرین‌پال هنوز با Merchant ID و نشانی بازگشت امن پیکربندی نشده است.' }, 503, H);
  }

  const isOwner = user.role === 'owner' && user.identifier_type === 'email' &&
    String(user.identifier || '').trim().toLowerCase() === String(env.OWNER_EMAIL || '').trim().toLowerCase();
  if (url.pathname.startsWith('/api/admin/') && !isOwner) return json({ ok: false, error: 'دسترسی غیرمجاز.' }, 403, H);

  if (url.pathname === '/api/admin/verifications' && request.method === 'GET') {
    const {results}=await env.DB.prepare("SELECT v.id,v.method,v.reference_note,v.status,v.created_at,u.display_name,u.identifier FROM verification_requests v JOIN users u ON u.id=v.user_id ORDER BY CASE v.status WHEN 'pending' THEN 0 ELSE 1 END,v.created_at DESC LIMIT 100").all();
    return json({ok:true,requests:results},200,H);
  }
  if (url.pathname === '/api/admin/verifications/action' && request.method === 'POST') {
    const x=await readBody(request),id=String(x.requestId||''),status=String(x.status||'');
    if(!id||!['verified','rejected'].includes(status)) return json({ok:false,error:'وضعیت بررسی معتبر نیست.'},400,H);
    const result=await env.DB.prepare("UPDATE verification_requests SET status=?,reviewed_at=?,reviewed_by=? WHERE id=? AND status='pending'").bind(status,now(),user.id,id).run();
    if(!result.meta?.changes) return json({ok:false,error:'درخواست در انتظار بررسی پیدا نشد.'},404,H);
    return json({ok:true,status},200,H);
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
    const paid = await env.DB.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(amount_irr),0) AS total FROM payments WHERE status='paid'").first();
    const openReports=await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE status='open'").first();
    const urgent=await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE moderation_review_required=1").first();
    return json({ok:true,users:users.n,paid_transactions:paid.n,revenue_irr:paid.total,open_reports:openReports.n,moderation_cases:urgent.n},200,H);
  }
  if (url.pathname === '/api/admin/reports' && request.method === 'GET') {
    const {results}=await env.DB.prepare(`SELECT r.id,r.reason,r.details,r.category,r.severity,r.automation_action,r.status,r.created_at,reporter.display_name AS reporter_name,target.display_name AS target_name,target.id AS target_id,target.status AS target_status,target.suspended_until,target.moderation_review_required,(SELECT COUNT(DISTINCT rr.reporter_id) FROM reports rr WHERE rr.target_user_id=r.target_user_id AND rr.status<>'dismissed' AND rr.created_at>=?) AS report_count FROM reports r JOIN users reporter ON reporter.id=r.reporter_id JOIN users target ON target.id=r.target_user_id ORDER BY CASE WHEN target.moderation_review_required=1 THEN 0 WHEN r.status='open' THEN 1 ELSE 2 END,r.created_at DESC LIMIT 100`).bind(new Date(Date.now()-30*864e5).toISOString()).all();
    return json({ok:true,reports:results},200,H);
  }
  if (url.pathname === '/api/admin/reports/action' && request.method === 'POST') {
    const x=await readBody(request),id=String(x.reportId||''),next=String(x.status||'');
    if(!id||!['reviewed','dismissed','actioned'].includes(next))return json({ok:false,error:'وضعیت گزارش معتبر نیست.'},400,H);
    const report=await env.DB.prepare('SELECT target_user_id FROM reports WHERE id=?').bind(id).first();
    if(!report)return json({ok:false,error:'گزارش پیدا نشد.'},404,H);
    await env.DB.prepare('UPDATE reports SET status=? WHERE id=?').bind(next,id).run();
    const pending=await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE target_user_id=? AND status='open' AND severity IN ('high','critical')").bind(report.target_user_id).first();
    if(Number(pending?.n||0)===0)await env.DB.prepare("UPDATE users SET moderation_review_required=0 WHERE id=?").bind(report.target_user_id).run();
    return json({ok:true},200,H);
  }
  if(url.pathname==='/api/admin/users/action'&&request.method==='POST'){
    const x=await readBody(request),target=String(x.userId||''),action=String(x.action||'');
    if(!target||!['suspend','restore'].includes(action))return json({ok:false,error:'درخواست مدیریت حساب معتبر نیست.'},400,H);
    const found=await env.DB.prepare("SELECT id FROM users WHERE id=? AND role<>'owner' AND status<>'deleted'").bind(target).first();
    if(!found)return json({ok:false,error:'کاربر پیدا نشد یا امکان تغییر حساب مالک وجود ندارد.'},404,H);
    if(action==='suspend')await env.DB.prepare("UPDATE users SET status='suspended',suspended_until=NULL,moderation_review_required=1,updated_at=? WHERE id=?").bind(now(),target).run();
    else await env.DB.prepare("UPDATE users SET status='active',suspended_until=NULL,moderation_reset_at=NULL,moderation_warning_count=0,moderation_notice='',moderation_review_required=0,updated_at=? WHERE id=?").bind(now(),target).run();
    await env.DB.prepare('INSERT INTO audit_logs(id,actor_id,action,target_id,metadata,created_at) VALUES(?,?,?,?,?,?)').bind(uid(),user.id,'moderation_'+action,target,JSON.stringify({source:'owner_panel'}),now()).run();
    return json({ok:true,status:action==='suspend'?'suspended':'active'},200,H);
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