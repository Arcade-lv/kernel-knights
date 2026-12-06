// Kernel Knights - shared game data and deterministic battle simulation.
// Loaded by the Node server (require) and by the browser (window.KK).
// Only + - * / Math.sqrt Math.floor are used in the sim so every JS engine
// produces the same fight from the same seed.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KK = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TPS = 20;
  const DT = 1 / TPS;
  const ARENA_W = 600;
  const ARENA_H = 120;
  const SUDDEN_DEATH = 40 * TPS;
  const MAX_TICKS = 120 * TPS;
  const MATCH_WINS = 3;

  // ---------------------------------------------------------------- items
  // Stat keys: hp, armor, dodge, crit, critMult, regen, lifesteal, thorns,
  // move (pct), haste (pct attack speed), dmgPct, magicPct, block, drain
  const ITEMS = {
    weapon: [
      { id: 'stick', name: 'Stick of Hello World', cost: 0, desc: 'Everyone starts somewhere.',
        w: { dmg: [5, 8], cd: 1.0, range: 26 } },
      { id: 'sword', name: 'Patchblade', cost: 4, desc: 'Reliable blade. +5% crit.',
        stats: { crit: 0.05 }, w: { dmg: [10, 14], cd: 1.0, range: 28 } },
      { id: 'flail', name: 'Spaghetti Flail', cost: 5, desc: 'Wild damage. Cleaves everyone in reach for 60%.',
        w: { dmg: [4, 24], cd: 1.15, range: 30, cleave: 0.6 } },
      { id: 'dagger', name: 'Zero-Day Dagger', cost: 6, desc: 'Very fast. +20% crit, +50% crit damage.',
        stats: { crit: 0.2, critMult: 0.5 }, w: { dmg: [5, 8], cd: 0.55, range: 24 } },
      { id: 'spear', name: 'Spear of Ping', cost: 6, desc: 'Long reach. Ignores 50% armour.',
        w: { dmg: [11, 15], cd: 1.1, range: 70, pen: 0.5 } },
      { id: 'bow', name: 'Broadband Longbow', cost: 7, desc: 'Ranged. Fast downloads, fast arrows.',
        w: { dmg: [9, 13], cd: 0.95, range: 260, proj: 'arrow' } },
      { id: 'hammer', name: 'Ban Hammer', cost: 8, desc: 'Slow and huge. 30% chance to stun for 1s.',
        w: { dmg: [20, 28], cd: 1.85, range: 28, stun: { ch: 0.3, dur: 1 } } },
      { id: 'staff', name: 'Staff of Stack Overflow', cost: 9, desc: 'Magic orbs ignore armour, splash 50% nearby.',
        w: { dmg: [11, 15], cd: 1.45, range: 220, proj: 'orb', magic: true, splash: { r: 55, pct: 0.5 } } },
    ],
    offhand: [
      { id: 'none', name: 'Empty Hand', cost: 0, desc: 'Free real estate.' },
      { id: 'buckler', name: 'CAPTCHA Buckler', cost: 3, desc: '15% block, +8% dodge.',
        stats: { block: 0.15, dodge: 0.08 } },
      { id: 'duck', name: 'Rubber Debug Duck', cost: 5, desc: '+1 HP/s. Heals 30% once when below 30% HP.',
        stats: { regen: 1 }, lastStand: 0.3 },
      { id: 'shield', name: 'Firewall Shield', cost: 6, desc: '35% block, +20 armour.',
        stats: { block: 0.35, armor: 20 } },
      { id: 'fork', name: 'fork() Dagger', cost: 6, desc: 'Spawns a second melee attack process.',
        off: { dmg: [5, 8], cd: 0.6, range: 26 } },
      { id: 'tome', name: 'Tome of RTFM', cost: 7, desc: 'Every 4s hurls a magic fireball.',
        spell: { dmg: [12, 17], cd: 4, range: 300, proj: 'fire' } },
    ],
    armor: [
      { id: 'hoodie', name: 'Hoodie of Anonymity', cost: 0, desc: '+6% dodge, +10% move speed.',
        stats: { dodge: 0.06, move: 0.1 } },
      { id: 'leather', name: 'Leather of Least Privilege', cost: 3, desc: '+30 HP, +10 armour.',
        stats: { hp: 30, armor: 10 } },
      { id: 'robe', name: 'Cloud Robe', cost: 5, desc: '+20 HP, +35% magic damage, +2 HP/s.',
        stats: { hp: 20, magicPct: 0.35, regen: 2 } },
      { id: 'chain', name: 'RAID-1 Chainmail', cost: 6, desc: '+55 HP, +22 armour. Mirrored links.',
        stats: { hp: 55, armor: 22 } },
      { id: 'spiked', name: 'Rate-Limiter Spikes', cost: 7, desc: '+40 HP, +15 armour, reflects 25% melee damage.',
        stats: { hp: 40, armor: 15, thorns: 0.25 } },
      { id: 'plate', name: 'Legacy Plate', cost: 10, desc: '+100 HP, +40 armour. -25% move, -10% attack speed.',
        stats: { hp: 100, armor: 40, move: -0.25, haste: -0.1 } },
    ],
    aura: [
      { id: 'noaura', name: 'No Aura', cost: 0, desc: 'Just vibes.' },
      { id: 'uptime', name: 'Aura of Uptime', cost: 5, desc: '+3 HP/s. 99.9% alive.',
        stats: { regen: 3 } },
      { id: 'notfound', name: '404 Aura', cost: 5, desc: '+18% dodge. Target not found.',
        stats: { dodge: 0.18 } },
      { id: 'overclock', name: 'Overclock Aura', cost: 6, desc: '+40% attack speed. Runs hot: -1 HP/s.',
        stats: { haste: 0.4, drain: 1 } },
      { id: 'ddos', name: 'DDoS Aura', cost: 6, desc: 'Foes close by take 2 dmg/s and attack 15% slower.',
        ddos: { r: 80, dps: 2, slow: 0.15 } },
      { id: 'vamp', name: 'Vampiric Bloatware', cost: 7, desc: 'Heal for 30% of damage dealt.',
        stats: { lifesteal: 0.3 } },
      { id: 'root', name: 'Root Access', cost: 7, desc: 'sudo crit: +25% crit, +50% crit damage.',
        stats: { crit: 0.25, critMult: 0.5 } },
      { id: 'rollback', name: 'Rollback Aura', cost: 9, desc: 'Once per fight, restore from backup at 35% HP.',
        revive: 0.35 },
    ],
  };
  const SLOTS = ['weapon', 'offhand', 'armor', 'aura'];
  const SLOT_NAMES = { weapon: 'Weapon', offhand: 'Off-hand', armor: 'Armour', aura: 'Aura' };
  const ITEM = {};
  for (const s of SLOTS) for (const it of ITEMS[s]) { it.slot = s; ITEM[it.id] = it; }
  const DEFAULT_LOADOUT = { weapon: 'stick', offhand: 'none', armor: 'hoodie', aura: 'noaura' };

  const PERKS = [
    { id: 'vigor', name: 'Protein Patch', desc: '+15% max HP', stats: { hpPct: 0.15 } },
    { id: 'thick', name: 'Thick Client', desc: '+25 max HP', stats: { hp: 25 } },
    { id: 'sharp', name: 'Sharpened Bits', desc: '+12% damage', stats: { dmgPct: 0.12 } },
    { id: 'caffeine', name: 'Caffeine Drip', desc: '+12% attack speed', stats: { haste: 0.12 } },
    { id: 'lucky', name: 'Lucky Packet', desc: '+7% crit chance', stats: { crit: 0.07 } },
    { id: 'kernel', name: 'Hardened Kernel', desc: '+10 armour', stats: { armor: 10 } },
    { id: 'cursor', name: 'Slippery Cursor', desc: '+5% dodge', stats: { dodge: 0.05 } },
    { id: 'hotfix', name: 'Hotfix', desc: '+2.5 HP/s regen', stats: { regen: 2.5 } },
    { id: 'leech', name: 'Leech Script', desc: '+6% lifesteal', stats: { lifesteal: 0.06 } },
    { id: 'greed', name: 'Crypto Miner', desc: '+4 gold budget', budget: 4 },
  ];
  const PERK = {};
  for (const p of PERKS) PERK[p.id] = p;

  // ------------------------------------------------------------- monsters
  const MONSTERS = {
    bug:      { name: 'Bug', hp: 22, dmg: [3, 5], cd: 0.8, range: 18, move: 110, r: 7, cost: 1, from: 1 },
    goblin:   { name: 'Script Kiddie', hp: 48, dmg: [5, 8], cd: 1.0, range: 22, move: 85, r: 9, cost: 2, from: 1 },
    bat:      { name: 'Spam Bat', hp: 28, dmg: [4, 6], cd: 0.7, range: 18, move: 140, r: 7, dodge: 0.2, cost: 2, from: 2 },
    skeleton: { name: 'Deprecated Skeleton', hp: 75, dmg: [7, 10], cd: 1.2, range: 24, move: 70, r: 9, armor: 15, cost: 3, from: 3 },
    archer:   { name: 'Phishing Archer', hp: 40, dmg: [5, 8], cd: 1.2, range: 240, proj: 'arrow', move: 70, r: 9, cost: 3, from: 4 },
    mage:     { name: 'Malware Mage', hp: 40, dmg: [6, 9], cd: 1.8, range: 210, proj: 'orb', magic: true, move: 60, r: 9, cost: 4, from: 6 },
    troll:    { name: 'Comment Troll', hp: 160, dmg: [11, 16], cd: 1.8, range: 28, move: 50, r: 15, armor: 10, regen: 2, cost: 7, from: 8 },
    trojan:   { name: 'Trojan Horse', hp: 260, dmg: [12, 18], cd: 1.6, range: 30, move: 45, r: 22, armor: 15, boss: true },
    dragon:   { name: 'Ransomware Dragon', hp: 330, dmg: [9, 13], cd: 1.9, range: 170, proj: 'fire', magic: true,
                splash: { r: 60, pct: 0.5 }, move: 40, r: 28, armor: 15, boss: true },
  };

  // ------------------------------------------------------------------ rng
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // -------------------------------------------------------------- helpers
  function loadoutCost(items) {
    let c = 0;
    for (const s of SLOTS) c += ITEM[items[s]] ? ITEM[items[s]].cost : 0;
    return c;
  }
  function sanitizeLoadout(items) {
    const out = {};
    for (const s of SLOTS) {
      const it = items && ITEM[items[s]];
      out[s] = it && it.slot === s ? it.id : DEFAULT_LOADOUT[s];
    }
    return out;
  }
  function perkBudget(perks) {
    let b = 0;
    for (const id of perks || []) if (PERK[id] && PERK[id].budget) b += PERK[id].budget;
    return b;
  }
  // Gold available in round/wave n (1-based).
  function duelBudget(round) { return Math.min(40, 18 + 4 * (round - 1)); }
  function waveBudget(wave) { return Math.min(40, 16 + 3 * (wave - 1)); }

  function rollPerks(rand, n, owned) {
    const pool = PERKS.map((p) => p.id);
    const out = [];
    while (out.length < n && pool.length) {
      const i = Math.floor(rand() * pool.length);
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }

  // Bots spend most of their gold, picking slots in random order.
  function botLoadout(rand, budget) {
    const order = SLOTS.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = order[i]; order[i] = order[j]; order[j] = t;
    }
    const out = Object.assign({}, DEFAULT_LOADOUT);
    let left = budget;
    order.forEach((slot, idx) => {
      const slotsLeft = order.length - idx - 1;
      const cap = left - (slotsLeft > 0 ? Math.floor(left * 0.25 * (slotsLeft / 3)) : 0);
      const opts = ITEMS[slot].filter((it) => it.cost <= cap);
      let total = 0;
      for (const it of opts) total += it.cost + 2;
      let r = rand() * total;
      let pick = opts[0];
      for (const it of opts) { r -= it.cost + 2; if (r <= 0) { pick = it; break; } }
      out[slot] = pick.id;
      left -= pick.cost;
    });
    return out;
  }

  // Waves are fixed per wave number, so everyone faces the same wave N.
  function makeWave(n) {
    const rand = rng(n * 7919 + 13);
    let scale = 1 + 0.06 * (n - 1);
    for (let i = 20; i < n; i++) scale *= 1.05;
    const out = [];
    let points = 2 + Math.floor(n * 1.1);
    if (n % 10 === 0) { out.push({ kind: 'dragon', scale }); points = Math.floor(points * 0.4); }
    else if (n % 5 === 0) { out.push({ kind: 'trojan', scale }); points = Math.floor(points * 0.5); }
    const kinds = Object.keys(MONSTERS).filter((k) => !MONSTERS[k].boss && MONSTERS[k].from <= n);
    while (points > 0 && out.length < 6) {
      const ok = kinds.filter((k) => MONSTERS[k].cost <= points);
      if (!ok.length) break;
      const k = ok[Math.floor(rand() * ok.length)];
      out.push({ kind: k, scale });
      points -= MONSTERS[k].cost;
    }
    return out;
  }

  // Endless runs are fixed by one run seed: each wave's battle seed and blessing
  // offers come from it, so the server can replay a run to check a score.
  function waveSeed(runSeed, wave) {
    return 1 + Math.floor(rng(((runSeed >>> 0) ^ Math.imul(wave, 0x9e3779b1)) >>> 0)() * 2147483645);
  }
  function waveOffers(runSeed, wave) {
    return wave <= 1 ? [] : rollPerks(rng(((runSeed >>> 0) ^ Math.imul(wave, 0x85ebca6b)) >>> 0), 3);
  }
  // run: { seed, waves: [{ i: items, p: perk or null }] }, one entry per wave fought.
  // Returns how many waves in a row the knight cleared, or -1 if the run breaks the rules.
  const MAX_RUN_WAVES = 300;
  function checkRun(run) {
    if (!run || !Array.isArray(run.waves) || run.waves.length > MAX_RUN_WAVES) return -1;
    const seed = Math.floor(Number(run.seed));
    if (!(seed >= 1 && seed <= 2147483647)) return -1;
    const perks = [];
    let cleared = 0;
    for (let n = 1; n <= run.waves.length; n++) {
      const w = run.waves[n - 1] || {};
      const offers = waveOffers(seed, n);
      if (offers.length) {
        if (!offers.includes(w.p)) return -1;
        perks.push(w.p);
      }
      const items = sanitizeLoadout(w.i);
      if (loadoutCost(items) > waveBudget(n) + perkBudget(perks)) return -1;
      const foes = makeWave(n).map((m) => ({ type: 'monster', kind: m.kind, scale: m.scale }));
      const res = simulate({ seed: waveSeed(seed, n), teams: [[{ type: 'hero', name: 'Knight', items, perks: perks.slice() }], foes] });
      if (res.winner !== 0) break;
      cleared++;
    }
    return cleared;
  }

  // --------------------------------------------------------- fighter build
  function addStats(f, st) {
    if (!st) return;
    for (const k in st) f[k] = (f[k] || 0) + st[k];
  }

  function buildHero(spec) {
    const items = sanitizeLoadout(spec.items);
    const f = {
      kind: 'hero', name: String(spec.name || 'Knight').slice(0, 20), color: spec.color || '#3d7bff',
      items, r: 10, hp: 150, armor: 0, dodge: 0, crit: 0.05, critMult: 1.5, regen: 0, lifesteal: 0,
      thorns: 0, move: 0, haste: 0, dmgPct: 0, magicPct: 0, block: 0, drain: 0, hpPct: 0,
    };
    for (const s of SLOTS) addStats(f, ITEM[items[s]].stats);
    for (const id of spec.perks || []) if (PERK[id]) addStats(f, PERK[id].stats);
    const w = ITEM[items.weapon].w;
    f.weapon = w;
    f.off = ITEM[items.offhand].off || null;
    f.spell = ITEM[items.offhand].spell || null;
    f.lastStand = ITEM[items.offhand].lastStand || 0;
    f.ddos = ITEM[items.aura].ddos || null;
    f.revive = ITEM[items.aura].revive || 0;
    f.maxHp = Math.round(f.hp * (1 + f.hpPct));
    f.moveSpeed = 80 * (1 + f.move);
    return f;
  }

  function buildMonster(spec) {
    const m = MONSTERS[spec.kind] || MONSTERS.bug;
    const sc = spec.scale || 1;
    const dsc = 1 + (sc - 1) * 0.65;
    return {
      kind: spec.kind, name: m.name, boss: !!m.boss, r: m.r,
      maxHp: Math.round(m.hp * sc), armor: m.armor || 0, dodge: m.dodge || 0, crit: 0.05, critMult: 1.5,
      regen: (m.regen || 0) * sc, lifesteal: 0, thorns: 0, haste: 0, dmgPct: dsc - 1, magicPct: 0,
      block: 0, drain: 0, moveSpeed: m.move,
      weapon: { dmg: m.dmg, cd: m.cd, range: m.range, proj: m.proj, magic: m.magic, splash: m.splash },
      off: null, spell: null, lastStand: 0, ddos: null, revive: 0,
    };
  }

  // --------------------------------------------------------------- battle
  // Unit-circle points for free-for-all spawns (literals keep every engine identical).
  const RING = {
    3: [[0, 1], [-0.866, -0.5], [0.866, -0.5]],
    4: [[-0.7071, 0.7071], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]],
    5: [[0, 1], [-0.9511, 0.309], [-0.5878, -0.809], [0.5878, -0.809], [0.9511, 0.309]],
    6: [[-1, 0], [-0.5, 0.866], [0.5, 0.866], [1, 0], [0.5, -0.866], [-0.5, -0.866]],
  };
  // cfg: { seed, teams: [[spec...], [spec...]] }, spec.type: 'hero' | 'monster'
  function Battle(cfg) {
    this.rand = rng(cfg.seed);
    this.tick = 0;
    this.done = false;
    this.winner = null;
    this.fighters = [];
    this.pending = [];
    this.teamCount = cfg.teams.length;
    this.out = [];
    this.placing = null;
    cfg.teams.forEach((team, ti) => {
      const n = team.length;
      team.forEach((spec, i) => {
        const f = spec.type === 'monster' ? buildMonster(spec) : buildHero(spec);
        f.id = this.fighters.length;
        f.team = ti;
        f.hp = f.maxHp;
        f.alive = true;
        f.atkCd = 0.4 + this.rand() * 0.3;
        f.offCd = 0.6;
        f.spellCd = f.spell ? f.spell.cd * 0.5 : 0;
        f.stunUntil = 0;
        f.slowUntil = 0;
        f.lastStandUsed = false;
        f.reviveUsed = false;
        f.target = -1;
        const T = cfg.teams.length;
        if (T > 2) {
          // Free-for-all: knights stand on a ring so nobody starts in the middle.
          const p = RING[Math.min(T, 6)][ti % 6];
          f.x = ARENA_W / 2 + p[0] * 140;
          f.y = ARENA_H / 2 - p[1] * 56;
          f.face = p[0] > 0 ? -1 : 1;
        } else {
          const spread = n > 1 ? Math.min(30, (ARENA_H - 20) / (n - 1)) : 0;
          f.y = ARENA_H / 2 + (i - (n - 1) / 2) * spread;
          const back = f.boss ? -50 : (i % 2) * 24; // bosses are big; keep them on screen
          f.x = ti === 0 ? 70 - back : ARENA_W - 70 + back;
          f.face = ti === 0 ? 1 : -1;
        }
        this.fighters.push(f);
      });
    });
  }

  // Free-for-all: hunt the next surviving knight around the ring, so every
  // knight attacks one rival and is attacked by one.
  Battle.prototype.chainTarget = function (f) {
    for (let k = 1; k < this.teamCount; k++) {
      const team = (f.team + k) % this.teamCount;
      for (const o of this.fighters) if (o.alive && o.team === team) return o;
    }
    return null;
  };

  Battle.prototype.nearestEnemy = function (f) {
    let best = null, bd = Infinity;
    for (const o of this.fighters) {
      if (!o.alive || o.team === f.team) continue;
      const dx = o.x - f.x, dy = o.y - f.y;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };

  function edgeDist(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy) - a.r - b.r;
  }

  Battle.prototype.damage = function (tgt, amount, src, ev) {
    if (!tgt.alive) return 0;
    tgt.hp -= amount;
    if (tgt.lastStand && !tgt.lastStandUsed && tgt.hp > 0 && tgt.hp < tgt.maxHp * 0.3) {
      tgt.lastStandUsed = true;
      const h = Math.round(tgt.maxHp * tgt.lastStand);
      tgt.hp = Math.min(tgt.maxHp, tgt.hp + h);
      ev.push({ e: 'heal', d: tgt.id, v: h, s: 'duck' });
    }
    if (tgt.hp <= 0) {
      if (tgt.revive && !tgt.reviveUsed) {
        tgt.reviveUsed = true;
        tgt.hp = Math.round(tgt.maxHp * tgt.revive);
        ev.push({ e: 'revive', d: tgt.id });
      } else {
        tgt.hp = 0;
        tgt.alive = false;
        ev.push({ e: 'die', d: tgt.id, a: src ? src.id : -1 });
      }
    }
    return amount;
  };

  // info: { dmg:[a,b], magic, pen, stun, splash, k:'main'|'off'|'spell', mult }
  Battle.prototype.resolveHit = function (src, tgt, info, ev) {
    if (!tgt.alive) return;
    const R = this.rand;
    const magic = !!info.magic;
    if (!magic && R() < Math.min(0.6, tgt.dodge)) {
      ev.push({ e: 'dodge', d: tgt.id, a: src.id });
      return;
    }
    let dmg = info.dmg[0] + R() * (info.dmg[1] - info.dmg[0]);
    dmg *= 1 + src.dmgPct + (magic ? src.magicPct : 0);
    dmg *= info.mult || 1;
    const crit = R() < src.crit;
    if (crit) dmg *= src.critMult;
    let blocked = false;
    if (!magic) {
      if (R() < tgt.block) { dmg *= 0.4; blocked = true; }
      const eff = tgt.armor * (1 - (info.pen || 0));
      dmg *= 100 / (100 + Math.max(0, eff));
    }
    dmg = Math.max(1, Math.round(dmg));
    ev.push({ e: 'hit', a: src.id, d: tgt.id, v: dmg, c: crit, m: magic, b: blocked, k: info.k });
    this.damage(tgt, dmg, src, ev);
    if (src.lifesteal > 0 && src.alive) {
      src.hp = Math.min(src.maxHp, src.hp + dmg * src.lifesteal);
    }
    if (!magic && !info.ranged && tgt.thorns > 0 && src.alive) {
      const t = Math.max(1, Math.round(dmg * tgt.thorns));
      ev.push({ e: 'hit', a: tgt.id, d: src.id, v: t, c: false, m: false, b: false, k: 'thorns' });
      this.damage(src, t, tgt, ev);
    }
    if (info.stun && tgt.alive && R() < info.stun.ch) {
      tgt.stunUntil = this.tick + Math.round(info.stun.dur * TPS);
      ev.push({ e: 'stun', d: tgt.id, v: info.stun.dur });
    }
    if (info.splash) {
      for (const o of this.fighters) {
        if (o === tgt || !o.alive || o.team === src.team) continue;
        const dx = o.x - tgt.x, dy = o.y - tgt.y;
        if (dx * dx + dy * dy <= info.splash.r * info.splash.r) {
          const s = Math.max(1, Math.round(dmg * info.splash.pct));
          ev.push({ e: 'hit', a: src.id, d: o.id, v: s, c: false, m: magic, b: false, k: 'splash' });
          this.damage(o, s, src, ev);
        }
      }
    }
  };

  Battle.prototype.attack = function (f, tgt, info, proj, ev) {
    let delay = 3;
    if (proj) {
      const dx = tgt.x - f.x, dy = tgt.y - f.y;
      const speed = proj === 'arrow' ? 420 : 300;
      delay = Math.max(2, Math.floor((Math.sqrt(dx * dx + dy * dy) / speed) * TPS) + 1);
      info.ranged = true;
    }
    ev.push({ e: 'atk', a: f.id, d: tgt.id, k: info.k, p: proj || null, dl: delay });
    this.pending.push({ at: this.tick + delay, src: f, tgt, info });
  };

  Battle.prototype.step = function () {
    const ev = [];
    if (this.done) return ev;
    const t = this.tick;
    const F = this.fighters;

    if (t === SUDDEN_DEATH) ev.push({ e: 'overheat' });
    if (t >= SUDDEN_DEATH) {
      const dps = 4 + ((t - SUDDEN_DEATH) / TPS) * 2;
      for (const f of F) if (f.alive) {
        f.hp -= dps * DT;
        if (f.hp <= 0) this.damage(f, 0.0001, null, ev);
      }
    }

    for (const f of F) {
      if (!f.alive) continue;
      const net = f.regen - f.drain;
      if (net >= 0) f.hp = Math.min(f.maxHp, f.hp + net * DT);
      else f.hp = Math.max(1, f.hp + net * DT);

      if (f.ddos) {
        for (const o of F) {
          if (!o.alive || o.team === f.team) continue;
          if (edgeDist(f, o) <= f.ddos.r) {
            o.slowUntil = t + 2;
            o.hp -= f.ddos.dps * DT;
            if (o.hp <= 0) this.damage(o, 0.0001, f, ev);
          }
        }
      }
    }

    for (const f of F) {
      if (!f.alive) continue;
      if (f.stunUntil > t) continue;
      const tgt = this.teamCount > 2 ? this.chainTarget(f) : this.nearestEnemy(f);
      if (!tgt) continue;
      f.target = tgt.id;
      const spd = Math.max(0.3, 1 + f.haste) * (f.slowUntil > t ? 0.85 : 1);
      f.atkCd -= DT * spd;
      f.offCd -= DT * spd;
      if (f.spell) f.spellCd -= DT;
      const dist = edgeDist(f, tgt);
      const dx = tgt.x - f.x, dy = tgt.y - f.y;
      if (dx !== 0) f.face = dx > 0 ? 1 : -1;
      const w = f.weapon;
      f.moving = false;
      if (dist > w.range) {
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const stepLen = Math.min(f.moveSpeed * DT, dist - w.range + 0.5);
        f.x += (dx / len) * stepLen;
        f.y += (dy / len) * stepLen * 0.6;
        f.moving = true;
      } else if (f.atkCd <= 0) {
        f.atkCd = w.cd;
        const base = { dmg: w.dmg, magic: w.magic, pen: w.pen, stun: w.stun, splash: w.splash, k: 'main' };
        this.attack(f, tgt, base, w.proj, ev);
        if (w.cleave) {
          for (const o of F) {
            if (o === tgt || !o.alive || o.team === f.team) continue;
            if (edgeDist(f, o) <= w.range + 6) {
              this.attack(f, o, { dmg: w.dmg, pen: w.pen, mult: w.cleave, k: 'cleave' }, null, ev);
            }
          }
        }
      }
      if (f.off && f.offCd <= 0 && dist <= f.off.range) {
        f.offCd = f.off.cd;
        this.attack(f, tgt, { dmg: f.off.dmg, k: 'off' }, null, ev);
      }
      if (f.spell && f.spellCd <= 0 && dist <= f.spell.range) {
        f.spellCd = f.spell.cd;
        this.attack(f, tgt, { dmg: f.spell.dmg, magic: true, k: 'spell' }, f.spell.proj, ev);
      }
    }

    // keep bodies from overlapping
    for (let i = 0; i < F.length; i++) {
      const a = F[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < F.length; j++) {
        const b = F[j];
        if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r - 2;
        const d2 = dx * dx + dy * dy;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.01;
          const push = (min - d) / 2;
          const nx = d2 === 0 ? (a.team === 0 ? -1 : 1) : dx / d;
          const ny = d2 === 0 ? 0 : dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }
    for (const f of F) {
      f.x = Math.max(10, Math.min(ARENA_W - 10, f.x));
      f.y = Math.max(0, Math.min(ARENA_H, f.y));
    }

    const due = [];
    const rest = [];
    for (const p of this.pending) (p.at <= t ? due : rest).push(p);
    this.pending = rest;
    for (const p of due) {
      if (!p.info.ranged && !p.src.alive) continue;
      this.resolveHit(p.src, p.tgt, p.info, ev);
    }

    this.tick++;
    const alive = [];
    for (let ti = 0; ti < this.teamCount; ti++) {
      if (this.out.indexOf(ti) >= 0) continue;
      if (F.some((f) => f.alive && f.team === ti)) alive.push(ti);
      else { this.out.push(ti); ev.push({ e: 'out', team: ti }); }
    }
    if (alive.length <= 1 || this.tick >= MAX_TICKS) {
      this.done = true;
      const frac = [];
      for (let ti = 0; ti < this.teamCount; ti++) frac.push(0);
      for (const f of F) frac[f.team] += Math.max(0, f.hp) / f.maxHp;
      alive.sort((x, y) => frac[y] - frac[x]);
      // placing: best first. Survivors by remaining health, then the fallen in reverse order of death.
      this.placing = alive.concat(this.out.slice().reverse());
      if (alive.length === 1) this.winner = alive[0];
      else if (!alive.length) this.winner = -1;
      else this.winner = frac[alive[0]] > frac[alive[1]] ? alive[0] : -1;
    }
    if (this.done) ev.push({ e: 'end', w: this.winner });
    return ev;
  };

  function simulate(cfg) {
    const b = new Battle(cfg);
    while (!b.done) b.step();
    return { winner: b.winner, placing: b.placing, ticks: b.tick, hp: b.fighters.map((f) => Math.round(f.hp)) };
  }

  // Free-for-all scoring: one point for every knight you outlasted.
  function placePoints(placing, team) {
    const i = placing.indexOf(team);
    return i < 0 ? 0 : placing.length - 1 - i;
  }
  const FFA_ROUNDS = 5;
  // Match lengths a host (or solo player) can pick.
  const DUEL_TARGETS = [2, 3, 5];
  const FFA_ROUND_OPTIONS = [3, 5, 7, 10];
  const TEAM_COLORS = ['#3d7bff', '#ff4d5e', '#3cff7a', '#ffd23f', '#b44dff', '#ff9a1f'];

  // Derived numbers for the armoury stat sheet.
  function heroSheet(spec) {
    const f = buildHero(spec);
    const w = f.weapon;
    const spd = Math.max(0.3, 1 + f.haste);
    const avg = (r) => (r[0] + r[1]) / 2;
    const critF = 1 + Math.min(1, f.crit) * (f.critMult - 1);
    let dps = (avg(w.dmg) * (1 + f.dmgPct + (w.magic ? f.magicPct : 0)) * critF * spd) / w.cd;
    if (f.off) dps += (avg(f.off.dmg) * (1 + f.dmgPct) * critF * spd) / f.off.cd;
    if (f.spell) dps += (avg(f.spell.dmg) * (1 + f.dmgPct + f.magicPct) * critF) / f.spell.cd;
    if (f.ddos) dps += f.ddos.dps;
    return {
      hp: f.maxHp, dps: Math.round(dps * 10) / 10, armor: f.armor, dodge: Math.min(0.6, f.dodge),
      block: f.block, crit: f.crit, critMult: f.critMult, regen: Math.round((f.regen - f.drain) * 10) / 10,
      lifesteal: f.lifesteal, thorns: f.thorns, range: w.range, move: Math.round(f.moveSpeed),
    };
  }

  return {
    TPS, DT, ARENA_W, ARENA_H, MATCH_WINS, ITEMS, ITEM, SLOTS, SLOT_NAMES, PERKS, PERK, MONSTERS,
    DEFAULT_LOADOUT, rng, loadoutCost, sanitizeLoadout, perkBudget, duelBudget, waveBudget, rollPerks,
    botLoadout, makeWave, buildHero, Battle, simulate, heroSheet, placePoints, FFA_ROUNDS, TEAM_COLORS,
    DUEL_TARGETS, FFA_ROUND_OPTIONS, waveSeed, waveOffers, checkRun, MAX_RUN_WAVES,
  };
});
