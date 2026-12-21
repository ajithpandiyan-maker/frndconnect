const ALL_LANGUAGES = ['Tamil', 'English', 'Hindi', 'Malayalam', 'Telugu', 'Kannada'];
const ALL_TOPICS = [
  'Friendship', 'Stress Relief', 'Career Stress', 'Late Night Talk',
  'Music & Movies', 'Heartbreak Support', 'Casual Chat', 'Life Advice',
  'Travel Stories', 'Gaming & Anime', 'Books & Poetry', 'Confidence Boost'
];

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:openrelay.metered.ca:80' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    },
    {
      urls: 'turns:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    }
  ],
  iceCandidatePoolSize: 4
};

const state = {
  user: null,
  listeners: [],
  chats: [],
  activeChatPartnerId: null,
  activeView: 'listeners',
  favoritesOnly: false,
  wallet: { coins: 0, earnedCoins: 0, packs: [], transactions: [] },
  eventSource: null,
  activeCall: null,
  activeCallPartner: null,
  gotPeerReady: false,
  incomingCall: null,
  ringtoneTimer: null,
  callTimerId: null,
  callCanvasRaf: null,
  localStream: null,
  remoteAudioStream: null,
  remoteVideoStream: null,
  peerConn: null,
  pendingIce: [],
  micMuted: false,
  speakerOn: true,
  camOff: false,
  callFullscreen: false,
  lastEndedCall: null,
  liveStreams: [],
  activeLiveStream: null,
  liveLocalStream: null,
  liveCanvasRaf: null,
  livePeerConns: new Map(),
  livePendingIce: new Map(),
  liveMicMuted: false,
  liveCamOff: false,
  liveFullscreen: false,
  editingLangs: new Set(),
  editingTopics: new Set()
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

function showToast(msg, type = 'info') {
  const container = $('#toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 220);
  }, 3400);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin',
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function formatDuration(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* ---------------- THEME ---------------- */
function initTheme() {
  const saved = localStorage.getItem('frnd_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  $('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('frnd_theme', next);
  });
}

/* ---------------- AUTH ---------------- */
function initAuth() {
  $$('.auth-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.auth-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.authTab;
      $('#login-form').classList.toggle('hidden', tab !== 'login');
      $('#register-form').classList.toggle('hidden', tab !== 'register');
    });
  });

  $('#reg-role').addEventListener('change', (e) => {
    $('#reg-listener-rates').classList.toggle('hidden', e.target.value !== 'listener');
  });

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { user } = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: $('#login-email').value,
          password: $('#login-password').value
        })
      });
      await enterApp(user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const role = $('#reg-role').value;
      const { user } = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role,
          name: $('#reg-name').value,
          age: Number($('#reg-age').value),
          city: $('#reg-city').value,
          audioRate: Number($('#reg-audio-rate').value || 15),
          videoRate: Number($('#reg-video-rate').value || 30),
          email: $('#reg-email').value,
          password: $('#reg-password').value
        })
      });
      showToast(
        role === 'user'
          ? `Welcome ${user.name}! You got 100 free starter coins 🪙`
          : `Welcome ${user.name}! Your Listener Studio is live 🎧`,
        'success'
      );
      await enterApp(user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#demo-user-btn').addEventListener('click', async () => {
    try {
      const { user } = await api('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role: 'user' })
      });
      showToast(`Signed in as Male User ${user.name} (500 🪙)`, 'success');
      await enterApp(user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#demo-listener-btn').addEventListener('click', async () => {
    try {
      const { user } = await api('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role: 'listener' })
      });
      showToast(`Signed in as Female Listener ${user.name}`, 'success');
      await enterApp(user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#demo-admin-btn').addEventListener('click', async () => {
    try {
      const { user } = await api('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role: 'admin' })
      });
      showToast('Signed in as Platform Admin 🛡', 'success');
      await enterApp(user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#logout-btn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    if (state.eventSource) {
      state.eventSource.close();
      state.eventSource = null;
    }
    state.user = null;
    state.activeChatPartnerId = null;
    $('#app-shell').classList.add('hidden');
    $('#auth-view').classList.remove('hidden');
  });
}

async function enterApp(user) {
  state.user = user;
  $('#auth-view').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');

  // Show role-appropriate nav items
  $$('.nav-item').forEach((btn) => {
    const roles = (btn.dataset.roles || '').split(',');
    btn.classList.toggle('hidden', !roles.includes(user.role));
  });

  syncUserUI();
  connectRealtime();

  await Promise.all([
    user.role === 'admin' ? loadAdminOverview() : loadWallet(),
    user.role === 'admin' ? Promise.resolve() : loadChats(),
    user.role === 'admin' ? Promise.resolve() : loadCallHistory(),
    user.role === 'admin' ? Promise.resolve() : loadLiveStreams(),
    user.role === 'user' ? loadListeners() : Promise.resolve()
  ]);

  populateProfileEditor();
  if (user.role === 'listener') populateStudio();
  switchView(user.role === 'admin' ? 'admin' : user.role === 'listener' ? 'studio' : 'listeners');
}

function syncUserUI() {
  const u = state.user;
  if (!u) return;
  $('#sidebar-name').textContent = u.name;
  $('#sidebar-role-badge').textContent = u.role === 'admin'
    ? 'Platform Admin · HQ'
    : `${u.role === 'listener' ? 'Female Listener' : 'Male User'} · ${u.city || 'India'}`;
  $('#sidebar-avatar').src = u.avatar || '/avatars/karthik.jpg';

  $('#sidebar-wallet-box').classList.toggle('hidden', u.role === 'admin');
  if ($('#mobile-wallet-btn')) {
    $('#mobile-wallet-btn').classList.toggle('hidden', u.role === 'admin');
  }
  if (u.role === 'listener') {
    $('#sidebar-wallet-label').textContent = 'Earned Coins';
    $('#sidebar-wallet-value').textContent = `💎 ${u.earnedCoins || 0}`;
    $('#quick-recharge-btn').classList.add('hidden');
    if ($('#nav-wallet-label')) $('#nav-wallet-label').textContent = 'Earnings';
    if ($('#profile-wallet-label')) $('#profile-wallet-label').textContent = 'Earnings & Payouts';
    $('#mobile-coin-count').textContent = u.earnedCoins || 0;
  } else {
    $('#sidebar-wallet-label').textContent = 'Coin Balance';
    $('#sidebar-wallet-value').textContent = `🪙 ${u.coins || 0}`;
    $('#quick-recharge-btn').classList.remove('hidden');
    if ($('#nav-wallet-label')) $('#nav-wallet-label').textContent = 'Coin Wallet';
    if ($('#profile-wallet-label')) $('#profile-wallet-label').textContent = 'Coin Wallet';
    $('#mobile-coin-count').textContent = u.coins || 0;
  }
}

/* ---------------- REALTIME SSE ---------------- */
function connectRealtime() {
  if (state.eventSource) state.eventSource.close();
  const es = new EventSource('/api/events');
  state.eventSource = es;

  es.addEventListener('chat_message', async (ev) => {
    const { partnerId, message } = JSON.parse(ev.data);
    if (state.activeView === 'chats' && state.activeChatPartnerId === partnerId) {
      appendMessageBubble(message);
      await api(`/api/chats/${partnerId}/messages`).catch(() => {});
    } else if (message.senderId !== state.user.id) {
      showToast(`New message: ${message.text}`, 'info');
    }
    await loadChats();
  });

  es.addEventListener('typing', (ev) => {
    const { partnerId, typing } = JSON.parse(ev.data);
    if (state.activeChatPartnerId === partnerId) {
      const chat = state.chats.find((c) => c.partner.id === partnerId);
      $('#typing-name').textContent = chat ? chat.partner.name : 'Listener';
      $('#typing-indicator').classList.toggle('hidden', !typing);
    }
  });

  es.addEventListener('incoming_call', (ev) => {
    const { call, caller } = JSON.parse(ev.data);
    state.incomingCall = { call, caller };
    $('#incoming-call-type').textContent = call.type === 'video' ? '📹 Incoming Video Call' : '📞 Incoming Audio Call';
    $('#incoming-caller-avatar').src = caller.avatar || '/api/avatar/caller/0';
    $('#incoming-caller-name').textContent = `${caller.name}, ${caller.age}`;
    $('#incoming-caller-meta').textContent = `Earning rate: ${call.ratePerMin} coins/min`;
    $('#incoming-call-modal').classList.remove('hidden');
    startRingtone();
  });

  es.addEventListener('app_config', (ev) => {
    try {
      const { appConfig } = JSON.parse(ev.data);
      if (appConfig) applyAppConfig(appConfig);
      loadWallet().catch(() => {});
    } catch {}
  });

  es.addEventListener('support_update', (ev) => {
    try {
      const { ticket } = JSON.parse(ev.data);
      showToast(`Support Ticket ${ticket.id} resolved: ${ticket.adminReply}`, 'success');
      if (typeof loadMySupportTickets === 'function') loadMySupportTickets();
    } catch {}
  });

  es.addEventListener('call_accepted', (ev) => {
    const data = JSON.parse(ev.data);
    if (data.coins !== undefined) {
      state.user.coins = data.coins;
      syncUserUI();
    }
    if (data.earnedCoins !== undefined) {
      state.user.earnedCoins = data.earnedCoins;
      syncUserUI();
    }
    if (state.activeCall && state.activeCall.id === data.call.id) {
      state.activeCall = data.call;
      onCallConnected();
    }
  });

  es.addEventListener('wallet_update', (ev) => {
    const data = JSON.parse(ev.data);
    if (data.coins !== undefined) state.user.coins = data.coins;
    if (data.earnedCoins !== undefined) state.user.earnedCoins = data.earnedCoins;
    syncUserUI();
    if (state.activeCall && state.activeCall.id === data.callId) {
      $('#call-coins-left').textContent = state.user.role === 'user'
        ? `🪙 ${state.user.coins}`
        : `💎 ${state.user.earnedCoins}`;
    }
    loadWallet();
  });

  es.addEventListener('call_gift', (ev) => {
    const data = JSON.parse(ev.data);
    if (data.coins !== undefined) state.user.coins = data.coins;
    if (data.earnedCoins !== undefined) state.user.earnedCoins = data.earnedCoins;
    syncUserUI();
    if (state.activeCall && state.activeCall.id === data.callId) {
      $('#call-coins-left').textContent = state.user.role === 'user'
        ? `🪙 ${state.user.coins}`
        : `💎 ${state.user.earnedCoins}`;
      const banner = $('#gift-float-banner');
      banner.textContent = `${data.fromName} sent ${data.gift.emoji} ${data.gift.name}!`;
      banner.classList.remove('hidden');
      setTimeout(() => banner.classList.add('hidden'), 2600);
    }
  });

  es.addEventListener('webrtc_signal', async (ev) => {
    const { callId, signalType, payload } = JSON.parse(ev.data);
    if (!state.activeCall || state.activeCall.id !== callId) return;

    // Wait briefly if peerConn is still initializing local media
    let tries = 0;
    while (!state.peerConn && tries < 25) {
      await new Promise((r) => setTimeout(r, 100));
      tries++;
    }
    const pc = state.peerConn;
    if (!pc) return;

    try {
      if (signalType === 'ready') {
        state.gotPeerReady = true;
        // Listener is ready: Caller creates and sends SDP offer now
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await api(`/api/calls/${callId}/signal`, {
          method: 'POST',
          body: JSON.stringify({ signalType: 'offer', payload: offer })
        });
      } else if (signalType === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        await flushPendingIce(pc, state.pendingIce);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await api(`/api/calls/${callId}/signal`, {
          method: 'POST',
          body: JSON.stringify({ signalType: 'answer', payload: answer })
        });
      } else if (signalType === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        await flushPendingIce(pc, state.pendingIce);
      } else if (signalType === 'ice' && payload) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          await pc.addIceCandidate(new RTCIceCandidate(payload));
        } else {
          state.pendingIce.push(payload);
        }
      }
    } catch {
      // Ignore transient signaling errors
    }
  });

  es.addEventListener('call_ended', (ev) => {
    const { call, reason } = JSON.parse(ev.data);
    if (state.incomingCall && state.incomingCall.call.id === call.id) {
      stopRingtone();
      $('#incoming-call-modal').classList.add('hidden');
      state.incomingCall = null;
    }
    if (state.activeCall && state.activeCall.id === call.id) {
      cleanupCallRoom(call, reason);
    }
    loadWallet();
    loadCallHistory();
  });

  es.addEventListener('live_started', async (ev) => {
    const { stream } = JSON.parse(ev.data);
    if (stream.hostId !== state.user.id) {
      showToast(`🔴 ${stream.host.name} just went LIVE: ${stream.title}`, 'info');
    }
    await loadLiveStreams();
  });

  es.addEventListener('live_ended', async (ev) => {
    const { streamId } = JSON.parse(ev.data);
    if (state.activeLiveStream && state.activeLiveStream.id === streamId) {
      showToast('The live stream has ended', 'info');
      closeLiveRoomModal();
    }
    await loadLiveStreams();
  });

  es.addEventListener('live_viewer_count', (ev) => {
    const { streamId, viewerCount } = JSON.parse(ev.data);
    if (state.activeLiveStream && state.activeLiveStream.id === streamId) {
      $('#live-viewer-pill').textContent = `👁 ${viewerCount} watching`;
    }
    loadLiveStreams();
  });

  es.addEventListener('live_comment', (ev) => {
    const { streamId, comment } = JSON.parse(ev.data);
    if (state.activeLiveStream && state.activeLiveStream.id === streamId) {
      appendLiveComment(comment);
    }
  });

  es.addEventListener('live_gift', (ev) => {
    const { streamId, fromName, gift, totalGifts, comment } = JSON.parse(ev.data);
    if (state.activeLiveStream && state.activeLiveStream.id === streamId) {
      $('#live-gifts-total').textContent = `🎁 ${totalGifts} 🪙`;
      if (comment) appendLiveComment(comment);
      const banner = $('#live-gift-banner');
      banner.textContent = `${fromName} sent ${gift.emoji} ${gift.name}!`;
      banner.classList.remove('hidden');
      setTimeout(() => banner.classList.add('hidden'), 2600);
    }
  });

  es.addEventListener('live_viewer_joined', async (ev) => {
    const { streamId, viewerId } = JSON.parse(ev.data);
    if (!state.activeLiveStream || state.activeLiveStream.id !== streamId) return;
    if (state.activeLiveStream.hostId !== state.user.id) return;
    // Wait briefly if host is still opening camera/mic
    let tries = 0;
    while (!state.liveLocalStream && tries < 25) {
      await new Promise((r) => setTimeout(r, 120));
      tries++;
    }
    if (state.liveLocalStream) {
      await createLiveHostPeer(streamId, viewerId);
    }
  });

  es.addEventListener('live_webrtc_signal', async (ev) => {
    const { streamId, fromId, signalType, payload } = JSON.parse(ev.data);
    if (!state.activeLiveStream || state.activeLiveStream.id !== streamId) return;
    const isHost = state.activeLiveStream.hostId === state.user.id;
    try {
      if (!isHost && signalType === 'offer') {
        let pc = state.livePeerConns.get(fromId);
        if (pc) pc.close();
        pc = new RTCPeerConnection(RTC_CONFIG);
        state.livePeerConns.set(fromId, pc);
        if (!state.livePendingIce.has(fromId)) state.livePendingIce.set(fromId, []);

        pc.ontrack = (e) => {
          const stream = (e.streams && e.streams[0]) || new MediaStream([e.track]);
          attachRemoteMedia($('#live-remote-audio'), $('#live-remote-video'), stream, e.track, () => {
            cancelAnimationFrame(state.liveCanvasRaf);
            $('#live-audio-visual').classList.add('hidden');
            $('#live-canvas').classList.add('hidden');
          });
        };
        pc.onicecandidate = (e) => {
          if (e.candidate) {
            api(`/api/live/${streamId}/signal`, {
              method: 'POST',
              body: JSON.stringify({ targetUserId: fromId, signalType: 'ice', payload: e.candidate })
            }).catch(() => {});
          }
        };
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        await flushPendingIce(pc, state.livePendingIce.get(fromId) || []);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await api(`/api/live/${streamId}/signal`, {
          method: 'POST',
          body: JSON.stringify({ targetUserId: fromId, signalType: 'answer', payload: answer })
        });
      } else if (signalType === 'answer') {
        const pc = state.livePeerConns.get(fromId);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
          await flushPendingIce(pc, state.livePendingIce.get(fromId) || []);
        }
      } else if (signalType === 'ice' && payload) {
        const pc = state.livePeerConns.get(fromId);
        if (pc && pc.remoteDescription && pc.remoteDescription.type) {
          await pc.addIceCandidate(new RTCIceCandidate(payload));
        } else {
          if (!state.livePendingIce.has(fromId)) state.livePendingIce.set(fromId, []);
          state.livePendingIce.get(fromId).push(payload);
        }
      }
    } catch {}
  });
}

