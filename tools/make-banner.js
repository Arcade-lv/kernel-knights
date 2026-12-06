// Kernel Knights 88x31 banner for arcade.lv: hand-drawn pixel frames -> animated GIF.
// Zero dependencies: own LZW GIF encoder; PNG contact sheet via node:zlib for reviewing frames.
//   node tools/make-banner.js                  -> public/kernel-88x31.gif
//   node tools/make-banner.js out.gif --sheet  -> also writes sheet.png (4x, all frames) next to it
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const W = 88, H = 31;
const args = process.argv.slice(2);
const OUT = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', 'public', 'kernel-88x31.gif');

// ---------------------------------------------------------------- palette
const PAL = [];
const IDX = {};
function col(name, hex) { IDX[name] = PAL.length; PAL.push(hex); }
col('bg', '#0d0b1e');
col('ground', '#2a2450');
col('ground2', '#1a1636');
col('bvLight', '#ffffff');
col('bvMid', '#c0c0c0');
col('bvDark', '#808080');
col('bvBlack', '#404040');
col('gold', '#ffd23f');
col('goldDk', '#c8961e');
col('white', '#ffffff');
col('text', '#e8e6f5');
col('plume', '#ff4d5e');
col('helm', '#d8dde8');
col('helmDk', '#8a93a8');
col('visor', '#10101c');
col('blue', '#3d7bff');
col('blueDk', '#2a55b3');
col('mail', '#a8b0c0');
col('mailDk', '#5c6478');
col('boot', '#6b4a2b');
col('blade', '#eef2ff');
col('bug', '#2e9e4a');
col('bugLt', '#3cff7a');
col('bugDk', '#1b3a1d');
col('eye', '#ff4d5e');
col('slash', '#bfe3ff');
col('tag', '#7fa6ff');
while (PAL.length < 32) PAL.push('#000000');

// ---------------------------------------------------------------- canvas helpers
function frame() { return new Uint8Array(W * H).fill(IDX.bg); }
function set(f, x, y, c) { if (x >= 0 && y >= 0 && x < W && y < H) f[y * W + x] = IDX[c]; }
function get(f, x, y) { return f[y * W + x]; }
function sprite(f, x0, y0, rows, map) {
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (map[ch]) set(f, x0 + x, y0 + y, map[ch]); }));
}

