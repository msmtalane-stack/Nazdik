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
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function userDto(u) {
  return { id: u.id, identifier: u.identifier, identifier_type: u.identifier_type, name: u.display_name,
    display_name: u.display_name, age: u.age, gender: u.gender, city: u.city, role: u.role, bio: u.bio || '' };
}

async function chatQuota(env, user) {
  if (user.gender === 'زن') return { unlimited: true, remaining: 0, used: 0 };
  const active = await env.DB.prepare(`SELECT id FROM subscriptions
    WHERE user_id=? AND status='active' AND (ends_at IS NULL OR ends_at > ?) LIMIT 1`).bind(user.id, now()).first();
  if (active) return { unlimited: true, remaining: 0, used: 0 };
  const row = await env.DB.prepare('SELECT COUNT(*) AS used FROM conversation_starts WHERE user_id=?').bind(user.id).first();
  const used = Number(row?.used || 0);
  return { unlimited: false, remaining: Math.max(0, 3 - used), used };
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
    if (!/^\\S+@\\S+\\.\\S+$/.test(email) || !['register','login'].includes(purpose)) {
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
    if (!/^\\S+@\\S+\\.\\S+$/.test(email) || !/^\\d{6}$/.test(code) || !['register','login'].includes(purpose)) {
      return json({ ok: false, error: 'ایمیل یا کد شش‌رقمی معتبر نیست.' }, 400, H);
    }
    let registration = null;
    if (purpose === 'register') {
      const name = String(x.name || '').trim().slice(0, 40);
      const age = Number(x.age);
      const gender = asGender(String(x.gender || ''));
      const city = String(x.city || '').trim().slice(0, 60);
      if (!name || !Number.isInteger(age) || age < 18 || age > 99 || !['زن','مرد','other'].includes(gender) || !city) {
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
    const x = await readBody(request);
    const identifier = String(x.identifier || '').trim().toLowerCase();
    const identifierType = x.identifier_type === 'phone' || !identifier.includes('@') ? 'phone' : 'email';
    const name = String(x.name || '').trim().slice(0, 40);
    const password = String(x.password || '');
    const age = Number(x.age);
    const gender = asGender(String(x.gender || ''));
    const city = String(x.city || '').trim().slice(0, 60);
    const validIdentifier = identifierType === 'email' ? /^\S+@\S+\.\S+$/.test(identifier) : /^\+?[0-9۰-۹٠-٩\- ]{8,20}$/.test(identifier);
    if (!validIdentifier || !name || password.length < 10 || !Number.isInteger(age) || age < 18 || age > 99 || !['زن', 'مرد', 'other'].includes(gender)) {
      return json({ ok: false, error: 'اطلاعات ثبت‌نام معتبر نیست؛ ایمیل یا شماره و رمز حداقل ۱۰ نویسه‌ای لازم است.' }, 400, H);
    }
    const exists = await env.DB.prepare('SELECT id FROM users WHERE identifier = ?').bind(identifier).first();
    if (exists) return json({ ok: false, error: 'این ایمیل یا شماره قبلاً ثبت شده است.' }, 409, H);
    const id = uid(), created = now(), passwordHash = await makePasswordHash(password);
    await env.DB.prepare(`INSERT INTO users(id,identifier,identifier_type,password_hash,display_name,gender,city,age,bio,role,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,'user','active',?,?)`).bind(id, identifier, identifierType, passwordHash, name, gender, city, age, '', created, created).run();
    await env.DB.prepare(`INSERT INTO profiles(user_id,age,gender,city,bio,visibility,updated_at) VALUES(?,?,?,?,?,'public',?)`)
      .bind(id, age, gender === 'other' ? 'دیگر' : gender, city, '', created).run();
    const user = await env.DB.prepare('SELECT id,identifier,identifier_type,display_name,gender,city,age,role,bio FROM users WHERE id=?').bind(id).first();
    return json({ ok: true, token: await issueToken(env, user), user: userDto(user) }, 201, H);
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

  if (url.pathname === '/api/discover' && request.method === 'GET') {
    const city = String(url.searchParams.get('city') || 'همه شهرها');
    const gender = String(url.searchParams.get('gender') || 'همه جنسیت‌ها');
    const minAge = Math.max(18, Number(url.searchParams.get('minAge')) || 18);
    const maxAge = Math.min(99, Number(url.searchParams.get('maxAge')) || 99);
    const minHeight = Math.max(0, Number(url.searchParams.get('minHeight')) || 0);
    const maxHeight = Math.max(0, Number(url.searchParams.get('maxHeight')) || 0);
    if (minAge > maxAge || (minHeight && maxHeight && minHeight > maxHeight)) return json({ ok: false, error: 'بازه سن یا قد معتبر نیست.' }, 400, H);
    let sql = `SELECT u.id,u.display_name AS name,u.age,u.city,u.bio,COALESCE(p.height_cm,u.height_cm) AS height_cm FROM users u
      LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id<>? AND u.status='active' AND u.age BETWEEN ? AND ?
      AND (p.visibility IS NULL OR p.visibility='public')
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=? AND b.target_user_id=u.id) OR (b.user_id=u.id AND b.target_user_id=?))`;
    const args = [user.id, minAge, maxAge, user.id, user.id];
    if (city !== 'همه شهرها') { sql += ' AND u.city=?'; args.push(city); }
    if (gender !== 'همه جنسیت‌ها' && gender !== '') { sql += ' AND u.gender=?'; args.push(asGender(gender)); }
    if (minHeight) { sql += ' AND COALESCE(p.height_cm,u.height_cm)>=?'; args.push(minHeight); }
    if (maxHeight) { sql += ' AND COALESCE(p.height_cm,u.height_cm)<=?'; args.push(maxHeight); }
    sql += ' ORDER BY u.created_at DESC LIMIT 50';
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    return json({ ok: true, people: results }, 200, H);
  }

  if (url.pathname === '/api/chats' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT c.id,other.user_id AS other_id,u.display_name AS name,
      (SELECT body FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message
      FROM conversation_members mine JOIN conversations c ON c.id=mine.conversation_id
      JOIN conversation_members other ON other.conversation_id=c.id AND other.user_id<>mine.user_id
      JOIN users u ON u.id=other.user_id WHERE mine.user_id=? ORDER BY c.updated_at DESC LIMIT 100`).bind(user.id).all();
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
        return json({ ok: false, error: 'سهمیه سه گفت‌وگوی رایگان تمام شده است. برای ادامه، اشتراک تهیه کن.' }, 402, H);
      }
      const cid = uid(), stamp = now();
      await env.DB.prepare('INSERT INTO conversations(id,created_at,updated_at) VALUES(?,?,?)').bind(cid, stamp, stamp).run();
      await env.DB.prepare('INSERT INTO conversation_members(conversation_id,user_id) VALUES(?,?),(?,?)').bind(cid, user.id, cid, otherId).run();
      await env.DB.prepare('INSERT INTO conversation_starts(conversation_id,user_id,created_at) VALUES(?,?,?)').bind(cid, user.id, stamp).run();
      conversation = { id: cid };
    }
    return json({ ok: true, conversationId: conversation.id, freeChats: await chatQuota(env, user) }, 200, H);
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
      await env.DB.prepare('UPDATE messages SET read_at=? WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL').bind(now(), conversationId, user.id).run();
      const { results } = await env.DB.prepare('SELECT id,conversation_id,sender_id,body,created_at,read_at FROM messages WHERE conversation_id=? ORDER BY created_at ASC LIMIT 200').bind(conversationId).all();
      return json({ ok: true, messages: results }, 200, H);
    }
    if (request.method === 'POST') {
      const x = await readBody(request), text = String(x.text || '').trim();
      if (!text || text.length > 4000) return json({ ok: false, error: 'متن پیام معتبر نیست.' }, 400, H);
      const stamp = now();
      await env.DB.prepare('INSERT INTO messages(id,conversation_id,sender_id,body,created_at) VALUES(?,?,?,?,?)').bind(uid(), conversationId, user.id, text, stamp).run();
      await env.DB.prepare('UPDATE conversations SET updated_at=? WHERE id=?').bind(stamp, conversationId).run();
      return json({ ok: true }, 200, H);
    }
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
    const x = await readBody(request), target = String(x.userId || ''), reason = String(x.reason || '').trim();
    if (!target || target === user.id || !reason) return json({ ok: false, error: 'دلیل گزارش و کاربر معتبر الزامی است.' }, 400, H);
    const targetUser = await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(target).first();
    if (!targetUser) return json({ ok: false, error: 'کاربر مورد گزارش پیدا نشد.' }, 404, H);
    await env.DB.prepare('INSERT INTO reports(id,reporter_id,target_user_id,reason,details,status,created_at) VALUES(?,?,?,?,? ,\'open\',?)')
      .bind(uid(), user.id, target, reason.slice(0, 250), '', now()).run();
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

  const isOwner = user.role === 'owner' && user.identifier_type === 'email' &&
    String(user.identifier || '').trim().toLowerCase() === String(env.OWNER_EMAIL || '').trim().toLowerCase();
  if (url.pathname.startsWith('/api/admin/') && !isOwner) return json({ ok: false, error: 'دسترسی غیرمجاز.' }, 403, H);
  if (url.pathname === '/api/admin/summary' && request.method === 'GET') {
    const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    const paid = await env.DB.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(amount_irr),0) AS total FROM payments WHERE status='paid'").first();
    return json({ ok: true, users: users.n, paid_transactions: paid.n, revenue_irr: paid.total }, 200, H);
  }
  if (url.pathname === '/api/admin/reports' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT r.id,r.reason,r.details,r.status,r.created_at,reporter.display_name AS reporter_name,target.display_name AS target_name,target.id AS target_id FROM reports r JOIN users reporter ON reporter.id=r.reporter_id JOIN users target ON target.id=r.target_user_id ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 100`).all();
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