/* ---------------- NAVIGATION ---------------- */
function initNav() {
  $$('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  $('#sidebar-profile-pill').addEventListener('click', () => {
    if (state.user?.role !== 'admin') switchView('profile');
  });
  $('#mobile-wallet-btn').addEventListener('click', () => switchView('wallet'));
  if ($('#mobile-logout-btn')) {
    $('#mobile-logout-btn').addEventListener('click', () => $('#logout-btn').click());
  }
  if ($('#profile-logout-btn')) {
    $('#profile-logout-btn').addEventListener('click', () => $('#logout-btn').click());
  }
  if ($('#profile-wallet-btn')) {
    $('#profile-wallet-btn').addEventListener('click', () => switchView('wallet'));
  }
  $('#sidebar-wallet-box').addEventListener('click', (e) => {
    if (!e.target.closest('#quick-recharge-btn')) switchView('wallet');
  });
  $$('.seg-pill').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.seg));
  });
  $('#parties-to-listeners-btn').addEventListener('click', () => {
    switchView(state.user?.role === 'listener' ? 'studio' : 'listeners');
  });
  $('#parties-to-live-btn').addEventListener('click', () => switchView('live'));
}

function updateDiscoverSegBar(viewName) {
  const bar = $('#discover-seg-bar');
  if (!bar) return;
  const role = state.user?.role;
  const showBar = role && role !== 'admin' && ['listeners', 'studio', 'live', 'parties'].includes(viewName);
  bar.classList.toggle('hidden', !showBar);
  if (!showBar) return;
  $$('.seg-pill').forEach((pill) => {
    const roles = (pill.dataset.roles || '').split(',');
    const allowed = roles.includes(role);
    pill.classList.toggle('hidden', !allowed);
    pill.classList.toggle('active', pill.dataset.seg === viewName);
  });
  $$('.seg-divider').forEach((sep) => sep.classList.remove('hidden'));
}

