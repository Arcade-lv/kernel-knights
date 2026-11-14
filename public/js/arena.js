// Battle playback: steps the shared sim at 20 ticks/s and draws it at 60fps.
(function () {
  'use strict';
  const W = 640, H = 360;
  const DT = KK.DT;
  const FONT = '8px "Press Start 2P", monospace';
  const SX = (x) => 20 + x;
  const SY = (y) => 252 + y * 0.78;
  const Z = 2; // sprite zoom: sprites are drawn on a 2x pixel grid
  const lerp = (a, b, t) => a + (b - a) * t;
  const px = Art.px, circ = Art.circ;

  // ------------------------------------------------------------------ sound
  const Sfx = {
    ctx: null,
    muted: (function () { try { return localStorage.getItem('kk.muted') === '1'; } catch (e) { return false; } })(),
    last: {},
    init() {
      if (this.ctx) return;
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    },
    toggle() {
      this.muted = !this.muted;
      try { localStorage.setItem('kk.muted', this.muted ? '1' : '0'); } catch (e) {}
      return this.muted;
    },
    tone(type, f0, f1, dur, vol, delay) {
      const a = this.ctx, t = a.currentTime + (delay || 0);
      const o = a.createOscillator(), g = a.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(a.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise(dur, vol, freq) {
      const a = this.ctx, t = a.currentTime;
      const n = Math.floor(a.sampleRate * dur);
      const b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
      s.connect(f).connect(g).connect(a.destination);
      s.start(t);
    },
    play(name) {
      if (this.muted || !this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const now = performance.now();
      if (this.last[name] && now - this.last[name] < 45) return;
      this.last[name] = now;
      switch (name) {
        case 'hit': this.noise(0.08, 0.35, 900); break;
        case 'crit': this.noise(0.12, 0.5, 1800); this.tone('square', 880, 440, 0.08, 0.06); break;
        case 'block': this.tone('square', 1200, 900, 0.06, 0.05); this.tone('triangle', 2400, 1800, 0.05, 0.04); break;
        case 'miss': this.noise(0.1, 0.15, 3000); break;
        case 'bow': this.tone('triangle', 700, 200, 0.12, 0.08); break;
        case 'magic': this.tone('sine', 300, 1200, 0.18, 0.08); break;
        case 'fire': this.noise(0.25, 0.25, 400); break;
        case 'stun': this.tone('square', 200, 120, 0.2, 0.08); break;
        case 'die': this.tone('square', 400, 60, 0.35, 0.07); break;
        case 'heal': [660, 880, 1100].forEach((f, i) => this.tone('sine', f, f, 0.12, 0.06, i * 0.06)); break;
        case 'revive': [440, 660, 880, 1320].forEach((f, i) => this.tone('triangle', f, f, 0.15, 0.07, i * 0.07)); break;
        case 'alarm': this.tone('sawtooth', 600, 400, 0.3, 0.05); this.tone('sawtooth', 600, 400, 0.3, 0.05, 0.35); break;
        case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone('square', f, f, 0.16, 0.05, i * 0.12)); break;
        case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone('square', f, f, 0.2, 0.05, i * 0.15)); break;
        case 'click': this.tone('square', 900, 700, 0.04, 0.04); break;
        case 'buy': this.tone('square', 1300, 1300, 0.05, 0.04); this.tone('square', 1750, 1750, 0.08, 0.04, 0.05); break;
      }
    },
  };
  window.Sfx = Sfx;

  // ------------------------------------------------------------- background
  function makeBackground() {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const R = KK.rng(99);
    const sky = c.createLinearGradient(0, 0, 0, 150);
    sky.addColorStop(0, '#07061a'); sky.addColorStop(1, '#2a1d52');
    c.fillStyle = sky; c.fillRect(0, 0, W, 150);
    for (let i = 0; i < 90; i++) {
      c.globalAlpha = 0.3 + R() * 0.7;
      px(c, R() < 0.15 ? '#9fd7ff' : '#ffffff', R() * W, R() * 120, 1, 1);
    }
    c.globalAlpha = 1;
    circ(c, '#f4f1d0', 560, 44, 15);
    circ(c, '#dcd8b4', 554, 40, 3); circ(c, '#dcd8b4', 565, 50, 2); circ(c, '#dcd8b4', 562, 37, 1.5);
    // distant towers
    c.fillStyle = '#16122e';
    const towers = [[30, 60, 28], [120, 85, 20], [190, 50, 34], [300, 70, 24], [380, 40, 30], [470, 78, 22], [600, 55, 30]];
    for (const [x, top, w] of towers) {
      c.fillRect(x, top, w, 150 - top);
      for (let k = 0; k < w; k += 6) c.fillRect(x + k, top - 4, 4, 4);
      c.fillStyle = '#ffcc55';
      for (let k = 0; k < 3; k++) if (R() < 0.6) c.fillRect(x + 4 + Math.floor(R() * (w - 8)), top + 10 + k * 14, 2, 3);
      c.fillStyle = '#16122e';
    }
    c.fillRect(0, 120, W, 30);
    // back wall
    c.fillStyle = '#3a3550'; c.fillRect(0, 140, W, 96);
    for (let x = 0; x < W; x += 16) c.fillRect(x, 133, 10, 8);
    c.fillStyle = '#2c2840';
    for (let y = 140, row = 0; y < 236; y += 8, row++) {
      c.fillRect(0, y, W, 1);
      for (let x = (row % 2) * 8; x < W; x += 16) c.fillRect(x, y, 1, 8);
    }
    for (let i = 0; i < 40; i++) px(c, '#45405e', R() * W, 141 + R() * 90, 3, 2);
    // server racks in arched alcoves
    for (const rx of RACKS) {
      c.fillStyle = '#1d1a2c';
      c.fillRect(rx - 4, 158, 52, 78);
      c.beginPath(); c.arc(rx + 22, 160, 26, Math.PI, 0); c.fill();
      c.fillStyle = '#121219'; c.fillRect(rx, 162, 44, 72);
      c.fillStyle = '#2a2a38';
      for (let u = 0; u < 9; u++) { c.fillRect(rx + 2, 165 + u * 7, 40, 5); }
      c.fillStyle = '#3d3d50';
      for (let u = 0; u < 9; u++) c.fillRect(rx + 20, 166 + u * 7, 14, 1);
    }
    // banners
    for (const [bx, col] of [[150, '#3d7bff'], [330, '#ffd23f'], [500, '#ff4d5e']]) {
      c.fillStyle = '#6b4220'; c.fillRect(bx - 2, 146, 24, 2);
      c.fillStyle = col; c.fillRect(bx, 148, 20, 40);
      c.beginPath(); c.moveTo(bx, 188); c.lineTo(bx + 10, 196); c.lineTo(bx + 20, 188); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(bx + 14, 148, 6, 40);
      c.fillStyle = '#1d1a2c';
      c.fillRect(bx + 6, 160, 2, 8); c.fillRect(bx + 4, 162, 2, 4); c.fillRect(bx + 12, 160, 2, 8); c.fillRect(bx + 14, 162, 2, 4);
      c.fillRect(bx + 9, 158, 2, 12);
    }
    // torch brackets
    for (const tx of TORCHES) { c.fillStyle = '#5a3a1a'; c.fillRect(tx - 1, 178, 3, 12); c.fillRect(tx - 3, 176, 7, 3); }
    // floor
    c.fillStyle = '#4a4560'; c.fillRect(0, 236, W, H - 236);
    const rows = [236, 243, 251, 261, 273, 287, 303, 321, 342, 365];
    c.fillStyle = '#3a3550';
    for (let i = 0; i < rows.length - 1; i++) {
      c.fillRect(0, rows[i], W, 1);
      const h = rows[i + 1] - rows[i];
      const step = 24 + h * 3;
      for (let x = (i % 2) * step / 2; x < W; x += step) c.fillRect(x, rows[i], 1, h);
    }
    for (let i = 0; i < 70; i++) px(c, '#55506d', R() * W, 240 + R() * 120, 2, 1);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 236, W, 4);
    // network cables across the floor
    c.lineWidth = 2;
    for (const [col, y0, y1] of [['#d4a017', 338, 352], ['#2f6fd6', 346, 334]]) {
      c.strokeStyle = col;
      c.beginPath(); c.moveTo(-5, y0); c.bezierCurveTo(200, y0 + 18, 420, y1 - 18, W + 5, y1); c.stroke();
    }
    const vg = c.createLinearGradient(0, 300, 0, H);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    c.fillStyle = vg; c.fillRect(0, 300, W, 60);
    return cv;
  }
  const RACKS = [60, 236, 410, 560];
  const TORCHES = [24, 206, 384, 616];

  function drawLiveBackground(c, t) {
    for (let r = 0; r < RACKS.length; r++) {
      const rx = RACKS[r];
      for (let u = 0; u < 9; u++) {
        for (let k = 0; k < 3; k++) {
          const h = Math.sin((r * 31 + u * 7 + k * 3) * 12.9898 + Math.floor(t * (2 + k + (u % 3))) * 78.233) * 43758.5453;
          const v = h - Math.floor(h);
          if (v < 0.35) continue;
          px(c, v > 0.93 ? '#ff3355' : v > 0.8 ? '#ffd23f' : '#3cff7a', rx + 5 + k * 4, 166 + u * 7, 2, 2);
        }
      }
    }
    for (let i = 0; i < TORCHES.length; i++) {
      const tx = TORCHES[i];
      const fl = Math.sin(t * 13 + i * 2) * 1.2 + Math.sin(t * 7.3 + i) * 0.8;
      c.globalAlpha = 0.13;
      circ(c, '#ff9a1f', tx, 170, 24 + fl * 2);
      c.globalAlpha = 1;
      circ(c, '#ff5a1f', tx, 172, 4 + fl * 0.4);
      circ(c, '#ffb03f', tx, 171 - Math.abs(fl), 3);
      circ(c, '#fff1a8', tx, 172, 1.5);
    }
  }

  // ------------------------------------------------------------------ arena
  class Arena {
    constructor(canvas) {
      this.cv = canvas;
      canvas.width = W; canvas.height = H;
      this.c = canvas.getContext('2d');
      this.c.imageSmoothingEnabled = false;
      this.bg = makeBackground();
      this.buf = document.createElement('canvas');
      this.buf.width = 160; this.buf.height = 140;
      this.bc = this.buf.getContext('2d');
      this.speed = 1;
      this.running = false;
      this.battle = null;
      this.loop = this.loop.bind(this);
    }

    // opts: { you: team index or -1, title, onEnd(winner), onHud(arena) }
    start(cfg, opts) {
      this.cfg = cfg;
      this.opts = opts || {};
      this.battle = new KK.Battle(cfg);
      this.vis = this.battle.fighters.map((f) => ({
        x: f.x, y: f.y, px: f.x, py: f.y, hp: f.hp, flash: 0, swing: -1, swingKind: 'main', swingDur: 0.3,
        stun: 0, deadT: -1, t: Math.random() * 10, spawn: 0,
      }));
      this.parts = []; this.texts = []; this.projs = [];
      this.acc = 0; this.shake = 0; this.overheat = -1; this.ended = false; this.endT = 0; this.endFired = false;
      this.introT = 0; this.silent = false;
      this.last = performance.now();
      if (!this.running) { this.running = true; requestAnimationFrame(this.loop); }
    }

    stop() { this.running = false; this.battle = null; }

    sfx(name) { if (!this.silent && !this.opts.mute) Sfx.play(name); }

    skip() {
      if (!this.battle || this.battle.done) return;
      this.silent = true;
      while (!this.battle.done) this.handle(this.battle.step());
      this.silent = false;
      this.projs = [];
      this.acc = 0;
      for (let i = 0; i < this.vis.length; i++) {
        const f = this.battle.fighters[i], v = this.vis[i];
        v.px = f.x; v.py = f.y; v.hp = f.hp;
        if (!f.alive && v.deadT < 0) v.deadT = 1;
      }
    }

    loop(now) {
      if (!this.running) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.battle) { this.update(dt); this.render(); }
      requestAnimationFrame(this.loop);
    }

    update(dt) {
      const b = this.battle;
      const sdt = dt * this.speed;
      this.introT += dt;
      if (this.introT > 0.9 && !b.done) {
        this.acc += sdt;
        while (this.acc >= DT && !b.done) {
          for (let i = 0; i < this.vis.length; i++) { this.vis[i].px = b.fighters[i].x; this.vis[i].py = b.fighters[i].y; }
          this.handle(b.step());
          this.acc -= DT;
        }
      }
      if (b.done && !this.ended) {
        this.ended = true;
        this.endT = 0;
        const you = this.opts.you;
        if (you >= 0) this.sfx(b.winner === you ? 'win' : 'lose');
        else this.sfx('win');
      }
      if (this.ended) {
        this.endT += dt;
        if (this.endT > 1.6 && !this.endFired) {
          this.endFired = true;
          if (this.opts.onEnd) this.opts.onEnd(b.winner);
        }
      }
      for (let i = 0; i < this.vis.length; i++) {
        const v = this.vis[i], f = b.fighters[i];
        v.t += sdt;
        v.flash = Math.max(0, v.flash - sdt * 6);
        if (v.swing >= 0) { v.swing += sdt / v.swingDur; if (v.swing >= 1) v.swing = -1; }
        v.stun = Math.max(0, v.stun - sdt);
        if (v.deadT >= 0) v.deadT += sdt;
        v.hp = lerp(v.hp, f.hp, Math.min(1, sdt * 8));
      }
      for (const p of this.parts) {
        p.life -= sdt; p.x += p.vx * sdt; p.y += p.vy * sdt; p.vy += (p.g || 0) * sdt;
      }
      this.parts = this.parts.filter((p) => p.life > 0);
      for (const tx of this.texts) { tx.life -= dt; tx.y += tx.vy * dt; tx.vy *= 0.94; }
      this.texts = this.texts.filter((tx) => tx.life > 0);
      for (const pr of this.projs) {
        pr.t += sdt;
        if (pr.type !== 'arrow' && Math.random() < 0.8) {
          const pos = this.projPos(pr);
          this.parts.push({ x: pos.x, y: pos.y, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10, life: 0.3, max: 0.3,
            col: pr.type === 'fire' ? (Math.random() < 0.5 ? '#ff9a1f' : '#ff3355') : pr.col, s: 2 });
        }
      }
      this.projs = this.projs.filter((pr) => pr.t < pr.dur);
      this.shake = Math.max(0, this.shake - dt * 12);
      if (this.opts.onHud) this.opts.onHud(this);
    }

    fpos(id) {
      const b = this.battle, f = b.fighters[id], v = this.vis[id];
      const a = b.done ? 1 : Math.min(1, this.acc / DT);
      return { x: SX(lerp(v.px, f.x, a)), y: SY(lerp(v.py, f.y, a)) };
    }
    chest(id) {
      const f = this.battle.fighters[id];
      const p = this.fpos(id);
      const h = (Art.HEIGHT[f.kind] || 30) * Z;
      return { x: p.x, y: p.y - h * 0.55 };
    }
    projPos(pr) {
      const p = Math.min(1, pr.t / pr.dur);
      const to = this.chest(pr.d);
      const x = lerp(pr.sx, to.x, p);
      let y = lerp(pr.sy, to.y, p);
      if (pr.type === 'arrow') y -= Math.sin(p * Math.PI) * Math.min(26, Math.abs(to.x - pr.sx) * 0.08);
      return { x, y, p, to };
    }

    text(id, str, col, big) {
      if (this.silent) return;
      const p = this.chest(id);
      const f = this.battle.fighters[id];
      const h = (Art.HEIGHT[f.kind] || 30) * Z;
      this.texts.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y - h * 0.5 - 4, vy: -38, text: str, col, life: 1.0, big });
    }
    burst(x, y, col, n, spd, g) {
      if (this.silent) return;
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * (spd || 60);
        this.parts.push({ x, y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s - 20, g: g == null ? 160 : g,
          life: 0.4 + Math.random() * 0.3, max: 0.7, col, s: Math.random() < 0.3 ? 2 : 1 });
      }
    }

    handle(evs) {
      const F = this.battle.fighters;
      for (const e of evs) {
        switch (e.e) {
          case 'atk': {
            const v = this.vis[e.a];
            v.swing = 0;
            v.swingKind = e.k;
            v.swingDur = e.p ? 0.35 : Math.min(0.32, e.dl * DT + 0.12);
            if (this.silent) break;
            if (e.p) {
              const src = this.chest(e.a);
              const f = F[e.a];
              const col = f.kind === 'mage' ? '#3cff7a' : '#4de1ff';
              this.projs.push({ type: e.p, a: e.a, d: e.d, t: 0, dur: e.dl * DT, sx: src.x + f.face * 8, sy: src.y - 4, col });
              this.sfx(e.p === 'arrow' ? 'bow' : e.p === 'fire' ? 'fire' : 'magic');
            }
            break;
          }
          case 'hit': {
            const v = this.vis[e.d];
            v.flash = 1;
            if (this.silent) break;
            const p = this.chest(e.d);
            let col = '#ffffff', str = String(e.v);
            if (e.k === 'thorns') col = '#ff9a1f';
            else if (e.k === 'splash') col = '#9fd7ff';
            else if (e.m) col = '#c58bff';
            if (e.b) { col = '#8fb4ff'; str = I18n.t('a.block', { n: e.v }); this.sfx('block'); this.burst(p.x, p.y, '#ffffff', 6, 70); }
            if (e.c) { col = '#ffd23f'; str = e.v + '!'; this.shake = Math.max(this.shake, 2.5); this.sfx('crit'); }
            else if (!e.b) this.sfx('hit');
            this.text(e.d, str, col, e.c);
            this.burst(p.x, p.y, e.m ? '#c58bff' : '#ff3355', e.c ? 10 : 5, e.c ? 90 : 60);
            break;
          }
          case 'dodge': {
            const notfound = F[e.d].items && F[e.d].items.aura === 'notfound';
            this.text(e.d, notfound ? '404' : I18n.t('a.miss'), '#cfd8ff');
            this.sfx('miss');
            break;
          }
          case 'stun': {
            this.vis[e.d].stun = e.v;
            this.text(e.d, I18n.t('a.banned'), '#ff3355', true);
            this.shake = Math.max(this.shake, 3);
            this.sfx('stun');
            break;
          }
          case 'heal': {
            this.text(e.d, I18n.t('a.quack', { n: e.v }), '#3cff7a', true);
            const p = this.chest(e.d);
            this.burst(p.x, p.y, '#ffd23f', 12, 50, -40);
            this.sfx('heal');
            break;
          }
          case 'revive': {
            this.vis[e.d].flash = 1;
            this.text(e.d, I18n.t('a.rollback'), '#4de1ff', true);
            if (!this.silent) {
              const p = this.fpos(e.d);
              for (let i = 0; i < 26; i++) {
                this.parts.push({ x: p.x + (Math.random() - 0.5) * 18, y: p.y - Math.random() * 10, vx: 0, vy: -50 - Math.random() * 60,
                  life: 0.8, max: 0.8, col: i % 2 ? '#4de1ff' : '#ffffff', s: 2 });
              }
            }
            this.sfx('revive');
            break;
          }
          case 'die': {
            this.vis[e.d].deadT = 0;
            if (!this.silent) {
              const p = this.chest(e.d);
              this.burst(p.x, p.y, '#cccccc', 14, 70, 60);
              this.burst(p.x, p.y, F[e.d].kind === 'hero' ? F[e.d].color : '#ff3355', 8, 50);
              this.shake = Math.max(this.shake, 2);
            }
            this.sfx('die');
            break;
          }
          case 'overheat':
            this.overheat = 0;
            this.sfx('alarm');
            break;
        }
      }
    }

    render() {
      const c = this.c, b = this.battle, t = performance.now() / 1000;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.imageSmoothingEnabled = false;
      c.drawImage(this.bg, 0, 0);
      drawLiveBackground(c, t);
      if (this.shake > 0) c.translate(Math.round((Math.random() - 0.5) * this.shake * 2), Math.round((Math.random() - 0.5) * this.shake * 2));

      const order = b.fighters.map((f, i) => i).sort((i, j) => {
        const di = this.vis[i].deadT >= 0 ? 0 : 1, dj = this.vis[j].deadT >= 0 ? 0 : 1;
        return di - dj || b.fighters[i].y - b.fighters[j].y;
      });

      for (const i of order) {
        const f = b.fighters[i], v = this.vis[i];
        const p = this.fpos(i);
        const sx = Math.round(p.x), sy = Math.round(p.y);
        const dead = v.deadT >= 0;
        if (dead && f.kind !== 'hero' && v.deadT > 1.2) continue;
        // shadow
        c.globalAlpha = dead ? 0.15 : 0.35;
        c.fillStyle = '#000000';
        c.beginPath(); c.ellipse(sx, sy, f.r * 0.9 * Z, f.r * 0.25 * Z, 0, 0, Math.PI * 2); c.fill();
        c.globalAlpha = 1;
        if (!dead && f.kind === 'hero') Art.drawAura(c, f.items.aura, v.t, sx, sy, Z);

        // sprite into the scratch buffer so it can be flipped and flashed
        const bc = this.bc;
        bc.setTransform(1, 0, 0, 1, 0, 0);
        bc.clearRect(0, 0, 160, 140);
        bc.translate(80, 120);
        if (f.face < 0) bc.scale(-1, 1);
        const anim = { t: v.t, walk: f.moving && f.alive && v.stun <= 0, swing: v.swing, swingKind: v.swingKind };
        if (f.kind === 'hero') Art.drawHero(bc, { items: f.items, color: f.color }, anim);
        else Art.drawMonster(bc, f.kind, anim);
        if (v.flash > 0) {
          bc.setTransform(1, 0, 0, 1, 0, 0);
          bc.globalCompositeOperation = 'source-atop';
          bc.globalAlpha = Math.min(1, v.flash) * 0.85;
          bc.fillStyle = '#ffffff';
          bc.fillRect(0, 0, 160, 140);
          bc.globalAlpha = 1;
          bc.globalCompositeOperation = 'source-over';
        }
        c.save();
        c.translate(sx, sy);
        if (dead) {
          const k = Math.min(1, v.deadT * 4);
          c.rotate(-f.face * k * Math.PI / 2 * 0.95);
          c.globalAlpha = f.kind === 'hero' ? 0.75 : Math.max(0, 1 - Math.max(0, v.deadT - 0.5) / 0.7);
        }
        c.drawImage(this.buf, -80 * Z, -120 * Z, 160 * Z, 140 * Z);
        c.restore();
        c.globalAlpha = 1;

        const h = (Art.HEIGHT[f.kind] || 30) * Z;
        if (!dead && v.stun > 0) {
          for (let s = 0; s < 3; s++) {
            const ang = t * 6 + s * 2.1;
            px(c, '#ffd23f', sx + Math.cos(ang) * 12, sy - h - 4 + Math.sin(ang) * 3, 3, 3);
          }
        }
        if (!dead) {
          const bw = f.boss ? 44 : f.kind === 'hero' ? 26 : f.kind === 'troll' ? 30 : 18;
          const by = sy - h - 7;
          const frac = Math.max(0, f.hp / f.maxHp), shown = Math.max(0, v.hp / f.maxHp);
          px(c, '#000000', sx - bw / 2 - 1, by - 1, bw + 2, 5);
          px(c, '#ffffff', sx - bw / 2, by, Math.round(bw * Math.max(frac, shown)), 3);
          const col = f.kind === 'hero' ? f.color : frac > 0.5 ? '#3cff7a' : frac > 0.25 ? '#ffd23f' : '#ff3355';
          px(c, col, sx - bw / 2, by, Math.round(bw * frac), 3);
        }
      }

      for (const pr of this.projs) {
        const pos = this.projPos(pr);
        if (pr.type === 'arrow') {
          const ahead = this.projPos({ type: pr.type, d: pr.d, sx: pr.sx, sy: pr.sy, dur: pr.dur, t: pr.t + pr.dur * 0.05 });
          c.save();
          c.translate(pos.x, pos.y);
          c.rotate(Math.atan2(ahead.y - pos.y, ahead.x - pos.x));
          c.scale(Z, Z);
          px(c, '#d8dee9', -6, 0, 10, 1);
          px(c, '#ff3355', -7, -1, 2, 3);
          px(c, '#ffffff', 4, 0, 1, 1);
          c.restore();
        } else if (pr.type === 'orb') {
          c.globalAlpha = 0.4; circ(c, pr.col, pos.x, pos.y, 8); c.globalAlpha = 1;
          circ(c, pr.col, pos.x, pos.y, 4); circ(c, '#ffffff', pos.x, pos.y, 2);
        } else {
          c.globalAlpha = 0.5; circ(c, '#ff3355', pos.x, pos.y, 10); c.globalAlpha = 1;
          circ(c, '#ff9a1f', pos.x, pos.y, 6); circ(c, '#fff1a8', pos.x, pos.y, 3);
        }
      }

      for (const p of this.parts) {
        c.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.5)));
        px(c, p.col, p.x, p.y, p.s, p.s);
      }
      c.globalAlpha = 1;

      c.font = FONT;
      c.textAlign = 'center';
      for (const tx of this.texts) {
        c.globalAlpha = Math.min(1, tx.life * 2.5);
        outlined(c, tx.text, Math.round(tx.x), Math.round(tx.y), tx.col);
      }
      c.globalAlpha = 1;

      c.setTransform(1, 0, 0, 1, 0, 0);
      if (this.overheat >= 0) {
        this.overheat += 1 / 60;
        c.fillStyle = 'rgba(255,40,40,' + (0.06 + Math.sin(t * 5) * 0.04) + ')';
        c.fillRect(0, 0, W, H);
        if (this.overheat < 3.5 && Math.floor(t * 3) % 2 === 0) {
          c.font = FONT;
          outlined(c, I18n.t('a.overheat'), W / 2, 40, '#ff3355');
        }
        if (Math.random() < 0.5) this.parts.push({ x: Math.random() * W, y: 360, vx: 0, vy: -40 - Math.random() * 40, life: 1.4, max: 1.4, col: '#ff6a3d', s: 1 });
      }
      if (this.introT < 1.2 && !this.opts.quiet) {
        c.font = '16px "Press Start 2P", monospace';
        c.globalAlpha = Math.min(1, (1.2 - this.introT) * 3);
        const title = typeof this.opts.title === 'function' ? this.opts.title() : this.opts.title;
        outlined(c, this.introT < 0.6 && title ? title : I18n.t('a.fight'), W / 2, 110, '#ffd23f');
        c.globalAlpha = 1;
      }
      if (this.ended && !this.opts.quiet) {
        const you = this.opts.you;
        let msg, col;
        if (b.winner === -1) { msg = I18n.t('a.draw'); col = '#cfd8ff'; }
        else if (you >= 0 && b.teamCount > 2) {
          const pl = b.placing.indexOf(you) + 1;
          msg = pl === 1 ? I18n.t('a.victory') : I18n.t('a.place', { n: pl });
          col = pl === 1 ? '#ffd23f' : pl === 2 ? '#cfd8ff' : '#ff3355';
        }
        else if (you === 0 || you === 1) { msg = I18n.t(b.winner === you ? 'a.victory' : 'a.defeat'); col = b.winner === you ? '#ffd23f' : '#ff3355'; }
        else { msg = I18n.t('a.wins', { name: String(this.opts.names && this.opts.names[b.winner] || b.winner + 1).toUpperCase() }); col = '#ffd23f'; }
        const k = Math.min(1, this.endT * 4);
        c.fillStyle = 'rgba(0,0,0,' + 0.35 * k + ')';
        c.fillRect(0, 130, W, 60);
        // Long names (up to 20 letters) step the banner font down so it stays on screen.
        let size = 24;
        do { c.font = size + 'px "Press Start 2P", monospace'; size -= 4; } while (size >= 12 && c.measureText(msg).width > W - 24);
        c.globalAlpha = k;
        outlined(c, msg, W / 2, 168 + Math.round(size / 4), col);
        c.globalAlpha = 1;
      }
      c.textAlign = 'left';
    }
  }

  function outlined(c, s, x, y, col) {
    c.fillStyle = '#000000';
    c.fillText(s, x - 1, y); c.fillText(s, x + 1, y); c.fillText(s, x, y - 1); c.fillText(s, x, y + 1);
    c.fillText(s, x + 1, y + 1);
    c.fillStyle = col;
    c.fillText(s, x, y);
  }

  window.Arena = Arena;
  window.ArenaBackground = makeBackground;
})();
