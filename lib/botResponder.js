function generateListenerReply(listener, userMessage, caller) {
  const msg = String(userMessage || '').toLowerCase().trim();
  const callerName = caller?.name || 'friend';

  if (/\b(hi|hello|hey|vanakkam|epdi|machan|sis|bro)\b/.test(msg)) {
    return `Hey ${callerName}! I'm doing great 😊 How's your day going? Feel free to hit Audio or Video Call anytime if you want to talk!`;
  }

  if (msg.includes('call') || msg.includes('pesalama') || msg.includes('audio') || msg.includes('video') || msg.includes('free')) {
    if (listener.status === 'online') {
      return `Yes ${callerName}, I'm free and online right now! Tap Audio Call (${listener.audioRate} coins/min) or Video Call (${listener.videoRate} coins/min) whenever you're ready 🎧`;
    }
    return `I'm wrapping something up right now, ${callerName}, but I'll be available shortly!`;
  }

  if (msg.includes('stress') || msg.includes('sad') || msg.includes('lonely') || msg.includes('tired') || msg.includes('work')) {
    return `I hear you, ${callerName}. Some days really drain your energy. If you want to vent over a quick call, I'm right here—no judgement at all 💛`;
  }

  if (msg.includes('tamil') || msg.includes('chennai') || msg.includes('movie') || msg.includes('song')) {
    return `Haha yes!! Always down for Tamil movie & music discussions 😄 Call pannunga, let's catch up properly!`;
  }

  const pools = {
    warm: [
      `That sounds good, ${callerName}! Anytime you feel like talking, just ring me up ✨`,
      `I'm glad you texted! Would you prefer an audio chill session or a quick video catchup today?`
    ],
    playful: [
      `Haha love that energy, ${callerName}! Come on a call—let's chat about it 😄`,
      `Ooh interesting! Tell me the full story on a quick audio call 🎧`
    ],
    calm: [
      `Take your time, ${callerName}. Whenever you feel like talking, I'm just one call away 🌿`,
      `Always happy to listen whenever you need a friendly voice.`
    ]
  };

  const pool = pools[listener.replyStyle] || pools.warm;
  return pool[Math.floor(Math.random() * pool.length)];
}

module.exports = { generateListenerReply };