function switchView(viewName) {
  state.activeView = viewName;
  const homeView = state.user?.role === 'listener' ? 'studio' : 'listeners';
  const navView = ['listeners', 'studio', 'live', 'parties'].includes(viewName) ? homeView : viewName;
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === navView));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${viewName}`));
  updateDiscoverSegBar(viewName);
  if (viewName === 'listeners') loadListeners();
  if (viewName === 'studio') populateStudio();
  if (viewName === 'live') loadLiveStreams();
  if (viewName === 'admin') loadAdminOverview();
  if (viewName === 'chats') loadChats();
  if (viewName === 'wallet') loadWallet();
  if (viewName === 'history') loadCallHistory();
  if (viewName === 'profile') populateProfileEditor();
}

/* ---------------- LISTENERS DIRECTORY ---------------- */
async function loadListeners() {
  const params = new URLSearchParams();
  if ($('#filter-search').value.trim()) params.set('search', $('#filter-search').value.trim());
  if ($('#filter-language').value) params.set('language', $('#filter-language').value);
  if ($('#filter-topic').value) params.set('topic', $('#filter-topic').value);
  if ($('#filter-status').value) params.set('status', $('#filter-status').value);
  if (state.favoritesOnly) params.set('favorites', '1');

  const { listeners } = await api(`/api/listeners?${params.toString()}`);
  state.listeners = listeners;
  renderListeners();
}

function renderListeners() {
  const grid = $('#listeners-grid');
  const empty = $('#empty-listeners');
  grid.innerHTML = '';

  if (!state.listeners.length) {
    grid.classList.add('hidden');
    empty.classList.remove('hidden');
    return;
  }

  grid.classList.remove('hidden');
  empty.classList.add('hidden');

  state.listeners.forEach((l) => {
    const card = document.createElement('article');
    card.className = 'listener-card';
    const isOnline = l.status === 'online';
    const canAudio = isOnline && l.audioEnabled !== false;
    const canVideo = isOnline && l.videoEnabled !== false;

    card.innerHTML = `
      <div class="listener-top">
        <div class="avatar-wrap clickable-profile" title="View Listener Profile">
          <img src="${esc(l.avatar)}" alt="${esc(l.name)}" />
          <span class="status-dot ${esc(l.status)}"></span>
        </div>
        <div class="listener-title-area clickable-profile" title="View Listener Profile">
          <div class="listener-name-row">
            <span>${esc(l.name)}, ${esc(l.age)}</span>
            ${l.verified ? '<span class="verified-badge" title="Verified Listener">✓</span>' : ''}
          </div>
          <div class="listener-sub">${esc(l.city)} · ${l.totalCalls || 0} calls</div>
          <div class="rating-row">★ ${l.rating || 4.8} <span class="muted small">(${l.ratingCount || 0})</span></div>
        </div>
        <button class="fav-btn ${l.isFavorite ? 'active' : ''}" title="Favorite">${l.isFavorite ? '♥' : '♡'}</button>
      </div>

      <p class="listener-bio clickable-profile">${esc(l.bio || '')}</p>

      <div class="chip-row">
        ${(l.languages || []).map((lang) => `<span class="chip lang">${esc(lang)}</span>`).join('')}
        ${(l.topics || []).slice(0, 3).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}
      </div>

      <div class="listener-rates-row">
        <button class="call-action-btn audio" ${canAudio ? '' : 'disabled'} data-call="audio">
          <strong>📞 Audio Call</strong>
          <span>🪙 ${l.audioRate}/min</span>
        </button>
        <button class="call-action-btn video" ${canVideo ? '' : 'disabled'} data-call="video">
          <strong>📹 Video Call</strong>
          <span>${l.videoEnabled ? `🪙 ${l.videoRate}/min` : 'Audio Only'}</span>
        </button>
      </div>

      <div class="listener-footer-actions">
        <span class="status-pill ${esc(l.status)}">● ${esc(l.status)}</span>
        <div class="listener-card-footer-btns">
          <button class="btn btn-surface btn-sm" data-profile="1">👤 Profile</button>
          <button class="btn btn-surface btn-sm" data-chat="1">💬 Message</button>
        </div>
      </div>
    `;

    card.querySelector('.fav-btn').addEventListener('click', async () => {
      const res = await api(`/api/listeners/${l.id}/favorite`, { method: 'POST' });
      l.isFavorite = res.isFavorite;
      renderListeners();
    });

    card.querySelectorAll('.clickable-profile').forEach((el) => {
      el.addEventListener('click', () => openListenerProfileModal(l));
    });
    card.querySelector('[data-profile="1"]').addEventListener('click', () => openListenerProfileModal(l));
    card.querySelector('[data-call="audio"]').addEventListener('click', () => startCall(l, 'audio'));
    card.querySelector('[data-call="video"]').addEventListener('click', () => startCall(l, 'video'));
    card.querySelector('[data-chat="1"]').addEventListener('click', async () => {
      switchView('chats');
      await openChat(l.id, l);
    });

    grid.appendChild(card);
  });
}

let activeProfileListener = null;

function openListenerProfileModal(listener) {
  activeProfileListener = listener;
  const isOnline = listener.status === 'online';
  $('#lp-avatar').src = listener.avatar || '/avatars/divya.jpg';
  $('#lp-status-dot').className = `status-dot ${esc(listener.status)}`;
  $('#lp-name').textContent = `${listener.name}, ${listener.age}`;
  $('#lp-verified').classList.toggle('hidden', !listener.verified);
  $('#lp-sub').textContent = `${listener.city || 'India'} · ${listener.totalCalls || 0} calls · ${listener.status}`;
  $('#lp-rating').innerHTML = `★ ${listener.rating || 4.8} <span class="muted small">(${listener.ratingCount || 0} reviews)</span>`;
  $('#lp-bio').textContent = listener.bio || 'Friendly listener available for meaningful conversations.';
  $('#lp-fav-btn').textContent = listener.isFavorite ? '♥' : '♡';
  $('#lp-fav-btn').classList.toggle('active', !!listener.isFavorite);
  $('#lp-langs').innerHTML = (listener.languages || []).map((lang) => `<span class="chip lang">${esc(lang)}</span>`).join('');
  $('#lp-topics').innerHTML = (listener.topics || []).map((t) => `<span class="chip">${esc(t)}</span>`).join('');

  const audioBtn = $('#lp-audio-btn');
  const videoBtn = $('#lp-video-btn');
  audioBtn.disabled = !(isOnline && listener.audioEnabled !== false);
  videoBtn.disabled = !(isOnline && listener.videoEnabled !== false);
  $('#lp-audio-rate').textContent = `🪙 ${listener.audioRate}/min`;
  $('#lp-video-rate').textContent = listener.videoEnabled ? `🪙 ${listener.videoRate}/min` : 'Audio Only';

  $('#listener-profile-modal').classList.remove('hidden');
}

async function handleFindBuddy() {
  try {
    const { listeners } = await api('/api/listeners?status=online');
    const pool = (listeners || []).filter((l) => l.status === 'online' && l.audioEnabled !== false);
    if (!pool.length) {
      return showToast('No listeners are online right now — check back soon!', 'error');
    }
    const picked = pool[Math.floor(Math.random() * pool.length)];
    showToast(`🎲 Find a Buddy matched you with ${picked.name}!`, 'info');
    await startCall(picked, 'audio');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSurpriseMatch() {
  try {
    const { listeners } = await api('/api/listeners?status=online');
    const pool = (listeners || []).filter((l) => l.status === 'online' && l.audioEnabled !== false);
    if (!pool.length) {
      return showToast('No listeners are online right now — check back soon!', 'error');
    }
    const myLangs = new Set((state.user?.languages || []).map((x) => x.toLowerCase()));
    const myTopics = new Set((state.user?.topics || []).map((x) => x.toLowerCase()));

    const scored = pool.map((l) => {
      const langHits = (l.languages || []).filter((x) => myLangs.has(x.toLowerCase()));
      const topicHits = (l.topics || []).filter((x) => myTopics.has(x.toLowerCase()));
      return {
        listener: l,
        score: langHits.length * 4 + topicHits.length * 3,
        matchedTags: [...langHits, ...topicHits]
      };
    });

    const maxScore = Math.max(...scored.map((s) => s.score));
    const topMatches = scored.filter((s) => s.score === maxScore);
    const chosen = topMatches[Math.floor(Math.random() * topMatches.length)];

    if (chosen.score > 0) {
      showToast(`✨ Surprise Match: ${chosen.listener.name} (${chosen.matchedTags.slice(0, 3).join(' · ')})`, 'success');
    } else {
      showToast(`✨ Surprise Match connected you with ${chosen.listener.name}!`, 'info');
    }
    await startCall(chosen.listener, 'audio');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function initListenerFilters() {
  $('#btn-find-buddy').addEventListener('click', handleFindBuddy);
  $('#btn-surprise-match').addEventListener('click', handleSurpriseMatch);

  $('#lp-fav-btn').addEventListener('click', async () => {
    if (!activeProfileListener) return;
    const res = await api(`/api/listeners/${activeProfileListener.id}/favorite`, { method: 'POST' });
    activeProfileListener.isFavorite = res.isFavorite;
    $('#lp-fav-btn').textContent = res.isFavorite ? '♥' : '♡';
    $('#lp-fav-btn').classList.toggle('active', !!res.isFavorite);
    renderListeners();
  });
  $('#lp-audio-btn').addEventListener('click', () => {
    if (!activeProfileListener) return;
    const target = activeProfileListener;
    $('#listener-profile-modal').classList.add('hidden');
    startCall(target, 'audio');
  });
  $('#lp-video-btn').addEventListener('click', () => {
    if (!activeProfileListener) return;
    const target = activeProfileListener;
    $('#listener-profile-modal').classList.add('hidden');
    startCall(target, 'video');
  });
  $('#lp-chat-btn').addEventListener('click', async () => {
    if (!activeProfileListener) return;
    const target = activeProfileListener;
    $('#listener-profile-modal').classList.add('hidden');
    switchView('chats');
    await openChat(target.id, target);
  });
  ['#filter-search', '#filter-language', '#filter-topic', '#filter-status'].forEach((sel) => {
    $(sel).addEventListener('input', loadListeners);
    $(sel).addEventListener('change', loadListeners);
  });
  $('#filter-fav-btn').addEventListener('click', () => {
    state.favoritesOnly = !state.favoritesOnly;
    $('#filter-fav-btn').classList.toggle('btn-primary', state.favoritesOnly);
    loadListeners();
  });
  $('#reset-listener-filters').addEventListener('click', () => {
    $('#filter-search').value = '';
    $('#filter-language').value = '';
    $('#filter-topic').value = '';
    $('#filter-status').value = '';
    state.favoritesOnly = false;
    $('#filter-fav-btn').classList.remove('btn-primary');
    loadListeners();
  });
}

/* ---------------- LISTENER STUDIO ---------------- */
function populateStudio() {
  const u = state.user;
  if (!u || u.role !== 'listener') return;
  const labelMap = { online: '● Online', busy: '● Busy', offline: '● Offline' };
  $('#studio-status-label').textContent = labelMap[u.status] || '● Online';
  $('#studio-earned-val').textContent = `💎 ${u.earnedCoins || 0}`;
  $('#studio-calls-val').textContent = u.totalCalls || 0;
  $('#studio-rating-val').textContent = `★ ${u.rating || 5.0}`;

  $('#studio-status').value = u.status || 'online';
  $('#studio-audio-on').checked = u.audioEnabled !== false;
  $('#studio-video-on').checked = u.videoEnabled !== false;
  $('#studio-audio-rate').value = u.audioRate || 15;
  $('#studio-video-rate').value = u.videoRate || 30;
}

function initStudio() {
  $('#studio-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { user } = await api('/api/me', {
        method: 'PUT',
        body: JSON.stringify({
          status: $('#studio-status').value,
          audioEnabled: $('#studio-audio-on').checked,
          videoEnabled: $('#studio-video-on').checked,
          audioRate: Number($('#studio-audio-rate').value),
          videoRate: Number($('#studio-video-rate').value)
        })
      });
      state.user = user;
      populateStudio();
      showToast('Listener Studio settings updated!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* ---------------- COINS & WALLET ---------------- */
async function loadWallet() {
  const data = await api('/api/wallet');
  state.wallet = data;
  if (state.user) {
    state.user.coins = data.coins;
    state.user.earnedCoins = data.earnedCoins;
    syncUserUI();
  }
  renderWallet();
}

function renderPackCards(container, packs, promoInputSel = '#wallet-promo-input') {
  container.innerHTML = packs.map((p) => `
    <div class="pack-card ${p.tag === 'Popular' || p.tag === 'Best Value' ? 'popular' : ''}">
      <span class="pack-tag">${esc(p.tag)}</span>
      <div class="pack-coins">🪙 ${p.coins} Coins</div>
      ${p.bonus ? `<div class="pack-bonus">${esc(p.bonus)}</div>` : '<div class="pack-bonus">&nbsp;</div>'}
      <button type="button" class="btn btn-primary btn-sm" data-pack="${esc(p.id)}">Recharge ₹${p.priceInr}</button>
    </div>
  `).join('');

  container.querySelectorAll('[data-pack]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const promoEl = $(promoInputSel) || $('#wallet-promo-input');
        const promoCode = promoEl ? promoEl.value.trim().toUpperCase() : '';
        const res = await api('/api/wallet/recharge', {
          method: 'POST',
          body: JSON.stringify({ packId: btn.dataset.pack, promoCode })
        });
        state.user.coins = res.coins;
        syncUserUI();
        await loadWallet();
        $('#recharge-modal').classList.add('hidden');
        showToast(`${res.transaction.label} added!`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderWallet() {
  const isListener = state.user?.role === 'listener';
  $('#wallet-view-title').textContent = isListener ? 'Listener Earnings' : 'Coins & Recharge';
  $('#wallet-view-sub').textContent = isListener
    ? 'Track coins earned from calls & gift tips'
    : 'Top up coins for audio & video calls with listeners';
  $('#wallet-hero-label').textContent = isListener ? 'Earned Coin Balance' : 'Available Coin Balance';
  $('#wallet-hero-balance').textContent = isListener
    ? `💎 ${state.wallet.earnedCoins} Coins`
    : `🪙 ${state.wallet.coins} Coins`;

  $('#recharge-packs-section').classList.toggle('hidden', isListener);
  $('#listener-payout-wrap').classList.toggle('hidden', !isListener);

  const promoHint = $('#wallet-promos-hint');
  if (promoHint) {
    const promos = state.wallet.promos || [];
    promoHint.innerHTML = promos.map((pr) => `<button type="button" class="chip lang promo-chip-btn" data-code="${esc(pr.code)}">🎁 ${esc(pr.code)}: +${pr.bonusCoins} 🪙 (Min ₹${pr.minPriceInr})</button>`).join('');
    promoHint.querySelectorAll('.promo-chip-btn').forEach((chip) => {
      chip.addEventListener('click', () => {
        if ($('#wallet-promo-input')) $('#wallet-promo-input').value = chip.dataset.code;
        if ($('#modal-promo-input')) $('#modal-promo-input').value = chip.dataset.code;
        showToast(`Applied promo ${chip.dataset.code} — pick a pack below!`, 'info');
      });
    });
  }

  if (!isListener) {
    renderPackCards($('#coin-packs-grid'), state.wallet.packs || [], '#wallet-promo-input');
  }
  renderPackCards($('#modal-packs-grid'), state.wallet.packs || [], '#modal-promo-input');

  const txList = $('#transactions-list');
  const txs = state.wallet.transactions || [];
  if (!txs.length) {
    txList.innerHTML = '<div class="muted small">No transactions yet.</div>';
    return;
  }
  txList.innerHTML = txs.map((tx) => `
    <div class="tx-row">
      <div>
        <strong>${esc(tx.label)}</strong>
        <div class="muted small">${new Date(tx.createdAt).toLocaleString()}</div>
      </div>
      <span class="tx-amt ${tx.amount >= 0 ? 'pos' : 'neg'}">
        ${tx.amount >= 0 ? `+${tx.amount}` : tx.amount} 🪙
      </span>
    </div>
  `).join('');
}

function initWallet() {
  const openRecharge = () => {
    renderPackCards($('#modal-packs-grid'), state.wallet.packs || [], '#modal-promo-input');
    $('#recharge-modal').classList.remove('hidden');
  };
  $('#quick-recharge-btn').addEventListener('click', openRecharge);
  $('#header-recharge-btn').addEventListener('click', openRecharge);

  $('#request-payout-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/wallet/payout', {
        method: 'POST',
        body: JSON.stringify({ coins: state.wallet.earnedCoins })
      });
      state.user.earnedCoins = res.earnedCoins;
      syncUserUI();
      await loadWallet();
      showToast(res.transaction.label, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* ---------------- LIVE AUDIO & VIDEO CALL ROOM ---------------- */
function playTone(freq = 440, duration = 0.2) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {}
}

function startRingtone() {
  stopRingtone();
  playTone(520, 0.25);
  state.ringtoneTimer = setInterval(() => {
    playTone(520, 0.22);
    setTimeout(() => playTone(660, 0.22), 240);
  }, 1800);
}

function stopRingtone() {
  if (state.ringtoneTimer) {
    clearInterval(state.ringtoneTimer);
    state.ringtoneTimer = null;
  }
}

async function flushPendingIce(pc, queue) {
  if (!pc || !pc.remoteDescription || !pc.remoteDescription.type) return;
  while (queue.length) {
    const cand = queue.shift();
    try {
      await pc.addIceCandidate(new RTCIceCandidate(cand));
    } catch {}
  }
}

function unlockMediaElements() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      const ctx = new Ctx();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    }
  } catch {}
  ['#remote-audio', '#remote-video', '#live-remote-audio', '#live-remote-video'].forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    try {
      el.load();
    } catch {}
  });
}

function attachRemoteMedia(audioEl, videoEl, _stream, track, onVideoVisible) {
  if (!track) return;
  if (track.kind === 'audio' && audioEl) {
    const audioStream = new MediaStream([track]);
    audioEl.srcObject = audioStream;
    audioEl.muted = false;
    audioEl.volume = state.speakerOn ? 1.0 : 0.22;
    audioEl.play().catch(() => {});
  }
  if (track.kind === 'video' && videoEl) {
    const videoStream = new MediaStream([track]);
    videoEl.srcObject = videoStream;
    videoEl.muted = true; // audio plays cleanly via dedicated <audio> element
    videoEl.classList.remove('hidden');
    videoEl.play().catch(() => {});
    if (typeof onVideoVisible === 'function') onVideoVisible();
  }
}

function speakBotGreeting(partner) {
  try {
    if (!window.speechSynthesis || !partner?.isBot) return;
    window.speechSynthesis.cancel();
    const myName = state.user?.name || 'friend';
    const text = `Hey ${myName}! I am ${partner.name}. Glad you called on FrndConnect! How is your day going?`;
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const femaleVoice = voices.find((v) => /female|zira|heera|samantha|google.*english|india/i.test(v.name));
    if (femaleVoice) utter.voice = femaleVoice;
    utter.rate = 0.98;
    utter.pitch = 1.08;
    utter.volume = state.speakerOn ? 1.0 : 0.25;
    window.speechSynthesis.speak(utter);
  } catch {}
}

function toggleFullscreenMode(cardEl, btnEl, isFullFlagKey) {
  const next = !state[isFullFlagKey];
  state[isFullFlagKey] = next;
  cardEl.classList.toggle('call-fullscreen', next);
  if (btnEl) btnEl.textContent = next ? '🗗' : '⛶';
  try {
    if (next && cardEl.requestFullscreen && !document.fullscreenElement) {
      cardEl.requestFullscreen().catch(() => {});
    } else if (!next && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch {}
}

async function startCall(listener, type) {
  unlockMediaElements();
  try {
    const res = await api('/api/calls/start', {
      method: 'POST',
      body: JSON.stringify({ listenerId: listener.id, type })
    });
    openCallModal(res.call, res.listener, true);
  } catch (err) {
    if (err.status === 402) {
      showToast(err.message, 'error');
      renderPackCards($('#modal-packs-grid'), state.wallet.packs || []);
      $('#recharge-modal').classList.remove('hidden');
    } else {
      showToast(err.message, 'error');
    }
  }
}

async function openCallModal(call, partner, isCaller) {
  state.activeCall = call;
  state.activeCallPartner = partner;
  state.gotPeerReady = false;
  state.pendingIce = [];
  state.micMuted = false;
  state.speakerOn = true;
  state.camOff = false;
  state.callFullscreen = false;

  const card = $('#call-modal .call-room-card');
  card.classList.remove('call-fullscreen');
  $('#btn-call-fullscreen').textContent = '⛶';

  $('#call-type-pill').textContent = call.type === 'video' ? '📹 Video Call' : '📞 Audio Call';
  $('#call-timer').textContent = call.status === 'active' ? '00:00' : 'Ringing...';
  const fallbackAvatar = partner.role === 'listener' ? '/avatars/divya.jpg' : '/avatars/karthik.jpg';
  const avatarEl = $('#call-partner-avatar');
  avatarEl.onerror = () => { avatarEl.src = fallbackAvatar; };
  avatarEl.src = partner.avatar || fallbackAvatar;
  $('#call-audio-role-tag').textContent = isCaller ? '🎧 Listener' : '👤 Caller';

  $('#call-partner-name').textContent = partner.name;
  $('#call-partner-sub').textContent = call.status === 'active' ? 'Connected' : 'Calling...';
  $('#call-coins-left').textContent = isCaller ? `🪙 ${state.user.coins}` : `💎 ${state.user.earnedCoins}`;
  $('#call-rate-badge').textContent = `${call.ratePerMin}/min`;
  $('#call-gift-bar').classList.remove('hidden');
  const giftLabel = $('#call-gift-label');
  if (giftLabel) giftLabel.textContent = isCaller ? 'Send Gift:' : 'Send Cheer:';
  $('#btn-call-cam').classList.toggle('hidden', call.type !== 'video');
  $('#btn-call-mute').classList.remove('off');
  $('#btn-call-mute').innerHTML = '🎤 <span>Mute</span>';
  $('#btn-call-speaker').classList.add('active-speaker');
  $('#btn-call-speaker').innerHTML = '🔊 <span>Speaker</span>';
  $('#btn-call-cam').classList.remove('off');
  $('#btn-call-cam').innerHTML = '📷 <span>Cam</span>';

  $('#remote-audio').srcObject = null;
  $('#remote-video').srcObject = null;
  $('#remote-video').classList.add('hidden');
  $('#remote-canvas').classList.add('hidden');
  $('#audio-stage-visual').classList.remove('hidden');
  $('#local-video').srcObject = null;
  $('#local-video').classList.add('hidden');

  $('#call-modal').classList.remove('hidden');

  // Attempt local mic/cam capture (gracefully falls back to receive-only if unavailable)
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      state.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: call.type === 'video' ? { facingMode: 'user' } : false
      });
      if (call.type === 'video') {
        $('#local-video').srcObject = state.localStream;
        $('#local-video').classList.remove('hidden');
        $('#local-video').play().catch(() => {});
      }
    }
  } catch {
    state.localStream = null;
  }

  // Always initialize WebRTC for real peer calls, even if local media was unavailable
  if (!partner.isBot) {
    await setupWebRTC(call, isCaller);
  }

  if (state.activeCall && state.activeCall.status === 'active') {
    onCallConnected();
  }
}

async function setupWebRTC(call, isCaller) {
  if (state.peerConn) {
    state.peerConn.close();
    state.peerConn = null;
  }
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.peerConn = pc;

  if (state.localStream) {
    state.localStream.getTracks().forEach((track) => pc.addTrack(track, state.localStream));
  } else {
    // Allow receiving remote audio/video even if this side has no mic/cam
    pc.addTransceiver('audio', { direction: 'recvonly' });
    if (call.type === 'video') {
      pc.addTransceiver('video', { direction: 'recvonly' });
    }
  }

  pc.ontrack = (ev) => {
    const stream = (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
    attachRemoteMedia($('#remote-audio'), $('#remote-video'), stream, ev.track, () => {
      cancelAnimationFrame(state.callCanvasRaf);
      $('#audio-stage-visual').classList.add('hidden');
      $('#remote-canvas').classList.add('hidden');
    });
  };

  pc.oniceconnectionstatechange = () => {
    const st = pc.iceConnectionState;
    if (st === 'connected' || st === 'completed') {
      $('#call-partner-sub').textContent = 'Live Connected · HD';
    } else if (st === 'disconnected' || st === 'failed') {
      $('#call-partner-sub').textContent = 'Reconnecting...';
      try { pc.restartIce(); } catch {}
    }
  };

  pc.onicecandidate = (ev) => {
    if (ev.candidate) {
      api(`/api/calls/${call.id}/signal`, {
        method: 'POST',
        body: JSON.stringify({ signalType: 'ice', payload: ev.candidate })
      }).catch(() => {});
    }
  };

  // Listener signals readiness so Caller creates offer only after Listener's PC is ready
  if (!isCaller) {
    await api(`/api/calls/${call.id}/signal`, {
      method: 'POST',
      body: JSON.stringify({ signalType: 'ready', payload: true })
    }).catch(() => {});
  } else if (state.gotPeerReady) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await api(`/api/calls/${call.id}/signal`, {
      method: 'POST',
      body: JSON.stringify({ signalType: 'offer', payload: offer })
    }).catch(() => {});
  }
}

function startSimulatedVideoFeed() {
  const canvas = $('#remote-canvas');
  const ctx = canvas.getContext('2d');
  canvas.classList.remove('hidden');
  $('#audio-stage-visual').classList.add('hidden');
  const img = new Image();
  img.src = $('#call-partner-avatar').src;

  let t = 0;
  const draw = () => {
    t += 0.04;
    const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    g.addColorStop(0, '#1e133a');
    g.addColorStop(1, '#3b153c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle animated audio wave bars
    ctx.fillStyle = 'rgba(236, 72, 153, 0.35)';
    for (let i = 0; i < 24; i++) {
      const h = 14 + Math.abs(Math.sin(t + i * 0.45)) * 42;
      ctx.fillRect(40 + i * 24, canvas.height - 22 - h, 10, h);
    }

    if (img.complete) {
      const cx = canvas.width / 2;
      const cy = canvas.height / 2 - 15;
      const r = 96;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4 + Math.sin(t * 2) * 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.7)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    }
    state.callCanvasRaf = requestAnimationFrame(draw);
  };
  draw();
}

function onCallConnected() {
  if (!state.activeCall) return;
  playTone(660, 0.18);
  $('#call-partner-sub').textContent = state.activeCallPartner?.isBot ? 'Live Connected (Demo)' : 'Live Connected';

  if (state.activeCallPartner?.isBot) {
    speakBotGreeting(state.activeCallPartner);
    if (state.activeCall.type === 'video' && $('#remote-video').classList.contains('hidden')) {
      startSimulatedVideoFeed();
    }
  }

  clearInterval(state.callTimerId);
  const startMs = Date.now();
  $('#call-timer').textContent = '00:00';
  state.callTimerId = setInterval(() => {
    const sec = Math.floor((Date.now() - startMs) / 1000);
    $('#call-timer').textContent = formatDuration(sec);
  }, 1000);
}

function cleanupCallRoom(endedCall, reason) {
  clearInterval(state.callTimerId);
  cancelAnimationFrame(state.callCanvasRaf);
  try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch {}
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  $('#call-modal .call-room-card').classList.remove('call-fullscreen');
  state.callFullscreen = false;

  $('#remote-audio').srcObject = null;
  $('#remote-video').srcObject = null;
  $('#local-video').srcObject = null;
  if (state.localStream) {
    state.localStream.getTracks().forEach((t) => t.stop());
    state.localStream = null;
  }
  if (state.peerConn) {
    state.peerConn.close();
    state.peerConn = null;
  }
  state.pendingIce = [];

  const partnerName = $('#call-partner-name').textContent;
  const wasCaller = state.user?.id === endedCall.callerId;
  state.activeCall = null;
  state.activeCallPartner = null;
  $('#call-modal').classList.add('hidden');

  if (reason === 'declined') {
    showToast(`${partnerName} declined the call`, 'info');
    return;
  }
  if (reason === 'insufficient_coins') {
    showToast('Call ended — low coin balance! Recharge to keep talking.', 'error');
  }

  state.lastEndedCall = endedCall;
  $('#summary-partner-line').textContent = `${endedCall.type === 'video' ? 'Video' : 'Audio'} Call with ${partnerName}`;
  $('#summary-duration').textContent = formatDuration(endedCall.durationSec || 0);
  $('#summary-coins').textContent = `🪙 ${endedCall.coinsCharged || 0}`;
  $('#summary-rating-box').classList.toggle('hidden', !wasCaller || !endedCall.connectedAt);
  $$('.star-btn').forEach((b) => b.classList.remove('lit'));
  $('#call-summary-modal').classList.remove('hidden');
}

function initCallControls() {
  $('#btn-call-fullscreen').addEventListener('click', () => {
    toggleFullscreenMode($('#call-modal .call-room-card'), $('#btn-call-fullscreen'), 'callFullscreen');
  });

  $('#btn-call-mute').addEventListener('click', () => {
    state.micMuted = !state.micMuted;
    $('#btn-call-mute').classList.toggle('off', state.micMuted);
    $('#btn-call-mute').innerHTML = state.micMuted ? '🔇 <span>Unmute</span>' : '🎤 <span>Mute</span>';
    if (state.localStream) {
      state.localStream.getAudioTracks().forEach((t) => { t.enabled = !state.micMuted; });
    }
  });

  $('#btn-call-speaker').addEventListener('click', () => {
    state.speakerOn = !state.speakerOn;
    $('#btn-call-speaker').classList.toggle('active-speaker', state.speakerOn);
    $('#btn-call-speaker').classList.toggle('off', !state.speakerOn);
    $('#btn-call-speaker').innerHTML = state.speakerOn ? '🔊 <span>Speaker</span>' : '🔈 <span>Quiet</span>';
    $('#remote-audio').volume = state.speakerOn ? 1.0 : 0.22;
    $('#live-remote-audio').volume = state.speakerOn ? 1.0 : 0.22;
  });

  $('#btn-call-cam').addEventListener('click', () => {
    state.camOff = !state.camOff;
    $('#btn-call-cam').classList.toggle('off', state.camOff);
    $('#btn-call-cam').innerHTML = state.camOff ? '🚫 <span>Cam Off</span>' : '📷 <span>Cam</span>';
    if (state.localStream) {
      state.localStream.getVideoTracks().forEach((t) => { t.enabled = !state.camOff; });
    }
  });

  $('#btn-call-end').addEventListener('click', async () => {
    if (!state.activeCall) return;
    const callId = state.activeCall.id;
    const { call } = await api(`/api/calls/${callId}/end`, { method: 'POST' }).catch(() => ({ call: state.activeCall }));
    cleanupCallRoom(call, 'ended');
    loadWallet();
    loadCallHistory();
  });

  $$('#call-gift-bar .gift-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.activeCall) return;
      try {
        await api(`/api/calls/${state.activeCall.id}/tip`, {
          method: 'POST',
          body: JSON.stringify({ giftId: btn.dataset.gift })
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  $('#btn-accept-call').addEventListener('click', async () => {
    if (!state.incomingCall) return;
    unlockMediaElements();
    stopRingtone();
    const { call, caller } = state.incomingCall;
    $('#incoming-call-modal').classList.add('hidden');
    state.incomingCall = null;

    // If Listener is currently live streaming, end/leave the live stream first so camera & mic are freed
    if (state.activeLiveStream) {
      const liveId = state.activeLiveStream.id;
      const isHost = state.activeLiveStream.hostId === state.user.id;
      await api(`/api/live/${liveId}/${isHost ? 'end' : 'leave'}`, { method: 'POST' }).catch(() => {});
      closeLiveRoomModal();
      loadLiveStreams();
    }

    try {
      const res = await api(`/api/calls/${call.id}/accept`, { method: 'POST' });
      openCallModal(res.call, caller, false);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#btn-decline-call').addEventListener('click', async () => {
    if (!state.incomingCall) return;
    stopRingtone();
    const { call } = state.incomingCall;
    $('#incoming-call-modal').classList.add('hidden');
    state.incomingCall = null;
    await api(`/api/calls/${call.id}/decline`, { method: 'POST' }).catch(() => {});
  });

  $$('.star-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const stars = Number(btn.dataset.star);
      $$('.star-btn').forEach((b) => b.classList.toggle('lit', Number(b.dataset.star) <= stars));
      if (state.lastEndedCall) {
        await api(`/api/calls/${state.lastEndedCall.id}/rate`, {
          method: 'POST',
          body: JSON.stringify({ rating: stars })
        }).catch(() => {});
        showToast(`Rated ${stars} ★ — thanks!`, 'success');
      }
    });
  });

  $('#summary-close-btn').addEventListener('click', () => {
    $('#call-summary-modal').classList.add('hidden');
  });
}

/* ---------------- CALL HISTORY ---------------- */
async function loadCallHistory() {
  const { calls } = await api('/api/calls/history');
  const list = $('#call-history-list');
  if (!calls.length) {
    list.innerHTML = '<div class="empty-state"><div class="empty-icon">📞</div><h3>No calls yet</h3><p class="muted">Start an audio or video call with any online listener!</p></div>';
    return;
  }
  list.innerHTML = calls.map((c) => `
    <div class="history-card">
      <div style="display:flex;align-items:center;gap:12px;">
        <img src="${esc(c.partner?.avatar || '')}" alt="" style="width:44px;height:44px;border-radius:50%;object-fit:cover;" />
        <div>
          <strong>${c.type === 'video' ? '📹' : '📞'} ${esc(c.partner?.name || 'Member')}</strong>
          <div class="muted small">${formatDuration(c.durationSec || 0)} · ${new Date(c.startedAt).toLocaleString()}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <strong style="color:var(--gold);">🪙 ${c.coinsCharged || 0}</strong>
        <div class="muted small">${esc(c.status)}</div>
      </div>
    </div>
  `).join('');
}

/* ---------------- CHATS ---------------- */
async function loadChats() {
  const { chats } = await api('/api/chats');
  state.chats = chats;
  const unread = chats.reduce((s, c) => s + (c.unreadCount || 0), 0);
  const badge = $('#badge-chats');
  badge.textContent = unread;
  badge.classList.toggle('hidden', unread === 0);
  renderChatsList();
}

function renderChatsList() {
  const q = ($('#chat-search').value || '').trim().toLowerCase();
  const list = $('#conversations-list');
  const filtered = state.chats.filter((c) => c.partner.name.toLowerCase().includes(q));
  if (!filtered.length) {
    list.innerHTML = '<div class="muted small" style="padding:18px;text-align:center;">No messages yet. Message a listener from the directory!</div>';
    return;
  }
  list.innerHTML = filtered.map((c) => `
    <button class="conv-item ${c.partner.id === state.activeChatPartnerId ? 'active' : ''}" data-pid="${esc(c.partner.id)}">
      <img src="${esc(c.partner.avatar)}" alt="${esc(c.partner.name)}" />
      <div class="conv-meta">
        <div class="conv-top">
          <strong>${esc(c.partner.name)}</strong>
          ${c.unreadCount ? `<span class="unread-dot">${c.unreadCount}</span>` : `<span class="muted small">${formatTime(c.lastMessage?.createdAt)}</span>`}
        </div>
        <div class="conv-preview">${esc(c.lastMessage?.text || '')}</div>
      </div>
    </button>
  `).join('');

  list.querySelectorAll('.conv-item').forEach((el) => {
    el.addEventListener('click', () => openChat(el.dataset.pid));
  });
}

async function openChat(partnerId, fallbackPartner = null) {
  state.activeChatPartnerId = partnerId;
  $('.chat-layout').classList.add('mobile-chat-open');
  $('#chat-empty-state').classList.add('hidden');
  $('#chat-active-pane').classList.remove('hidden');
  $('#typing-indicator').classList.add('hidden');

  const data = await api(`/api/chats/${partnerId}/messages`);
  const partner = data.partner || fallbackPartner;
  $('#chat-partner-avatar').src = partner.avatar || '';
  $('#chat-partner-name').textContent = partner.name;
  $('#chat-partner-meta').textContent = partner.role === 'listener'
    ? `${partner.status || 'online'} · 📞 ${partner.audioRate}/m · 📹 ${partner.videoRate}/m`
    : partner.city || 'Member';

  const canCall = state.user?.role === 'user' && partner.role === 'listener';
  $('#chat-audio-call-btn').classList.toggle('hidden', !canCall);
  $('#chat-video-call-btn').classList.toggle('hidden', !canCall || partner.videoEnabled === false);
  $('#chat-audio-call-btn').onclick = () => startCall(partner, 'audio');
  $('#chat-video-call-btn').onclick = () => startCall(partner, 'video');

  const box = $('#chat-messages');
  box.innerHTML = '';
  data.messages.forEach(appendMessageBubble);
  await loadChats();
}

function appendMessageBubble(msg) {
  const box = $('#chat-messages');
  if (box.querySelector(`[data-msg-id="${msg.id}"]`)) return;
  const isMe = msg.senderId === state.user.id;
  const row = document.createElement('div');
  row.className = `msg-row ${isMe ? 'me' : 'them'}`;
  row.dataset.msgId = msg.id;
  row.innerHTML = `
    <div class="msg-bubble">${esc(msg.text)}</div>
    <div class="msg-time">${formatTime(msg.createdAt)}</div>
  `;
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

function initChats() {
  $('#chat-search').addEventListener('input', renderChatsList);
  $('#chat-back-btn').addEventListener('click', () => $('.chat-layout').classList.remove('mobile-chat-open'));
  $('#chat-safety-btn').addEventListener('click', () => {
    if (!state.activeChatPartnerId) return;
    $('#safety-partner-name').textContent = $('#chat-partner-name').textContent;
    $('#safety-modal').classList.remove('hidden');
  });
  $('#btn-report-block').addEventListener('click', async () => {
    if (!state.activeChatPartnerId) return;
    await api('/api/safety/report', {
      method: 'POST',
      body: JSON.stringify({ targetId: state.activeChatPartnerId, reason: $('#report-reason').value })
    });
    $('#safety-modal').classList.add('hidden');
    state.activeChatPartnerId = null;
    $('#chat-active-pane').classList.add('hidden');
    $('#chat-empty-state').classList.remove('hidden');
    showToast('User reported and blocked', 'info');
    loadChats();
    if (state.user.role === 'user') loadListeners();
  });

  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (!text || !state.activeChatPartnerId) return;
    input.value = '';
    const { message } = await api(`/api/chats/${state.activeChatPartnerId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text })
    });
    appendMessageBubble(message);
    await loadChats();
  });
}

