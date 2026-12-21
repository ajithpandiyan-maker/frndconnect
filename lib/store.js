const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.FRND_DB_PATH || path.join(DATA_DIR, 'db.json');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function buildSeedData() {
  const now = Date.now();
  const demoUserId = 'user_karthik';
  const demoListenerId = 'listener_divya';

  const users = [
    {
      id: 'user_admin',
      email: 'admin@frndconnect.app',
      passwordHash: hashPassword('admin1234'),
      name: 'Admin',
      age: 28,
      role: 'admin',
      gender: 'male',
      city: 'HQ',
      bio: 'FrndConnect Platform Administrator',
      languages: ['Tamil', 'English'],
      topics: ['Moderation'],
      coins: 0,
      earnedCoins: 0,
      favorites: [],
      avatar: '/icons/icon-192.png',
      verified: true,
      suspended: false,
      isBot: false,
      createdAt: now - 86400000 * 30
    },
    {
      id: demoUserId,
      email: 'karthik@frndconnect.app',
      passwordHash: hashPassword('demo1234'),
      name: 'Karthik',
      age: 25,
      role: 'user',
      gender: 'male',
      city: 'Chennai',
      bio: 'Software engineer looking for friendly late-night conversations, music talks, and stress-free catchups.',
      languages: ['Tamil', 'English'],
      topics: ['Friendship', 'Music & Movies', 'Career Stress'],
      coins: 500,
      earnedCoins: 0,
      favorites: [demoListenerId, 'listener_priya'],
      avatar: '/avatars/karthik.jpg',
      verified: true,
      isBot: false,
      createdAt: now - 86400000 * 7
    },
    {
      id: demoListenerId,
      email: 'divya@frndconnect.app',
      passwordHash: hashPassword('demo1234'),
      name: 'Divya',
      age: 24,
      role: 'listener',
      gender: 'female',
      city: 'Chennai',
      status: 'online',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 4,
      videoRate: 8,
      languages: ['Tamil', 'English'],
      topics: ['Friendship', 'Late Night Talk', 'Stress Relief', 'Music & Movies'],
      bio: 'Warm, empathetic listener here whenever you need a judgement-free friend to vent, laugh, or unwind with. Filter coffee & Kollywood talks welcome!',
      rating: 4.9,
      ratingCount: 142,
      totalCalls: 318,
      coins: 0,
      earnedCoins: 2450,
      avatar: '/avatars/divya.jpg',
      verified: true,
      isBot: false,
      createdAt: now - 86400000 * 20
    },
    {
      id: 'listener_priya',
      email: 'priya@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Priya',
      age: 26,
      role: 'listener',
      gender: 'female',
      city: 'Bengaluru',
      status: 'online',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 4,
      videoRate: 8,
      languages: ['Tamil', 'English', 'Hindi'],
      topics: ['Career Stress', 'Friendship', 'Life Advice'],
      bio: 'HR mentor by profession, friendly listener by heart. Stuck with work burnout or just bored? Call me for a positive pep talk.',
      rating: 4.95,
      ratingCount: 210,
      totalCalls: 490,
      coins: 0,
      earnedCoins: 4200,
      avatar: '/avatars/priya.jpg',
      verified: true,
      isBot: true,
      replyStyle: 'warm',
      createdAt: now - 86400000 * 18
    },
    {
      id: 'listener_aishwarya',
      email: 'aishwarya@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Aishwarya',
      age: 23,
      role: 'listener',
      gender: 'female',
      city: 'Coimbatore',
      status: 'online',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 4,
      videoRate: 8,
      languages: ['Tamil', 'Malayalam', 'English'],
      topics: ['Casual Chat', 'Music & Movies', 'Travel Stories'],
      bio: 'Super cheerful RJ vibe! Love swapping road-trip stories, Ilaiyaraaja playlists, and random fun trivia over audio or video.',
      rating: 4.85,
      ratingCount: 98,
      totalCalls: 205,
      coins: 0,
      earnedCoins: 1850,
      avatar: '/avatars/aishwarya.jpg',
      verified: true,
      isBot: true,
      replyStyle: 'playful',
      createdAt: now - 86400000 * 15
    },
    {
      id: 'listener_nandini',
      email: 'nandini@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Nandini',
      age: 28,
      role: 'listener',
      gender: 'female',
      city: 'Mumbai',
      status: 'online',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 4,
      videoRate: 8,
      languages: ['Hindi', 'English'],
      topics: ['Life Advice', 'Confidence Boost', 'Career Stress'],
      bio: 'Certified communication coach & friendly confidante. Need help prepping for an interview, a tough talk, or just boosting your mood?',
      rating: 4.96,
      ratingCount: 255,
      totalCalls: 540,
      coins: 0,
      earnedCoins: 6100,
      avatar: '/avatars/nandini.jpg',
      verified: true,
      isBot: true,
      replyStyle: 'warm',
      createdAt: now - 86400000 * 11
    },
    {
      id: 'listener_maya',
      email: 'maya@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Maya',
      age: 26,
      role: 'listener',
      gender: 'female',
      city: 'Pondicherry',
      status: 'online',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 4,
      videoRate: 8,
      languages: ['Tamil', 'English'],
      topics: ['Travel Stories', 'Casual Chat', 'Friendship'],
      bio: 'Coastal dreamer & illustrator. Always down for relaxed audio and video catchups, travel stories, or evening wind-down talks.',
      rating: 4.86,
      ratingCount: 94,
      totalCalls: 185,
      coins: 0,
      earnedCoins: 1740,
      avatar: '/avatars/maya.jpg',
      verified: true,
      isBot: true,
      replyStyle: 'warm',
      createdAt: now - 86400000 * 8
    }
  ];

  const transactions = [
    {
      id: 'tx_welcome',
      userId: demoUserId,
      type: 'recharge',
      amount: 500,
      priceInr: 199,
      label: 'Welcome Starter Pack (500 Coins)',
      createdAt: now - 86400000 * 2
    },
    {
      id: 'tx_sample_call',
      userId: demoUserId,
      type: 'call_spend',
      amount: -45,
      label: 'Audio Call with Priya (3 min)',
      partnerId: 'listener_priya',
      createdAt: now - 3600000 * 5
    },
    {
      id: 'tx_listener_earn',
      userId: demoListenerId,
      type: 'call_earn',
      amount: 90,
      label: 'Video Call Earnings (3 min)',
      partnerId: demoUserId,
      createdAt: now - 3600000 * 8
    }
  ];

  const calls = [
    {
      id: 'call_sample_1',
      callerId: demoUserId,
      listenerId: 'listener_priya',
      type: 'audio',
      status: 'ended',
      ratePerMin: 20,
      startedAt: now - 3600000 * 5 - 180000,
      connectedAt: now - 3600000 * 5 - 177000,
      endedAt: now - 3600000 * 5,
      durationSec: 177,
      coinsCharged: 45,
      ratingGiven: 5
    }
  ];

  const messages = [
    {
      id: 'msg_init_1',
      threadKey: [demoUserId, 'listener_priya'].sort().join('__'),
      senderId: 'listener_priya',
      receiverId: demoUserId,
      text: 'Hey Karthik! Thanks for calling earlier—hope your sprint pressure eased up a bit. Ping me anytime you want to chat 😊',
      createdAt: now - 3600000 * 4.8,
      readBy: ['listener_priya']
    }
  ];

  const liveStreams = [
    {
      id: 'live_aishwarya_1',
      hostId: 'listener_aishwarya',
      title: 'Evening Ilaiyaraaja Vibes & Travel Stories 🎶',
      topic: 'Music & Movies',
      mode: 'video',
      status: 'live',
      viewers: ['v_seed_1', 'v_seed_2', 'v_seed_3', 'v_seed_4', 'v_seed_5'],
      baseViewerOffset: 14,
      totalGifts: 120,
      comments: [
        {
          id: 'lc_seed_1',
          userId: 'listener_aishwarya',
          name: 'Aishwarya',
          role: 'listener',
          text: 'Vanakkam everyone! Drop your favorite evening song in the chat 🎧',
          createdAt: now - 120000
        }
      ],
      startedAt: now - 900000
    },
    {
      id: 'live_priya_1',
      hostId: 'listener_priya',
      title: 'Work Stress? Chill Chai & Open Talk ☕',
      topic: 'Career Stress',
      mode: 'audio',
      status: 'live',
      viewers: ['v_seed_6', 'v_seed_7'],
      baseViewerOffset: 9,
      totalGifts: 75,
      comments: [
        {
          id: 'lc_seed_2',
          userId: 'listener_priya',
          name: 'Priya',
          role: 'listener',
          text: 'How was work today? Feel free to share anything here or ping for a 1-on-1 call ✨',
          createdAt: now - 180000
        }
      ],
      startedAt: now - 600000
    }
  ];

  return {
    users,
    transactions,
    calls,
    messages,
    liveStreams,
    reports: [],
    blocks: [],
    supportTickets: [],
    pricingConfig: {
      platformCommissionPct: 20,
      fixedAudioRate: 4,
      fixedVideoRate: 8,
      minAudioRate: 4,
      minVideoRate: 8,
      minPayoutCoins: 100,
      coinValueInr: 1,
      ratesMigrated: true,
      entityName: 'FrndConnect Interactive Pvt Ltd',
      grievanceOfficer: 'Admin Compliance Desk',
      grievanceEmail: 'support@frndconnect.app',
      grievancePhone: '+91 44 4812 2026',
      officeAddress: 'Anna Nagar, Chennai - 600040'
    },
    coinPacks: [
      { id: 'pack_100', coins: 100, priceInr: 49, tag: 'Starter', bonus: '' },
      { id: 'pack_500', coins: 500, priceInr: 199, tag: 'Popular', bonus: '+50 Bonus' },
      { id: 'pack_1500', coins: 1500, priceInr: 499, tag: 'Best Value', bonus: '+200 Bonus' },
      { id: 'pack_3500', coins: 3500, priceInr: 999, tag: 'VIP', bonus: '+500 Bonus' }
    ],
    promos: [
      { id: 'promo_welcome50', code: 'WELCOME50', title: 'Starter Bonus (+50 Coins)', bonusCoins: 50, minPriceInr: 49, active: true },
      { id: 'promo_vip200', code: 'VIP200', title: 'Mega Pack Boost (+200 Coins)', bonusCoins: 200, minPriceInr: 499, active: true }
    ],
    appConfig: {
      latestApkVersion: '2.5',
      minSupportedVersion: '2.0',
      forceUpdate: false,
      maintenanceMode: false,
      announcement: '',
      liveRoomsEnabled: true,
      registrationOpen: true,
      supportEmail: 'support@frndconnect.app'
    }
  };
}

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = buildSeedData();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.calls)) throw new Error('Invalid DB');
    if (!Array.isArray(parsed.liveStreams)) {
      parsed.liveStreams = buildSeedData().liveStreams;
    }
    const aiAvatarMap = {
      user_karthik: '/avatars/karthik.jpg',
      listener_divya: '/avatars/divya.jpg',
      listener_priya: '/avatars/priya.jpg',
      listener_aishwarya: '/avatars/aishwarya.jpg',
      listener_nandini: '/avatars/nandini.jpg',
      listener_maya: '/avatars/maya.jpg'
    };
    const oldSvgBots = new Set(['listener_sneha', 'listener_keerti', 'listener_roshni']);
    let dirty = false;
    parsed.users = parsed.users.filter((u) => {
      if (oldSvgBots.has(u.id)) {
        dirty = true;
        return false;
      }
      return true;
    });
    for (const u of parsed.users) {
      if (aiAvatarMap[u.id] && (!u.avatar || u.avatar.startsWith('/api/avatar/'))) {
        u.avatar = aiAvatarMap[u.id];
        if (u.id === 'listener_maya' && u.status === 'offline') u.status = 'online';
        dirty = true;
      }
    }
    if (!parsed.users.some((u) => u.id === 'user_admin')) {
      const adminSeed = buildSeedData().users.find((u) => u.id === 'user_admin');
      if (adminSeed) {
        parsed.users.unshift(adminSeed);
        dirty = true;
      }
    }
    if (!parsed.appConfig || typeof parsed.appConfig !== 'object') {
      parsed.appConfig = buildSeedData().appConfig;
      dirty = true;
    }
    if (!parsed.pricingConfig || typeof parsed.pricingConfig !== 'object') {
      parsed.pricingConfig = buildSeedData().pricingConfig;
      dirty = true;
    }
    if (!parsed.pricingConfig.ratesMigrated) {
      parsed.pricingConfig.fixedAudioRate = 4;
      parsed.pricingConfig.fixedVideoRate = 8;
      parsed.pricingConfig.minAudioRate = 4;
      parsed.pricingConfig.minVideoRate = 8;
      parsed.pricingConfig.ratesMigrated = true;
      for (const u of parsed.users) {
        if (u.role === 'listener') {
          u.audioRate = 4;
          u.videoRate = 8;
        }
      }
      dirty = true;
    }
    if (!Array.isArray(parsed.coinPacks) || !parsed.coinPacks.length) {
      parsed.coinPacks = buildSeedData().coinPacks;
      dirty = true;
    }
    if (!Array.isArray(parsed.promos)) {
      parsed.promos = buildSeedData().promos;
      dirty = true;
    }
    if (!Array.isArray(parsed.supportTickets)) {
      parsed.supportTickets = [];
      dirty = true;
    }
    if (dirty) saveStore(parsed);
    return parsed;
  } catch {
    const seed = buildSeedData();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
}

