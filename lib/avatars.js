// Generates crisp, stylized SVG portrait & lifestyle cards for profiles

const PALETTES = [
  ['#ff5864', '#ff8e53', '#231123'],
  ['#7b2cbf', '#ff6b9d', '#160f29'],
  ['#00b4d8', '#48cae4', '#0b132b'],
  ['#f77f00', '#fcbf49', '#2b1912'],
  ['#2ec4b6', '#cbf3f0', '#0f2027'],
  ['#e63946', '#f4a261', '#1d1e2c'],
  ['#6c63ff', '#b8b5ff', '#14142b'],
  ['#d90429', '#ef233c', '#1a1118'],
  ['#118ab2', '#06d6a0', '#071e22'],
  ['#9b5de5', '#f15bb5', '#1b1126'],
];

const SKIN_TONES = ['#f5cba7', '#e0ac69', '#c68642', '#8d5524', '#fbdcc4', '#d49a6a'];
const HAIR_COLORS = ['#1c1917', '#3b2416', '#5c3317', '#0f172a', '#7c2d12', '#27272a'];

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateAvatarSvg(seed, slide = 0, label = '') {
  const h = hashStr(String(seed));
  const palette = PALETTES[(h + slide * 3) % PALETTES.length];
  const skin = SKIN_TONES[h % SKIN_TONES.length];
  const hair = HAIR_COLORS[(h >> 3) % HAIR_COLORS.length];
  const styleVariant = (h + slide) % 4;

  const [c1, c2, bg] = palette;

  if (slide === 1) {
    // Lifestyle / Vibe Card
    const icons = ['☕', '🎧', '🌅', '✈️', '🎨', '📚', '🌿', '🎸', '📷', '🍜'];
    const emoji = icons[h % icons.length];
    const emoji2 = icons[(h + 5) % icons.length];
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800">
  <defs>
    <linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="55%" stop-color="${c1}" stop-opacity="0.75"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0.9"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="35%" r="55%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="800" fill="url(#g1)"/>
  <rect width="600" height="800" fill="url(#glow)"/>
  <circle cx="120" cy="180" r="140" fill="#ffffff" fill-opacity="0.06"/>
  <circle cx="490" cy="520" r="180" fill="#ffffff" fill-opacity="0.08"/>
  <rect x="85" y="190" width="430" height="360" rx="36" fill="#0d0d14" fill-opacity="0.38" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"/>
  <text x="300" y="340" text-anchor="middle" font-size="110">${emoji}</text>
  <text x="300" y="425" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="26" font-weight="600" fill="#ffffff" fill-opacity="0.92">${escapeXml(label || 'Weekend Mood')}</text>
  <text x="300" y="470" text-anchor="middle" font-size="38" opacity="0.85">${emoji2} ✨</text>
</svg>`;
  }

  if (slide === 2) {
    // Sunset / Polaroid Aesthetic Card
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800">
  <defs>
    <linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="50%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="800" fill="url(#sky)"/>
  <circle cx="300" cy="330" r="135" fill="#fff3b0" fill-opacity="0.9"/>
  <path d="M0 500 Q150 420 310 490 T600 470 L600 800 L0 800 Z" fill="${bg}" fill-opacity="0.65"/>
  <path d="M0 570 Q210 510 400 575 T600 555 L600 800 L0 800 Z" fill="${bg}" fill-opacity="0.9"/>
  <rect x="75" y="130" width="450" height="490" rx="26" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>
  <text x="300" y="695" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="600" fill="#ffffff" fill-opacity="0.85">${escapeXml(label || 'Golden Hour')}</text>
</svg>`;
  }

  // Slide 0: Stylized Illustrated Portrait
  const sLower = String(seed || '').toLowerCase();
  const isFemale = /(divya|priya|aishwarya|sneha|keerthana|nandini|roshni|maya|listener|female|woman)/.test(sLower);
  const isMale = /(karthik|vikram|arjun|rohan|tarun|user|male|man)/.test(sLower) && !isFemale;
  const isLongHair = isFemale ? true : (!isMale && (styleVariant === 0 || styleVariant === 2));
  const hasBeard = isFemale ? false : (styleVariant === 1);
  const hasGlasses = (h % 4) === 0;
  const shirtColor = c1;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="60%" stop-color="${c1}" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="40%" r="48%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="800" fill="url(#bgGrad)"/>
  <rect width="600" height="800" fill="url(#halo)"/>
  <circle cx="480" cy="140" r="95" fill="#ffffff" fill-opacity="0.08"/>
  <circle cx="110" cy="240" r="65" fill="#ffffff" fill-opacity="0.07"/>

  <!-- Back hair for long hair styles -->
  ${isLongHair ? `<ellipse cx="300" cy="340" rx="135" ry="175" fill="${hair}"/>` : ''}

  <!-- Shoulders / Outfit -->
  <path d="M110 800 C115 615, 195 555, 300 555 C405 555, 485 615, 490 800 Z" fill="${shirtColor}"/>
  <path d="M235 555 Q300 615 365 555" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="5"/>

  <!-- Neck -->
  <rect x="262" y="460" width="76" height="110" rx="34" fill="${skin}"/>
  <path d="M262 490 Q300 520 338 490" fill="#000000" fill-opacity="0.12"/>

  <!-- Ears -->
  <circle cx="198" cy="365" r="24" fill="${skin}"/>
  <circle cx="402" cy="365" r="24" fill="${skin}"/>

  <!-- Head -->
  <ellipse cx="300" cy="355" rx="102" ry="126" fill="${skin}"/>

  <!-- Hair Top -->
  ${isLongHair
    ? `<path d="M192 340 C192 225, 250 198, 308 198 C375 198, 412 245, 408 340 C385 275, 345 255, 295 268 C250 278, 220 295, 192 340 Z" fill="${hair}"/>`
    : `<path d="M196 325 C192 220, 245 195, 305 195 C370 195, 408 235, 404 325 C382 275, 345 262, 300 264 C252 264, 218 282, 196 325 Z" fill="${hair}"/>`
  }

  <!-- Eyebrows -->
  <path d="M235 322 Q257 312 278 320" fill="none" stroke="${hair}" stroke-width="7" stroke-linecap="round"/>
  <path d="M322 320 Q343 312 365 322" fill="none" stroke="${hair}" stroke-width="7" stroke-linecap="round"/>

  <!-- Eyes -->
  <ellipse cx="257" cy="350" rx="11" ry="13" fill="#18181b"/>
  <ellipse cx="343" cy="350" rx="11" ry="13" fill="#18181b"/>
  <circle cx="261" cy="345" r="4" fill="#ffffff"/>
  <circle cx="347" cy="345" r="4" fill="#ffffff"/>

  ${hasGlasses ? `
  <g stroke="#18181b" stroke-width="5" fill="#ffffff" fill-opacity="0.12">
    <rect x="225" y="328" width="64" height="44" rx="14"/>
    <rect x="311" y="328" width="64" height="44" rx="14"/>
    <line x1="289" y1="348" x2="311" y2="348"/>
  </g>` : ''}

  <!-- Nose -->
  <path d="M300 352 Q308 380 294 390" fill="none" stroke="#000000" stroke-opacity="0.22" stroke-width="5" stroke-linecap="round"/>

  <!-- Smile -->
  <path d="M268 416 Q300 442 332 416" fill="none" stroke="#881337" stroke-width="6" stroke-linecap="round"/>

  ${hasBeard ? `
  <path d="M204 385 C208 465, 252 496, 300 496 C348 496, 392 465, 396 385 C376 425, 345 446, 300 446 C255 446, 224 425, 204 385 Z" fill="${hair}" fill-opacity="0.72"/>
  <path d="M270 416 Q300 440 330 416" fill="none" stroke="#ffffff" stroke-opacity="0.85" stroke-width="5" stroke-linecap="round"/>
  ` : ''}
</svg>`;
}

module.exports = { generateAvatarSvg };