/* ---------------- PROFILE EDITOR ---------------- */
function populateProfileEditor() {
  const u = state.user;
  if (!u) return;
  $('#prof-avatar-preview').src = u.avatar || '';
  $('#prof-preview-name').textContent = `${u.name}, ${u.age}`;
  $('#prof-preview-role').textContent = u.role === 'listener' ? 'Female Listener' : 'Male User';
  $('#prof-name').value = u.name || '';
  $('#prof-age').value = u.age || 24;
  $('#prof-city').value = u.city || '';
  $('#prof-bio').value = u.bio || '';

  state.editingLangs = new Set(u.languages || []);
  state.editingTopics = new Set(u.topics || []);

  const renderChips = (el, items, set) => {
    el.innerHTML = items.map((t) => `<button type="button" class="interest-toggle ${set.has(t) ? 'selected' : ''}" data-val="${esc(t)}">${esc(t)}</button>`).join('');
    el.querySelectorAll('.interest-toggle').forEach((b) => {
      b.addEventListener('click', () => {
        const val = b.dataset.val;
        if (set.has(val)) set.delete(val);
        else set.add(val);
        b.classList.toggle('selected');
      });
    });
  };
  renderChips($('#lang-picker'), ALL_LANGUAGES, state.editingLangs);
  renderChips($('#topic-picker'), ALL_TOPICS, state.editingTopics);
  loadMySupportTickets().catch(() => {});
}