// ---------------------------------------------------------------- 3x5 pixel font (variable width)
const FONT = {
  K: ['101', '101', '110', '101', '101'],
  E: ['111', '100', '110', '100', '111'],
  R: ['110', '101', '110', '101', '101'],
  N: ['1001', '1101', '1011', '1001', '1001'],
  L: ['100', '100', '100', '100', '111'],
  '.': ['0', '0', '0', '0', '1'],
  A: ['010', '101', '111', '101', '101'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  V: ['101', '101', '101', '101', '010'],
  U: ['101', '101', '101', '101', '111'],
  T: ['111', '010', '010', '010', '010'],
  O: ['010', '101', '101', '101', '010'],
  B: ['110', '101', '110', '101', '110'],
  ' ': ['0', '0', '0', '0', '0'],
};
// 4x6 font for the domain line, so it reads as boldly as the other arcade.lv buttons
const FONT_BIG = {
  K: ['1001', '1010', '1100', '1100', '1010', '1001'],
  E: ['1111', '1000', '1110', '1000', '1000', '1111'],
  R: ['1110', '1001', '1001', '1110', '1010', '1001'],
  N: ['1001', '1101', '1101', '1011', '1011', '1001'],
  L: ['1000', '1000', '1000', '1000', '1000', '1111'],
  '.': ['0', '0', '0', '0', '0', '1'],
  A: ['0110', '1001', '1001', '1111', '1001', '1001'],
  C: ['0111', '1000', '1000', '1000', '1000', '0111'],
  D: ['1110', '1001', '1001', '1001', '1001', '1110'],
  V: ['1001', '1001', '1001', '1001', '0110', '0110'],
};
function textWidth(s, font = FONT) { return [...s].reduce((w, ch) => w + font[ch][0].length + 1, -1); }
// colorAt(x) picks the colour per glyph column, so a shine can sweep across.
function text(f, s, x0, y0, colorAt, font = FONT) {
  let x = x0;
  [...s].forEach((ch, i) => {
    const g = font[ch];
    g.forEach((row, y) => [...row].forEach((b, dx) => { if (b === '1') set(f, x + dx, y0 + y, colorAt(x + dx, i)); }));
    x += g[0].length + 1;
  });
}

// ---------------------------------------------------------------- sprites
const KNIGHT = [
  '...PP....',
  '..HHHH...',
  '.HHHHHH..',
  '.hHHvvv..',
  '.hHHHHH..',
  '..hhhh...',
  '.MMBBBM..',
  'MMBBBBMM.',
  'MMBBBBMM.',
  '.mYYYYm..',
  '..BBbB...',
  '..MM.MM..',
  '..MM.MM..',
  '..mm.mm..',
  '.FFF.FFF.',
];
const KMAP = { P: 'plume', H: 'helm', h: 'helmDk', v: 'visor', B: 'blue', b: 'blueDk', M: 'mail', m: 'mailDk', Y: 'gold', F: 'boot' };

const BUG = [
  ['..GGG..', '.GgGgG.', 'eGGGGGG', '.GgGgG.', '.d.d.d.'],
  ['..GGG..', '.GgGgG.', 'eGGGGGG', '.GgGgG.', 'd.d.d..'],
];
const BUGFLASH = ['..WWW..', '.WWWWW.', 'WWWWWWW', '.WWWWW.', '.W.W.W.'];
const BMAP = { G: 'bug', g: 'bugLt', d: 'bugDk', e: 'eye', W: 'white' };

// Sword poses, relative to the knight's hand (knight x + 7, y + 8).
function sword(f, hx, hy, pose) {
  const B = 'blade', Y = 'gold';
  if (pose === 'ready') {            // held upright in front
    set(f, hx, hy, Y); set(f, hx - 1, hy - 1, Y); set(f, hx, hy - 1, Y); set(f, hx + 1, hy - 1, Y);
    for (let i = 2; i <= 7; i++) set(f, hx, hy - i, B);
  } else if (pose === 'up') {        // wound up high, blade leaning back
    set(f, hx, hy - 2, Y); set(f, hx - 1, hy - 3, Y); set(f, hx + 1, hy - 3, Y);
    for (let i = 1; i <= 6; i++) set(f, hx - Math.floor(i / 2), hy - 3 - i, B);
  } else if (pose === 'mid') {       // diagonal forward
    set(f, hx, hy - 1, Y); set(f, hx, hy - 2, Y); set(f, hx + 1, hy - 1, Y);
    for (let i = 1; i <= 6; i++) set(f, hx + 1 + i, hy - 1 - Math.ceil(i / 2), B);
  } else if (pose === 'strike') {    // level, pointing at the bug
    set(f, hx, hy, Y); set(f, hx + 1, hy - 1, Y); set(f, hx + 1, hy + 1, Y); set(f, hx + 1, hy, Y);
    for (let i = 2; i <= 8; i++) set(f, hx + i, hy, B);
  }
}

function slashArc(f, cx, cy) {
  const pts = [[0, -6], [2, -5], [4, -4], [5, -2], [6, 0], [5, 2], [4, 4]];
  pts.forEach(([dx, dy]) => set(f, cx + dx, cy + dy, 'slash'));
}

function poof(f, cx, cy, stage) {
  const S = 'white', G = 'gold';
  if (stage === 0) {
    [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([x, y]) => set(f, cx + x, cy + y, S));
    [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([x, y]) => set(f, cx + x, cy + y, G));
  } else if (stage === 1) {
    [[-3, 0], [3, 0], [0, -3], [0, 3]].forEach(([x, y]) => set(f, cx + x, cy + y, S));
    [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([x, y]) => set(f, cx + x, cy + y, G));
    set(f, cx, cy, G);
  } else if (stage === 2) {
    [[-4, -1], [4, -1], [-1, -4], [1, 3], [-3, 3], [3, -3]].forEach(([x, y]) => set(f, cx + x, cy + y, G));
  } else {
    [[-5, -2], [5, 0], [0, -5]].forEach(([x, y]) => set(f, cx + x, cy + y, 'goldDk'));
  }
}

// "+1" floating up after a kill
const PLUS1 = ['.1..1', '111.1', '.1..1'];

// ---------------------------------------------------------------- scene
function border(f) {
  for (let x = 0; x < W; x++) { set(f, x, 0, 'bvLight'); set(f, x, H - 1, 'bvBlack'); set(f, x, 1, 'bvMid'); set(f, x, H - 2, 'bvDark'); }
  for (let y = 0; y < H; y++) { set(f, 0, y, 'bvLight'); set(f, W - 1, y, 'bvBlack'); set(f, 1, y, 'bvMid'); set(f, W - 2, y, 'bvDark'); }
  set(f, W - 1, 0, 'bvMid'); set(f, 0, H - 1, 'bvMid');
}

const TITLE = 'KERNEL.ARCADE.LV';
const TW = textWidth(TITLE, FONT_BIG);
const TAG = 'AUTO BATTLER';
const TX = Math.floor((W - TW) / 2), TY = 3;
const KX = 6, KY = 12;              // knight top-left; feet on y = 26
const HAND = [KX + 7, KY + 8];
const GROUND = 27;

// timeline: [bugX or null, swordPose, bugFlash, poofStage, plusY, shineX]
const FRAMES = [];
const approach = [80, 74, 68, 62, 56, 50, 44, 38, 32, 26, 22];
approach.forEach((x, i) => FRAMES.push({ bug: x, leg: i % 2, pose: 'ready', bob: i % 4 < 2 ? 0 : 1 }));
FRAMES.push({ bug: 22, leg: 0, pose: 'up' });
FRAMES.push({ bug: 22, leg: 1, pose: 'mid' });
FRAMES.push({ bug: 22, flash: true, pose: 'strike', slash: true });
FRAMES.push({ poof: 0, pose: 'strike', plus: 0 });
FRAMES.push({ poof: 1, pose: 'ready', plus: 1 });
FRAMES.push({ poof: 2, pose: 'ready', plus: 2, shine: 0 });
FRAMES.push({ poof: 3, pose: 'ready', shine: 1 });
for (let s = 2; s <= 7; s++) FRAMES.push({ pose: 'ready', shine: s, bob: s % 4 < 2 ? 0 : 1 });

function render(fr) {
  const f = frame();
  border(f);
  // ground
  for (let x = 2; x < W - 2; x++) { set(f, x, GROUND, 'ground'); set(f, x, GROUND + 1, x % 3 === 0 ? 'ground' : 'ground2'); }
  // title with optional shine sweep (2px band of white across the gold/white text)
  const shineX = fr.shine == null ? -99 : TX - 4 + fr.shine * 11;
  text(f, TITLE, TX, TY, (x, i) => {
    if (x === shineX || x === shineX + 1) return i < 6 ? 'white' : 'gold';
    return i < 6 ? 'gold' : 'text';
  }, FONT_BIG);
  // tagline, right-hand side above the bug's path
  text(f, TAG, W - 5 - textWidth(TAG), 13, () => 'tag');
  // knight (+ tiny idle bob of the upper body)
  const bob = fr.bob || 0;
  const rows = KNIGHT.map((r, y) => (y <= 10 && bob ? (y === 0 ? '.........' : KNIGHT[y - 1]) : r));
  sprite(f, KX, KY, rows, KMAP);
  sword(f, HAND[0], HAND[1] + (fr.pose === 'ready' ? bob : 0), fr.pose);
  if (fr.slash) slashArc(f, HAND[0] + 7, HAND[1] - 1);
  // bug
  if (fr.bug != null) sprite(f, fr.bug, GROUND - 5, fr.flash ? BUGFLASH : BUG[fr.leg || 0], BMAP);
  if (fr.poof != null) poof(f, 25, GROUND - 3, fr.poof);
  if (fr.plus != null) sprite(f, 24, 13 - fr.plus * 2 + 4, PLUS1, { 1: 'gold' });
  return f;
}

const frames = FRAMES.map(render);
const DELAY = 10; // centiseconds per frame
const delays = frames.map((_, i) => (i === frames.length - 1 ? 60 : i === 13 ? 16 : DELAY));

// ---------------------------------------------------------------- GIF encoder
function lzw(indices, minCode) {
  const clear = 1 << minCode, eoi = clear + 1;
  let codeSize = minCode + 1, next = eoi + 1;
  let dict = new Map();
  const out = [];
  let bitBuf = 0, bitCnt = 0;
  const emit = (code) => {
    bitBuf |= code << bitCnt; bitCnt += codeSize;
    while (bitCnt >= 8) { out.push(bitBuf & 255); bitBuf >>>= 8; bitCnt -= 8; }
  };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * 4096 + k;
    if (dict.has(key)) { prefix = dict.get(key); continue; }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << codeSize) && codeSize < 12) codeSize++;
    } else {
      emit(clear); dict = new Map(); codeSize = minCode + 1; next = eoi + 1;
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (bitCnt > 0) out.push(bitBuf & 255);
  return out;
}

