const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const { ensureStore, saveStore, hashPassword, verifyPassword, sanitizeUser } = require('./lib/store');
const { generateAvatarSvg } = require('./lib/avatars');
const { generateListenerReply } = require('./lib/botResponder');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const COIN_PACKS = [
  { id: 'pack_100', coins: 100, priceInr: 49, tag: 'Starter' },
  { id: 'pack_500', coins: 500, priceInr: 199, tag: 'Popular', bonus: '+50 Bonus' },
  { id: 'pack_1500', coins: 1500, priceInr: 499, tag: 'Best Value', bonus: '+200 Bonus' },
  { id: 'pack_3500', coins: 3500, priceInr: 999, tag: 'VIP', bonus: '+500 Bonus' }
];

const GIFT_ITEMS = {
  rose: { name: 'Rose', emoji: '🌹', coins: 10 },
  coffee: { name: 'Filter Coffee', emoji: '☕', coins: 25 },
  heart: { name: 'Spark Heart', emoji: '💖', coins: 50 },
  crown: { name: 'Crown', emoji: '👑', coins: 100 }
};

let db = ensureStore();
const sessions = new Map(); // token -> userId
const sseClients = new Map(); // userId -> Set<res>
const callTimers = new Map(); // callId -> Interval

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function emitEvent(userId, event, data) {
  const clients = sseClients.get(userId);
  if (!clients) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function emitBroadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const clients of sseClients.values()) {
    for (const res of clients) {
      try {
        res.write(payload);
      } catch {
        clients.delete(res);
      }
    }
  }
}

function buildLiveSummary(stream) {
  const host = db.users.find((u) => u.id === stream.hostId);
  if (!host) return null;
  const viewerCount = (stream.baseViewerOffset || 0) + (stream.viewers || []).length;
  return {
    id: stream.id,
    hostId: stream.hostId,
    host: sanitizeUser(host),
    title: stream.title,
    topic: stream.topic,
    mode: stream.mode,
    status: stream.status,
    viewerCount,
    totalGifts: stream.totalGifts || 0,
    comments: (stream.comments || []).slice(-40),
    startedAt: stream.startedAt
  };
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

function getAuthUser(req) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearer || cookies.frnd_session;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  return db.users.find((u) => u.id === userId) || null;
}

function createSessionCookie(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, userId);
  return {
    token,
    cookie: `frnd_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`
  };
}

function readJsonBody(req, maxBytes = 3 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function isBlockedBetween(u1, u2) {
  return (db.blocks || []).some(
    (b) => (b.blockerId === u1 && b.blockedId === u2) || (b.blockerId === u2 && b.blockedId === u1)
  );
}

function threadKeyFor(a, b) {
  return [a, b].sort().join('__');
}

function clearCallTimer(callId) {
  const timer = callTimers.get(callId);
  if (timer) {
    clearInterval(timer);
    callTimers.delete(callId);
  }
}

function endCallRecord(call, reason = 'ended') {
  if (!call || call.status === 'ended' || call.status === 'declined') return call;
  clearCallTimer(call.id);
  call.status = reason === 'declined' ? 'declined' : 'ended';
  call.endReason = reason;
  call.endedAt = Date.now();
  call.durationSec = call.connectedAt
    ? Math.max(1, Math.round((call.endedAt - call.connectedAt) / 1000))
    : 0;

  const listener = db.users.find((u) => u.id === call.listenerId);
  if (listener && listener.status === 'busy' && !listener.isBot) {
    listener.status = 'online';
  }
  if (listener && call.connectedAt) {
    listener.totalCalls = (listener.totalCalls || 0) + 1;
  }

  saveStore(db);
  emitEvent(call.callerId, 'call_ended', { call, reason });
  emitEvent(call.listenerId, 'call_ended', { call, reason });
  return call;
}

function chargeCallMinute(call, caller, listener) {
  const rate = call.ratePerMin;
  if ((caller.coins || 0) < rate) {
    return false;
  }
  caller.coins -= rate;
  listener.earnedCoins = (listener.earnedCoins || 0) + rate;
  call.coinsCharged = (call.coinsCharged || 0) + rate;

  const callLabel = call.type === 'video' ? 'Video Call' : 'Audio Call';
  db.transactions.push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    userId: caller.id,
    type: 'call_spend',
    amount: -rate,
    label: `${callLabel} with ${listener.name} (1 min)`,
    partnerId: listener.id,
    callId: call.id,
    createdAt: Date.now()
  });
  db.transactions.push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    userId: listener.id,
    type: 'call_earn',
    amount: rate,
    label: `${callLabel} from ${caller.name} (1 min)`,
    partnerId: caller.id,
    callId: call.id,
    createdAt: Date.now()
  });
  return true;
}

function activateCall(call) {
  const caller = db.users.find((u) => u.id === call.callerId);
  const listener = db.users.find((u) => u.id === call.listenerId);
  if (!caller || !listener) return null;

  if (!chargeCallMinute(call, caller, listener)) {
    endCallRecord(call, 'insufficient_coins');
    return null;
  }

  call.status = 'active';
  call.connectedAt = Date.now();
  if (!listener.isBot) {
    listener.status = 'busy';
  }
  saveStore(db);

  emitEvent(caller.id, 'call_accepted', {
    call,
    coins: caller.coins,
    listener: sanitizeUser(listener)
  });
  emitEvent(listener.id, 'call_accepted', {
    call,
    earnedCoins: listener.earnedCoins,
    caller: sanitizeUser(caller)
  });

  // Deduct next minute every 60 seconds automatically
  clearCallTimer(call.id);
  const timer = setInterval(() => {
    const liveCall = db.calls.find((c) => c.id === call.id);
    if (!liveCall || liveCall.status !== 'active') {
      clearCallTimer(call.id);
      return;
    }
    const cUser = db.users.find((u) => u.id === liveCall.callerId);
    const lUser = db.users.find((u) => u.id === liveCall.listenerId);
    if (!cUser || !lUser || !chargeCallMinute(liveCall, cUser, lUser)) {
      endCallRecord(liveCall, 'insufficient_coins');
      return;
    }
    saveStore(db);
    emitEvent(cUser.id, 'wallet_update', {
      coins: cUser.coins,
      callId: liveCall.id,
      coinsCharged: liveCall.coinsCharged
    });
    emitEvent(lUser.id, 'wallet_update', {
      earnedCoins: lUser.earnedCoins,
      callId: liveCall.id
    });
  }, 60000);
  callTimers.set(call.id, timer);
  return call;
}