async function loadMySupportTickets() {
  const box = $('#my-support-list');
  if (!box || !state.user || state.user.role === 'admin') return;
  try {
    const { tickets } = await api('/api/support');
    box.innerHTML = (tickets || []).length
      ? tickets.map((t) => `
        <div class="tx-row">
          <div>
            <strong>#${esc(t.id)} · ${esc(t.subject)}</strong>
            <div class="muted small">${new Date(t.createdAt).toLocaleString()} · Status: <strong>${esc(t.status)}</strong></div>
            ${t.adminReply ? `<div class="small" style="color:var(--online);margin-top:3px;">Admin: ${esc(t.adminReply)}</div>` : ''}
          </div>
          <span class="role-badge">${esc(t.status)}</span>
        </div>
      `).join('')
      : '<div class="muted small">No support tickets submitted yet.</div>';
  } catch {}
}

function initProfile() {
  $('#avatar-upload-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const { avatar } = await api('/api/me/avatar', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: reader.result })
        });
        state.user.avatar = avatar;
        syncUserUI();
        populateProfileEditor();
        showToast('Photo updated!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
    reader.readAsDataURL(file);
  });

  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { user } = await api('/api/me', {
        method: 'PUT',
        body: JSON.stringify({
          name: $('#prof-name').value.trim(),
          age: Number($('#prof-age').value),
          city: $('#prof-city').value.trim(),
          bio: $('#prof-bio').value.trim(),
          languages: Array.from(state.editingLangs),
          topics: Array.from(state.editingTopics)
        })
      });
      state.user = user;
      syncUserUI();
      populateProfileEditor();
      showToast('Profile saved!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  if ($('#support-form')) {
    $('#support-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#support-subject');
      const subject = input.value.trim();
      if (!subject) return;
      try {
        const res = await api('/api/support', {
          method: 'POST',
          body: JSON.stringify({ subject })
        });
        input.value = '';
        showToast(`Support Ticket ${res.ticket.id} submitted!`, 'success');
        loadMySupportTickets();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
}

function initModals() {
  $$('.modal-close').forEach((btn) => {
    btn.addEventListener('click', () => $(`#${btn.dataset.close}`).classList.add('hidden'));
  });
  $$('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && overlay.id !== 'call-modal' && overlay.id !== 'live-room-modal') {
        overlay.classList.add('hidden');
      }
    });
  });
}

/* ---------------- LIVE STREAMS (GO LIVE & WATCH LIVE) ---------------- */
async function loadLiveStreams() {
  const { streams } = await api('/api/live');
  state.liveStreams = streams || [];
  const badge = $('#badge-live');
  badge.textContent = state.liveStreams.length;
  badge.classList.toggle('hidden', state.liveStreams.length === 0);
  if ($('#live-go-btn')) {
    $('#live-go-btn').classList.toggle('hidden', state.user?.role !== 'listener');
  }
  renderLiveStreams();
}