function gif(frames, delays) {
  const bytes = [];
  const push = (...b) => bytes.push(...b);
  const u16 = (n) => push(n & 255, (n >> 8) & 255);
  push(...Buffer.from('GIF89a'));
  u16(W); u16(H);
  push(0xF0 | 4, IDX.bg, 0);                     // global table, 32 colours (2^(4+1))
  PAL.forEach((hex) => push(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)));
  push(0x21, 0xFF, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0); // loop forever
  frames.forEach((f, i) => {
    push(0x21, 0xF9, 4, 0x04, delays[i] & 255, delays[i] >> 8, 0, 0); // disposal: keep
    push(0x2C); u16(0); u16(0); u16(W); u16(H); push(0);
    const minCode = 5;
    push(minCode);
    const data = lzw(f, minCode);
    for (let p = 0; p < data.length; p += 255) {
      const chunk = data.slice(p, p + 255);
      push(chunk.length, ...chunk);
    }
    push(0);
  });
  push(0x3B);
  return Buffer.from(bytes);
}

// ---------------------------------------------------------------- PNG contact sheet (review only)
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function sheet(frames, scale, cols) {
  const rowsN = Math.ceil(frames.length / cols), gap = 4;
  const sw = cols * (W * scale + gap) + gap, sh = rowsN * (H * scale + gap) + gap;
  const rgb = Buffer.alloc(sw * sh * 3, 0x55);
  frames.forEach((f, i) => {
    const ox = gap + (i % cols) * (W * scale + gap), oy = gap + Math.floor(i / cols) * (H * scale + gap);
    for (let y = 0; y < H * scale; y++) for (let x = 0; x < W * scale; x++) {
      const hex = PAL[f[Math.floor(y / scale) * W + Math.floor(x / scale)]];
      const p = ((oy + y) * sw + ox + x) * 3;
      rgb[p] = parseInt(hex.slice(1, 3), 16); rgb[p + 1] = parseInt(hex.slice(3, 5), 16); rgb[p + 2] = parseInt(hex.slice(5, 7), 16);
    }
  });
  return png(sw, sh, rgb);
}

const g = gif(frames, delays);
fs.writeFileSync(OUT, g);
if (args.includes('--sheet')) fs.writeFileSync(path.join(path.dirname(OUT), 'sheet.png'), sheet(frames, 4, 4));
console.log(`${OUT}: ${g.length} bytes, ${frames.length} frames, loop ${delays.reduce((a, b) => a + b, 0) / 100}s, title ${TW}px at x=${TX}`);