function serveStatic(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath === '/privacy' ? '/privacy.html' : reqPath;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;

  if (method === 'GET' && pathname.startsWith('/api/avatar/')) {
    const parts = pathname.replace('/api/avatar/', '').split('/');
    const seed = decodeURIComponent(parts[0] || 'frnd');
    const slide = Number(parts[1] || 0);
    const label = urlObj.searchParams.get('label') || '';
    const svg = generateAvatarSvg(seed, slide, label);
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400'
    });
    res.end(svg);
    return;
  }

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, app: 'FrndConnect', users: db.users.length });
  }

  if (method === 'GET' && pathname === '/api/app-config') {
    return sendJson(res, 200, {
      appConfig: db.appConfig || {},
      pricingConfig: db.pricingConfig || {},
      promos: (db.promos || []).filter((p) => p.active),
      coinPacks: db.coinPacks || COIN_PACKS
    });
  }

  if (method === 'GET' && pathname === '/api/config') {
    return sendJson(res, 200, {
      ok: true,
      settings: db.pricingConfig || {},
      appConfig: db.appConfig || {},
      promos: (db.promos || []).filter((p) => p.active),
      coinPacks: db.coinPacks || COIN_PACKS
    });
  }

  // Auth: Demo Login (Male User, Female Listener, or Admin)
  if (method === 'POST' && pathname === '/api/auth/demo') {
    const body = await readJsonBody(req);
    const targetId = body.role === 'admin'
      ? 'user_admin'
      : body.role === 'listener'
        ? 'listener_divya'
        : 'user_karthik';
    const user = db.users.find((u) => u.id === targetId);
    if (!user) return sendJson(res, 404, { error: 'Demo account unavailable' });
    const { cookie, token } = createSessionCookie(user.id);
    return sendJson(res, 200, { user: sanitizeUser(user, true), token }, { 'Set-Cookie': cookie });
  }

  // Auth: Register
  if (method === 'POST' && pathname === '/api/auth/register') {
    if (db.appConfig && db.appConfig.registrationOpen === false) {
      return sendJson(res, 403, { error: 'New signups are temporarily paused by Admin' });
    }
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const name = String(body.name || '').trim();
    const age = Number(body.age || 23);
    const role = body.role === 'listener' ? 'listener' : 'user';
    const gender = role === 'listener' ? 'female' : 'male';
    const city = String(body.city || 'Chennai').trim();

    if (!email || !email.includes('@')) return sendJson(res, 400, { error: 'Valid email is required' });
    if (password.length < 6) return sendJson(res, 400, { error: 'Password must be at least 6 characters' });
    if (!name) return sendJson(res, 400, { error: 'Name is required' });
    if (age < 18 || age > 99) return sendJson(res, 400, { error: 'Age must be between 18 and 99' });
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return sendJson(res, 409, { error: 'Email already registered' });
    }

    const id = `${role}_${crypto.randomUUID().slice(0, 8)}`;
    const femalePool = [
      '/avatars/divya.jpg',
      '/avatars/priya.jpg',
      '/avatars/aishwarya.jpg',
      '/avatars/nandini.jpg',
      '/avatars/maya.jpg'
    ];
    const defaultAvatar = role === 'listener'
      ? femalePool[name.length % femalePool.length]
      : '/avatars/karthik.jpg';

    const newUser = {
      id,
      email,
      passwordHash: hashPassword(password),
      name,
      age,
      role,
      gender,
      city,
      bio: role === 'listener'
        ? 'Friendly listener ready for warm audio and video conversations!'
        : 'New here! Looking to connect with friendly listeners.',
      languages: Array.isArray(body.languages) && body.languages.length ? body.languages : ['Tamil', 'English'],
      topics: Array.isArray(body.topics) && body.topics.length ? body.topics : ['Friendship', 'Casual Chat'],
      avatar: defaultAvatar,
      verified: true,
      isBot: false,
      coins: role === 'user' ? 100 : 0,
      earnedCoins: 0,
      favorites: [],
      createdAt: Date.now()
    };

    if (role === 'listener') {
      const pcfg = db.pricingConfig || {};
      newUser.status = 'online';
      newUser.audioEnabled = true;
      newUser.videoEnabled = true;
      newUser.audioRate = Math.max(1, Number(pcfg.fixedAudioRate || 4));
      newUser.videoRate = Math.max(1, Number(pcfg.fixedVideoRate || 8));
      newUser.rating = 5.0;
      newUser.ratingCount = 0;
      newUser.totalCalls = 0;
    } else {
      db.transactions.push({
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        userId: id,
        type: 'recharge',
        amount: 100,
        priceInr: 0,
        label: 'Welcome Bonus (100 Free Coins)',
        createdAt: Date.now()
      });
    }

    db.users.push(newUser);
    saveStore(db);

    const { cookie, token } = createSessionCookie(newUser.id);
    return sendJson(res, 201, { user: sanitizeUser(newUser, true), token }, { 'Set-Cookie': cookie });
  }

  // Auth: Login
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return sendJson(res, 401, { error: 'Invalid email or password' });
    }
    if (user.suspended) {
      return sendJson(res, 403, { error: 'Your account has been suspended by Admin.' });
    }
    const { cookie, token } = createSessionCookie(user.id);
    return sendJson(res, 200, { user: sanitizeUser(user, true), token }, { 'Set-Cookie': cookie });
  }

  // Auth: Logout
  if (method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookies(req);
    if (cookies.frnd_session) sessions.delete(cookies.frnd_session);
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': 'frnd_session=; HttpOnly; Path=/; Max-Age=0' }
    );
  }

  const me = getAuthUser(req);
  if (!me) {
    return sendJson(res, 401, { error: 'Authentication required' });
  }
  if (me.suspended) {
    return sendJson(res, 403, { error: 'Account suspended by Admin' });
  }

  // Real-time SSE Stream
  if (method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ userId: me.id })}\n\n`);
    if (!sseClients.has(me.id)) sseClients.set(me.id, new Set());
    sseClients.get(me.id).add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(heartbeat);
      const set = sseClients.get(me.id);
      if (set) set.delete(res);
    });
    return;
  }

  // Current Profile
  if (method === 'GET' && pathname === '/api/me') {
    return sendJson(res, 200, { user: sanitizeUser(me, true) });
  }

  if (method === 'PUT' && pathname === '/api/me') {
    const body = await readJsonBody(req);
    if (body.name !== undefined) me.name = String(body.name).trim().slice(0, 40) || me.name;
    if (body.age !== undefined) {
      const age = Number(body.age);
      if (age >= 18 && age <= 99) me.age = age;
    }
    if (body.city !== undefined) me.city = String(body.city).trim().slice(0, 60);
    if (body.bio !== undefined) me.bio = String(body.bio).trim().slice(0, 400);
    if (Array.isArray(body.languages)) {
      me.languages = body.languages.map((s) => String(s).trim()).filter(Boolean).slice(0, 6);
    }
    if (Array.isArray(body.topics)) {
      me.topics = body.topics.map((s) => String(s).trim()).filter(Boolean).slice(0, 8);
    }
    if (me.role === 'listener') {
      const pcfg = db.pricingConfig || {};
      if (['online', 'busy', 'offline'].includes(body.status)) me.status = body.status;
      if (body.audioEnabled !== undefined) me.audioEnabled = Boolean(body.audioEnabled);
      if (body.videoEnabled !== undefined) me.videoEnabled = Boolean(body.videoEnabled);
      me.audioRate = Math.max(1, Number(pcfg.fixedAudioRate || 4));
      me.videoRate = Math.max(1, Number(pcfg.fixedVideoRate || 8));
    }
    saveStore(db);
    return sendJson(res, 200, { user: sanitizeUser(me, true) });
  }

  if (method === 'POST' && pathname === '/api/me/avatar') {
    const body = await readJsonBody(req, 3 * 1024 * 1024);
    const dataUrl = String(body.dataUrl || '');
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return sendJson(res, 400, { error: 'Use PNG, JPEG, or WebP under 2 MB.' });
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 2 * 1024 * 1024) return sendJson(res, 400, { error: 'Image must be smaller than 2 MB' });
    const filename = `${me.id}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
    me.avatar = `/uploads/${filename}`;
    saveStore(db);
    return sendJson(res, 201, { avatar: me.avatar });
  }

  // Listeners Directory
  if (method === 'GET' && pathname === '/api/listeners') {
    const lang = (urlObj.searchParams.get('language') || '').trim().toLowerCase();
    const topic = (urlObj.searchParams.get('topic') || '').trim().toLowerCase();
    const status = (urlObj.searchParams.get('status') || '').trim().toLowerCase();
    const callType = (urlObj.searchParams.get('callType') || '').trim().toLowerCase();
    const search = (urlObj.searchParams.get('search') || '').trim().toLowerCase();
    const favOnly = urlObj.searchParams.get('favorites') === '1';
    const favSet = new Set(me.favorites || []);

    const statusRank = { online: 0, busy: 1, offline: 2 };
    const listeners = db.users
      .filter((u) => u.role === 'listener' && !u.suspended && u.id !== me.id && !isBlockedBetween(me.id, u.id))
      .filter((u) => !status || u.status === status)
      .filter((u) => !lang || (u.languages || []).some((l) => l.toLowerCase() === lang))
      .filter((u) => !topic || (u.topics || []).some((t) => t.toLowerCase().includes(topic)))
      .filter((u) => {
        if (callType === 'audio') return u.audioEnabled !== false;
        if (callType === 'video') return u.videoEnabled !== false;
        return true;
      })
      .filter((u) => {
        if (!search) return true;
        return (
          u.name.toLowerCase().includes(search) ||
          (u.bio || '').toLowerCase().includes(search) ||
          (u.city || '').toLowerCase().includes(search) ||
          (u.topics || []).some((t) => t.toLowerCase().includes(search))
        );
      })
      .filter((u) => !favOnly || favSet.has(u.id))
      .map((u) => ({
        ...sanitizeUser(u),
        audioRate: Math.max(1, Number(db.pricingConfig?.fixedAudioRate ?? u.audioRate ?? 4)),
        videoRate: Math.max(1, Number(db.pricingConfig?.fixedVideoRate ?? u.videoRate ?? 8)),
        isFavorite: favSet.has(u.id)
      }))
      .sort((a, b) => {
        const diff = (statusRank[a.status] ?? 2) - (statusRank[b.status] ?? 2);
        return diff !== 0 ? diff : (b.rating || 0) - (a.rating || 0);
      });

    return sendJson(res, 200, { listeners });
  }

  const favMatch = pathname.match(/^\/api\/listeners\/([^/]+)\/favorite$/);
  if (favMatch && method === 'POST') {
    const lid = favMatch[1];
    const target = db.users.find((u) => u.id === lid && u.role === 'listener');
    if (!target) return sendJson(res, 404, { error: 'Listener not found' });
    const favs = new Set(me.favorites || []);
    let isFavorite = false;
    if (favs.has(lid)) {
      favs.delete(lid);
    } else {
      favs.add(lid);
      isFavorite = true;
    }
    me.favorites = Array.from(favs);
    saveStore(db);
    return sendJson(res, 200, { isFavorite, favorites: me.favorites });
  }

  // Wallet & Coin Recharge
  if (method === 'GET' && pathname === '/api/wallet') {
    const txs = db.transactions
      .filter((t) => t.userId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 40);
    return sendJson(res, 200, {
      coins: me.coins || 0,
      earnedCoins: me.earnedCoins || 0,
      packs: db.coinPacks || COIN_PACKS,
      promos: (db.promos || []).filter((p) => p.active),
      pricingConfig: db.pricingConfig || {},
      transactions: txs
    });
  }

  if (method === 'POST' && pathname === '/api/wallet/recharge') {
    const body = await readJsonBody(req);
    const packsList = db.coinPacks || COIN_PACKS;
    const pack = packsList.find((p) => p.id === body.packId);
    if (!pack) return sendJson(res, 400, { error: 'Invalid coin pack selected' });

    const bonusNum = pack.bonus ? Number(String(pack.bonus).replace(/\D/g, '')) : 0;
    let promoBonus = 0;
    let promoUsed = '';
    const rawCode = String(body.promoCode || '').trim().toUpperCase();
    if (rawCode) {
      const promo = (db.promos || []).find((p) => p.active && p.code.toUpperCase() === rawCode);
      if (!promo) return sendJson(res, 400, { error: 'Invalid or inactive promo code' });
      if (Number(pack.priceInr) < Number(promo.minPriceInr || 0)) {
        return sendJson(res, 400, { error: `Promo ${promo.code} requires minimum ₹${promo.minPriceInr} pack` });
      }
      promoBonus = Number(promo.bonusCoins || 0);
      promoUsed = promo.code;
    }

    const totalAdded = Number(pack.coins) + bonusNum + promoBonus;
    me.coins = (me.coins || 0) + totalAdded;

    const tx = {
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      userId: me.id,
      type: 'recharge',
      amount: totalAdded,
      priceInr: Number(pack.priceInr),
      label: `Recharged ${pack.coins} Coins${bonusNum ? ` (+${bonusNum} Bonus)` : ''}${promoBonus ? ` (+${promoBonus} ${promoUsed})` : ''} · ₹${pack.priceInr}`,
      createdAt: Date.now()
    };
    db.transactions.push(tx);
    saveStore(db);
    return sendJson(res, 200, { coins: me.coins, transaction: tx, promoBonus });
  }

  if (method === 'POST' && pathname === '/api/wallet/payout') {
    if (me.role !== 'listener') return sendJson(res, 403, { error: 'Only listeners can request payouts' });
    const body = await readJsonBody(req);
    const cfg = db.pricingConfig || {};
    const minPayout = Math.max(50, Number(cfg.minPayoutCoins || 100));
    const commPct = Math.min(50, Math.max(0, Number(cfg.platformCommissionPct ?? 20)));
    const coinVal = Math.max(0.5, Number(cfg.coinValueInr || 1));
    const amount = Number(body.coins || me.earnedCoins || 0);
    if (amount < minPayout || amount > (me.earnedCoins || 0)) {
      return sendJson(res, 400, { error: `Minimum payout is ${minPayout} earned coins and cannot exceed balance` });
    }
    me.earnedCoins -= amount;
    const inrAmount = Math.round(amount * coinVal * ((100 - commPct) / 100));
    const tx = {
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      userId: me.id,
      type: 'payout',
      payoutStatus: 'pending',
      amount: -amount,
      payoutInr: inrAmount,
      label: `Payout Requested (${amount} Coins → ₹${inrAmount})`,
      createdAt: Date.now()
    };
    db.transactions.push(tx);
    saveStore(db);
    return sendJson(res, 200, { earnedCoins: me.earnedCoins, transaction: tx });
  }

  // Calls: Start Audio / Video Call
  if (method === 'POST' && pathname === '/api/calls/start') {
    const body = await readJsonBody(req);
    const listenerId = String(body.listenerId || '');
    const type = body.type === 'video' ? 'video' : 'audio';

    const listener = db.users.find((u) => u.id === listenerId && u.role === 'listener');
    if (!listener) return sendJson(res, 404, { error: 'Listener not found' });
    if (listener.id === me.id) return sendJson(res, 400, { error: 'Cannot call yourself' });
    if (isBlockedBetween(me.id, listener.id)) return sendJson(res, 403, { error: 'User unavailable' });
    if (listener.status !== 'online') {
      return sendJson(res, 409, { error: `${listener.name} is currently ${listener.status}` });
    }
    if (type === 'video' && listener.videoEnabled === false) {
      return sendJson(res, 400, { error: `${listener.name} accepts audio calls only right now` });
    }

    const rate = type === 'video'
      ? Math.max(1, Number(db.pricingConfig?.fixedVideoRate ?? listener.videoRate ?? 8))
      : Math.max(1, Number(db.pricingConfig?.fixedAudioRate ?? listener.audioRate ?? 4));
    if ((me.coins || 0) < rate) {
      return sendJson(res, 402, {
        error: `Insufficient coins! You need at least ${rate} coins/min for a ${type} call.`,
        requiredCoins: rate,
        currentCoins: me.coins || 0
      });
    }

    const call = {
      id: `call_${crypto.randomUUID().slice(0, 8)}`,
      callerId: me.id,
      listenerId: listener.id,
      type,
      status: 'ringing',
      ratePerMin: rate,
      startedAt: Date.now(),
      connectedAt: null,
      endedAt: null,
      durationSec: 0,
      coinsCharged: 0,
      ratingGiven: null
    };
    db.calls.push(call);
    saveStore(db);

    if (listener.isBot) {
      // Simulate realistic 1.2s ring before bot listener picks up
      setTimeout(() => {
        const live = db.calls.find((c) => c.id === call.id);
        if (live && live.status === 'ringing') {
          activateCall(live);
        }
      }, 1200);
    } else {
      emitEvent(listener.id, 'incoming_call', {
        call,
        caller: sanitizeUser(me)
      });
    }

    return sendJson(res, 201, { call, listener: sanitizeUser(listener) });
  }

  // Calls: History
  if (method === 'GET' && pathname === '/api/calls/history') {
    const history = db.calls
      .filter((c) => c.callerId === me.id || c.listenerId === me.id)
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 40)
      .map((c) => {
        const partnerId = c.callerId === me.id ? c.listenerId : c.callerId;
        const partner = db.users.find((u) => u.id === partnerId);
        return {
          ...c,
          direction: c.callerId === me.id ? 'outgoing' : 'incoming',
          partner: partner ? sanitizeUser(partner) : null
        };
      });
    return sendJson(res, 200, { calls: history });
  }

  // Call Sub-actions: accept, decline, end, tip, signal, rate
  const callActionMatch = pathname.match(/^\/api\/calls\/([^/]+)\/(accept|decline|end|tip|signal|rate)$/);
  if (callActionMatch && method === 'POST') {
    const callId = callActionMatch[1];
    const action = callActionMatch[2];
    const call = db.calls.find((c) => c.id === callId);
    if (!call || (call.callerId !== me.id && call.listenerId !== me.id)) {
      return sendJson(res, 404, { error: 'Call not found' });
    }

    if (action === 'accept') {
      if (call.listenerId !== me.id) return sendJson(res, 403, { error: 'Only listener can accept' });
      if (call.status !== 'ringing') return sendJson(res, 400, { error: 'Call is no longer ringing' });
      const active = activateCall(call);
      if (!active) return sendJson(res, 402, { error: 'Caller has insufficient coins' });
      return sendJson(res, 200, { call: active });
    }

    if (action === 'decline') {
      if (call.status !== 'ringing') return sendJson(res, 400, { error: 'Call cannot be declined now' });
      const ended = endCallRecord(call, 'declined');
      return sendJson(res, 200, { call: ended });
    }

    if (action === 'end') {
      const ended = endCallRecord(call, 'ended');
      return sendJson(res, 200, { call: ended, coins: me.coins, earnedCoins: me.earnedCoins });
    }

    if (action === 'tip') {
      const body = await readJsonBody(req);
      const gift = GIFT_ITEMS[body.giftId];
      if (!gift) return sendJson(res, 400, { error: 'Invalid gift' });
      const caller = db.users.find((u) => u.id === call.callerId);
      const listener = db.users.find((u) => u.id === call.listenerId);
      if (!caller || !listener || (caller.id !== me.id && listener.id !== me.id)) {
        return sendJson(res, 403, { error: 'Not a participant in this call' });
      }
      if (listener.id === me.id) {
        emitEvent(caller.id, 'call_gift', { callId: call.id, gift, fromName: listener.name, listenerGift: true });
        emitEvent(listener.id, 'call_gift', { callId: call.id, gift, earnedCoins: listener.earnedCoins, fromName: listener.name, listenerGift: true });
        return sendJson(res, 200, { ok: true, earnedCoins: listener.earnedCoins, gift, listenerGift: true });
      }
      if ((caller.coins || 0) < gift.coins) {
        return sendJson(res, 402, { error: `Need ${gift.coins} coins to send ${gift.name}` });
      }
      caller.coins -= gift.coins;
      listener.earnedCoins = (listener.earnedCoins || 0) + gift.coins;
      call.coinsCharged = (call.coinsCharged || 0) + gift.coins;
      db.transactions.push({
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        userId: caller.id,
        type: 'gift_tip',
        amount: -gift.coins,
        label: `Sent ${gift.emoji} ${gift.name} to ${listener.name}`,
        partnerId: listener.id,
        callId: call.id,
        createdAt: Date.now()
      });
      db.transactions.push({
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        userId: listener.id,
        type: 'gift_earn',
        amount: gift.coins,
        label: `Received ${gift.emoji} ${gift.name} from ${caller.name}`,
        partnerId: caller.id,
        callId: call.id,
        createdAt: Date.now()
      });
      saveStore(db);
      emitEvent(caller.id, 'call_gift', { callId: call.id, gift, coins: caller.coins, fromName: caller.name });
      emitEvent(listener.id, 'call_gift', { callId: call.id, gift, earnedCoins: listener.earnedCoins, fromName: caller.name });
      return sendJson(res, 200, { coins: caller.coins, gift });
    }

    if (action === 'signal') {
      const body = await readJsonBody(req);
      const targetId = call.callerId === me.id ? call.listenerId : call.callerId;
      emitEvent(targetId, 'webrtc_signal', {
        callId: call.id,
        fromId: me.id,
        signalType: body.signalType,
        payload: body.payload
      });
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'rate') {
      const body = await readJsonBody(req);
      const stars = Math.max(1, Math.min(5, Number(body.rating || 5)));
      call.ratingGiven = stars;
      const listener = db.users.find((u) => u.id === call.listenerId);
      if (listener) {
        const count = listener.ratingCount || 0;
        const avg = listener.rating || 5;
        listener.ratingCount = count + 1;
        listener.rating = Number(((avg * count + stars) / (count + 1)).toFixed(2));
      }
      saveStore(db);
      return sendJson(res, 200, { ok: true, rating: listener?.rating });
    }
  }

  // Chats List
  if (method === 'GET' && pathname === '/api/chats') {
    const partnerIds = new Set();
    for (const m of db.messages) {
      if (m.senderId === me.id) partnerIds.add(m.receiverId);
      if (m.receiverId === me.id) partnerIds.add(m.senderId);
    }

    const threads = Array.from(partnerIds)
      .filter((pid) => !isBlockedBetween(me.id, pid))
      .map((pid) => {
        const partner = db.users.find((u) => u.id === pid);
        if (!partner) return null;
        const tk = threadKeyFor(me.id, pid);
        const msgs = db.messages
          .filter((m) => m.threadKey === tk)
          .sort((a, b) => a.createdAt - b.createdAt);
        const lastMessage = msgs[msgs.length - 1] || null;
        const unreadCount = msgs.filter(
          (m) => m.senderId === pid && !(m.readBy || []).includes(me.id)
        ).length;
        return {
          partner: sanitizeUser(partner),
          lastMessage,
          unreadCount
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b.lastMessage?.createdAt || 0) - (a.lastMessage?.createdAt || 0));

    return sendJson(res, 200, { chats: threads });
  }

  // Chat Messages with a Partner
  const chatMsgMatch = pathname.match(/^\/api\/chats\/([^/]+)\/messages$/);
  if (chatMsgMatch) {
    const partnerId = chatMsgMatch[1];
    const partner = db.users.find((u) => u.id === partnerId);
    if (!partner) return sendJson(res, 404, { error: 'User not found' });
    if (isBlockedBetween(me.id, partnerId)) return sendJson(res, 403, { error: 'User blocked' });

    const tk = threadKeyFor(me.id, partnerId);

    if (method === 'GET') {
      let dirty = false;
      const messages = db.messages
        .filter((m) => m.threadKey === tk)
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((m) => {
          if (m.senderId !== me.id && !(m.readBy || []).includes(me.id)) {
            m.readBy = [...(m.readBy || []), me.id];
            dirty = true;
          }
          return m;
        });
      if (dirty) saveStore(db);
      return sendJson(res, 200, { messages, partner: sanitizeUser(partner) });
    }

    if (method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text || '').trim().slice(0, 1000);
      if (!text) return sendJson(res, 400, { error: 'Message cannot be empty' });

      const message = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`,
        threadKey: tk,
        senderId: me.id,
        receiverId: partnerId,
        text,
        createdAt: Date.now(),
        readBy: [me.id]
      };
      db.messages.push(message);
      saveStore(db);
      emitEvent(partnerId, 'chat_message', { partnerId: me.id, message });

      if (partner.isBot) {
        emitEvent(me.id, 'typing', { partnerId: partner.id, typing: true });
        setTimeout(() => {
          const replyText = generateListenerReply(partner, text, me);
          const reply = {
            id: `msg_${crypto.randomUUID().slice(0, 8)}`,
            threadKey: tk,
            senderId: partner.id,
            receiverId: me.id,
            text: replyText,
            createdAt: Date.now(),
            readBy: [partner.id]
          };
          db.messages.push(reply);
          saveStore(db);
          emitEvent(me.id, 'typing', { partnerId: partner.id, typing: false });
          emitEvent(me.id, 'chat_message', { partnerId: partner.id, message: reply });
        }, 850 + Math.floor(Math.random() * 700));
      }

      return sendJson(res, 201, { message });
    }
  }

  // Live Streams (Go Live & Watch Live)
  if (method === 'GET' && pathname === '/api/live') {
    const streams = (db.liveStreams || [])
      .filter((s) => s.status === 'live' && !isBlockedBetween(me.id, s.hostId))
      .map(buildLiveSummary)
      .filter(Boolean)
      .sort((a, b) => b.startedAt - a.startedAt);
    return sendJson(res, 200, { streams });
  }

  if (method === 'POST' && pathname === '/api/live/start') {
    if (me.role !== 'listener') {
      return sendJson(res, 403, { error: 'Only listeners can go live' });
    }
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim().slice(0, 90) || `${me.name}'s Live Room`;
    const topic = String(body.topic || (me.topics && me.topics[0]) || 'Friendship').slice(0, 40);
    const mode = body.mode === 'audio' ? 'audio' : 'video';

    // End any previous active stream by this host
    for (const s of db.liveStreams || []) {
      if (s.hostId === me.id && s.status === 'live') {
        s.status = 'ended';
        s.endedAt = Date.now();
        emitBroadcast('live_ended', { streamId: s.id });
      }
    }

    const stream = {
      id: `live_${crypto.randomUUID().slice(0, 8)}`,
      hostId: me.id,
      title,
      topic,
      mode,
      status: 'live',
      viewers: [],
      baseViewerOffset: 0,
      totalGifts: 0,
      comments: [
        {
          id: `lc_${crypto.randomUUID().slice(0, 8)}`,
          userId: me.id,
          name: me.name,
          role: 'listener',
          text: `Hey everyone! I just went live — say hi in the chat 😊`,
          createdAt: Date.now()
        }
      ],
      startedAt: Date.now()
    };
    if (!Array.isArray(db.liveStreams)) db.liveStreams = [];
    db.liveStreams.push(stream);
    me.status = 'online';
    saveStore(db);

    const summary = buildLiveSummary(stream);
    emitBroadcast('live_started', { stream: summary });
    return sendJson(res, 201, { stream: summary });
  }

  const liveActionMatch = pathname.match(/^\/api\/live\/([^/]+)\/(end|join|leave|comment|gift|signal)$/);
  if (liveActionMatch && method === 'POST') {
    const streamId = liveActionMatch[1];
    const action = liveActionMatch[2];
    const stream = (db.liveStreams || []).find((s) => s.id === streamId);
    if (!stream) return sendJson(res, 404, { error: 'Live stream not found' });

    if (action === 'end') {
      if (stream.hostId !== me.id) return sendJson(res, 403, { error: 'Only host can end stream' });
      stream.status = 'ended';
      stream.endedAt = Date.now();
      saveStore(db);
      emitBroadcast('live_ended', { streamId: stream.id });
      return sendJson(res, 200, { ok: true, totalGifts: stream.totalGifts || 0 });
    }

    if (stream.status !== 'live') {
      return sendJson(res, 410, { error: 'This live stream has ended' });
    }

    if (action === 'join') {
      if (stream.hostId !== me.id && !stream.viewers.includes(me.id)) {
        stream.viewers.push(me.id);
        saveStore(db);
      }
      const summary = buildLiveSummary(stream);
      emitBroadcast('live_viewer_count', { streamId: stream.id, viewerCount: summary.viewerCount });
      if (stream.hostId !== me.id) {
        emitEvent(stream.hostId, 'live_viewer_joined', { streamId: stream.id, viewerId: me.id, viewerName: me.name });
      }
      return sendJson(res, 200, { stream: summary });
    }

    if (action === 'leave') {
      stream.viewers = (stream.viewers || []).filter((id) => id !== me.id);
      saveStore(db);
      const summary = buildLiveSummary(stream);
      emitBroadcast('live_viewer_count', { streamId: stream.id, viewerCount: summary.viewerCount });
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'comment') {
      const body = await readJsonBody(req);
      const text = String(body.text || '').trim().slice(0, 300);
      if (!text) return sendJson(res, 400, { error: 'Comment cannot be empty' });
      const comment = {
        id: `lc_${crypto.randomUUID().slice(0, 8)}`,
        userId: me.id,
        name: me.name,
        role: me.role,
        text,
        createdAt: Date.now()
      };
      stream.comments.push(comment);
      if (stream.comments.length > 80) stream.comments = stream.comments.slice(-80);
      saveStore(db);
      emitBroadcast('live_comment', { streamId: stream.id, comment });

      const host = db.users.find((u) => u.id === stream.hostId);
      if (host && host.isBot && me.id !== host.id) {
        setTimeout(() => {
          if (stream.status !== 'live') return;
          const reply = {
            id: `lc_${crypto.randomUUID().slice(0, 8)}`,
            userId: host.id,
            name: host.name,
            role: 'listener',
            text: `Thanks for joining, ${me.name}! 😊 Glad you're here on the live stream!`,
            createdAt: Date.now()
          };
          stream.comments.push(reply);
          saveStore(db);
          emitBroadcast('live_comment', { streamId: stream.id, comment: reply });
        }, 1000);
      }
      return sendJson(res, 201, { comment });
    }

    if (action === 'gift') {
      const body = await readJsonBody(req);
      const gift = GIFT_ITEMS[body.giftId];
      if (!gift) return sendJson(res, 400, { error: 'Invalid gift' });
      const host = db.users.find((u) => u.id === stream.hostId);
      if (!host) return sendJson(res, 404, { error: 'Host not found' });
      if (me.id === host.id) {
        const comment = {
          id: `lc_${crypto.randomUUID().slice(0, 8)}`,
          userId: me.id,
          name: me.name,
          role: 'gift',
          text: `dropped a host gift ${gift.emoji} ${gift.name}!`,
          createdAt: Date.now()
        };
        stream.comments.push(comment);
        saveStore(db);
        emitBroadcast('live_gift', {
          streamId: stream.id,
          fromName: me.name,
          gift,
          totalGifts: stream.totalGifts || 0,
          comment,
          hostGift: true
        });
        return sendJson(res, 200, { ok: true, coins: me.coins, gift, totalGifts: stream.totalGifts || 0, hostGift: true });
      }
      if ((me.coins || 0) < gift.coins) {
        return sendJson(res, 402, { error: `Need ${gift.coins} coins to send ${gift.name}` });
      }
      me.coins -= gift.coins;
      host.earnedCoins = (host.earnedCoins || 0) + gift.coins;
      stream.totalGifts = (stream.totalGifts || 0) + gift.coins;

      const comment = {
        id: `lc_${crypto.randomUUID().slice(0, 8)}`,
        userId: me.id,
        name: me.name,
        role: 'gift',
        text: `sent ${gift.emoji} ${gift.name} (${gift.coins} 🪙)!`,
        createdAt: Date.now()
      };
      stream.comments.push(comment);

      db.transactions.push({
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        userId: me.id,
        type: 'gift_tip',
        amount: -gift.coins,
        label: `Live Gift ${gift.emoji} ${gift.name} to ${host.name}`,
        partnerId: host.id,
        createdAt: Date.now()
      });
      db.transactions.push({
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        userId: host.id,
        type: 'gift_earn',
        amount: gift.coins,
        label: `Live Gift ${gift.emoji} ${gift.name} from ${me.name}`,
        partnerId: me.id,
        createdAt: Date.now()
      });
      saveStore(db);

      emitBroadcast('live_gift', {
        streamId: stream.id,
        fromName: me.name,
        gift,
        totalGifts: stream.totalGifts,
        comment
      });
      emitEvent(host.id, 'wallet_update', { earnedCoins: host.earnedCoins });
      return sendJson(res, 200, { coins: me.coins, gift, totalGifts: stream.totalGifts });
    }

    if (action === 'signal') {
      const body = await readJsonBody(req);
      const targetId = String(body.targetUserId || '');
      if (!targetId) return sendJson(res, 400, { error: 'targetUserId required' });
      emitEvent(targetId, 'live_webrtc_signal', {
        streamId: stream.id,
        fromId: me.id,
        signalType: body.signalType,
        payload: body.payload
      });
      return sendJson(res, 200, { ok: true });
    }
  }

  // Admin Panel Endpoints
  if (pathname.startsWith('/api/admin/')) {
    if (me.role !== 'admin') {
      return sendJson(res, 403, { error: 'Admin access required' });
    }

    if (method === 'GET' && pathname === '/api/admin/overview') {
      const usersList = db.users.filter((u) => u.role !== 'admin');
      const maleUsers = usersList.filter((u) => u.role === 'user');
      const listeners = usersList.filter((u) => u.role === 'listener');
      const onlineListeners = listeners.filter((u) => u.status === 'online' && !u.suspended);
      const activeCalls = db.calls.filter((c) => c.status === 'active' || c.status === 'ringing');
      const liveNow = (db.liveStreams || []).filter((s) => s.status === 'live').map(buildLiveSummary).filter(Boolean);
      const totalRevenueInr = db.transactions
        .filter((t) => t.type === 'recharge' && t.priceInr)
        .reduce((sum, t) => sum + Number(t.priceInr || 0), 0);
      const totalCallCoins = db.calls.reduce((sum, c) => sum + Number(c.coinsCharged || 0), 0);
      const openReports = (db.reports || []).filter((r) => r.status !== 'resolved');
      const payouts = db.transactions.filter((t) => t.type === 'payout');
      const openTickets = (db.supportTickets || []).filter((t) => t.status !== 'resolved');
      const commPct = Number(db.pricingConfig?.platformCommissionPct ?? 20);
      const platformShareInr = Math.round(totalRevenueInr * (commPct / 100));

      const userMap = new Map(db.users.map((u) => [u.id, u]));
      return sendJson(res, 200, {
        stats: {
          totalUsers: maleUsers.length,
          totalListeners: listeners.length,
          onlineListeners: onlineListeners.length,
          activeCalls: activeCalls.length,
          totalCalls: db.calls.length,
          liveNow: liveNow.length,
          totalRevenueInr,
          platformShareInr,
          totalCallCoins,
          openReports: openReports.length,
          openTickets: openTickets.length,
          pendingPayouts: payouts.filter((p) => p.payoutStatus !== 'paid' && p.payoutStatus !== 'rejected').length
        },
        users: usersList
          .map((u) => sanitizeUser(u, true))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
        calls: db.calls
          .slice()
          .sort((a, b) => b.startedAt - a.startedAt)
          .slice(0, 60)
          .map((c) => ({
            ...c,
            callerName: userMap.get(c.callerId)?.name || c.callerId,
            listenerName: userMap.get(c.listenerId)?.name || c.listenerId
          })),
        liveStreams: liveNow,
        appConfig: db.appConfig || {},
        pricingConfig: db.pricingConfig || {},
        coinPacks: db.coinPacks || COIN_PACKS,
        promos: db.promos || [],
        supportTickets: (db.supportTickets || [])
          .slice()
          .sort((a, b) => b.createdAt - a.createdAt),
        transactions: db.transactions
          .slice()
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 60)
          .map((t) => ({
            ...t,
            userName: userMap.get(t.userId)?.name || t.userId
          })),
        reports: (db.reports || [])
          .slice()
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((r) => ({
            ...r,
            status: r.status || 'open',
            reporterName: userMap.get(r.reporterId)?.name || r.reporterId,
            targetName: userMap.get(r.targetId)?.name || r.targetId
          }))
      });
    }

    if (method === 'POST' && pathname === '/api/admin/users') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || 'demo1234');
      const role = body.role === 'user' ? 'user' : 'listener';
      const age = Math.max(18, Math.min(99, Number(body.age || 24)));
      const city = String(body.city || 'Chennai').trim();
      if (!name || !email.includes('@')) return sendJson(res, 400, { error: 'Name and valid email required' });
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        return sendJson(res, 409, { error: 'Email already exists' });
      }
      const femalePool = ['/avatars/divya.jpg', '/avatars/priya.jpg', '/avatars/aishwarya.jpg', '/avatars/nandini.jpg', '/avatars/maya.jpg'];
      const id = `${role}_${crypto.randomUUID().slice(0, 8)}`;
      const created = {
        id,
        email,
        passwordHash: hashPassword(password),
        name,
        age,
        role,
        gender: role === 'listener' ? 'female' : 'male',
        city,
        bio: String(body.bio || (role === 'listener' ? 'Friendly listener ready for calls!' : 'FrndConnect member')),
        languages: Array.isArray(body.languages) && body.languages.length ? body.languages : ['Tamil', 'English'],
        topics: Array.isArray(body.topics) && body.topics.length ? body.topics : ['Friendship', 'Casual Chat'],
        avatar: role === 'listener' ? femalePool[name.length % femalePool.length] : '/avatars/karthik.jpg',
        verified: true,
        suspended: false,
        isBot: Boolean(body.isBot),
        coins: role === 'user' ? Number(body.coins ?? 200) : 0,
        earnedCoins: 0,
        favorites: [],
        createdAt: Date.now()
      };
      if (role === 'listener') {
        const pcfg = db.pricingConfig || {};
        created.status = 'online';
        created.audioEnabled = true;
        created.videoEnabled = true;
        created.audioRate = Math.max(1, Number(body.audioRate || pcfg.fixedAudioRate || 4));
        created.videoRate = Math.max(1, Number(body.videoRate || pcfg.fixedVideoRate || 8));
        created.rating = 5.0;
        created.ratingCount = 0;
        created.totalCalls = 0;
      }
      db.users.push(created);
      saveStore(db);
      return sendJson(res, 201, { user: sanitizeUser(created, true) });
    }

    const adminUserUpdate = pathname.match(/^\/api\/admin\/users\/([^/]+)\/update$/);
    if (adminUserUpdate && method === 'POST') {
      const uid = adminUserUpdate[1];
      const target = db.users.find((u) => u.id === uid);
      if (!target || target.role === 'admin') return sendJson(res, 404, { error: 'User not found' });
      const body = await readJsonBody(req);
      if (body.verified !== undefined) target.verified = Boolean(body.verified);
      if (body.suspended !== undefined) {
        target.suspended = Boolean(body.suspended);
        if (target.suspended) {
          for (const [tok, userId] of sessions.entries()) {
            if (userId === target.id) sessions.delete(tok);
          }
          if (target.role === 'listener') target.status = 'offline';
        }
      }
      if (body.addCoins !== undefined) {
        const delta = Number(body.addCoins);
        if (!Number.isNaN(delta) && delta !== 0) {
          target.coins = Math.max(0, (target.coins || 0) + delta);
          db.transactions.push({
            id: `tx_${crypto.randomUUID().slice(0, 8)}`,
            userId: target.id,
            type: 'recharge',
            amount: delta,
            priceInr: 0,
            label: `Admin Adjustment (${delta >= 0 ? '+' : ''}${delta} Coins)`,
            createdAt: Date.now()
          });
          emitEvent(target.id, 'wallet_update', { coins: target.coins });
        }
      }
      if (body.name !== undefined) {
        const cleanName = String(body.name).trim().slice(0, 40);
        if (cleanName) target.name = cleanName;
      }
      if (body.age !== undefined) target.age = Math.max(18, Math.min(99, Number(body.age)));
      if (body.city !== undefined) target.city = String(body.city).trim().slice(0, 40);
      if (body.bio !== undefined) target.bio = String(body.bio).trim().slice(0, 400);
      if (body.coins !== undefined && !Number.isNaN(Number(body.coins))) {
        const newCoins = Math.max(0, Math.round(Number(body.coins)));
        const diff = newCoins - (target.coins || 0);
        target.coins = newCoins;
        if (diff !== 0) {
          db.transactions.push({
            id: `tx_${crypto.randomUUID().slice(0, 8)}`,
            userId: target.id,
            type: 'recharge',
            amount: diff,
            priceInr: 0,
            label: `Admin Set Balance (${newCoins} Coins)`,
            createdAt: Date.now()
          });
          emitEvent(target.id, 'wallet_update', { coins: target.coins });
        }
      }
      if (body.audioRate !== undefined && target.role === 'listener') {
        target.audioRate = Math.max(1, Number(body.audioRate));
      }
      if (body.videoRate !== undefined && target.role === 'listener') {
        target.videoRate = Math.max(1, Number(body.videoRate));
      }
      if (['online', 'busy', 'offline'].includes(body.status) && target.role === 'listener') {
        target.status = body.status;
      }
      saveStore(db);
      return sendJson(res, 200, { user: sanitizeUser(target, true) });
    }

    const adminUserDelete = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (adminUserDelete && method === 'DELETE') {
      const uid = adminUserDelete[1];
      if (uid === me.id) return sendJson(res, 400, { error: 'Cannot delete yourself' });
      const idx = db.users.findIndex((u) => u.id === uid && u.role !== 'admin');
      if (idx === -1) return sendJson(res, 404, { error: 'User not found' });
      db.users.splice(idx, 1);
      for (const [tok, userId] of sessions.entries()) {
        if (userId === uid) sessions.delete(tok);
      }
      saveStore(db);
      return sendJson(res, 200, { ok: true });
    }

    const adminEndLive = pathname.match(/^\/api\/admin\/live\/([^/]+)\/end$/);
    if (adminEndLive && method === 'POST') {
      const stream = (db.liveStreams || []).find((s) => s.id === adminEndLive[1]);
      if (!stream) return sendJson(res, 404, { error: 'Stream not found' });
      stream.status = 'ended';
      stream.endedAt = Date.now();
      saveStore(db);
      emitBroadcast('live_ended', { streamId: stream.id });
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/admin/app-config') {
      const body = await readJsonBody(req);
      const cfg = db.appConfig || {};
      if (body.latestApkVersion !== undefined) cfg.latestApkVersion = String(body.latestApkVersion).trim().slice(0, 20) || '2.5';
      if (body.minSupportedVersion !== undefined) cfg.minSupportedVersion = String(body.minSupportedVersion).trim().slice(0, 20) || '2.0';
      if (body.forceUpdate !== undefined) cfg.forceUpdate = Boolean(body.forceUpdate);
      if (body.maintenanceMode !== undefined) cfg.maintenanceMode = Boolean(body.maintenanceMode);
      if (body.announcement !== undefined) cfg.announcement = String(body.announcement).trim().slice(0, 240);
      if (body.liveRoomsEnabled !== undefined) cfg.liveRoomsEnabled = Boolean(body.liveRoomsEnabled);
      if (body.registrationOpen !== undefined) cfg.registrationOpen = Boolean(body.registrationOpen);
      if (body.supportEmail !== undefined) cfg.supportEmail = String(body.supportEmail).trim().slice(0, 120) || 'support@frndconnect.app';
      db.appConfig = cfg;

      const pcfg = db.pricingConfig || {};
      if (body.entityName !== undefined) pcfg.entityName = String(body.entityName).trim().slice(0, 120) || pcfg.entityName;
      if (body.grievanceOfficer !== undefined) pcfg.grievanceOfficer = String(body.grievanceOfficer).trim().slice(0, 100) || pcfg.grievanceOfficer;
      if (body.grievancePhone !== undefined) pcfg.grievancePhone = String(body.grievancePhone).trim().slice(0, 40) || pcfg.grievancePhone;
      if (body.officeAddress !== undefined) pcfg.officeAddress = String(body.officeAddress).trim().slice(0, 200) || pcfg.officeAddress;
      if (body.supportEmail !== undefined) pcfg.grievanceEmail = cfg.supportEmail;
      db.pricingConfig = pcfg;

      saveStore(db);
      emitBroadcast('app_config', { appConfig: cfg, pricingConfig: pcfg });
      return sendJson(res, 200, { appConfig: cfg, pricingConfig: pcfg });
    }

    if (method === 'POST' && pathname === '/api/admin/pricing') {
      const body = await readJsonBody(req);
      const pcfg = db.pricingConfig || {};
      if (body.platformCommissionPct !== undefined) pcfg.platformCommissionPct = Math.min(50, Math.max(0, Number(body.platformCommissionPct)));
      if (body.fixedAudioRate !== undefined) pcfg.fixedAudioRate = Math.max(1, Number(body.fixedAudioRate));
      if (body.fixedVideoRate !== undefined) pcfg.fixedVideoRate = Math.max(1, Number(body.fixedVideoRate));
      if (body.minAudioRate !== undefined) pcfg.minAudioRate = Math.max(1, Number(body.minAudioRate));
      if (body.minVideoRate !== undefined) pcfg.minVideoRate = Math.max(1, Number(body.minVideoRate));
      if (body.minPayoutCoins !== undefined) pcfg.minPayoutCoins = Math.max(50, Number(body.minPayoutCoins));
      if (body.coinValueInr !== undefined) pcfg.coinValueInr = Math.max(0.5, Math.min(10, Number(body.coinValueInr)));
      pcfg.ratesMigrated = true;
      db.pricingConfig = pcfg;

      for (const u of db.users) {
        if (u.role === 'listener') {
          u.audioRate = Math.max(1, Number(pcfg.fixedAudioRate || 4));
          u.videoRate = Math.max(1, Number(pcfg.fixedVideoRate || 8));
        }
      }

      if (Array.isArray(body.coinPacks) && body.coinPacks.length) {
        db.coinPacks = body.coinPacks.map((p, idx) => ({
          id: String(p.id || `pack_${idx + 1}`),
          coins: Math.max(10, Number(p.coins || 100)),
          priceInr: Math.max(10, Number(p.priceInr || 49)),
          tag: String(p.tag || 'Pack').slice(0, 24),
          bonus: String(p.bonus || '').slice(0, 24)
        }));
      }
      saveStore(db);
      emitBroadcast('app_config', { appConfig: db.appConfig, pricingConfig: pcfg, coinPacks: db.coinPacks });
      return sendJson(res, 200, { pricingConfig: pcfg, coinPacks: db.coinPacks });
    }

    if (method === 'POST' && pathname === '/api/admin/promos') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const title = String(body.title || '').trim() || `${code} Bonus`;
      const bonusCoins = Math.max(5, Number(body.bonusCoins || 50));
      const minPriceInr = Math.max(0, Number(body.minPriceInr || 49));
      if (!code || code.length < 3) return sendJson(res, 400, { error: 'Promo code must be 3+ letters/digits' });
      if ((db.promos || []).some((p) => p.code.toUpperCase() === code)) {
        return sendJson(res, 409, { error: 'Promo code already exists' });
      }
      const promo = {
        id: `promo_${crypto.randomUUID().slice(0, 8)}`,
        code,
        title: title.slice(0, 80),
        bonusCoins,
        minPriceInr,
        active: true,
        createdAt: Date.now()
      };
      if (!Array.isArray(db.promos)) db.promos = [];
      db.promos.unshift(promo);
      saveStore(db);
      emitBroadcast('app_config', { promos: db.promos.filter((p) => p.active) });
      return sendJson(res, 201, { promo });
    }

    const adminPromoToggle = pathname.match(/^\/api\/admin\/promos\/([^/]+)\/toggle$/);
    if (adminPromoToggle && method === 'POST') {
      const p = (db.promos || []).find((x) => x.id === adminPromoToggle[1]);
      if (!p) return sendJson(res, 404, { error: 'Promo not found' });
      p.active = !p.active;
      saveStore(db);
      emitBroadcast('app_config', { promos: db.promos.filter((x) => x.active) });
      return sendJson(res, 200, { promo: p });
    }

    const adminPromoDel = pathname.match(/^\/api\/admin\/promos\/([^/]+)$/);
    if (adminPromoDel && method === 'DELETE') {
      const idx = (db.promos || []).findIndex((x) => x.id === adminPromoDel[1]);
      if (idx === -1) return sendJson(res, 404, { error: 'Promo not found' });
      db.promos.splice(idx, 1);
      saveStore(db);
      emitBroadcast('app_config', { promos: db.promos.filter((x) => x.active) });
      return sendJson(res, 200, { ok: true });
    }

    const adminEndCall = pathname.match(/^\/api\/admin\/calls\/([^/]+)\/end$/);
    if (adminEndCall && method === 'POST') {
      const call = db.calls.find((c) => c.id === adminEndCall[1]);
      if (!call) return sendJson(res, 404, { error: 'Call not found' });
      if (call.status === 'active' || call.status === 'ringing') {
        const ended = endCallRecord(call, 'ended_by_admin');
        return sendJson(res, 200, { call: ended });
      }
      return sendJson(res, 200, { call });
    }

    const adminRejectPayout = pathname.match(/^\/api\/admin\/payouts\/([^/]+)\/reject$/);
    if (adminRejectPayout && method === 'POST') {
      const tx = db.transactions.find((t) => t.id === adminRejectPayout[1] && t.type === 'payout');
      if (!tx) return sendJson(res, 404, { error: 'Payout not found' });
      if (tx.payoutStatus === 'pending') {
        tx.payoutStatus = 'rejected';
        const listener = db.users.find((u) => u.id === tx.userId);
        const refundAmt = Math.abs(Number(tx.amount || 0));
        if (listener && refundAmt > 0) {
          listener.earnedCoins = (listener.earnedCoins || 0) + refundAmt;
          emitEvent(listener.id, 'wallet_update', { earnedCoins: listener.earnedCoins });
        }
        saveStore(db);
      }
      return sendJson(res, 200, { transaction: tx });
    }

    const adminSupportResolve = pathname.match(/^\/api\/admin\/support\/([^/]+)\/resolve$/);
    if (adminSupportResolve && method === 'POST') {
      const ticket = (db.supportTickets || []).find((t) => t.id === adminSupportResolve[1]);
      if (!ticket) return sendJson(res, 404, { error: 'Support ticket not found' });
      const body = await readJsonBody(req);
      ticket.status = 'resolved';
      ticket.adminReply = String(body.reply || 'Resolved by Admin Support Desk.').trim().slice(0, 300);
      ticket.resolvedAt = Date.now();
      saveStore(db);
      emitEvent(ticket.userId, 'support_update', { ticket });
      return sendJson(res, 200, { ticket });
    }

    const adminApprovePayout = pathname.match(/^\/api\/admin\/payouts\/([^/]+)\/approve$/);
    if (adminApprovePayout && method === 'POST') {
      const tx = db.transactions.find((t) => t.id === adminApprovePayout[1] && t.type === 'payout');
      if (!tx) return sendJson(res, 404, { error: 'Payout not found' });
      tx.payoutStatus = 'paid';
      saveStore(db);
      return sendJson(res, 200, { transaction: tx });
    }

    const adminResolveReport = pathname.match(/^\/api\/admin\/reports\/([^/]+)\/resolve$/);
    if (adminResolveReport && method === 'POST') {
      const rep = (db.reports || []).find((r) => r.id === adminResolveReport[1]);
      if (!rep) return sendJson(res, 404, { error: 'Report not found' });
      const body = await readJsonBody(req);
      rep.status = 'resolved';
      rep.resolvedAt = Date.now();
      if (body.suspendTarget) {
        const target = db.users.find((u) => u.id === rep.targetId && u.role !== 'admin');
        if (target) {
          target.suspended = true;
          if (target.role === 'listener') target.status = 'offline';
          for (const [tok, userId] of sessions.entries()) {
            if (userId === target.id) sessions.delete(tok);
          }
        }
      }
      saveStore(db);
      return sendJson(res, 200, { report: rep });
    }
  }

  // Support & Help Tickets (like Smokz Grievance / Help Desk)
  if (method === 'GET' && pathname === '/api/support') {
    const mine = (db.supportTickets || [])
      .filter((t) => t.userId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    return sendJson(res, 200, { tickets: mine });
  }

  if (method === 'POST' && pathname === '/api/support') {
    const body = await readJsonBody(req);
    const subject = String(body.subject || '').trim().slice(0, 160);
    const message = String(body.message || subject).trim().slice(0, 500);
    if (!subject) return sendJson(res, 400, { error: 'Please enter a support subject' });
    const ticket = {
      id: `SUP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      userId: me.id,
      userName: me.name,
      userRole: me.role,
      subject,
      message,
      status: 'open',
      adminReply: '',
      createdAt: Date.now()
    };
    if (!Array.isArray(db.supportTickets)) db.supportTickets = [];
    db.supportTickets.unshift(ticket);
    saveStore(db);
    return sendJson(res, 201, { ok: true, ticket });
  }

  // Safety: Report & Block
  if (method === 'POST' && pathname === '/api/safety/report') {
    const body = await readJsonBody(req);
    const targetId = String(body.targetId || '');
    const reason = String(body.reason || 'Inappropriate behavior').slice(0, 200);
    if (!targetId || targetId === me.id) return sendJson(res, 400, { error: 'Invalid target' });

    db.reports.push({
      id: `rep_${crypto.randomUUID().slice(0, 8)}`,
      reporterId: me.id,
      targetId,
      reason,
      createdAt: Date.now()
    });
    if (!isBlockedBetween(me.id, targetId)) {
      db.blocks.push({ blockerId: me.id, blockedId: targetId, createdAt: Date.now() });
    }
    saveStore(db);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }
    serveStatic(urlObj.pathname, res);
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`FrndConnect running at http://${HOST}:${PORT}`);
  });
}

module.exports = { server, COIN_PACKS, GIFT_ITEMS };