function renderLiveStreams() {
  const grid = $('#live-streams-grid');
  const empty = $('#empty-live');
  if (!grid) return;
  grid.innerHTML = '';

  if (!state.liveStreams.length) {
    grid.classList.add('hidden');
    empty.classList.remove('hidden');
    return;
  }
  grid.classList.remove('hidden');
  empty.classList.add('hidden');

  state.liveStreams.forEach((s) => {
    const card = document.createElement('article');
    card.className = 'live-stream-card';
    card.innerHTML = `
      <div class="live-card-cover">
        <div class="live-card-top-badges">
          <span class="live-pill-badge">🔴 LIVE · ${s.mode === 'video' ? 'VIDEO' : 'AUDIO'}</span>
          <span class="viewer-pill">👁 ${s.viewerCount}</span>
        </div>
        <img src="${esc(s.host.avatar)}" alt="${esc(s.host.name)}" />
      </div>
      <div class="live-card-body">
        <h3>${esc(s.title)}</h3>
        <div class="muted small">${esc(s.host.name)} · ${esc(s.topic)} · 🎁 ${s.totalGifts || 0} 🪙</div>
        <button type="button" class="btn btn-live btn-full" data-join="1">
          ${s.hostId === state.user?.id ? 'Open My Live Room' : 'Join Live Room'}
        </button>
      </div>
    `;
    const joinFn = () => joinLiveStream(s.id);
    card.querySelector('.live-card-cover').addEventListener('click', joinFn);
    card.querySelector('[data-join="1"]').addEventListener('click', joinFn);
    grid.appendChild(card);
  });
}

async function createLiveHostPeer(streamId, viewerId) {
  const existing = state.livePeerConns.get(viewerId);
  if (existing) existing.close();
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.livePeerConns.set(viewerId, pc);
  if (!state.livePendingIce.has(viewerId)) state.livePendingIce.set(viewerId, []);
  if (state.liveLocalStream) {
    state.liveLocalStream.getTracks().forEach((t) => pc.addTrack(t, state.liveLocalStream));
  }
  pc.onicecandidate = (e) => {
    if (e.candidate) {
      api(`/api/live/${streamId}/signal`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId: viewerId, signalType: 'ice', payload: e.candidate })
      }).catch(() => {});
    }
  };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await api(`/api/live/${streamId}/signal`, {
    method: 'POST',
    body: JSON.stringify({ targetUserId: viewerId, signalType: 'offer', payload: offer })
  });
}

function startSimulatedLiveCanvas(avatarSrc) {
  const canvas = $('#live-canvas');
  const ctx = canvas.getContext('2d');
  canvas.classList.remove('hidden');
  $('#live-audio-visual').classList.add('hidden');
  const img = new Image();
  img.src = avatarSrc;
  let t = 0;
  const draw = () => {
    t += 0.04;
    const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    g.addColorStop(0, '#2a133d');
    g.addColorStop(1, '#120c24');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    for (let i = 0; i < 24; i++) {
      const h = 12 + Math.abs(Math.sin(t + i * 0.45)) * 38;
      ctx.fillRect(40 + i * 24, canvas.height - 20 - h, 10, h);
    }
    if (img.complete) {
      const cx = canvas.width / 2;
      const cy = canvas.height / 2 - 12;
      const r = 90;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4 + Math.sin(t * 2) * 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    }
    state.liveCanvasRaf = requestAnimationFrame(draw);
  };
  draw();
}

function appendLiveComment(c) {
  const box = $('#live-comments-list');
  if (box.querySelector(`[data-lc-id="${c.id}"]`)) return;
  const div = document.createElement('div');
  const cls = c.role === 'gift' ? 'gift' : c.role === 'listener' ? 'host' : '';
  div.className = `live-comment-item ${cls}`;
  div.dataset.lcId = c.id;
  div.innerHTML = `<strong>${esc(c.name)}</strong><span>${esc(c.text)}</span>`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function openLiveRoomModal(stream) {
  state.activeLiveStream = stream;
  state.liveMicMuted = false;
  state.liveCamOff = false;
  const isHost = stream.hostId === state.user.id;

  $('#live-room-mode-pill').textContent = stream.mode === 'video' ? '📹 Video Live' : '🎙 Audio Live';
  $('#live-viewer-pill').textContent = `👁 ${stream.viewerCount} watching`;
  $('#live-room-title').textContent = stream.title;
  $('#live-room-host-line').textContent = `${stream.host.name} · ${stream.topic}`;
  $('#live-host-avatar').src = stream.host.avatar;
  $('#live-gifts-total').textContent = `🎁 ${stream.totalGifts || 0} 🪙`;
  $('#live-room-coins').textContent = state.user.role === 'listener'
    ? `💎 ${state.user.earnedCoins || 0}`
    : `🪙 ${state.user.coins || 0}`;

  $('#btn-leave-end-live').textContent = isHost ? 'End Live' : 'Leave';
  $('#live-host-controls').classList.toggle('hidden', !isHost);
  $('#live-viewer-actions').classList.remove('hidden');
  $('#live-1on1-btn').classList.toggle('hidden', isHost);
  const liveGiftLabel = $('#live-gift-label');
  if (liveGiftLabel) liveGiftLabel.textContent = isHost ? 'Host Gift:' : 'Gift:';
  $('#btn-live-cam').classList.toggle('hidden', stream.mode !== 'video');
  $('#btn-live-mute').classList.remove('off');
  $('#btn-live-cam').classList.remove('off');

  const liveShell = $('#live-room-modal .live-room-shell');
  liveShell.classList.add('call-fullscreen');
  state.liveFullscreen = true;
  $('#btn-live-fullscreen').textContent = '🗗';

  $('#live-remote-audio').srcObject = null;
  $('#live-remote-video').srcObject = null;
  $('#live-host-video').srcObject = null;
  $('#live-remote-video').classList.add('hidden');
  $('#live-host-video').classList.add('hidden');
  $('#live-canvas').classList.add('hidden');
  $('#live-audio-visual').classList.remove('hidden');

  const box = $('#live-comments-list');
  box.innerHTML = '';
  (stream.comments || []).forEach(appendLiveComment);

  $('#live-room-modal').classList.remove('hidden');

  if (isHost) {
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        state.liveLocalStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: stream.mode === 'video' ? { facingMode: 'user' } : false
        });
        if (stream.mode === 'video') {
          const hv = $('#live-host-video');
          hv.srcObject = state.liveLocalStream;
          hv.classList.remove('hidden');
          hv.play().catch(() => {});
          $('#live-audio-visual').classList.add('hidden');
        }
      }
    } catch {
      if (stream.mode === 'video') startSimulatedLiveCanvas(stream.host.avatar);
    }
  } else if (stream.mode === 'video' && stream.host?.isBot) {
    startSimulatedLiveCanvas(stream.host.avatar);
  }
}

async function joinLiveStream(streamId) {
  unlockMediaElements();
  try {
    const { stream } = await api(`/api/live/${streamId}/join`, { method: 'POST' });
    await openLiveRoomModal(stream);
  } catch (err) {
    showToast(err.message, 'error');
    loadLiveStreams();
  }
}

function closeLiveRoomModal() {
  cancelAnimationFrame(state.liveCanvasRaf);
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  $('#live-room-modal .live-room-shell').classList.remove('call-fullscreen');
  state.liveFullscreen = false;
  $('#btn-live-fullscreen').textContent = '⛶';
  $('#live-remote-audio').srcObject = null;
  $('#live-remote-video').srcObject = null;
  $('#live-host-video').srcObject = null;
  if (state.liveLocalStream) {
    state.liveLocalStream.getTracks().forEach((t) => t.stop());
    state.liveLocalStream = null;
  }
  for (const pc of state.livePeerConns.values()) {
    pc.close();
  }
  state.livePeerConns.clear();
  state.livePendingIce.clear();
  state.activeLiveStream = null;
  $('#live-room-modal').classList.add('hidden');
}

function initLiveRooms() {
  $('#live-go-btn').addEventListener('click', () => switchView('studio'));
  $('#btn-live-fullscreen').addEventListener('click', () => {
    toggleFullscreenMode($('#live-room-modal .live-room-shell'), $('#btn-live-fullscreen'), 'liveFullscreen');
  });

  $('#go-live-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    unlockMediaElements();
    try {
      const { stream } = await api('/api/live/start', {
        method: 'POST',
        body: JSON.stringify({
          title: $('#live-title-input').value.trim(),
          mode: $('#live-mode-select').value,
          topic: $('#live-topic-select').value
        })
      });
      showToast('You are now LIVE! 🔴', 'success');
      await loadLiveStreams();
      await openLiveRoomModal(stream);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#btn-leave-end-live').addEventListener('click', async () => {
    const stream = state.activeLiveStream;
    if (!stream) return closeLiveRoomModal();
    const isHost = stream.hostId === state.user.id;
    await api(`/api/live/${stream.id}/${isHost ? 'end' : 'leave'}`, { method: 'POST' }).catch(() => {});
    closeLiveRoomModal();
    await loadLiveStreams();
  });

  $('#btn-live-mute').addEventListener('click', () => {
    state.liveMicMuted = !state.liveMicMuted;
    $('#btn-live-mute').classList.toggle('off', state.liveMicMuted);
    $('#btn-live-mute').textContent = state.liveMicMuted ? '🔇' : '🎤';
    if (state.liveLocalStream) {
      state.liveLocalStream.getAudioTracks().forEach((t) => { t.enabled = !state.liveMicMuted; });
    }
  });

  $('#btn-live-cam').addEventListener('click', () => {
    state.liveCamOff = !state.liveCamOff;
    $('#btn-live-cam').classList.toggle('off', state.liveCamOff);
    if (state.liveLocalStream) {
      state.liveLocalStream.getVideoTracks().forEach((t) => { t.enabled = !state.liveCamOff; });
    }
  });

  $('#live-comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#live-comment-input');
    const text = input.value.trim();
    if (!text || !state.activeLiveStream) return;
    input.value = '';
    try {
      const { comment } = await api(`/api/live/${state.activeLiveStream.id}/comment`, {
        method: 'POST',
        body: JSON.stringify({ text })
      });
      appendLiveComment(comment);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $$('.live-gift-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.activeLiveStream) return;
      try {
        const res = await api(`/api/live/${state.activeLiveStream.id}/gift`, {
          method: 'POST',
          body: JSON.stringify({ giftId: btn.dataset.gift })
        });
        if (!res.hostGift) {
          state.user.coins = res.coins;
          syncUserUI();
          $('#live-room-coins').textContent = `🪙 ${state.user.coins}`;
          loadWallet();
        }
      } catch (err) {
        if (err.status === 402) {
          showToast(err.message, 'error');
          renderPackCards($('#modal-packs-grid'), state.wallet.packs || []);
          $('#recharge-modal').classList.remove('hidden');
        } else {
          showToast(err.message, 'error');
        }
      }
    });
  });

  $('#live-1on1-btn').addEventListener('click', async () => {
    const stream = state.activeLiveStream;
    if (!stream) return;
    const host = stream.host;
    const mode = stream.mode === 'video' && host.videoEnabled ? 'video' : 'audio';
    await api(`/api/live/${stream.id}/leave`, { method: 'POST' }).catch(() => {});
    closeLiveRoomModal();
    startCall(host, mode);
  });
}

/* ---------------- ADMIN PANEL ---------------- */
let adminDataCache = null;

