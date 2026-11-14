// Procedural pixel art. Every sprite is drawn facing right with its origin at
// the feet (y grows downwards, so the body lives at negative y).
window.Art = (function () {
  'use strict';
  const SKIN = '#f1c27d';
  const BOOT = '#3a2a1a';

  function px(c, col, x, y, w, h) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); }
  function circ(c, col, x, y, r) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  const ARMOR = {
    hoodie:  { body: '#4a4f63', dark: '#353849', legs: '#2b2d3a' },
    leather: { body: '#8b5a2b', dark: '#6b4220', legs: '#4a3020' },
    robe:    { body: '#3b4cc0', dark: '#2a378f', legs: '#2a378f' },
    chain:   { body: '#9aa4b1', dark: '#6f7884', legs: '#4f5661' },
    spiked:  { body: '#5b4a57', dark: '#3d3140', legs: '#2f2632' },
    plate:   { body: '#c9d1dc', dark: '#8f9aa8', legs: '#8f9aa8' },
  };
  const AURA_COLOR = {
    uptime: '#3cff7a', notfound: '#cfd8ff', overclock: '#ff9a1f', ddos: '#ff3355',
    vamp: '#b44dff', root: '#ffd23f', rollback: '#4de1ff',
  };

  // Swing curve for melee weapons: wind up, slash through, settle.
  function swingAngle(p, rest) {
    if (p < 0.25) return lerp(rest, rest - 0.9, p / 0.25);
    if (p < 0.55) return lerp(rest - 0.9, rest + 1.8, (p - 0.25) / 0.3);
    return lerp(rest + 1.8, rest, (p - 0.55) / 0.45);
  }

  // ---------------------------------------------------------------- weapons
  // Drawn pointing up from the grip at (0,0).
  function drawWeapon(c, id, t, a) {
    switch (id) {
      case 'stick':
        px(c, '#8b5a2b', -1, -14, 2, 17);
        px(c, '#3cff7a', 1, -10, 2, 1); px(c, '#3cff7a', 2, -11, 1, 1);
        break;
      case 'sword':
        px(c, '#6b4220', -1, -1, 2, 4);
        px(c, '#ffd23f', -3, -3, 6, 2);
        px(c, '#d8dee9', -1, -16, 3, 13);
        px(c, '#ffffff', -1, -16, 1, 13);
        px(c, '#d8dee9', 0, -17, 1, 1);
        break;
      case 'dagger':
        px(c, '#6b4220', -1, -1, 2, 3);
        px(c, '#ffd23f', -2, -2, 4, 1);
        px(c, '#b8f5c8', -1, -9, 2, 7);
        px(c, '#3cff7a', -1, -9, 1, 7);
        break;
      case 'spear':
        px(c, '#8b5a2b', -1, -26, 2, 30);
        px(c, '#d8dee9', -2, -30, 4, 4);
        px(c, '#d8dee9', -1, -32, 2, 2);
        px(c, '#4de1ff', 1, -24, 3, 1); px(c, '#4de1ff', 1, -22, 2, 1);
        break;
      case 'hammer':
        px(c, '#6b4220', -1, -17, 2, 21);
        px(c, '#555a66', -6, -23, 12, 7);
        px(c, '#7c8291', -6, -23, 12, 2);
        px(c, '#ff3355', -2, -23, 4, 7);
        break;
      case 'staff': {
        px(c, '#6b4220', -1, -20, 2, 24);
        px(c, '#f48024', -3, -21, 6, 1);
        px(c, '#f48024', -3, -23, 6, 1);
        px(c, '#f48024', -3, -25, 6, 1);
        const g = 0.6 + Math.sin(t * 6) * 0.25;
        c.globalAlpha = g * 0.5; circ(c, '#4de1ff', 0, -29, 4); c.globalAlpha = 1;
        circ(c, '#bff6ff', 0, -29, 2);
        break;
      }
      case 'flail': {
        px(c, '#6b4220', -1, -8, 2, 11);
        const sway = Math.sin(t * 8) * 2 + (a && a.swing >= 0 ? 4 : 0);
        for (let i = 1; i <= 3; i++) px(c, '#aaaaaa', sway * (i / 4), -8 - i * 2, 1, 1);
        const bx = sway - 2, by = -19;
        px(c, '#ff3355', bx, by, 5, 5);
        px(c, '#ffd23f', bx + 1, by + 1, 3, 1);
        px(c, '#3d7bff', bx, by + 3, 4, 1);
        px(c, '#3cff7a', bx + 2, by + 2, 2, 2);
        break;
      }
      case 'fork':
        px(c, '#6b4220', -1, -1, 2, 3);
        px(c, '#aaaaaa', -2, -2, 4, 1);
        px(c, '#d0d6e0', -1, -8, 2, 6);
        break;
    }
  }

  function drawBow(c, t, pull) {
    c.strokeStyle = '#8b5a2b';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(-5, 0, 11, -1.15, 1.15);
    c.stroke();
    const tx = -5 + Math.cos(-1.15) * 11, ty = Math.sin(-1.15) * 11;
    c.strokeStyle = '#e0e0e0';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(tx, ty);
    c.lineTo(tx - pull, 0);
    c.lineTo(tx, -ty);
    c.stroke();
    if (pull > 0.5) px(c, '#d8dee9', tx - pull, -1, 12, 1);
  }

  // --------------------------------------------------------------- off-hand
  function drawOffhand(c, id, t, a, bob) {
    const y = -15 + bob;
    switch (id) {
      case 'shield':
        px(c, '#7a2b12', -10, y - 5, 8, 11);
        px(c, '#d4572a', -9, y - 4, 6, 9);
        for (let r = 0; r < 4; r++) px(c, '#7a2b12', -9, y - 3 + r * 2, 6, 1);
        px(c, '#7a2b12', -7, y - 4, 1, 2); px(c, '#7a2b12', -5, y - 2, 1, 2);
        px(c, '#7a2b12', -7, y, 1, 2); px(c, '#7a2b12', -5, y + 2, 1, 2);
        px(c, '#ffd23f', -8, y - 7, 2, 2); px(c, '#ff9a1f', -6, y - 8, 2, 3);
        break;
      case 'buckler':
        circ(c, '#6f7884', -6, y, 5);
        circ(c, '#c9d1dc', -6, y, 4);
        px(c, '#ffffff', -8, y - 2, 4, 4);
        px(c, '#1e9e4a', -8, y, 1, 1); px(c, '#1e9e4a', -7, y + 1, 1, 1); px(c, '#1e9e4a', -6, y, 1, 1); px(c, '#1e9e4a', -5, y - 1, 1, 1);
        break;
      case 'duck': {
        const d = Math.round(Math.sin(t * 4));
        px(c, '#ffd23f', -11, y - 1 + d, 6, 4);
        px(c, '#ffd23f', -7, y - 4 + d, 4, 4);
        px(c, '#ff9a1f', -3, y - 2 + d, 2, 1);
        px(c, '#222222', -5, y - 3 + d, 1, 1);
        px(c, '#e0b020', -10, y + d, 3, 1);
        break;
      }
      case 'tome': {
        const glow = a && a.swing >= 0 && a.swingKind === 'spell';
        if (glow) { c.globalAlpha = 0.5; circ(c, '#ff9a1f', -6, y, 7); c.globalAlpha = 1; }
        px(c, '#7a1f2b', -9, y - 4, 7, 8);
        px(c, '#f4e6c0', -3, y - 3, 1, 6);
        px(c, '#ffd23f', -7, y - 1, 3, 2);
        break;
      }
      case 'fork': {
        c.save();
        c.translate(-6, y + 1);
        const p = a && a.swing >= 0 && a.swingKind === 'off' ? a.swing : -1;
        c.rotate(p >= 0 ? swingAngle(p, 0.6) : 0.6);
        drawWeapon(c, 'fork', t, a);
        c.restore();
        px(c, SKIN, -7, y, 2, 2);
        break;
      }
    }
  }

  // ------------------------------------------------------------------- hero
  // look: { items, color }, a: { t, walk, swing (0..1 or -1), swingKind, stun }
  function drawHero(c, look, a) {
    const it = look.items;
    const A = ARMOR[it.armor] || ARMOR.hoodie;
    const team = look.color || '#3d7bff';
    const t = a.t || 0;
    const walkS = a.walk ? Math.sin(t * 14) : 0;
    const bob = a.walk ? -Math.round(Math.abs(Math.sin(t * 14))) : Math.round(Math.sin(t * 3) * 0.6);
    const sw = a.swing == null ? -1 : a.swing;
    const mainSwing = sw >= 0 && a.swingKind !== 'off' && a.swingKind !== 'spell' ? sw : -1;
    const lunge = mainSwing >= 0 && it.weapon !== 'bow' && it.weapon !== 'staff' ? Math.sin(mainSwing * Math.PI) * 3 : 0;
    c.save();
    c.translate(Math.round(lunge), 0);

    // cape
    const fl = Math.round(Math.sin(t * 6 + 1) * 1);
    px(c, shade(team, 0.7), -7 - fl, -19 + bob, 4, 13);
    px(c, team, -8 - fl, -8 + bob, 4, 3);

    // legs
    const l1 = Math.round(walkS * 2), l2 = -l1;
    if (it.armor !== 'robe') {
      px(c, A.legs, -4 + l1, -8, 3, 7); px(c, BOOT, -4 + l1, -2, 4, 2);
      px(c, A.legs, 1 + l2, -8, 3, 7); px(c, BOOT, 1 + l2, -2, 4, 2);
    } else {
      px(c, BOOT, -4 + l1, -2, 4, 2); px(c, BOOT, 1 + l2, -2, 4, 2);
    }

    // torso
    const ty = -20 + bob;
    if (it.armor === 'robe') {
      px(c, A.body, -5, ty, 10, 18);
      px(c, A.body, -6, ty + 10, 12, 8);
      px(c, '#ffd23f', -6, ty + 17, 12, 1);
      px(c, '#ffffff', -2, ty + 3, 4, 2); px(c, '#ffffff', -3, ty + 4, 6, 1);
    } else {
      px(c, A.body, -5, ty, 10, 12);
      px(c, team, -1, ty + 1, 3, 8);
      px(c, BOOT, -5, ty + 10, 10, 2);
      px(c, '#ffd23f', 0, ty + 10, 2, 2);
    }
    if (it.armor === 'chain') {
      for (let yy = 0; yy < 10; yy += 2) for (let xx = (yy / 2) % 2; xx < 10; xx += 2) {
        if (xx >= 4 && xx <= 6) continue;
        px(c, A.dark, -5 + xx, ty + yy, 1, 1);
      }
    } else if (it.armor === 'plate') {
      px(c, '#eef2f7', -4, ty + 1, 2, 8);
      px(c, A.body, -7, ty, 4, 3); px(c, A.body, 3, ty, 4, 3);
      px(c, '#eef2f7', -7, ty, 4, 1); px(c, '#eef2f7', 3, ty, 4, 1);
    } else if (it.armor === 'spiked') {
      px(c, '#d0d0d0', -6, ty - 2, 1, 2); px(c, '#d0d0d0', -4, ty - 2, 1, 2);
      px(c, '#d0d0d0', 3, ty - 2, 1, 2); px(c, '#d0d0d0', 5, ty - 2, 1, 2);
      px(c, '#d0d0d0', -6, ty + 5, 1, 1); px(c, '#d0d0d0', 5, ty + 5, 1, 1);
    } else if (it.armor === 'hoodie') {
      px(c, A.dark, -3, ty + 7, 6, 2);
      px(c, '#ffffff', -2, ty + 1, 1, 3); px(c, '#ffffff', 2, ty + 1, 1, 3);
    } else if (it.armor === 'leather') {
      for (let i = 0; i < 8; i++) px(c, A.dark, -4 + i, ty + 1 + i, 2, 1);
    }

    // head
    const hy = -28 + bob;
    px(c, SKIN, -3, hy, 7, 8);
    px(c, '#222222', 2, hy + 3, 1, 2);
    switch (it.armor) {
      case 'hoodie':
        px(c, A.body, -4, hy - 1, 8, 3); px(c, A.body, -4, hy - 1, 3, 9); px(c, A.dark, -1, hy + 2, 1, 5);
        break;
      case 'leather':
        px(c, '#5a3a1a', -4, hy - 1, 8, 3); px(c, '#5a3a1a', -4, hy - 1, 2, 7);
        break;
      case 'robe':
        px(c, A.body, -5, hy - 1, 11, 2); px(c, A.body, -3, hy - 5, 7, 4); px(c, A.body, -1, hy - 8, 4, 3);
        px(c, A.dark, 1, hy - 10, 2, 2); px(c, '#ffd23f', 0, hy - 4, 2, 2);
        break;
      case 'chain':
        px(c, A.body, -4, hy - 1, 8, 3); px(c, A.body, -4, hy - 1, 3, 9); px(c, A.dark, -4, hy + 4, 2, 1);
        break;
      case 'spiked':
        px(c, A.body, -4, hy - 1, 8, 4); px(c, A.body, -4, hy - 1, 3, 9);
        px(c, '#dddddd', -5, hy - 4, 2, 3); px(c, '#dddddd', 3, hy - 4, 2, 3);
        break;
      case 'plate': {
        px(c, A.body, -4, hy - 1, 8, 9); px(c, '#eef2f7', -4, hy - 1, 8, 1);
        px(c, '#222222', 0, hy + 3, 4, 1);
        const pl = Math.round(Math.sin(t * 5) * 1);
        px(c, team, -2 + pl, hy - 5, 3, 4); px(c, team, -4 + pl, hy - 6, 3, 2);
        break;
      }
    }

    // off-hand item sits on the far arm
    drawOffhand(c, it.offhand, t, a, bob);

    // front arm + main weapon
    px(c, it.armor === 'hoodie' || it.armor === 'robe' ? A.body : A.dark, 3, -19 + bob, 3, 6);
    const hx = 5, hy2 = -13 + bob;
    c.save();
    c.translate(hx, hy2);
    if (it.weapon === 'bow') {
      const pull = mainSwing >= 0 ? Math.sin(Math.min(1, mainSwing * 1.6) * Math.PI) * 5 : 0;
      drawBow(c, t, pull);
    } else if (it.weapon === 'spear') {
      const thrust = mainSwing >= 0 ? Math.sin(mainSwing * Math.PI) : 0;
      c.translate(thrust * 7, 0);
      c.rotate(lerp(0.55, 1.45, Math.min(1, thrust * 2)));
      drawWeapon(c, 'spear', t, a);
    } else if (it.weapon === 'staff') {
      const lift = mainSwing >= 0 ? Math.sin(mainSwing * Math.PI) : 0;
      c.rotate(0.15 + lift * 0.6);
      drawWeapon(c, 'staff', t, a);
      if (lift > 0.3) { c.globalAlpha = lift * 0.7; circ(c, '#ffffff', 0, -29, 5); c.globalAlpha = 1; }
    } else {
      const rest = it.weapon === 'hammer' ? 0.2 : 0.45;
      c.rotate(mainSwing >= 0 ? swingAngle(mainSwing, rest) : rest);
      drawWeapon(c, it.weapon, t, a);
    }
    c.restore();
    px(c, SKIN, hx - 1, hy2 - 1, 2, 2);

    c.restore();
  }

  // --------------------------------------------------------------- monsters
  function drawMonster(c, kind, a) {
    const t = a.t || 0;
    const sw = a.swing == null ? -1 : a.swing;
    const lunge = sw >= 0 ? Math.sin(sw * Math.PI) * 3 : 0;
    const walk = a.walk ? Math.sin(t * 12) : 0;
    c.save();
    c.translate(Math.round(lunge), 0);
    switch (kind) {
      case 'bug': {
        const l = Math.round(walk * 1.5);
        for (let i = 0; i < 3; i++) {
          px(c, '#1b3a1d', -4 + i * 3 + l, -2, 1, 2);
          px(c, '#1b3a1d', -3 + i * 3 - l, -2, 1, 2);
        }
        px(c, '#2e7d32', -6, -7, 11, 5);
        px(c, '#4caf50', -5, -8, 9, 2);
        px(c, '#1b3a1d', -1, -8, 1, 6);
        px(c, '#1b3a1d', 4, -6, 3, 3);
        px(c, '#ff3355', 6, -6, 1, 1);
        px(c, '#1b3a1d', 6, -8, 1, 2); px(c, '#1b3a1d', 7, -9, 1, 1);
        break;
      }
      case 'bat': {
        const fy = -16 + Math.round(Math.sin(t * 5) * 2);
        const flap = Math.sin(t * 22);
        c.fillStyle = '#4b2a5e';
        c.beginPath();
        c.moveTo(-3, fy); c.lineTo(-11, fy - 4 * flap - 1); c.lineTo(-8, fy + 2); c.closePath(); c.fill();
        c.beginPath();
        c.moveTo(3, fy); c.lineTo(11, fy - 4 * flap - 1); c.lineTo(8, fy + 2); c.closePath(); c.fill();
        px(c, '#f4f4f4', -4, fy - 3, 9, 6);
        px(c, '#c8c8d0', -4, fy - 3, 1, 6);
        c.strokeStyle = '#9a9aa8'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(-4, fy - 3); c.lineTo(0.5, fy + 0.5); c.lineTo(5, fy - 3); c.stroke();
        px(c, '#ff3355', 2, fy - 2, 2, 2);
        c.globalAlpha = 0.25; px(c, '#000000', -4, -2, 8, 2); c.globalAlpha = 1;
        break;
      }
      case 'goblin': {
        const l = Math.round(walk * 2);
        px(c, '#2b2d3a', -3 + l, -6, 2, 5); px(c, '#2b2d3a', 1 - l, -6, 2, 5);
        px(c, '#1a1a1a', -3 + l, -1, 3, 1); px(c, '#1a1a1a', 1 - l, -1, 3, 1);
        px(c, '#222631', -4, -15, 8, 10);
        px(c, '#5fa83a', -3, -22, 7, 7);
        px(c, '#5fa83a', -5, -20, 2, 2); px(c, '#5fa83a', 4, -20, 3, 2);
        px(c, '#222631', -4, -23, 8, 3);
        px(c, '#ffd23f', 2, -19, 1, 1);
        // laptop
        c.save();
        c.translate(4, -10);
        c.rotate(sw >= 0 ? swingAngle(sw, 0.2) - 0.4 : -0.2);
        px(c, '#9aa4b1', 0, -2, 8, 5);
        px(c, '#4de1ff', 1, -1, 6, 3);
        c.restore();
        break;
      }
      case 'skeleton': {
        const l = Math.round(walk * 2);
        px(c, '#e8e4d8', -3 + l, -9, 1, 8); px(c, '#e8e4d8', 2 - l, -9, 1, 8);
        px(c, '#e8e4d8', -3, -10, 7, 2);
        px(c, '#e8e4d8', 0, -20, 1, 10);
        for (let i = 0; i < 3; i++) px(c, '#e8e4d8', -3, -19 + i * 3, 7, 1);
        px(c, '#e8e4d8', -3, -28, 7, 7);
        px(c, '#222222', 0, -26, 2, 2); px(c, '#222222', 3, -26, 1, 2);
        px(c, '#222222', 0, -22, 4, 1);
        px(c, '#e8e4d8', 3, -19, 1, 6);
        c.save();
        c.translate(4, -13);
        c.rotate(sw >= 0 ? swingAngle(sw, 0.5) : 0.5);
        px(c, '#6b4220', -1, -1, 2, 3);
        px(c, '#a0623a', -1, -13, 2, 12);
        px(c, '#7a4a2a', 0, -9, 1, 3);
        c.restore();
        break;
      }
      case 'archer': {
        const l = Math.round(walk * 2);
        px(c, '#264d4a', -3 + l, -8, 2, 7); px(c, '#264d4a', 1 - l, -8, 2, 7);
        px(c, '#2f6b5f', -5, -19, 10, 12);
        px(c, '#2f6b5f', -4, -27, 8, 8);
        px(c, '#1c3f39', -2, -25, 5, 5);
        px(c, '#ffd23f', 1, -23, 1, 1); px(c, '#ffd23f', 3, -23, 1, 1);
        c.save();
        c.translate(5, -14);
        const pull = sw >= 0 ? Math.sin(Math.min(1, sw * 1.6) * Math.PI) * 4 : 0;
        drawBow(c, t, pull);
        c.restore();
        // dangling hook
        px(c, '#c0c0c0', 7, -6, 1, 3); px(c, '#c0c0c0', 6, -4, 1, 1);
        break;
      }
      case 'mage': {
        px(c, '#3a1f4d', -6, -18, 12, 17);
        px(c, '#552d70', -5, -18, 10, 16);
        px(c, '#3cff7a', -1, -12, 3, 3);
        px(c, '#d9c6a5', -3, -24, 6, 6);
        px(c, '#3cff7a', 1, -22, 1, 1);
        px(c, '#3a1f4d', -6, -25, 12, 2); px(c, '#3a1f4d', -3, -30, 7, 5); px(c, '#3a1f4d', -1, -34, 4, 4);
        px(c, '#3a1f4d', 2, -36, 3, 2);
        px(c, '#e8e4d8', 0, -28, 2, 2);
        c.save();
        c.translate(6, -12);
        const lift = sw >= 0 ? Math.sin(sw * Math.PI) : 0;
        c.rotate(0.1 + lift * 0.5);
        px(c, '#4a3020', -1, -18, 2, 22);
        const g = 0.6 + Math.sin(t * 7) * 0.3;
        c.globalAlpha = g * 0.5; circ(c, '#3cff7a', 0, -20, 4); c.globalAlpha = 1;
        circ(c, '#b8ffcf', 0, -20, 2);
        c.restore();
        break;
      }
      case 'troll': {
        const l = Math.round(walk * 2);
        px(c, '#56614f', -8 + l, -10, 6, 10); px(c, '#56614f', 2 - l, -10, 6, 10);
        px(c, '#6f7d66', -10, -30, 20, 22);
        px(c, '#86957c', -8, -26, 14, 14);
        px(c, '#4a3020', -10, -12, 20, 4);
        px(c, '#6f7d66', -2, -40, 13, 11);
        px(c, '#ff3355', 6, -36, 2, 2);
        px(c, '#222222', 3, -32, 7, 2);
        px(c, '#ffffff', 4, -32, 1, 1); px(c, '#ffffff', 8, -32, 1, 1);
        c.save();
        c.translate(10, -20);
        c.rotate(sw >= 0 ? swingAngle(sw, 0.3) : 0.3);
        px(c, '#6b4220', -2, -20, 4, 24);
        px(c, '#5a3a1a', -4, -26, 8, 9);
        px(c, '#cccccc', 3, -24, 2, 1); px(c, '#cccccc', -5, -21, 2, 1);
        c.restore();
        if (Math.floor(t * 0.5) % 4 === 1) {
          px(c, '#ffffff', 8, -54, 22, 9);
          px(c, '#ffffff', 10, -46, 3, 3);
          px(c, '#222222', 10, -51, 2, 3); px(c, '#222222', 14, -51, 2, 3); px(c, '#222222', 18, -51, 2, 3);
          px(c, '#222222', 22, -51, 2, 3); px(c, '#222222', 26, -51, 1, 3);
        }
        break;
      }
      case 'trojan': {
        const rot = t * (a.walk ? 8 : 0);
        px(c, '#6b4220', -20, -14, 34, 4);
        px(c, '#a0623a', -18, -30, 30, 16);
        px(c, '#8b5a2b', -18, -30, 30, 2);
        for (let i = 0; i < 4; i++) px(c, '#7a4a2a', -16 + i * 8, -28, 1, 14);
        px(c, '#a0623a', 8, -46, 9, 18);
        px(c, '#a0623a', 12, -52, 14, 9);
        px(c, '#222222', 20, -50, 2, 2);
        px(c, '#5a3a1a', 6, -50, 4, 10);
        px(c, '#5a3a1a', -22, -30, 4, 3); px(c, '#5a3a1a', -24, -27, 3, 6);
        // hatch with a peeking eye
        px(c, '#3a2a1a', -6, -27, 8, 7);
        if (Math.sin(t * 1.3) > 0.4) { px(c, '#ffffff', -3, -25, 2, 2); px(c, '#ff3355', -2, -25, 1, 1); }
        for (const wx of [-14, 8]) {
          circ(c, '#3a2a1a', wx, -5, 5);
          circ(c, '#8b5a2b', wx, -5, 3);
          px(c, '#3a2a1a', wx + Math.cos(rot) * 3 - 0.5, -5 + Math.sin(rot) * 3 - 0.5, 1, 1);
        }
        break;
      }
      case 'dragon': {
        const flap = Math.sin(t * 4);
        const breathe = sw >= 0 ? Math.sin(sw * Math.PI) : 0;
        c.fillStyle = '#7a1424';
        c.beginPath();
        c.moveTo(-8, -40); c.lineTo(-30, -62 - flap * 8); c.lineTo(-34, -40 - flap * 4); c.lineTo(-14, -30); c.closePath(); c.fill();
        px(c, '#a01e30', -26, -16, 30, 16);
        px(c, '#c2283d', -26, -32, 34, 20);
        px(c, '#e8a33d', -16, -24, 20, 10);
        px(c, '#c2283d', -40, -24, 16, 6); px(c, '#c2283d', -48, -20, 10, 4);
        px(c, '#a01e30', -24, -6, 8, 6); px(c, '#a01e30', -2, -6, 8, 6);
        px(c, '#c2283d', 4, -46, 10, 20);
        px(c, '#c2283d', 6 + breathe * 2, -58, 22, 13);
        px(c, '#a01e30', 18 + breathe * 2, -50 + breathe * 2, 12, 5);
        px(c, '#ffd23f', 14 + breathe * 2, -55, 3, 3);
        px(c, '#eeeeee', 9, -62, 2, 5); px(c, '#eeeeee', 14, -63, 2, 6);
        // padlock emblem
        px(c, '#ffd23f', -10, -22, 8, 7);
        px(c, '#7a1424', -7, -20, 2, 3);
        c.strokeStyle = '#ffd23f'; c.lineWidth = 1;
        c.beginPath(); c.arc(-6, -22, 3, Math.PI, 0); c.stroke();
        c.fillStyle = '#7a1424';
        c.beginPath();
        c.moveTo(-2, -42); c.lineTo(22, -66 - flap * 8); c.lineTo(26, -44 - flap * 4); c.lineTo(8, -34); c.closePath(); c.fill();
        if (breathe > 0.2) {
          c.globalAlpha = breathe;
          circ(c, '#ff9a1f', 34, -48, 4); circ(c, '#ffd23f', 33, -48, 2);
          c.globalAlpha = 1;
        }
        break;
      }
    }
    c.restore();
  }

  // Sprite heights, for health bars and effects.
  const HEIGHT = { hero: 34, bug: 12, bat: 26, goblin: 25, skeleton: 30, archer: 30, mage: 38, troll: 42, trojan: 54, dragon: 66 };

  // ----------------------------------------------------------------- auras
  function drawAura(c, id, t, x, y, s) {
    const col = AURA_COLOR[id];
    if (!col) return;
    s = s || 1;
    const pulse = 0.5 + Math.sin(t * 4) * 0.2;
    c.save();
    c.globalAlpha = 0.25 * pulse + 0.1;
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(x, y, 15 * s, 4 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.7;
    c.strokeStyle = col;
    c.lineWidth = 1;
    c.beginPath();
    c.ellipse(x, y, (13 + Math.sin(t * 4) * 2) * s, (3.5 + Math.sin(t * 4) * 0.5) * s, 0, 0, Math.PI * 2);
    c.stroke();
    if (id === 'ddos') {
      const rr = ((t * 30) % 30) * s;
      c.globalAlpha = 0.5 * (1 - rr / (30 * s));
      c.beginPath(); c.ellipse(x, y, 10 * s + rr, 3 * s + rr * 0.27, 0, 0, Math.PI * 2); c.stroke();
    }
    // rising motes
    for (let i = 0; i < 4; i++) {
      const ph = (t * 0.8 + i * 0.25) % 1;
      const mx = x + Math.sin(i * 2.3 + t) * 10 * s;
      const my = y - ph * 30 * s;
      c.globalAlpha = (1 - ph) * 0.9;
      c.fillStyle = col;
      if (id === 'notfound') {
        c.font = 5 * s + 'px "Press Start 2P", monospace';
        c.fillText(i % 2 ? '4' : '0', mx, my);
      } else c.fillRect(Math.round(mx), Math.round(my), s > 1 ? 2 : 1, s > 1 ? 2 : 1);
    }
    c.restore();
  }

  // ------------------------------------------------------------------ icons
  // Item icons for the armoury cards, drawn into a small canvas.
  function drawIcon(cv, item, t) {
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    const S = cv.width / 40;
    c.setTransform(S, 0, 0, S, 0, 0);
    t = t || 0;
    if (item.slot === 'weapon') {
      c.translate(item.id === 'bow' ? 24 : 16, item.id === 'spear' ? 36 : 30);
      if (item.id === 'bow') drawBow(c, t, 0);
      else {
        c.rotate(0.75);
        const sc = item.id === 'spear' ? 0.95 : item.id === 'hammer' || item.id === 'staff' ? 1 : 1.3;
        c.scale(sc, sc);
        c.translate(0, item.id === 'spear' ? 4 : 0);
        drawWeapon(c, item.id, t, null);
      }
    } else if (item.slot === 'offhand') {
      if (item.id === 'none') {
        c.translate(20, 22);
        px(c, SKIN, -5, -3, 10, 7); px(c, SKIN, -5, -8, 2, 6); px(c, SKIN, -2, -9, 2, 6); px(c, SKIN, 1, -9, 2, 6); px(c, SKIN, 4, -7, 2, 5);
      } else {
        c.translate(27, 33);
        c.scale(1.6, 1.6);
        drawOffhand(c, item.id, t, null, 0);
      }
    } else if (item.slot === 'armor') {
      c.translate(20, 37);
      drawHero(c, { items: { weapon: 'none', offhand: 'none', armor: item.id }, color: '#7d8597' }, { t: 0 });
    } else if (item.slot === 'aura') {
      if (item.id === 'noaura') {
        c.strokeStyle = '#555a66'; c.lineWidth = 1;
        c.beginPath(); c.ellipse(20, 30, 13, 4, 0, 0, Math.PI * 2); c.stroke();
      } else {
        drawAura(c, item.id, t, 20, 32, 1.1);
        const col = AURA_COLOR[item.id];
        c.fillStyle = col;
        c.font = '8px "Press Start 2P", monospace';
        c.textAlign = 'center';
        const glyph = { uptime: '+', notfound: '?', overclock: '>', ddos: '!', vamp: 'v', root: '#', rollback: '<' }[item.id];
        c.fillText(glyph, 20, 20);
        c.textAlign = 'left';
      }
    }
  }

  return { drawHero, drawMonster, drawAura, drawIcon, HEIGHT, AURA_COLOR, px, circ, shade };
})();