function saveStore(db) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function sanitizeUser(user, includePrivate = false) {
  if (!user) return null;
  const base = {
    id: user.id,
    name: user.name,
    age: user.age,
    role: user.role,
    gender: user.gender,
    city: user.city,
    bio: user.bio,
    languages: user.languages || [],
    topics: user.topics || [],
    avatar: user.avatar,
    verified: Boolean(user.verified),
    isBot: Boolean(user.isBot)
  };
  if (user.role === 'listener') {
    base.status = user.status || 'online';
    base.audioEnabled = user.audioEnabled !== false;
    base.videoEnabled = user.videoEnabled !== false;
    base.audioRate = user.audioRate ?? 15;
    base.videoRate = user.videoRate ?? 30;
    base.rating = user.rating ?? 4.8;
    base.ratingCount = user.ratingCount ?? 10;
    base.totalCalls = user.totalCalls ?? 12;
  }
  if (includePrivate) {
    base.email = user.email;
    base.coins = user.coins ?? 0;
    base.earnedCoins = user.earnedCoins ?? 0;
    base.favorites = user.favorites || [];
    base.suspended = Boolean(user.suspended);
    base.createdAt = user.createdAt;
  }
  return base;
}

module.exports = {
  ensureStore,
  saveStore,
  hashPassword,
  verifyPassword,
  sanitizeUser,
  DB_PATH
};