async function loadAdminOverview() {
  if (state.user?.role !== 'admin') return;
  try {
    adminDataCache = await api('/api/admin/overview');
    renderAdminDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminDashboard() {
  if (!adminDataCache) return;
  const {
    stats,
    users = [],
    calls = [],
    liveStreams = [],
    transactions = [],
    reports = [],
    supportTickets = [],
    promos = [],
    coinPacks = [],
    pricingConfig = {}
  } = adminDataCache;

  $('#admin-kpi-grid').innerHTML = `
    <div class="glass-card admin-kpi-card"><span class="muted small">Male Users</span><strong>👨 ${stats.totalUsers}</strong></div>
    <div class="glass-card admin-kpi-card"><span class="muted small">Female Listeners</span><strong>👩 ${stats.totalListeners} <span class="small muted">(${stats.onlineListeners} online)</span></strong></div>
    <div class="glass-card admin-kpi-card"><span class="muted small">Active Live / Calls</span><strong>🔴 ${stats.liveNow} · 📞 ${stats.activeCalls || 0}</strong></div>
    <div class="glass-card admin-kpi-card"><span class="muted small">Total Calls</span><strong>📞 ${stats.totalCalls}</strong></div>
    <div class="glass-card admin-kpi-card"><span class="muted small">Revenue (Platform)</span><strong style="color:var(--online);">₹${stats.totalRevenueInr} <span class="small muted">(₹${stats.platformShareInr || 0})</span></strong></div>
    <div class="glass-card admin-kpi-card"><span class="muted small">Open Reports / Tickets</span><strong style="color:${(stats.openReports + (stats.openTickets || 0)) ? '#f87171' : 'var(--text)'};">🚩 ${stats.openReports} · 🎧 ${stats.openTickets || 0}</strong></div>
  `;

  // Users & Listeners list
  const q = ($('#admin-user-search').value || '').trim().toLowerCase();
  const roleFilter = $('#admin-role-filter').value;
  const filteredUsers = users
    .filter((u) => {
      if (!roleFilter) return true;
      if (roleFilter === 'suspended') return !!u.suspended;
      if (roleFilter === 'unverified') return !u.verified;
      return u.role === roleFilter;
    })
    .filter((u) => !q || u.name.toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q) || (u.city || '').toLowerCase().includes(q));

  $('#admin-users-list').innerHTML = filteredUsers.map((u) => `
    <div class="glass-card admin-row">
      <div class="admin-user-left">
        <img src="${esc(u.avatar)}" alt="${esc(u.name)}" />
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong>${esc(u.name)}, ${u.age}</strong>
            <span class="role-badge">${u.role === 'listener' ? 'Female Listener' : 'Male User'}</span>
            ${u.verified ? '<span class="verified-badge" title="Verified">✓</span>' : ''}
            ${u.suspended ? '<span class="role-badge suspended">Suspended</span>' : ''}
          </div>
          <div class="muted small">${esc(u.email)} · ${esc(u.city)}</div>
          <div class="small" style="color:var(--gold);">
            ${u.role === 'listener'
              ? `💎 Earned: ${u.earnedCoins || 0} · 📞 ${u.audioRate}/m · 📹 ${u.videoRate}/m · ${u.status}`
              : `🪙 Coins: ${u.coins || 0}`}
          </div>
        </div>
      </div>
      <div class="admin-actions">
        ${u.role === 'user' ? `<button type="button" class="btn btn-surface btn-sm" data-adm-coins="${esc(u.id)}">+100 🪙</button>` : ''}
        <button type="button" class="btn btn-surface btn-sm" data-adm-edit="${esc(u.id)}">✏️ Edit</button>
        <button type="button" class="btn btn-surface btn-sm" data-adm-verify="${esc(u.id)}" data-val="${u.verified ? '0' : '1'}">${u.verified ? 'Unverify' : '✓ Verify'}</button>
        <button type="button" class="btn ${u.suspended ? 'btn-like' : 'btn-surface'} btn-sm" data-adm-suspend="${esc(u.id)}" data-val="${u.suspended ? '0' : '1'}">${u.suspended ? 'Activate' : 'Suspend'}</button>
        <button type="button" class="btn btn-danger btn-sm" data-adm-del="${esc(u.id)}">Delete</button>
      </div>
    </div>
  `).join('') || '<div class="muted small">No matching users.</div>';

  // Bind user action buttons
  $$('[data-adm-coins]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/users/${b.dataset.admCoins}/update`, { method: 'POST', body: JSON.stringify({ addCoins: 100 }) });
      showToast('+100 Coins credited!', 'success');
      loadAdminOverview();
    };
  });
  $$('[data-adm-edit]').forEach((b) => {
    b.onclick = () => {
      const target = users.find((x) => x.id === b.dataset.admEdit);
      if (!target) return;
      $('#adm-edit-id').value = target.id;
      $('#adm-edit-title').textContent = `✏️ Edit ${target.name}`;
      $('#adm-edit-name').value = target.name || '';
      $('#adm-edit-age').value = target.age || 24;
      $('#adm-edit-city').value = target.city || '';
      $('#adm-edit-bio').value = target.bio || '';
      $('#adm-edit-coins-wrap').classList.toggle('hidden', target.role === 'listener');
      $('#adm-edit-coins').value = target.coins || 0;
      $('#adm-edit-listener-fields').classList.toggle('hidden', target.role !== 'listener');
      $('#adm-edit-audio').value = target.audioRate || 15;
      $('#adm-edit-video').value = target.videoRate || 30;
      $('#adm-edit-status').value = target.status || 'online';
      $('#admin-edit-user-modal').classList.remove('hidden');
    };
  });
  $$('[data-adm-verify]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/users/${b.dataset.admVerify}/update`, { method: 'POST', body: JSON.stringify({ verified: b.dataset.val === '1' }) });
      loadAdminOverview();
    };
  });
  $$('[data-adm-suspend]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/users/${b.dataset.admSuspend}/update`, { method: 'POST', body: JSON.stringify({ suspended: b.dataset.val === '1' }) });
      showToast(b.dataset.val === '1' ? 'Account suspended' : 'Account activated', 'info');
      loadAdminOverview();
    };
  });
  $$('[data-adm-del]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/users/${b.dataset.admDel}`, { method: 'DELETE' });
      showToast('Account deleted', 'info');
      loadAdminOverview();
    };
  });

  // Live Streams & Calls
  $('#admin-live-list').innerHTML = liveStreams.length
    ? liveStreams.map((s) => `
      <div class="glass-card admin-row">
        <div>
          <strong>🔴 ${esc(s.title)}</strong>
          <div class="muted small">Host: ${esc(s.host.name)} · ${s.mode.toUpperCase()} · 👁 ${s.viewerCount} watching · 🎁 ${s.totalGifts} 🪙</div>
        </div>
        <button type="button" class="btn btn-danger btn-sm" data-adm-end-live="${esc(s.id)}">End Stream</button>
      </div>
    `).join('')
    : '<div class="muted small">No live streams running right now.</div>';

  $$('[data-adm-end-live]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/live/${b.dataset.admEndLive}/end`, { method: 'POST' });
      showToast('Live stream ended by Admin', 'info');
      loadAdminOverview();
    };
  });

  $('#admin-calls-list').innerHTML = calls.length
    ? calls.map((c) => `
      <div class="glass-card admin-row">
        <div>
          <strong>${c.type === 'video' ? '📹' : '📞'} ${esc(c.callerName)} → ${esc(c.listenerName)}</strong>
          <div class="muted small">${formatDuration(c.durationSec || 0)} · ${new Date(c.startedAt).toLocaleString()} · Status: <strong>${esc(c.status)}</strong></div>
        </div>
        <div class="admin-actions">
          <strong style="color:var(--gold);">🪙 ${c.coinsCharged || 0}</strong>
          ${(c.status === 'active' || c.status === 'ringing')
            ? `<button type="button" class="btn btn-danger btn-sm" data-adm-end-call="${esc(c.id)}">Force End</button>`
            : ''}
        </div>
      </div>
    `).join('')
    : '<div class="muted small">No calls recorded yet.</div>';

  $$('[data-adm-end-call]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/calls/${b.dataset.admEndCall}/end`, { method: 'POST' });
      showToast('Call terminated by Admin', 'info');
      loadAdminOverview();
    };
  });

  // Pricing & Promos tab
  if ($('#adm-prc-comm')) {
    $('#adm-prc-comm').value = pricingConfig.platformCommissionPct ?? 20;
    $('#adm-prc-coin-val').value = pricingConfig.coinValueInr ?? 1;
    $('#adm-prc-min-audio').value = pricingConfig.minAudioRate ?? 10;
    $('#adm-prc-min-video').value = pricingConfig.minVideoRate ?? 20;
    $('#adm-prc-min-payout').value = pricingConfig.minPayoutCoins ?? 100;
  }
  if ($('#admin-packs-editor')) {
    $('#admin-packs-editor').innerHTML = coinPacks.map((pk, idx) => `
      <div class="admin-pack-edit-row" data-pack-idx="${idx}" data-pack-id="${esc(pk.id)}">
        <div class="field"><label>Coins</label><input type="number" min="10" class="adm-pk-coins" value="${pk.coins}" /></div>
        <div class="field"><label>Price (₹)</label><input type="number" min="10" class="adm-pk-price" value="${pk.priceInr}" /></div>
        <div class="field"><label>Tag</label><input type="text" class="adm-pk-tag" value="${esc(pk.tag || '')}" /></div>
        <div class="field"><label>Bonus Label</label><input type="text" class="adm-pk-bonus" value="${esc(pk.bonus || '')}" placeholder="+50 Bonus" /></div>
      </div>
    `).join('');
  }
  if ($('#admin-promos-list')) {
    $('#admin-promos-list').innerHTML = promos.length
      ? promos.map((pr) => `
        <div class="glass-card admin-row">
          <div>
            <strong>🎁 ${esc(pr.code)}</strong> <span class="role-badge ${pr.active ? '' : 'suspended'}">${pr.active ? 'Active' : 'Paused'}</span>
            <div class="muted small">${esc(pr.title)} · +${pr.bonusCoins} 🪙 · Min Pack ₹${pr.minPriceInr}</div>
          </div>
          <div class="admin-actions">
            <button type="button" class="btn btn-surface btn-sm" data-adm-promo-toggle="${esc(pr.id)}">${pr.active ? 'Pause' : 'Activate'}</button>
            <button type="button" class="btn btn-danger btn-sm" data-adm-promo-del="${esc(pr.id)}">Delete</button>
          </div>
        </div>
      `).join('')
      : '<div class="muted small">No promo codes created yet.</div>';

    $$('[data-adm-promo-toggle]').forEach((b) => {
      b.onclick = async () => {
        await api(`/api/admin/promos/${b.dataset.admPromoToggle}/toggle`, { method: 'POST' });
        loadAdminOverview();
      };
    });
    $$('[data-adm-promo-del]').forEach((b) => {
      b.onclick = async () => {
        await api(`/api/admin/promos/${b.dataset.admPromoDel}`, { method: 'DELETE' });
        showToast('Promo code deleted', 'info');
        loadAdminOverview();
      };
    });
  }

  // Revenue Summary & Payouts
  const payouts = transactions.filter((t) => t.type === 'payout');
  const paidCount = payouts.filter((p) => p.payoutStatus === 'paid').length;
  if ($('#admin-finance-summary')) {
    $('#admin-finance-summary').innerHTML = `
      <h3 style="margin:0 0 8px;">📊 Revenue &amp; Commission Breakdown</h3>
      <div class="studio-stats-row" style="margin:0;">
        <div class="stat-box"><span class="muted small">Gross Recharge</span><strong style="color:var(--online);">₹${stats.totalRevenueInr}</strong></div>
        <div class="stat-box"><span class="muted small">Platform Share (${pricingConfig.platformCommissionPct ?? 20}%)</span><strong style="color:#f472b6;">₹${stats.platformShareInr || 0}</strong></div>
        <div class="stat-box"><span class="muted small">Call Coins Billed</span><strong style="color:var(--gold);">🪙 ${stats.totalCallCoins}</strong></div>
        <div class="stat-box"><span class="muted small">Payouts Pending / Paid</span><strong>${stats.pendingPayouts || 0} / ${paidCount}</strong></div>
      </div>
    `;
  }

  $('#admin-payouts-list').innerHTML = payouts.length
    ? payouts.map((p) => `
      <div class="glass-card admin-row">
        <div>
          <strong>${esc(p.userName)} — ${esc(p.label)}</strong>
          <div class="muted small">${new Date(p.createdAt).toLocaleString()} · Status: <strong>${esc(p.payoutStatus || 'pending')}</strong></div>
        </div>
        <div class="admin-actions">
          ${p.payoutStatus === 'paid'
            ? '<span class="role-badge" style="color:var(--online);">✓ Paid</span>'
            : p.payoutStatus === 'rejected'
              ? '<span class="role-badge suspended">Rejected & Refunded</span>'
              : `<button type="button" class="btn btn-like btn-sm" data-adm-payout="${esc(p.id)}">✓ Mark Paid</button>
                 <button type="button" class="btn btn-danger btn-sm" data-adm-payout-rej="${esc(p.id)}">✕ Reject & Refund</button>`}
        </div>
      </div>
    `).join('')
    : '<div class="muted small">No payout requests yet.</div>';

  $$('[data-adm-payout]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/payouts/${b.dataset.admPayout}/approve`, { method: 'POST' });
      showToast('Payout marked as paid!', 'success');
      loadAdminOverview();
    };
  });
  $$('[data-adm-payout-rej]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/payouts/${b.dataset.admPayoutRej}/reject`, { method: 'POST' });
      showToast('Payout rejected and coins refunded!', 'info');
      loadAdminOverview();
    };
  });

  $('#admin-tx-list').innerHTML = transactions.map((t) => `
    <div class="tx-row">
      <div>
        <strong>${esc(t.userName)}: ${esc(t.label)}</strong>
        <div class="muted small">${new Date(t.createdAt).toLocaleString()}</div>
      </div>
      <span class="tx-amt ${t.amount >= 0 ? 'pos' : 'neg'}">${t.amount >= 0 ? `+${t.amount}` : t.amount} 🪙</span>
    </div>
  `).join('');

  // Support & Help Tickets
  if ($('#admin-support-list')) {
    $('#admin-support-list').innerHTML = supportTickets.length
      ? supportTickets.map((t) => `
        <div class="glass-card admin-row">
          <div style="flex:1;min-width:200px;">
            <strong>🎧 #${esc(t.id)} · ${esc(t.userName)} (${esc(t.userRole)})</strong>
            <div class="small">${esc(t.subject)}</div>
            <div class="muted small">${new Date(t.createdAt).toLocaleString()} · Status: <strong>${esc(t.status)}</strong></div>
            ${t.adminReply ? `<div class="small" style="color:var(--online);margin-top:3px;">Reply: ${esc(t.adminReply)}</div>` : ''}
          </div>
          <div class="admin-actions">
            ${t.status !== 'resolved' ? `
              <input type="text" class="search-input" data-sup-reply-input="${esc(t.id)}" placeholder="Reply to user..." style="width:170px;padding:7px 10px;" />
              <button type="button" class="btn btn-primary btn-sm" data-adm-sup-res="${esc(t.id)}">Resolve</button>
            ` : '<span class="role-badge" style="color:var(--online);">✓ Resolved</span>'}
          </div>
        </div>
      `).join('')
      : '<div class="muted small">No support tickets yet.</div>';

    $$('[data-adm-sup-res]').forEach((b) => {
      b.onclick = async () => {
        const tid = b.dataset.admSupRes;
        const replyInput = $(`[data-sup-reply-input="${tid}"]`);
        const reply = replyInput ? replyInput.value.trim() : '';
        await api(`/api/admin/support/${tid}/resolve`, {
          method: 'POST',
          body: JSON.stringify({ reply: reply || 'Resolved by FrndConnect Support Desk.' })
        });
        showToast(`Ticket ${tid} resolved!`, 'success');
        loadAdminOverview();
      };
    });
  }

  // Safety Reports
  $('#admin-reports-list').innerHTML = reports.length
    ? reports.map((r) => `
      <div class="glass-card admin-row">
        <div>
          <strong>🚩 ${esc(r.reporterName)} reported ${esc(r.targetName)}</strong>
          <div class="muted small">Reason: ${esc(r.reason)} · ${new Date(r.createdAt).toLocaleString()} · Status: <strong>${esc(r.status)}</strong></div>
        </div>
        <div class="admin-actions">
          ${r.status !== 'resolved' ? `
            <button type="button" class="btn btn-surface btn-sm" data-adm-res="${esc(r.id)}">Resolve</button>
            <button type="button" class="btn btn-danger btn-sm" data-adm-res-sus="${esc(r.id)}">Suspend & Resolve</button>
          ` : '<span class="role-badge">Resolved</span>'}
        </div>
      </div>
    `).join('')
    : '<div class="muted small">No safety reports 🎉</div>';

  $$('[data-adm-res]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/reports/${b.dataset.admRes}/resolve`, { method: 'POST', body: JSON.stringify({ suspendTarget: false }) });
      loadAdminOverview();
    };
  });
  $$('[data-adm-res-sus]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/admin/reports/${b.dataset.admResSus}/resolve`, { method: 'POST', body: JSON.stringify({ suspendTarget: true }) });
      showToast('User suspended & report resolved', 'info');
      loadAdminOverview();
    };
  });

  const cfg = adminDataCache.appConfig || {};
  if ($('#adm-cfg-version')) {
    $('#adm-cfg-version').value = cfg.latestApkVersion || '2.5';
    $('#adm-cfg-min-version').value = cfg.minSupportedVersion || '2.0';
    $('#adm-cfg-announcement').value = cfg.announcement || '';
    $('#adm-cfg-support').value = cfg.supportEmail || pricingConfig.grievanceEmail || 'support@frndconnect.app';
    $('#adm-cfg-entity').value = pricingConfig.entityName || 'FrndConnect Interactive Pvt Ltd';
    $('#adm-cfg-officer').value = pricingConfig.grievanceOfficer || 'Admin Compliance Desk';
    $('#adm-cfg-phone').value = pricingConfig.grievancePhone || '+91 44 4812 2026';
    $('#adm-cfg-address').value = pricingConfig.officeAddress || 'Anna Nagar, Chennai - 600040';
    $('#adm-cfg-live').checked = cfg.liveRoomsEnabled !== false;
    $('#adm-cfg-reg').checked = cfg.registrationOpen !== false;
    $('#adm-cfg-force').checked = !!cfg.forceUpdate;
    $('#adm-cfg-maint').checked = !!cfg.maintenanceMode;
  }
}

