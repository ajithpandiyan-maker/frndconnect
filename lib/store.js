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
      avatar: '/api/avatar/karthik-user/0?label=Karthik',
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
      audioRate: 15,
      videoRate: 30,
      languages: ['Tamil', 'English'],
      topics: ['Friendship', 'Late Night Talk', 'Stress Relief', 'Music & Movies'],
      bio: 'Warm, empathetic listener here whenever you need a judgement-free friend to vent, laugh, or unwind with. Filter coffee & Kollywood talks welcome!',
      rating: 4.9,
      ratingCount: 142,
      totalCalls: 318,
      coins: 0,
      earnedCoins: 2450,
      avatar: '/api/avatar/divya-listener/0?label=Divya',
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
      audioRate: 20,
      videoRate: 35,
      languages: ['Tamil', 'English', 'Hindi'],
      topics: ['Career Stress', 'Friendship', 'Life Advice'],
      bio: 'HR mentor by profession, friendly listener by heart. Stuck with work burnout or just bored? Call me for a positive pep talk.',
      rating: 4.95,
      ratingCount: 210,
      totalCalls: 490,
      coins: 0,
      earnedCoins: 4200,
      avatar: '/api/avatar/priya-calm/0?label=Priya',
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
      audioRate: 12,
      videoRate: 25,
      languages: ['Tamil', 'Malayalam', 'English'],
      topics: ['Casual Chat', 'Music & Movies', 'Travel Stories'],
      bio: 'Super cheerful RJ vibe! Love swapping road-trip stories, Ilaiyaraaja playlists, and random fun trivia over audio or video.',
      rating: 4.85,
      ratingCount: 98,
      totalCalls: 205,
      coins: 0,
      earnedCoins: 1850,
      avatar: '/api/avatar/aishwarya-rj/0?label=Aishwarya',
      verified: true,
      isBot: true,
      replyStyle: 'playful',
      createdAt: now - 86400000 * 15
    },
    {
      id: 'listener_sneha',
      email: 'sneha@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Sneha',
      age: 27,
      role: 'listener',
      gender: 'female',
      city: 'Madurai',
      status: 'online',
      audioEnabled: true,
      videoEnabled: false,
      audioRate: 10,
      videoRate: 25,
      languages: ['Tamil', 'English'],
      topics: ['Heartbreak Support', 'Emotional Wellness', 'Late Night Talk'],
      bio: 'Sometimes you just need someone to listen quietly without interrupting. Available for calm audio calls and honest conversations.',
      rating: 4.92,
      ratingCount: 164,
      totalCalls: 360,
      coins: 0,
      earnedCoins: 3100,
      avatar: '/api/avatar/sneha-soft/0?label=Sneha',
      verified: true,
      isBot: true,
      replyStyle: 'calm',
      createdAt: now - 86400000 * 14
    },
    {
      id: 'listener_keerti',
      email: 'keerti@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Keerthana',
      age: 25,
      role: 'listener',
      gender: 'female',
      city: 'Hyderabad',
      status: 'online',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 18,
      videoRate: 32,
      languages: ['Telugu', 'Tamil', 'English'],
      topics: ['Friendship', 'Gaming & Anime', 'Casual Chat'],
      bio: 'Gamer & anime nerd who loves late-evening chill calls. Talk to me about cricket, BGMI, or whatever happened in your day.',
      rating: 4.82,
      ratingCount: 74,
      totalCalls: 152,
      coins: 0,
      earnedCoins: 1420,
      avatar: '/api/avatar/keerthana-play/0?label=Keerthana',
      verified: true,
      isBot: true,
      replyStyle: 'playful',
      createdAt: now - 86400000 * 12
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
      audioRate: 25,
      videoRate: 45,
      languages: ['Hindi', 'English'],
      topics: ['Life Advice', 'Confidence Boost', 'Career Stress'],
      bio: 'Certified communication coach & friendly confidante. Need help prepping for an interview, a tough talk, or just boosting your mood?',
      rating: 4.96,
      ratingCount: 255,
      totalCalls: 540,
      coins: 0,
      earnedCoins: 6100,
      avatar: '/api/avatar/nandini-coach/0?label=Nandini',
      verified: true,
      isBot: true,
      replyStyle: 'warm',
      createdAt: now - 86400000 * 11
    },
    {
      id: 'listener_roshni',
      email: 'roshni@frndconnect.demo',
      passwordHash: hashPassword('listener-bot'),
      name: 'Roshni',
      age: 24,
      role: 'listener',
      gender: 'female',
      city: 'Kochi',
      status: 'busy',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 14,
      videoRate: 28,
      languages: ['Malayalam', 'Tamil', 'English'],
      topics: ['Friendship', 'Books & Poetry', 'Stress Relief'],
      bio: 'Bookworm and rainy-evening chai lover. Currently wrapping up a call — drop a quick message and I will ping you once free!',
      rating: 4.88,
      ratingCount: 89,
      totalCalls: 175,
      coins: 0,
      earnedCoins: 1680,
      avatar: '/api/avatar/roshni-tea/0?label=Roshni',
      verified: true,
      isBot: true,
      replyStyle: 'calm',
      createdAt: now - 86400000 * 9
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
      status: 'offline',
      audioEnabled: true,
      videoEnabled: true,
      audioRate: 16,
      videoRate: 30,
      languages: ['Tamil', 'English'],
      topics: ['Travel Stories', 'Casual Chat', 'Art & Creativity'],
      bio: 'Coastal dreamer & illustrator. Usually online evenings 7 PM – 12 AM for relaxed video and voice catchups.',
      rating: 4.79,
      ratingCount: 62,
      totalCalls: 118,
      coins: 0,
      earnedCoins: 1120,
      avatar: '/api/avatar/maya-coast/0?label=Maya',
      verified: false,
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
    blocks: []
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