function downloadCsvFile(filename, rows) {
  const csv = rows.map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function applyAppConfig(cfg) {
  if (!cfg) return;
  const banner = $('#app-announcement-banner');
  if (banner) {
    const text = cfg.maintenanceMode
      ? '🛠 Maintenance notice: some features may be temporarily limited.'
      : (cfg.announcement || '').trim();
    banner.textContent = text;
    banner.classList.toggle('hidden', !text);
  }
  const liveSeg = $('.seg-pill[data-seg="live"]');
  if (liveSeg && state.user?.role !== 'admin') {
    liveSeg.classList.toggle('hidden', cfg.liveRoomsEnabled === false);
  }
}

function initAdmin() {
  $('#admin-refresh-btn').addEventListener('click', loadAdminOverview);
  if ($('#admin-logout-btn')) {
    $('#admin-logout-btn').addEventListener('click', () => $('#logout-btn').click());
  }
  $('#admin-user-search').addEventListener('input', renderAdminDashboard);
  $('#admin-role-filter').addEventListener('change', renderAdminDashboard);

  $$('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.admin-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.adminTab;
      $$('.admin-tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `admin-panel-${tab}`));
    });
  });

  $('#admin-open-add-btn').addEventListener('click', () => {
    $('#admin-add-modal').classList.remove('hidden');
  });

  if ($('#admin-edit-user-form')) {
    $('#admin-edit-user-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const uid = $('#adm-edit-id').value;
      const isListener = !$('#adm-edit-listener-fields').classList.contains('hidden');
      const payload = {
        name: $('#adm-edit-name').value.trim(),
        age: Number($('#adm-edit-age').value),
        city: $('#adm-edit-city').value.trim(),
        bio: $('#adm-edit-bio').value.trim()
      };
      if (isListener) {
        payload.audioRate = Number($('#adm-edit-audio').value || 15);
        payload.videoRate = Number($('#adm-edit-video').value || 30);
        payload.status = $('#adm-edit-status').value;
      } else {
        payload.coins = Number($('#adm-edit-coins').value || 0);
      }
      try {
        await api(`/api/admin/users/${uid}/update`, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        $('#admin-edit-user-modal').classList.add('hidden');
        showToast('User profile updated!', 'success');
        loadAdminOverview();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  if ($('#admin-pricing-form')) {
    $('#admin-pricing-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const packs = [];
      $$('#admin-packs-editor .admin-pack-edit-row').forEach((row) => {
        packs.push({
          id: row.dataset.packId,
          coins: Number(row.querySelector('.adm-pk-coins').value || 100),
          priceInr: Number(row.querySelector('.adm-pk-price').value || 49),
          tag: row.querySelector('.adm-pk-tag').value.trim() || 'Pack',
          bonus: row.querySelector('.adm-pk-bonus').value.trim()
        });
      });
      try {
        await api('/api/admin/pricing', {
          method: 'POST',
          body: JSON.stringify({
            platformCommissionPct: Number($('#adm-prc-comm').value || 20),
            coinValueInr: Number($('#adm-prc-coin-val').value || 1),
            minAudioRate: Number($('#adm-prc-min-audio').value || 10),
            minVideoRate: Number($('#adm-prc-min-video').value || 20),
            minPayoutCoins: Number($('#adm-prc-min-payout').value || 100),
            coinPacks: packs
          })
        });
        showToast('Pricing & Coin Packs updated live!', 'success');
        loadAdminOverview();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  if ($('#admin-promo-form')) {
    $('#admin-promo-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/promos', {
          method: 'POST',
          body: JSON.stringify({
            code: $('#adm-promo-code').value.trim().toUpperCase(),
            bonusCoins: Number($('#adm-promo-bonus').value || 50),
            title: $('#adm-promo-title').value.trim(),
            minPriceInr: Number($('#adm-promo-min').value || 49)
          })
        });
        $('#admin-promo-form').reset();
        showToast('Promo code created!', 'success');
        loadAdminOverview();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  if ($('#admin-export-tx-btn')) {
    $('#admin-export-tx-btn').addEventListener('click', () => {
      const txs = adminDataCache?.transactions || [];
      downloadCsvFile('frndconnect-transactions.csv', [
        ['ID', 'User', 'Type', 'Amount', 'PriceINR', 'Status', 'Label', 'CreatedAt'],
        ...txs.map((t) => [t.id, t.userName, t.type, t.amount, t.priceInr || 0, t.payoutStatus || '', t.label, new Date(t.createdAt).toISOString()])
      ]);
    });
  }
  if ($('#admin-export-calls-btn')) {
    $('#admin-export-calls-btn').addEventListener('click', () => {
      const callsList = adminDataCache?.calls || [];
      downloadCsvFile('frndconnect-calls.csv', [
        ['ID', 'Caller', 'Listener', 'Type', 'DurationSec', 'CoinsCharged', 'Status', 'StartedAt'],
        ...callsList.map((c) => [c.id, c.callerName, c.listenerName, c.type, c.durationSec || 0, c.coinsCharged || 0, c.status, new Date(c.startedAt).toISOString()])
      ]);
    });
  }

  $('#admin-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          role: $('#adm-role').value,
          age: Number($('#adm-age').value),
          name: $('#adm-name').value.trim(),
          city: $('#adm-city').value.trim(),
          email: $('#adm-email').value.trim(),
          audioRate: Number($('#adm-audio-rate').value || 15),
          videoRate: Number($('#adm-video-rate').value || 30)
        })
      });
      $('#admin-add-modal').classList.add('hidden');
      $('#admin-add-form').reset();
      showToast('Account created!', 'success');
      loadAdminOverview();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  if ($('#admin-app-config-form')) {
    $('#admin-app-config-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const { appConfig } = await api('/api/admin/app-config', {
          method: 'POST',
          body: JSON.stringify({
            latestApkVersion: $('#adm-cfg-version').value.trim(),
            minSupportedVersion: $('#adm-cfg-min-version').value.trim(),
            announcement: $('#adm-cfg-announcement').value.trim(),
            supportEmail: $('#adm-cfg-support').value.trim(),
            entityName: $('#adm-cfg-entity')?.value.trim(),
            grievanceOfficer: $('#adm-cfg-officer')?.value.trim(),
            grievancePhone: $('#adm-cfg-phone')?.value.trim(),
            officeAddress: $('#adm-cfg-address')?.value.trim(),
            liveRoomsEnabled: $('#adm-cfg-live').checked,
            registrationOpen: $('#adm-cfg-reg').checked,
            forceUpdate: $('#adm-cfg-force').checked,
            maintenanceMode: $('#adm-cfg-maint').checked
          })
        });
        applyAppConfig(appConfig);
        showToast('APK & Legal Settings saved and broadcast live!', 'success');
        loadAdminOverview();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
}

/* ---------------- BOOTSTRAP ---------------- */
async function bootstrap() {
  initTheme();
  initAuth();
  initNav();
  initListenerFilters();
  initStudio();
  initWallet();
  initCallControls();
  initLiveRooms();
  initAdmin();
  initChats();
  initProfile();
  initModals();

  const params = new URLSearchParams(window.location.search);
  const isAdminMode = params.get('mode') === 'admin';
  if (isAdminMode) {
    const adminBtn = $('#demo-admin-btn');
    if (adminBtn) {
      adminBtn.classList.remove('btn-ghost');
      adminBtn.classList.add('btn-primary');
      adminBtn.textContent = '🛡 Sign In to Admin Panel (admin@frndconnect.app)';
    }
  }

  try {
    const { appConfig } = await api('/api/app-config');
    applyAppConfig(appConfig);
  } catch {}

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  try {
    const { user } = await api('/api/me');
    if (isAdminMode && user.role !== 'admin') {
      return;
    }
    await enterApp(user);
  } catch {}
}

bootstrap();
